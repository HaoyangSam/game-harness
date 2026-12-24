using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using GameHarness.Survivor;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.SurvivorTests
{
    /// <summary>
    /// 无头机器人全流程模拟（第 8 步 B 重做）：不打开窗口、不依赖桌面，只跑规则层 SurvivorRun。
    /// 3 个固定策略机器人（idle / normal / skilled）× 10 个固定种子（1..10）× 整局 300 秒，
    /// 把汇总和门槛判定写到 .game-harness/sim/latest.json（schema 2）。
    /// 走位规则完全确定、无随机数；随机性只来自 SurvivorRun 自身的固定种子。
    /// </summary>
    [Category("SurvivorBotSim")]
    public sealed class SurvivorBotSimTests
    {
        private const int SchemaVersion = 2;
        private const float Dt = 1f / 60f;
        private static readonly int[] Seeds = new int[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 };
        private static readonly string[] BotIds = new string[] { "idle", "normal", "skilled" };

        private sealed class RunOutcome
        {
            public string Bot;
            public int Seed;
            public bool Victory;
            public bool Defeat;
            public bool TimedOut;
            public float DeathSecond;
            public float Hp;
            public float MaxHp;
            public int Kills;
            public int Level;
            public int Spawned;
            public float DamageTaken;
            public int Ticks;
        }

        private sealed class BotStats
        {
            public string Id;
            public int Runs;
            public int Wins;
            public double WinRate;
            public double Median;
            public double Min;
            public double Max;
        }

        [Test]
        public void BotMatrix_RunsThreePoliciesTenSeeds_AndWritesLatestJson()
        {
            string workspace = ResolveWorkspace();
            string contentPath = ResolveContentPath(workspace);
            Assert.IsTrue(File.Exists(contentPath), "找不到 survivor-content.json：" + contentPath);

            byte[] rawBytes = File.ReadAllBytes(contentPath);
            string contentHash = Sha256Hex(rawBytes);
            string sourceHash = ComputeSourceHash(workspace);
            string text = new UTF8Encoding(false).GetString(rawBytes);
            SurvivorContent content = SurvivorContent.Parse(text);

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
            for (int b = 0; b < BotIds.Length; b++)
            {
                stats[BotIds[b]] = Summarize(BotIds[b], outcomes);
            }

            List<string> failedRules = EvaluateRules(stats["idle"], stats["normal"], stats["skilled"]);
            bool pass = failedRules.Count == 0;
            string resultsHash = ComputeResultsHash(contentHash, content, outcomes);
            string createdAt = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
            string json = BuildJson(content, contentHash, sourceHash, createdAt, stats, outcomes, failedRules, pass, resultsHash);

            string dir = Path.Combine(workspace, ".game-harness", "sim");
            Directory.CreateDirectory(dir);
            string outPath = Path.Combine(dir, "latest.json");
            File.WriteAllText(outPath, json, new UTF8Encoding(false));

            Assert.IsTrue(File.Exists(outPath), "机器人试跑没有写出 latest.json");
            Assert.AreEqual(Seeds.Length * BotIds.Length, outcomes.Count);
            for (int i = 0; i < outcomes.Count; i++)
            {
                Assert.IsFalse(outcomes[i].TimedOut, "机器人试跑超过了时长上限还没结束：" + outcomes[i].Bot + " seed=" + outcomes[i].Seed);
                Assert.IsTrue(outcomes[i].Victory || outcomes[i].Defeat, "每局应该以胜利或失败结束：" + outcomes[i].Bot + " seed=" + outcomes[i].Seed);
            }
            Assert.AreEqual(64, resultsHash.Length);
            for (int b = 0; b < BotIds.Length; b++)
            {
                BotStats st = stats[BotIds[b]];
                Assert.AreEqual(Seeds.Length, st.Runs);
                Assert.GreaterOrEqual(st.Wins, 0);
                Assert.LessOrEqual(st.Wins, st.Runs);
                Assert.LessOrEqual(st.Min, st.Median + 1e-4);
                Assert.GreaterOrEqual(st.Max, st.Median - 1e-4);
            }
            if (pass) Assert.AreEqual(0, failedRules.Count);
            else Assert.Greater(failedRules.Count, 0, "不达标时 failed_rules 必须逐条写出原因");
        }

        private static RunOutcome RunOne(string bot, int seed, SurvivorContent content)
        {
            var run = new SurvivorRun(seed, content);
            float damageTaken = 0f;
            int ticks = 0;
            float maxTime = content.DurationSeconds + 5f;
            int tickCap = (int)Math.Ceiling(maxTime / Dt) + 600;

            while (!run.IsOver && run.Time < maxTime && ticks < tickCap)
            {
                if (run.AwaitingUpgrade)
                {
                    run.ChooseUpgrade(ChooseUpgrade(run));
                    continue;
                }
                float hpBefore = run.Hp;
                float mx;
                float my;
                DecideMove(bot, run, out mx, out my);
                run.Tick(Dt, mx, my);
                if (run.Hp < hpBefore) damageTaken += hpBefore - run.Hp;
                ticks++;
            }
            while (run.AwaitingUpgrade) run.ChooseUpgrade(ChooseUpgrade(run));

            bool timedOut = !run.IsOver;
            float deathSecond = run.Victory ? content.DurationSeconds : (timedOut ? content.DurationSeconds : Math.Min(run.Time, content.DurationSeconds));
            return new RunOutcome
            {
                Bot = bot,
                Seed = seed,
                Victory = run.Victory,
                Defeat = run.Defeat,
                TimedOut = timedOut,
                DeathSecond = deathSecond,
                Hp = run.Hp,
                MaxHp = run.MaxHp,
                Kills = run.Kills,
                Level = run.Level,
                Spawned = run.SpawnedTotal,
                DamageTaken = damageTaken,
                Ticks = ticks,
            };
        }

        private static BotStats Summarize(string bot, List<RunOutcome> all)
        {
            var mine = new List<RunOutcome>();
            for (int i = 0; i < all.Count; i++) if (all[i].Bot == bot) mine.Add(all[i]);
            var deaths = new List<double>();
            int wins = 0;
            for (int i = 0; i < mine.Count; i++)
            {
                deaths.Add(mine[i].DeathSecond);
                if (mine[i].Victory) wins++;
            }
            deaths.Sort();
            double median;
            if (deaths.Count == 0) median = 0;
            else if (deaths.Count % 2 == 1) median = deaths[deaths.Count / 2];
            else median = (deaths[deaths.Count / 2 - 1] + deaths[deaths.Count / 2]) * 0.5;
            return new BotStats
            {
                Id = bot,
                Runs = mine.Count,
                Wins = wins,
                WinRate = mine.Count > 0 ? (double)wins / mine.Count : 0,
                Median = median,
                Min = deaths.Count > 0 ? deaths[0] : 0,
                Max = deaths.Count > 0 ? deaths[deaths.Count - 1] : 0,
            };
        }

        private static List<string> EvaluateRules(BotStats idle, BotStats normal, BotStats skilled)
        {
            var failed = new List<string>();
            if (idle.Median < 20.0 - 1e-6 || idle.Median > 90.0 + 1e-6)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture,
                    "idle 死亡中位 {0:0.0} 秒不在 20–90 秒", idle.Median));
            }
            if (normal.WinRate < 0.2 - 1e-6 || normal.WinRate > 0.8 + 1e-6)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture,
                    "normal 胜率 {0:0.00} 不在 0.2–0.8", normal.WinRate));
            }
            if (normal.Median < 120.0 - 1e-6)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture,
                    "normal 死亡中位 {0:0.0} 秒低于 120 秒", normal.Median));
            }
            if (skilled.WinRate < 0.6 - 1e-6)
            {
                failed.Add(string.Format(CultureInfo.InvariantCulture,
                    "skilled 胜率 {0:0.00} 低于 0.6", skilled.WinRate));
            }
            return failed;
        }

        private static int ChooseUpgrade(SurvivorRun run)
        {
            int bestIndex = 0;
            int bestScore = int.MinValue;
            for (int i = 0; i < run.Offered.Count; i++)
            {
                SurvivorUpgradeDef upgrade = run.Offered[i];
                int score;
                switch (upgrade.Kind)
                {
                    case "weapon": score = 100; break;
                    case "damage_pct": score = 96; break;
                    case "cooldown_pct": score = 92; break;
                    case "max_hp": score = 86; break;
                    case "weapon_count": score = 82; break;
                    case "speed_pct": score = 70; break;
                    case "heal": score = run.Hp < run.MaxHp * 0.55f ? 110 : 24; break;
                    case "pickup_pct": score = 40; break;
                    default: score = 30; break;
                }
                if (score > bestScore)
                {
                    bestScore = score;
                    bestIndex = i;
                }
            }
            return bestIndex;
        }

        private static void DecideMove(string bot, SurvivorRun run, out float moveX, out float moveY)
        {
            if (bot == "idle")
            {
                moveX = 0f;
                moveY = 0f;
                return;
            }
            if (bot == "skilled")
            {
                DecideOrbit(run, out moveX, out moveY);
                return;
            }
            DecideNormal(run, out moveX, out moveY);
        }

        /// <summary>normal：简单走位——只躲开最近的一只近身敌人，没威胁时吸最近经验球、否则回中心。</summary>
        private static void DecideNormal(SurvivorRun run, out float moveX, out float moveY)
        {
            float px = run.Player.X;
            float py = run.Player.Y;
            float fx = 0f;
            float fy = 0f;
            bool threatened = false;
            float nearestSq = 4.2f * 4.2f;
            for (int i = 0; i < run.Enemies.Count; i++)
            {
                SurvivorEnemyState enemy = run.Enemies[i];
                float dx = px - enemy.X;
                float dy = py - enemy.Y;
                float d2 = dx * dx + dy * dy;
                if (d2 < nearestSq && d2 > 0.0001f)
                {
                    nearestSq = d2;
                    float dist = (float)Math.Sqrt(d2);
                    fx = dx / dist;
                    fy = dy / dist;
                    threatened = true;
                }
            }
            if (threatened)
            {
                // 简单走位：只躲最近的一只敌人，不再叠加回中心修正
            }
            else
            {
                float bestSq = float.MaxValue;
                bool hasPickup = false;
                for (int i = 0; i < run.Pickups.Count; i++)
                {
                    SurvivorPickupState pickup = run.Pickups[i];
                    float dx = pickup.X - px;
                    float dy = pickup.Y - py;
                    float d2 = dx * dx + dy * dy;
                    if (d2 < bestSq)
                    {
                        bestSq = d2;
                        fx = dx;
                        fy = dy;
                        hasPickup = true;
                    }
                }
                if (!hasPickup)
                {
                    fx = run.Content.ArenaWidth * 0.5f - px;
                    fy = run.Content.ArenaHeight * 0.5f - py;
                }
            }
            NormalizeMove(fx, fy, out moveX, out moveY);
        }

        /// <summary>
        /// skilled：绕圈走位——以场地中心为圆心、固定目标半径逆时针绕圈；
        /// 同时叠加轻量向心修正、经验球吸引和近身排斥。全部是确定性几何计算，不用随机数。
        /// </summary>
        private static void DecideOrbit(SurvivorRun run, out float moveX, out float moveY)
        {
            float px = run.Player.X;
            float py = run.Player.Y;
            float cx = run.Content.ArenaWidth * 0.5f;
            float cy = run.Content.ArenaHeight * 0.5f;
            float dx = px - cx;
            float dy = py - cy;
            float dist = (float)Math.Sqrt(dx * dx + dy * dy);
            float targetRadius = Math.Min(run.Content.ArenaWidth, run.Content.ArenaHeight) * 0.36f;
            if (targetRadius < 2.5f) targetRadius = 2.5f;
            float fx = 0f;
            float fy = 0f;
            if (dist > 0.0001f)
            {
                // 固定逆时针切线方向
                fx += dy / dist;
                fy += -dx / dist;
                // 半径修正：太远往内、太近往外
                float radial = (targetRadius - dist) * 0.22f;
                fx += dx / dist * radial;
                fy += dy / dist * radial;
            }
            else
            {
                fx = 1f;
            }
            // 经验球轻吸引（不打断绕圈，只在顺路时偏一点）
            bool hasPickup = false;
            float bestSq = 5.5f * 5.5f;
            float pfx = 0f;
            float pfy = 0f;
            for (int i = 0; i < run.Pickups.Count; i++)
            {
                SurvivorPickupState pickup = run.Pickups[i];
                float ddx = pickup.X - px;
                float ddy = pickup.Y - py;
                float d2 = ddx * ddx + ddy * ddy;
                if (d2 < bestSq)
                {
                    bestSq = d2;
                    pfx = ddx;
                    pfy = ddy;
                    hasPickup = true;
                }
            }
            if (hasPickup)
            {
                float plen = (float)Math.Sqrt(pfx * pfx + pfy * pfy);
                if (plen > 0.0001f)
                {
                    fx += pfx / plen * 0.28f;
                    fy += pfy / plen * 0.28f;
                }
            }
            // 近身排斥：离得太近的敌人像一堵软墙
            for (int i = 0; i < run.Enemies.Count; i++)
            {
                SurvivorEnemyState enemy = run.Enemies[i];
                float ex = px - enemy.X;
                float ey = py - enemy.Y;
                float ed = (float)Math.Sqrt(ex * ex + ey * ey);
                if (ed < 2.2f && ed > 0.0001f)
                {
                    float weight = (2.2f - ed) / 2.2f;
                    fx += ex / ed * weight * 1.4f;
                    fy += ey / ed * weight * 1.4f;
                }
            }
            NormalizeMove(fx, fy, out moveX, out moveY);
        }

        private static void NormalizeMove(float fx, float fy, out float moveX, out float moveY)
        {
            float len = (float)Math.Sqrt(fx * fx + fy * fy);
            if (len < 0.0001f)
            {
                moveX = 0f;
                moveY = 0f;
                return;
            }
            moveX = fx / len;
            moveY = fy / len;
        }

        private static string ComputeResultsHash(string contentHash, SurvivorContent content, List<RunOutcome> outcomes)
        {
            var sb = new StringBuilder();
            sb.Append("survivor-sim-v2|").Append(contentHash).Append('|');
            sb.Append(Num(content.DurationSeconds)).Append('|');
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
                        .Append(Num(hit.DeathSecond)).Append(':')
                        .Append(hit.Hp.ToString("0.000", CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.Kills.ToString(CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.Level.ToString(CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.DamageTaken.ToString("0.000", CultureInfo.InvariantCulture)).Append(':')
                        .Append(hit.Ticks.ToString(CultureInfo.InvariantCulture)).Append(';');
                }
            }
            return Sha256Hex(Encoding.UTF8.GetBytes(sb.ToString()));
        }

        private static string BuildJson(SurvivorContent content, string contentHash, string sourceHash, string createdAt, Dictionary<string, BotStats> stats, List<RunOutcome> outcomes, List<string> failedRules, bool pass, string resultsHash)
        {
            var sb = new StringBuilder();
            sb.Append("{\n");
            sb.Append("  \"schema\": ").Append(SchemaVersion.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"created_at\": \"").Append(Escape(createdAt)).Append("\",\n");
            sb.Append("  \"content_id\": \"").Append(Escape(content.Id)).Append("\",\n");
            sb.Append("  \"content_hash\": \"").Append(Escape(contentHash)).Append("\",\n");
            sb.Append("  \"source_hash\": \"").Append(Escape(sourceHash)).Append("\",\n");
            sb.Append("  \"duration_seconds\": ").Append(Num(content.DurationSeconds)).Append(",\n");
            sb.Append("  \"dt\": ").Append(Dt.ToString("0.000000", CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"seeds\": [");
            for (int i = 0; i < Seeds.Length; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append(Seeds[i].ToString(CultureInfo.InvariantCulture));
            }
            sb.Append("],\n");
            sb.Append("  \"bots\": {\n");
            for (int b = 0; b < BotIds.Length; b++)
            {
                BotStats st = stats[BotIds[b]];
                sb.Append("    \"").Append(st.Id).Append("\": { ");
                sb.Append("\"runs\": ").Append(st.Runs.ToString(CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"wins\": ").Append(st.Wins.ToString(CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"win_rate\": ").Append(st.WinRate.ToString("0.000", CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"death_second_median\": ").Append(st.Median.ToString("0.000", CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"death_second_min\": ").Append(st.Min.ToString("0.000", CultureInfo.InvariantCulture)).Append(", ");
                sb.Append("\"death_second_max\": ").Append(st.Max.ToString("0.000", CultureInfo.InvariantCulture)).Append(" }");
                if (b < BotIds.Length - 1) sb.Append(',');
                sb.Append('\n');
            }
            sb.Append("  },\n");
            sb.Append("  \"wave_survival\": [\n");
            for (int w = 0; w < content.Waves.Count; w++)
            {
                SurvivorWaveDef wave = content.Waves[w];
                sb.Append("    { \"index\": ").Append((w + 1).ToString(CultureInfo.InvariantCulture));
                sb.Append(", \"start_second\": ").Append(Num(wave.StartSecond));
                sb.Append(", \"end_second\": ").Append(Num(wave.EndSecond));
                sb.Append(", \"enemy_id\": \"").Append(Escape(wave.EnemyId)).Append("\"");
                for (int b = 0; b < BotIds.Length; b++)
                {
                    string bot = BotIds[b];
                    int survived = 0;
                    int total = 0;
                    for (int i = 0; i < outcomes.Count; i++)
                    {
                        if (outcomes[i].Bot != bot) continue;
                        total++;
                        if (outcomes[i].DeathSecond + 1e-3 >= wave.EndSecond) survived++;
                    }
                    double rate = total > 0 ? (double)survived / total : 0;
                    sb.Append(", \"").Append(bot).Append("\": ").Append(rate.ToString("0.000", CultureInfo.InvariantCulture));
                }
                sb.Append(" }");
                if (w < content.Waves.Count - 1) sb.Append(',');
                sb.Append('\n');
            }
            sb.Append("  ],\n");
            sb.Append("  \"verdict\": { \"pass\": ").Append(pass ? "true" : "false").Append(", \"failed_rules\": [");
            for (int i = 0; i < failedRules.Count; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append('"').Append(Escape(failedRules[i])).Append('"');
            }
            sb.Append("] },\n");
            sb.Append("  \"results_hash\": \"").Append(Escape(resultsHash)).Append("\"\n");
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
        internal static string ComputeSourceHash(string workspace)
        {
            string runtimeDir = Path.Combine(workspace, "UnityProject", "Assets", "Game", "Runtime");
            if (!Directory.Exists(runtimeDir))
            {
                DirectoryInfo projectDir = Directory.GetParent(Application.dataPath);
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
            string inWorkspace = Path.Combine(workspace, "UnityProject", "Assets", "Game", "Resources", "survivor-content.json");
            if (File.Exists(inWorkspace)) return inWorkspace;
            return Path.Combine(Application.dataPath, "Game", "Resources", "survivor-content.json");
        }

        private static string Num(float value)
        {
            return value.ToString("0.000", CultureInfo.InvariantCulture);
        }

        private static string Escape(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            return raw.Replace("\\", "\\\\").Replace("\"", "\\\"");
        }
    }
}
