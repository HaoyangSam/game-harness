using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using GameHarness.Survivor;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.SurvivorTests
{
    /// <summary>
    /// 无头机器人全流程模拟（第 8 步）：不打开窗口、不依赖桌面，只跑规则层 SurvivorRun。
    /// 固定种子 + 60fps 步进，自动走位、自动选升级，跑到胜利 / 失败 / 超时上限，把结果写到
    /// .game-harness/sim/latest.json。默认回归（EditMode）会自动包含这条，不依赖任何外部开关。
    /// </summary>
    [Category("SurvivorBotSim")]
    public sealed class SurvivorBotSimTests
    {
        private const int DefaultSeed = 20261224;
        private const float Dt = 1f / 60f;

        [Test]
        public void Bot_RunsFullRun_WithFixedPolicy_AndWritesLatestJson()
        {
            string workspace = ResolveWorkspace();
            string contentPath = ResolveContentPath(workspace);
            Assert.IsTrue(File.Exists(contentPath), "找不到 survivor-content.json：" + contentPath);

            SurvivorContent content = SurvivorContent.Parse(File.ReadAllText(contentPath, Encoding.UTF8));
            int seed = DefaultSeed;
            string seedEnv = Environment.GetEnvironmentVariable("GH_SIM_SEED");
            if (!string.IsNullOrEmpty(seedEnv))
            {
                int parsed;
                if (int.TryParse(seedEnv, NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed) && parsed > 0) seed = parsed;
            }

            var run = new SurvivorRun(seed, content);
            var upgrades = new List<string>();
            float damageTaken = 0f;
            int ticks = 0;
            float maxTime = content.DurationSeconds + 5f;
            int tickCap = (int)Math.Ceiling(maxTime / Dt) + 600;

            while (!run.IsOver && run.Time < maxTime && ticks < tickCap)
            {
                if (run.AwaitingUpgrade)
                {
                    int choice = ChooseUpgrade(run);
                    SurvivorUpgradeDef picked = run.ChooseUpgrade(choice);
                    upgrades.Add(picked.Id);
                    continue;
                }
                float hpBefore = run.Hp;
                float mx;
                float my;
                DecideMove(run, out mx, out my);
                run.Tick(Dt, mx, my);
                if (run.Hp < hpBefore) damageTaken += hpBefore - run.Hp;
                ticks++;
            }
            while (run.AwaitingUpgrade) upgrades.Add(run.ChooseUpgrade(ChooseUpgrade(run)).Id);

            bool timedOut = !run.IsOver;
            string json = BuildJson(run, content, seed, upgrades, damageTaken, ticks, timedOut);
            string dir = Path.Combine(workspace, ".game-harness", "sim");
            Directory.CreateDirectory(dir);
            string outPath = Path.Combine(dir, "latest.json");
            File.WriteAllText(outPath, json, new UTF8Encoding(false));

            Assert.IsTrue(File.Exists(outPath), "机器人试跑没有写出 latest.json");
            Assert.IsFalse(timedOut, "机器人试跑超过了时长上限还没结束");
            Assert.IsTrue(run.Victory || run.Defeat, "机器人试跑应该以胜利或失败结束");
            Assert.Greater(run.Kills, 0, "跑完一局至少应该击杀过敌人");
            Assert.GreaterOrEqual(run.Level, 1);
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

        private static void DecideMove(SurvivorRun run, out float moveX, out float moveY)
        {
            float px = run.Player.X;
            float py = run.Player.Y;
            float fx = 0f;
            float fy = 0f;
            bool threatened = false;
            for (int i = 0; i < run.Enemies.Count; i++)
            {
                SurvivorEnemyState enemy = run.Enemies[i];
                float dx = px - enemy.X;
                float dy = py - enemy.Y;
                float dist = (float)Math.Sqrt(dx * dx + dy * dy);
                if (dist < 4.8f && dist > 0.0001f)
                {
                    float weight = (4.8f - dist) / 4.8f;
                    fx += dx / dist * weight;
                    fy += dy / dist * weight;
                    threatened = true;
                }
            }
            if (threatened)
            {
                float cx = run.Content.ArenaWidth * 0.5f;
                float cy = run.Content.ArenaHeight * 0.5f;
                fx += (cx - px) * 0.03f;
                fy += (cy - py) * 0.03f;
            }
            else
            {
                // 没怪靠近时先吸最近的经验球，没有经验球就回场地中心待命。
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

        private static string BuildJson(SurvivorRun run, SurvivorContent content, int seed, List<string> upgrades, float damageTaken, int ticks, bool timedOut)
        {
            var sb = new StringBuilder();
            sb.Append("{\n");
            sb.Append("  \"schema\": 1,\n");
            sb.Append("  \"seed\": ").Append(seed.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"dt\": ").Append(Dt.ToString("0.000000", CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"content_id\": \"").Append(Escape(content.Id)).Append("\",\n");
            sb.Append("  \"duration_seconds\": ").Append(Num(content.DurationSeconds)).Append(",\n");
            sb.Append("  \"time_seconds\": ").Append(Num(run.Time)).Append(",\n");
            sb.Append("  \"victory\": ").Append(run.Victory ? "true" : "false").Append(",\n");
            sb.Append("  \"defeat\": ").Append(run.Defeat ? "true" : "false").Append(",\n");
            sb.Append("  \"timed_out\": ").Append(timedOut ? "true" : "false").Append(",\n");
            sb.Append("  \"hp\": ").Append(Num(run.Hp)).Append(",\n");
            sb.Append("  \"max_hp\": ").Append(Num(run.MaxHp)).Append(",\n");
            sb.Append("  \"kills\": ").Append(run.Kills.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"level\": ").Append(run.Level.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"spawned\": ").Append(run.SpawnedTotal.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"damage_taken\": ").Append(Num(damageTaken)).Append(",\n");
            sb.Append("  \"ticks\": ").Append(ticks.ToString(CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"weapons\": [");
            for (int i = 0; i < run.Weapons.Count; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append("\"").Append(Escape(run.Weapons[i].Def.Id)).Append("\"");
            }
            sb.Append("],\n");
            sb.Append("  \"upgrades\": [");
            for (int i = 0; i < upgrades.Count; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append("\"").Append(Escape(upgrades[i])).Append("\"");
            }
            sb.Append("]\n");
            sb.Append("}\n");
            return sb.ToString();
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