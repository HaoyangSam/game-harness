using System;
using System.Collections.Generic;
using System.Globalization;
using GameHarness.Survivor;
using NUnit.Framework;

namespace GameHarness.SurvivorTests
{
    public sealed class SurvivorRunTests
    {
        private const float Dt = 1f / 60f;

        [Test]
        public void Tick_SpawnsWaveAtEdgeAndEnemiesChasePlayer()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                weapons: "[" + Weapon("bolt", 1, 10, 0.5f, 10) + "]",
                enemies: "[" + Enemy("slime", 500, 2, 0, 0.4f, 1) + "]",
                waves: "[" + Wave(0, 30, 0.5f, "slime", 1, 1) + "]"));
            var run = new SurvivorRun(7, content);

            run.Tick(0.02f, 0f, 0f);
            Assert.AreEqual(1, run.SpawnedTotal, "波次窗口一打开就应该立刻生成第一批");
            Assert.AreEqual(1, run.Enemies.Count);
            SurvivorEnemyState enemy = run.Enemies[0];
            float startDist = Dist(enemy.X, enemy.Y, run.Player.X, run.Player.Y);
            Assert.Greater(startDist, 8f, "敌人应该从场地边缘出生");

            for (int i = 0; i < 90; i++) run.Tick(Dt, 0f, 0f);
            float afterDist = Dist(enemy.X, enemy.Y, run.Player.X, run.Player.Y);
            Assert.Less(afterDist, startDist - 1.5f, "敌人应该朝玩家移动");
            Assert.AreEqual(100f, run.Hp, 0.001f, "伤害为 0 的敌人不该扣血");
        }

        [Test]
        public void KillDropsXp_LevelUpPausesAndOffersThreeDistinctChoices()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                player: "{\"maxHp\":100,\"moveSpeed\":5,\"pickupRadius\":12,\"radius\":0.4}",
                weapons: "[" + Weapon("bolt", 10, 0.05f, 30, 20) + "]",
                enemies: "[" + Enemy("slime", 5, 0.1f, 0, 0.4f, 10) + "]",
                waves: "[" + Wave(0, 30, 0.5f, "slime", 1, 1) + "]"));

            var run = new SurvivorRun(3, content);
            bool leveled = false;
            for (int i = 0; i < 600 && !leveled; i++)
            {
                run.Tick(Dt, 0f, 0f);
                leveled = run.AwaitingUpgrade;
            }

            Assert.IsTrue(leveled, "击杀掉经验球、经验球自动拾取后应该进入升级三选一");
            Assert.GreaterOrEqual(run.Kills, 1);
            Assert.AreEqual(2, run.Level);
            Assert.AreEqual(3, run.Offered.Count);
            var ids = new HashSet<string>();
            for (int i = 0; i < run.Offered.Count; i++) ids.Add(run.Offered[i].Id);
            Assert.AreEqual(3, ids.Count, "三选一的三个选项必须互不相同");

            float pausedTime = run.Time;
            run.Tick(1f, 0f, 0f);
            Assert.AreEqual(pausedTime, run.Time, 0.0001f, "等待选择升级期间时间应该暂停");

            SurvivorUpgradeDef first = run.Offered[0];
            float damageBefore = run.DamageMultiplier;
            float maxHpBefore = run.MaxHp;
            float speedBefore = run.MoveSpeed;

            SurvivorUpgradeDef chosen = run.ChooseUpgrade(0);
            Assert.AreEqual(first.Id, chosen.Id);
            Assert.IsFalse(run.AwaitingUpgrade);
            Assert.AreEqual(0, run.Offered.Count);

            if (chosen.Kind == "damage_pct") Assert.AreEqual(damageBefore + 0.2f, run.DamageMultiplier, 0.0001f);
            else if (chosen.Kind == "max_hp") Assert.AreEqual(maxHpBefore + 25f, run.MaxHp, 0.0001f);
            else if (chosen.Kind == "speed_pct") Assert.AreEqual(speedBefore * 1.1f, run.MoveSpeed, 0.0001f);
            else Assert.Fail("测试内容里只应该有伤害 / 生命 / 速度三类升级，实际：" + chosen.Kind);

            // 选择完成后时间恢复流动。
            run.Tick(Dt, 0f, 0f);
            Assert.Greater(run.Time, pausedTime);
        }

        [Test]
        public void ContactDamage_DefeatsPlayerWhenHpRunsOut()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                arena: "{\"width\":10,\"height\":10}",
                player: "{\"maxHp\":20,\"moveSpeed\":5,\"pickupRadius\":1,\"radius\":0.4}",
                weapons: "[" + Weapon("bolt", 1, 10, 0.5f, 10) + "]",
                enemies: "[" + Enemy("slime", 9999, 12, 15, 0.5f, 1) + "]",
                waves: "[" + Wave(0, 30, 30, "slime", 1, 1) + "]"));

            var run = new SurvivorRun(11, content);
            for (int i = 0; i < 600 && !run.IsOver; i++) run.Tick(Dt, 0f, 0f);

            Assert.IsTrue(run.Defeat, "血量被敌人撞空后应该判负");
            Assert.IsFalse(run.Victory);
            Assert.AreEqual(0f, run.Hp, 0.0001f);

            float endTime = run.Time;
            run.Tick(0.5f, 0f, 0f);
            Assert.AreEqual(endTime, run.Time, 0.0001f, "对局结束后不应再推进时间");
        }

        [Test]
        public void Victory_WhenDurationIsReached()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                weapons: "[" + Weapon("bolt", 1, 10, 0.5f, 10) + "]",
                enemies: "[" + Enemy("slime", 9999, 0.1f, 0, 0.4f, 1) + "]",
                waves: "[" + Wave(0, 30, 30, "slime", 1, 1) + "]"));

            var run = new SurvivorRun(5, content);
            for (int i = 0; i < 30 * 60 + 30 && !run.IsOver; i++) run.Tick(Dt, 0f, 0f);

            Assert.IsTrue(run.Victory, "撑到时长结束应该判胜");
            Assert.IsFalse(run.Defeat);
            Assert.AreEqual(30f, run.Time, 0.001f);
            run.Tick(0.5f, 0f, 0f);
            Assert.AreEqual(30f, run.Time, 0.001f);
        }

        [Test]
        public void PlayerMovesWithInput_AndIsClampedToArena()
        {
            SurvivorContent content = SurvivorContent.Parse(Json());
            var run = new SurvivorRun(1, content);
            float startX = run.Player.X;
            run.Tick(Dt, 1f, 0f);
            Assert.Greater(run.Player.X, startX);

            for (int i = 0; i < 600; i++) run.Tick(Dt, 1f, 1f);
            Assert.LessOrEqual(run.Player.X, content.ArenaWidth - content.PlayerRadius + 0.0001f);
            Assert.LessOrEqual(run.Player.Y, content.ArenaHeight - content.PlayerRadius + 0.0001f);
            Assert.GreaterOrEqual(run.Player.X, content.PlayerRadius - 0.0001f);
        }

        [Test]
        public void UpgradePool_FiltersOwnedWeaponsAndMissingWeapons()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                player: "{\"maxHp\":100,\"moveSpeed\":5,\"pickupRadius\":12,\"radius\":0.4}",
                weapons: "[" + Weapon("bolt", 10, 0.05f, 30, 20) + "," + Weapon("spread", 1, 5, 30, 10, 0, 2, 30f) + "]",
                enemies: "[" + Enemy("slime", 5, 0.1f, 0, 0.4f, 10) + "]",
                waves: "[" + Wave(0, 30, 0.5f, "slime", 1, 1) + "]",
                upgrades: "[" + Upgrade("new-spread", "weapon", 0f, "spread") + "," + Upgrade("multi-bolt", "weapon_count", 1f, "bolt") + ","
                    + Upgrade("multi-spread", "weapon_count", 1f, "spread") + "," + Upgrade("sharp", "damage_pct", 0.2f) + "]"));

            var run = new SurvivorRun(21, content);
            Assert.IsTrue(run.IsUpgradeApplicable(content.FindUpgrade("new-spread")), "还没拥有的武器应该出现");
            Assert.IsTrue(run.IsUpgradeApplicable(content.FindUpgrade("multi-bolt")), "已拥有的武器应该出现“多一发”");
            Assert.IsFalse(run.IsUpgradeApplicable(content.FindUpgrade("multi-spread")), "没拥有的武器不该出现“多一发”");
            Assert.IsFalse(run.IsUpgradeApplicable(content.FindUpgrade("breathe")), "满血时不该出现回血选项（这里没有该选项时为 null）");

            bool leveled = false;
            for (int i = 0; i < 600 && !leveled; i++)
            {
                run.Tick(Dt, 0f, 0f);
                leveled = run.AwaitingUpgrade;
            }
            Assert.IsTrue(leveled);
            Assert.AreEqual(3, run.Offered.Count);
            int unlockIndex = -1;
            for (int i = 0; i < run.Offered.Count; i++)
            {
                Assert.AreNotEqual("multi-spread", run.Offered[i].Id, "没拥有的武器不该出现在选项里");
                if (run.Offered[i].Kind == "weapon") unlockIndex = i;
            }
            Assert.GreaterOrEqual(unlockIndex, 0, "第一次升级的候选池里应该有新武器可选");

            run.ChooseUpgrade(unlockIndex);
            Assert.AreEqual(2, run.Weapons.Count, "选了新武器后应该多一把武器");
            Assert.IsTrue(run.HasWeapon("spread"));
            Assert.IsFalse(run.IsUpgradeApplicable(content.FindUpgrade("new-spread")), "已拥有的武器不该再作为新武器出现");
            Assert.IsTrue(run.IsUpgradeApplicable(content.FindUpgrade("multi-spread")), "拥有后“多一发”应该可以出现");

            leveled = false;
            for (int i = 0; i < 1200 && !leveled; i++)
            {
                run.Tick(Dt, 0f, 0f);
                leveled = run.AwaitingUpgrade;
            }
            Assert.IsTrue(leveled, "应该能再次升级");
            int countIndex = -1;
            for (int i = 0; i < run.Offered.Count; i++)
            {
                Assert.AreNotEqual("new-spread", run.Offered[i].Id);
                if (run.Offered[i].Kind == "weapon_count") countIndex = i;
            }
            Assert.GreaterOrEqual(countIndex, 0);
            SurvivorUpgradeDef countUpgrade = run.Offered[countIndex];
            int before = 0;
            for (int i = 0; i < run.Weapons.Count; i++) if (run.Weapons[i].Def.Id == countUpgrade.WeaponId) before = run.Weapons[i].ExtraCount;
            run.ChooseUpgrade(countIndex);
            bool applied = false;
            for (int i = 0; i < run.Weapons.Count; i++)
            {
                if (run.Weapons[i].Def.Id == countUpgrade.WeaponId && run.Weapons[i].ExtraCount == before + 1) applied = true;
            }
            Assert.IsTrue(applied, "选了 weapon_count 后对应武器应该多一发");
        }

        [Test]
        public void UpgradePool_HidesHealAtFullHp()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                weapons: "[" + Weapon("bolt", 1, 10, 0.5f, 10) + "]",
                enemies: "[" + Enemy("slime", 9999, 0.1f, 0, 0.4f, 1) + "]",
                waves: "[" + Wave(0, 30, 30, "slime", 1, 1) + "]",
                upgrades: "[" + Upgrade("breathe", "heal", 40f) + "," + Upgrade("sharp", "damage_pct", 0.2f) + "," + Upgrade("swift", "speed_pct", 0.1f) + "]"));

            var run = new SurvivorRun(3, content);
            Assert.IsFalse(run.IsUpgradeApplicable(content.FindUpgrade("breathe")), "满血时不该出现回血选项");
            Assert.IsTrue(run.IsUpgradeApplicable(content.FindUpgrade("sharp")));
        }

        [Test]
        public void MaxEnemiesCap_StopsSpawningBeyondLimit()
        {
            SurvivorContent content = SurvivorContent.Parse(Json(
                weapons: "[" + Weapon("bolt", 1, 10, 0.5f, 10) + "]",
                enemies: "[" + Enemy("slime", 9999, 0.1f, 0, 0.4f, 1) + "]",
                waves: "[" + Wave(0, 30, 0.05f, "slime", 5, 1) + "]",
                run: "{\"durationSeconds\":30,\"startWeaponId\":\"bolt\",\"maxEnemies\":10}"));

            var run = new SurvivorRun(9, content);
            for (int i = 0; i < 180; i++) run.Tick(Dt, 0f, 0f);
            Assert.AreEqual(10, run.Enemies.Count);
            Assert.AreEqual(10, run.SpawnedTotal, "场上敌人达到上限后不应继续生成");
        }

        [Test]
        public void AoeProjectile_DamagesAllClusteredEnemies()
        {
            // 敌人速度快并围攻玩家（伤害 0 不扣血）；子弹飞得慢、一发爆炸半径 6，命中时三只都在爆炸范围内。
            SurvivorContent content = SurvivorContent.Parse(Json(
                arena: "{\"width\":10,\"height\":10}",
                player: "{\"maxHp\":100,\"moveSpeed\":5,\"pickupRadius\":1,\"radius\":0.4}",
                run: "{\"durationSeconds\":30,\"startWeaponId\":\"boom\",\"maxEnemies\":50}",
                weapons: "[" + Weapon("boom", 100, 10, 10, 2, 0, 1, 0f, 6f) + "]",
                enemies: "[" + Enemy("slime", 10, 12, 0, 0.5f, 1) + "]",
                waves: "[" + Wave(0, 30, 30, "slime", 3, 1) + "]"));

            var run = new SurvivorRun(17, content);
            for (int i = 0; i < 240 && run.Kills < 3 && !run.IsOver; i++) run.Tick(Dt, 0f, 0f);

            Assert.AreEqual(3, run.SpawnedTotal);
            Assert.AreEqual(3, run.Kills, "爆裂火球应该一次清掉围在身边的 3 只敌人");
            Assert.AreEqual(0, run.Enemies.Count);
            Assert.AreEqual(3, run.Pickups.Count + run.Xp, "击杀应该留下经验（经验球或已拾取的经验）");
        }

        // ---------- 测试辅助 ----------

        private static string F(float value)
        {
            return value.ToString("0.####", CultureInfo.InvariantCulture);
        }

        private static float Dist(float x1, float y1, float x2, float y2)
        {
            float dx = x1 - x2;
            float dy = y1 - y2;
            return (float)Math.Sqrt(dx * dx + dy * dy);
        }

        private static string Weapon(string id, float damage, float cooldown, float range, float speed, int pierce = 0, int count = 1, float spread = 0f, float aoe = 0f)
        {
            return "{\"id\":\"" + id + "\",\"name\":\"" + id + "\",\"damage\":" + F(damage) + ",\"cooldown\":" + F(cooldown) + ",\"range\":" + F(range)
                + ",\"projectileSpeed\":" + F(speed) + ",\"pierce\":" + pierce + ",\"count\":" + count + ",\"spreadDegrees\":" + F(spread)
                + ",\"aoeRadius\":" + F(aoe) + ",\"projectileRadius\":0.2,\"color\":\"#ffd166\"}";
        }

        private static string Enemy(string id, float hp, float speed, float damage, float radius, int xp)
        {
            return "{\"id\":\"" + id + "\",\"name\":\"" + id + "\",\"hp\":" + F(hp) + ",\"speed\":" + F(speed) + ",\"damage\":" + F(damage)
                + ",\"radius\":" + F(radius) + ",\"xp\":" + xp + ",\"color\":\"#4ade80\"}";
        }

        private static string Wave(float start, float end, float interval, string enemyId, int count, float hpScale)
        {
            return "{\"startSecond\":" + F(start) + ",\"endSecond\":" + F(end) + ",\"spawnInterval\":" + F(interval) + ",\"enemyId\":\"" + enemyId
                + "\",\"count\":" + count + ",\"hpScale\":" + F(hpScale) + "}";
        }

        private static string Upgrade(string id, string kind, float value, string weaponId = "")
        {
            return "{\"id\":\"" + id + "\",\"name\":\"" + id + "\",\"description\":\"desc " + id + "\",\"kind\":\"" + kind + "\",\"value\":" + F(value) + ",\"weaponId\":\"" + weaponId + "\"}";
        }

        private static string Json(
            string arena = null,
            string player = null,
            string run = null,
            string weapons = null,
            string enemies = null,
            string waves = null,
            string upgrades = null)
        {
            string a = arena ?? "{\"width\":20,\"height\":20}";
            string p = player ?? "{\"maxHp\":100,\"moveSpeed\":5,\"pickupRadius\":2,\"radius\":0.4}";
            string r = run ?? "{\"durationSeconds\":30,\"startWeaponId\":\"bolt\",\"maxEnemies\":50}";
            string w = weapons ?? "[" + Weapon("bolt", 10, 0.5f, 5, 10) + "]";
            string e = enemies ?? "[" + Enemy("slime", 10, 2, 5, 0.4f, 3) + "]";
            string wv = waves ?? "[" + Wave(0, 30, 1, "slime", 1, 1) + "]";
            string u = upgrades ?? "[" + Upgrade("sharp", "damage_pct", 0.2f) + "," + Upgrade("vitality", "max_hp", 25f) + "," + Upgrade("swift", "speed_pct", 0.1f) + "]";
            return "{\"schemaVersion\":1,\"id\":\"survivor-test\",\"title\":\"测试内容\",\"arena\":" + a + ",\"player\":" + p + ",\"run\":" + r
                + ",\"weapons\":" + w + ",\"enemies\":" + e + ",\"waves\":" + wv + ",\"upgrades\":" + u + "}";
        }
    }
}