using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using GameHarness.Tower;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.TowerTests
{
    /// <summary>
    /// 塔防机器人试跑：不打开窗口、不依赖桌面，只跑纯规则层 TowerRun。
    /// 3 个固定策略机器人（idle / normal / smart）× 10 个固定种子（1..10）× 最长 300 秒游戏时间，
    /// 把汇总和门槛判定写到 .game-harness/sim/latest.json（schema 1）。
    /// 策略完全确定、无随机数；随机性只来自 TowerRun 自身的固定种子。
    /// </summary>
    [Category("TowerBotSim")]
    public sealed class TowerBotSimTests
    {
        private const int SchemaVersion = 1;
        private const float Dt = 1f / 60f;
        private const int MaxSeconds = 300;
        private static readonly int[] Seeds = new int[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 };
        private static readonly string[] BotIds = new string[] { "idle", "normal", "smart" };

        private sealed class RunOutcome
        {
            public string Bot;
            public int Seed;
            public bool Victory;
            public bool Defeat;
            public bool TimedOut;
            public float EndSecond;
            public int BaseHp;
            public int Kills;
            public int Leaked;
            public int Ticks;
        }

        private sealed class BotStats
        {
            public string Id;
            public int Runs;
            public int Wins;
            public double WinRate;
            public double AvgBaseHp;
            public double AvgSeconds;
        }

        [Test]
        public void BotMatrix_RunsThreePoliciesTenSeeds_AndWritesLatestJson()
        {
            string workspace = ResolveWorkspace();
            string contentPath = ResolveContentPath(workspace);
            Assert.IsTrue(File.Exists(contentPath), "找不到 tower-content.json：" + contentPath);

            byte[] rawBytes = File.ReadAllBytes(contentPath);
            string contentHash = Sha256Hex(rawBytes);
            string sourceHash = ComputeSourceHash(workspace);
            Assert.AreEqual(64, sourceHash.Length, "规则层源码哈希应当是 64 位 hex");
            string text = new UTF8Encoding(false).GetString(rawBytes);
            TowerContent content = TowerContent.Parse(text);

            var outcomes = new List<RunOutcome>();
            for (int b = 0; b < BotIds.Length; b++)
            {
                string bot = BotIds[b];
                for (int s = 0; s < Seeds.Length; s++)
                {
                    outcomes.Add(RunOne(bot, Seeds[s], content));
                }
            }

            var stats = new Dictionary<string, BotStats>();
            for (int b = 0; b < BotIds.Length; b++) stats[BotIds[b]] = Summarize(BotIds[b], outcomes);

            List<string> failedRules = EvaluateRules(stats["idle"], stats["normal"], stats["smart"]);
            bool pass = failedRules.Count == 0;
            string resultsHash = ComputeResultsHash(contentHash, outcomes);
            string createdAt = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
            string json = BuildJson(contentHash, sourceHash, createdAt, stats, failedRules, pass, resultsHash);

            string dir = Path.Combine(workspace, ".game-harness", "sim");
            Directory.CreateDirectory(dir);
            string outPath = Path.Combine(dir, "latest.json");
            File.WriteAllText(outPath, json, new UTF8Encoding(false));

            Assert.IsTrue(File.Exists(outPath), "塔防机器人试跑没有写出 latest.json");
            Assert.AreEqual(Seeds.Length * BotIds.Length, outcomes.Count);
            for (int i = 0; i < outcomes.Count; i++)
            {
                Assert.IsTrue(outcomes[i].Victory || outcomes[i].Defeat || outcomes[i].TimedOut,
                    "每局结果必须是胜利/失败/超时：" + outcomes[i].Bot + " seed=" + outcomes[i].Seed);
            }
            Assert.AreEqual(64, resultsHash.Length);
            for (int b = 0; b < BotIds.Length; b++)
            {
                BotStats st = stats[BotIds[b]];
                Assert.AreEqual(Seeds.Length, st.Runs);
                Assert.GreaterOrEqual(st.Wins, 0);
                Assert.LessOrEqual(st.Wins, st.Runs);
            }
            if (pass) Assert.AreEqual(0, failedRules.Count);
            else Assert.Greater(failedRules.Count, 0, "不达标时 failed_rules 必须逐条写出原因");
        }

        private static RunOutcome RunOne(string bot, int seed, TowerContent content)
        {
            var run = new TowerRun(seed, content);
            int maxSteps = (int)Math.Round((double)MaxSeconds / Dt);
            int ticks = 0;
            for (int step = 0; step < maxSteps && !run.IsOver; step++)
            {
                if (bot == "normal") TryBuildNormal(run);
                else if (bot == "smart") TryBuildSmart(run);
                run.Tick(Dt);
                ticks++;
            }
            bool timedOut = !run.IsOver;
            float endSecond;
            if (timedOut) endSecond = Math.Min(run.Time, (float)MaxSeconds);
            else endSecond = Math.Min(run.Time, (float)MaxSeconds);
            return new RunOutcome
            {
                Bot = bot,
                Seed = seed,
                Victory = run.Victory,
                Defeat = run.Defeat,
                TimedOut = timedOut,
                EndSecond = endSecond,
                BaseHp = run.BaseHp,
                Kills = run.Kills,
                Leaked = run.Leaked,
                Ticks = ticks,
            };
        }

        /// <summary>
        /// normal（新手）策略：每帧最多建 1 座，最多只摆 2 座塔就停手；塔选买得起的里 cost 最低（同价取列表靠前），
        /// 格子按行优先（y 小优先、x 小优先）取第一个可建。
        /// 起始方案（不设 2 座上限）在默认内容下 normal 与 smart 都是 10/10，无法满足「normal 胜率 &lt; smart 胜率」；
        /// 按第 10 轮提示词「只准调策略」把 normal 调成只摆 2 座的新手打法，smart 保持原方案不变。
        /// </summary>
        private static void TryBuildNormal(TowerRun run)
        {
            if (run.Towers.Count >= 2) return;
            TowerDef chosen = null;
            for (int i = 0; i < run.Content.Towers.Count; i++)
            {
                TowerDef def = run.Content.Towers[i];
                if (run.Gold < def.Cost) continue;
                if (chosen == null || def.Cost < chosen.Cost) chosen = def;
            }
            if (chosen == null) return;
            for (int y = 0; y < run.Content.MapHeight; y++)
            {
                for (int x = 0; x < run.Content.MapWidth; x++)
                {
                    string reason;
                    if (run.CanBuildTower(x, y, chosen.Id, out reason))
                    {
                        run.TryBuildTower(x, y, chosen.Id);
                        return;
                    }
                }
            }
        }

        /// <summary>
        /// smart：每帧最多建 1 座；塔选买得起的里 damage / cooldown / cost 最大（同分取列表靠前）；
        /// 格子选射程内覆盖路径格数最多的可建空格（只考虑覆盖数 ≥1；同分先 y 小再 x 小）。
        /// </summary>
        private static void TryBuildSmart(TowerRun run)
        {
            TowerDef chosen = null;
            double bestScore = -1.0;
            for (int i = 0; i < run.Content.Towers.Count; i++)
            {
                TowerDef def = run.Content.Towers[i];
                if (run.Gold < def.Cost) continue;
                double score = (double)def.Damage / (double)def.CooldownSeconds / (double)def.Cost;
                if (score > bestScore + 1e-9)
                {
                    bestScore = score;
                    chosen = def;
                }
            }
            if (chosen == null) return;
            int bestX = -1;
            int bestY = -1;
            int bestCoverage = 0;
            float rangeSq = chosen.Range * chosen.Range;
            for (int y = 0; y < run.Content.MapHeight; y++)
            {
                for (int x = 0; x < run.Content.MapWidth; x++)
                {
                    string reason;
                    if (!run.CanBuildTower(x, y, chosen.Id, out reason)) continue;
                    int coverage = 0;
                    for (int py = 0; py < run.Content.MapHeight; py++)
                    {
                        for (int px = 0; px < run.Content.MapWidth; px++)
                        {
                            if (!run.Content.IsPathCell(px, py)) continue;
                            float dx = (px + 0.5f) - (x + 0.5f);
                            float dy = (py + 0.5f) - (y + 0.5f);
                            if (dx * dx + dy * dy <= rangeSq + 1e-5f) coverage++;
                        }
                    }
                    if (coverage >= 1 && coverage > bestCoverage)
                    {
                        bestCoverage = coverage;
                        bestX = x;
                        bestY = y;
                    }
                }
            }
            if (bestX >= 0) run.TryBuildTower(bestX, bestY, chosen.Id);
        }

        private static BotStats Summarize(string bot, List<RunOutcome> all)
        {
            var mine = new List<RunOutcome>();
            for (int i = 0; i < all.Count; i++) if (all[i].Bot == bot) mine.Add(all[i]);
            int wins = 0;
            double sumHp = 0;
            double sumSeconds = 0;
            for (int i = 0; i < mine.Count; i++)
            {
                if (mine[i].Victory) wins++;
                sumHp += mine[i].BaseHp;
                sumSeconds += mine[i].EndSecond;
            }
            int runs = mine.Count;
            return new BotStats
            {
                Id = bot,
                Runs = runs,
                Wins = wins,
                WinRate = runs > 0 ? (double)wins / runs : 0,
                AvgBaseHp = runs > 0 ? Math.Round(sumHp / runs, 1, MidpointRounding.AwayFromZero) : 0,
                AvgSeconds = runs > 0 ? Math.Round(sumSeconds / runs, 1, MidpointRounding.AwayFromZero) : 0,
            };
        }

        private static List<string> EvaluateRules(BotStats idle, BotStats normal, BotStats smart)
        {
            var failed = new List<string>();
            if (idle.Wins != 0)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture, "idle 胜率 {0:0.00} 应为 0", idle.WinRate));
            }
            if (smart.WinRate < 0.8 - 1e-6)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture, "smart 胜率 {0:0.00} 低于 0.8", smart.WinRate));
            }
            if (normal.WinRate >= smart.WinRate - 1e-6)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture, "normal 胜率 {0:0.00} 不低于 smart 的 {1:0.00}", normal.WinRate, smart.WinRate));
            }
            return failed;
        }

        private static string ComputeResultsHash(string contentHash, List<RunOutcome> outcomes)
        {
            var sb = new StringBuilder();
            sb.Append("tower-sim-v1|").Append(contentHash).Append('|').Append(MaxSeconds.ToString(CultureInfo.InvariantCulture)).Append('|');
            for (int b = 0; b < BotIds.Length; b++)
            {
                string bot = BotIds[b];
                for (int s = 0; s < Seeds.Length; s++)
                {
                    RunOutcome hit = null;
                    for (int i = 0; i < outcomes.Count; i++)
                    {
                        if (outcomes[i].Bot == bot && outcomes[i].Seed == Seeds[s]) { hit = outcomes[i]; break; }
                    }
                    if (hit == null) continue;
                    sb.Append(bot).Append(':').Append(Seeds[s].ToString(CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.Victory ? 'W' : (hit.Defeat ? 'L' : 'T')).Append(':')
                        .Append(hit.EndSecond.ToString("0.000", CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.BaseHp.ToString(CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.Kills.ToString(CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.Leaked.ToString(CultureInfo.InvariantCulture)).Append(';');
                }
            }
            return Sha256Hex(Encoding.UTF8.GetBytes(sb.ToString()));
        }

        private static string BuildJson(string contentHash, string sourceHash, string createdAt, Dictionary<string, BotStats> stats, List<string> failedRules, bool pass, string resultsHash)
        {
            var sb = new StringBuilder();
            sb.Append("{\n");
            sb.Append("  \"schema\": ").Append(SchemaVersion.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"template\": \"tower\",\n");
            sb.Append("  \"created_at\": \"").Append(Escape(createdAt)).Append("\",\n");
            sb.Append("  \"content_hash\": \"").Append(Escape(contentHash)).Append("\",\n");
            sb.Append("  \"source_hash\": \"").Append(Escape(sourceHash)).Append("\",\n");
            sb.Append("  \"results_hash\": \"").Append(Escape(resultsHash)).Append("\",\n");
            sb.Append("  \"seeds\": [");
            for (int i = 0; i < Seeds.Length; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append(Seeds[i].ToString(CultureInfo.InvariantCulture));
            }
            sb.Append("],\n");
            sb.Append("  \"max_seconds\": ").Append(MaxSeconds.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"bots\": {\n");
            for (int b = 0; b < BotIds.Length; b++)
            {
                BotStats st = stats[BotIds[b]];
                sb.Append("    \"").Append(st.Id).Append("\": { ");
                sb.Append("\"runs\": ").Append(st.Runs.ToString(CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"wins\": ").Append(st.Wins.ToString(CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"win_rate\": ").Append(st.WinRate.ToString("0.000", CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"avg_base_hp\": ").Append(st.AvgBaseHp.ToString("0.0", CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"avg_seconds\": ").Append(st.AvgSeconds.ToString("0.0", CultureInfo.InvariantCulture)).Append(" }");
                if (b < BotIds.Length - 1) sb.Append(',');
                sb.Append('\n');
            }
            sb.Append("  },\n");
            sb.Append("  \"verdict\": { \"pass\": ").Append(pass ? "true" : "false").Append(", \"failed_rules\": [");
            for (int i = 0; i < failedRules.Count; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append('"').Append(Escape(failedRules[i])).Append('"');
            }
            sb.Append("] }\n");
            sb.Append("}\n");
            return sb.ToString();
        }

        private static string Sha256Hex(byte[] bytes)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(bytes);
                var sb = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
                return sb.ToString();
            }
        }

        /// <summary>
        /// 规则层源码哈希（与 Node simSourceHash 逐字节一致）：
        /// Runtime 下所有 .cs 按相对路径（/ 分隔）序数升序，逐文件拼 "&lt;相对路径&gt;\n&lt;文件字节 SHA256 小写 hex&gt;\n"（UTF-8），
        /// 整串再做 SHA256 取小写 hex 64 位。
        /// </summary>
        private static string ComputeSourceHash(string workspace)
        {
            string runtimeDir = Path.Combine(workspace, "UnityProject", "Assets", "Game", "Runtime");
            if (!Directory.Exists(runtimeDir))
            {
                runtimeDir = Path.Combine(Application.dataPath, "Game", "Runtime");
            }
            if (!Directory.Exists(runtimeDir)) return "";
            string[] fullFiles = Directory.GetFiles(runtimeDir, "*.cs", SearchOption.AllDirectories);
            var rels = new List<string>();
            var byRel = new Dictionary<string, string>();
            for (int i = 0; i < fullFiles.Length; i++)
            {
                string rel = fullFiles[i].Substring(runtimeDir.Length).TrimStart(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar).Replace('\\', '/');
                rels.Add(rel);
                byRel[rel] = fullFiles[i];
            }
            rels.Sort(StringComparer.Ordinal);
            var sb = new StringBuilder();
            for (int i = 0; i < rels.Count; i++)
            {
                sb.Append(rels[i]).Append('\n').Append(Sha256Hex(File.ReadAllBytes(byRel[rels[i]]))).Append('\n');
            }
            return Sha256Hex(Encoding.UTF8.GetBytes(sb.ToString()));
        }

        private static string ResolveWorkspace()
        {
            string env = Environment.GetEnvironmentVariable("GH_SIM_WORKSPACE");
            if (!string.IsNullOrEmpty(env)) return env;
            DirectoryInfo project = Directory.GetParent(Application.dataPath);
            if (project != null && project.Parent != null) return project.Parent.FullName;
            return project != null ? project.FullName : Directory.GetCurrentDirectory();
        }

        private static string ResolveContentPath(string workspace)
        {
            string env = Environment.GetEnvironmentVariable("GH_SIM_CONTENT");
            if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;
            string inWorkspace = Path.Combine(workspace, "UnityProject", "Assets", "Game", "Resources", "tower-content.json");
            if (File.Exists(inWorkspace)) return inWorkspace;
            return Path.Combine(Application.dataPath, "Game", "Resources", "tower-content.json");
        }

        private static string Escape(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            return raw.Replace("\\", "\\\\").Replace("\"", "\\\"");
        }
    }
}