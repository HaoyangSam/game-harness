using System;
using System.IO;
using GameHarness.Tower;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.TowerTests
{
    public sealed class TowerRunTests
    {
        private const float Dt = 1f / 60f;

        private static string ReadTemplate()
        {
            return File.ReadAllText(Path.Combine(Application.dataPath, "Game", "Resources", "tower-content.json"));
        }

        private static TowerContent LoadContent()
        {
            return TowerContent.Parse(ReadTemplate());
        }

        private static TowerContent LoadEasyContent()
        {
            string json = ReadTemplate();
            json = json.Replace("\"startGold\": 120", "\"startGold\": 1000");
            json = json.Replace("\"cost\": 50", "\"cost\": 10").Replace("\"cost\": 75", "\"cost\": 10").Replace("\"cost\": 60", "\"cost\": 10");
            json = json.Replace("\"damage\": 12", "\"damage\": 999").Replace("\"damage\": 30", "\"damage\": 999").Replace("\"damage\": 8", "\"damage\": 999");
            json = json.Replace("\"range\": 3.2", "\"range\": 12").Replace("\"range\": 2.6", "\"range\": 12").Replace("\"range\": 3.0", "\"range\": 12");
            json = json.Replace("\"cooldown\": 0.6", "\"cooldown\": 0.1").Replace("\"cooldown\": 1.2", "\"cooldown\": 0.1").Replace("\"cooldown\": 0.8", "\"cooldown\": 0.1");
            return TowerContent.Parse(json);
        }

        private static void TickFor(TowerRun run, float seconds)
        {
            int steps = (int)Math.Round(seconds / Dt);
            for (int i = 0; i < steps && !run.IsOver; i++) run.Tick(Dt);
        }

        [Test]
        public void EnemySpawnsAndFollowsWaypointsThenLeaksToBase()
        {
            var run = new TowerRun(7, LoadContent());
            Assert.AreEqual(1, run.CurrentWave);
            Assert.AreEqual(10, run.BaseHp);
            TickFor(run, 1.3f);
            Assert.GreaterOrEqual(run.Enemies.Count, 1, "第一波延迟后应刷出敌人");
            TowerEnemyState enemy = run.Enemies[0];
            float startX = enemy.X;
            TickFor(run, 0.5f);
            Assert.Greater(enemy.X, startX, "敌人应沿路径向前走");
            Assert.AreEqual(1.5f, enemy.Y, 0.15f, "第一段路径 y 应保持在 1.5 附近");
            TickFor(run, 60f);
            Assert.Greater(run.Leaked, 0, "不建塔时敌人应走到终点漏怪");
            Assert.Less(run.BaseHp, 10);
        }

        [Test]
        public void TowerFindsTargetAndRespectsCooldownAndDealsDamage()
        {
            var run = new TowerRun(11, LoadContent());
            Assert.IsTrue(run.TryBuildTower(2, 2, "arrow"));
            TowerState tower = run.TowerAt(2, 2);
            Assert.IsNotNull(tower);
            int guard = 0;
            while (tower.Shots == 0 && guard < 600 && !run.IsOver) { run.Tick(Dt); guard++; }
            Assert.GreaterOrEqual(tower.Shots, 1, "塔应在敌人进入射程后开火");
            Assert.Greater(tower.DamageDealt, 0);
            TowerEnemyState target = null;
            for (int i = 0; i < run.Enemies.Count; i++)
            {
                if (run.Enemies[i].Hp < run.Enemies[i].MaxHp - 0.01f) target = run.Enemies[i];
            }
            Assert.IsNotNull(target, "应有敌人被打掉血");
            int shots = tower.Shots;
            float hp = target.Hp;
            for (int i = 0; i < 10; i++) run.Tick(Dt);
            if (target.Hp > 0f) Assert.AreEqual(hp, target.Hp, 0.001f, "冷却未到前不应再次开火");
            Assert.AreEqual(shots, tower.Shots, "冷却未到前射击次数不应增加");
            TickFor(run, 0.7f);
            Assert.Greater(tower.Shots, shots, "冷却结束后应再次开火");
        }

        [Test]
        public void KillRewardsGoldAndTowerKillCountIncreases()
        {
            var run = new TowerRun(13, LoadContent());
            Assert.IsTrue(run.TryBuildTower(2, 2, "arrow"));
            TowerState tower = run.TowerAt(2, 2);
            int guard = 0;
            while (run.Kills == 0 && guard < 1800 && !run.IsOver) { run.Tick(Dt); guard++; }
            Assert.GreaterOrEqual(run.Kills, 1, "塔应能击杀第一波敌人");
            Assert.GreaterOrEqual(tower.Kills, 1);
            Assert.Greater(run.Gold, 120 - 50, "击杀应返还金币奖励");
        }

        [Test]
        public void BuildingSpendsGoldAndRejectsPathOccupiedAndInsufficientGold()
        {
            var run = new TowerRun(17, LoadContent());
            Assert.IsTrue(run.TryBuildTower(2, 2, "arrow"));
            Assert.AreEqual(70, run.Gold);
            Assert.IsFalse(run.TryBuildTower(2, 2, "arrow"), "同一格不能重复建塔");
            Assert.IsTrue(run.LastError.Contains("已经有塔"));
            Assert.IsFalse(run.TryBuildTower(1, 1, "arrow"), "路径上不能建塔");
            Assert.IsTrue(run.LastError.Contains("路径"));
            Assert.IsTrue(run.TryBuildTower(4, 3, "frost"));
            Assert.AreEqual(10, run.Gold);
            Assert.IsFalse(run.TryBuildTower(5, 3, "cannon"), "金币不足应拒绝建塔");
            Assert.IsTrue(run.LastError.Contains("金币不够"));
            Assert.IsFalse(run.TryBuildTower(5, 3, "nope"));
            Assert.IsTrue(run.LastError.Contains("没有这种塔"));
        }

        [Test]
        public void WavesAdvanceAfterPreviousWaveCleared()
        {
            var run = new TowerRun(19, LoadEasyContent());
            Assert.IsTrue(run.TryBuildTower(2, 2, "arrow"));
            int guard = 0;
            while (run.CurrentWave < 2 && guard < 3600 && !run.IsOver) { run.Tick(Dt); guard++; }
            Assert.AreEqual(2, run.CurrentWave, "第一波清完后应进入第 2 波");
        }

        [Test]
        public void NoTowersEventuallyDefeatsWhenBaseHpReachesZero()
        {
            var run = new TowerRun(23, LoadContent());
            TickFor(run, 240f);
            Assert.IsTrue(run.Defeat, "不建塔时基地最终应被攻破");
            Assert.AreEqual(0, run.BaseHp);
            Assert.IsFalse(run.Victory);
        }

        [Test]
        public void StrongTowersClearAllWavesAndVictory()
        {
            var run = new TowerRun(29, LoadEasyContent());
            Assert.IsTrue(run.TryBuildTower(2, 2, "arrow"));
            TickFor(run, 180f);
            Assert.IsTrue(run.Victory, "清完所有波次应胜利");
            Assert.IsFalse(run.Defeat);
            Assert.GreaterOrEqual(run.Kills, 30);
        }

        [Test]
        public void FrostTowerAppliesSlowToEnemy()
        {
            var content = TowerContent.Parse(ReadTemplate().Replace("\"slowFactor\": 0.55", "\"slowFactor\": 0.5"));
            var run = new TowerRun(31, content);
            Assert.IsTrue(run.TryBuildTower(2, 2, "frost"));
            int guard = 0;
            bool slowed = false;
            while (guard < 900 && !run.IsOver)
            {
                run.Tick(Dt);
                for (int i = 0; i < run.Enemies.Count; i++)
                {
                    if (run.Enemies[i].SlowTimer > 0f && run.Enemies[i].SlowFactor < 1f) slowed = true;
                }
                if (slowed) break;
                guard++;
            }
            Assert.IsTrue(slowed, "冰塔命中后敌人应带减速状态");
        }

        [Test]
        public void SameSeedAndBuildOrderProducesIdenticalState()
        {
            var a = new TowerRun(77, LoadContent());
            var b = new TowerRun(77, LoadContent());
            a.TryBuildTower(2, 2, "arrow"); b.TryBuildTower(2, 2, "arrow");
            a.TryBuildTower(4, 3, "frost"); b.TryBuildTower(4, 3, "frost");
            for (int i = 0; i < 900; i++) { a.Tick(Dt); b.Tick(Dt); }
            Assert.AreEqual(a.Time, b.Time, 0.0001f);
            Assert.AreEqual(a.Gold, b.Gold, 0.0001f);
            Assert.AreEqual(a.Kills, b.Kills);
            Assert.AreEqual(a.BaseHp, b.BaseHp);
            Assert.AreEqual(a.Enemies.Count, b.Enemies.Count);
        }

        [Test]
        public void VictoryAndDefeatAreTerminal()
        {
            var run = new TowerRun(37, LoadEasyContent());
            run.TryBuildTower(2, 2, "arrow");
            TickFor(run, 180f);
            Assert.IsTrue(run.IsOver);
            float time = run.Time;
            int kills = run.Kills;
            run.Tick(1f);
            Assert.AreEqual(time, run.Time, 0.0001f, "终局后 tick 不应继续推进");
            Assert.AreEqual(kills, run.Kills);
            Assert.IsFalse(run.TryBuildTower(3, 2, "arrow"));
        }
    }
}