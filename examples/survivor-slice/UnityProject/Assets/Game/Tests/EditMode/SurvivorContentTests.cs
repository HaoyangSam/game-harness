using System;
using System.Globalization;
using GameHarness.Survivor;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.SurvivorTests
{
    public sealed class SurvivorContentTests
    {
        [Test]
        public void ResourcesSurvivorContent_LoadsAndParsesTemplateJson()
        {
            TextAsset asset = Resources.Load<TextAsset>("survivor-content");
            Assert.IsNotNull(asset, "Resources/survivor-content.json 应该随模板一起存在");

            SurvivorContent content = SurvivorContent.Parse(asset.text);

            Assert.AreEqual(1, content.SchemaVersion);
            Assert.AreEqual("survivor-default", content.Id);
            Assert.AreEqual("割草幸存者默认内容", content.Title);
            Assert.AreEqual(26f, content.ArenaWidth, 0.0001f);
            Assert.AreEqual(16f, content.ArenaHeight, 0.0001f);
            Assert.AreEqual(100f, content.PlayerMaxHp, 0.0001f);
            Assert.AreEqual(5.4f, content.PlayerMoveSpeed, 0.0001f);
            Assert.AreEqual(1.7f, content.PlayerPickupRadius, 0.0001f);
            Assert.AreEqual(0.42f, content.PlayerRadius, 0.0001f);
            Assert.AreEqual(300f, content.DurationSeconds, 0.0001f);
            Assert.AreEqual(140, content.MaxEnemies);
            Assert.AreEqual("bolt", content.StartWeaponId);
            Assert.AreEqual("bolt", content.StartWeapon().Id);

            Assert.AreEqual(4, content.Weapons.Count);
            Assert.AreEqual(4, content.Enemies.Count);
            Assert.AreEqual(9, content.Waves.Count);
            Assert.AreEqual(10, content.Upgrades.Count);

            Assert.AreEqual(12f, content.FindWeapon("bolt").Damage, 0.0001f);
            Assert.AreEqual(3, content.FindWeapon("spread").Count);
            Assert.AreEqual(24f, content.FindWeapon("spread").SpreadDegrees, 0.0001f);
            Assert.AreEqual(3, content.FindWeapon("lance").Pierce);
            Assert.AreEqual(1.9f, content.FindWeapon("boom").AoeRadius, 0.0001f);
            Assert.AreEqual(64f, content.FindEnemy("brute").Hp, 0.0001f);
            Assert.AreEqual(0.95f, content.FindEnemy("king").Radius, 0.0001f);
            Assert.AreEqual("#ef4444", content.FindEnemy("king").ColorHex);
            Assert.AreEqual("damage_pct", content.FindUpgrade("sharp").Kind);
            Assert.AreEqual(0.2f, content.FindUpgrade("sharp").Value, 0.0001f);
            Assert.AreEqual("spread", content.FindUpgrade("new-spread").WeaponId);
            Assert.AreEqual("weapon_count", content.FindUpgrade("multi-bolt").Kind);
            Assert.AreEqual("bolt", content.FindUpgrade("multi-bolt").WeaponId);

            // 波次都引用已存在的敌人，并且开局第一秒就有敌人。
            bool hasOpening = false;
            for (int i = 0; i < content.Waves.Count; i++)
            {
                Assert.IsNotNull(content.FindEnemy(content.Waves[i].EnemyId), "波次引用了不存在的敌人 " + content.Waves[i].EnemyId);
                if (content.Waves[i].StartSecond <= 0f) hasOpening = true;
            }
            Assert.IsTrue(hasOpening, "至少要有一波从第 0 秒开始");
        }

        [Test]
        public void Parse_RejectsBrokenReferencesRangesAndUnknownFields()
        {
            AssertParseFails(Json(run: RunJson(startWeapon: "nope")), "startWeaponId");
            AssertParseFails(Json(extraRootField: true), "未知字段");
            AssertParseFails(Json(waves: "[" + Wave(0, 30, 1, "ghost", 1, 1) + "]"), "enemyId");
            AssertParseFails(Json(waves: "[" + Wave(5, 30, 1, "slime", 1, 1) + "]"), "startSecond = 0");
            AssertParseFails(Json(waves: "[" + Wave(10, 5, 1, "slime", 1, 1) + "]"), "endSecond");
            AssertParseFails(Json(upgrades: "[" + Upgrade("a", "damage_pct", 0.2f) + "," + Upgrade("b", "max_hp", 25f) + "," + Upgrade("c", "teleport", 1f) + "]"), "kind");
            AssertParseFails(Json(upgrades: "[" + Upgrade("a", "damage_pct", 0.2f) + "," + Upgrade("b", "max_hp", 25f) + "]"), "upgrades");
            AssertParseFails(Json(upgrades: "[" + Upgrade("a", "damage_pct", 0.2f) + "," + Upgrade("b", "max_hp", 25f) + "," + Upgrade("c", "weapon", 0f, "ghost") + "]"), "weaponId");
            AssertParseFails(Json(upgrades: "[" + Upgrade("a", "damage_pct", 0.2f) + "," + Upgrade("a", "damage_pct", 0.3f) + "," + Upgrade("c", "max_hp", 25f) + "]"), "重复");
            AssertParseFails(Json(weapons: "[" + Weapon("bolt", 10, 0.5f, 5, 10) + "," + Weapon("bolt", 12, 0.5f, 5, 10) + "]"), "重复");
            AssertParseFails(Json(enemies: "[" + Enemy("slime", 10, 2, 5, 0.4f, 3) + "," + Enemy("slime", 12, 2, 5, 0.4f, 3) + "]"), "重复");
            AssertParseFails(Json(enemies: "[" + Enemy("slime", -1, 2, 5, 0.4f, 3) + "]"), "hp");
            AssertParseFails(Json(weapons: "[" + Weapon("bolt", 10, 0.5f, 5, 10).Replace("\"#ffd166\"", "\"red\"") + "]"), "color");
            AssertParseFails(Json(arena: "{\"width\":2,\"height\":20}"), "width");
            AssertParseFails(Json(player: "{\"maxHp\":0,\"moveSpeed\":5,\"pickupRadius\":2,\"radius\":0.4}"), "maxHp");
            AssertParseFails(Json(upgrades: "[" + Upgrade("a", "damage_pct", 0.2f) + "," + Upgrade("b", "max_hp", 25f) + "," + Upgrade("c", "weapon_count", 1.5f, "bolt") + "]"), "weapon_count");
        }

        [Test]
        public void Parse_RejectsMalformedJsonText()
        {
            AssertParseFails("", "JSON");
            AssertParseFails("{", "JSON");
            AssertParseFails("{\"schemaVersion\":1,\"schemaVersion\":1}", "重复");
            AssertParseFails(Json() + " trailing", "多余");
            AssertParseFails(Json().Replace("\"schemaVersion\":1", "\"schemaVersion\":\"1\""), "schemaVersion");
            AssertParseFails(Json().Replace("\"schemaVersion\":1", "\"schemaVersion\":2"), "schemaVersion");
        }

        [Test]
        public void MinimalContent_ParsesWithExpectedDefaults()
        {
            SurvivorContent content = SurvivorContent.Parse(Json());
            Assert.AreEqual("survivor-test", content.Id);
            Assert.AreEqual(20f, content.ArenaWidth, 0.0001f);
            Assert.AreEqual(30f, content.DurationSeconds, 0.0001f);
            Assert.AreEqual(1, content.Weapons.Count);
            Assert.AreEqual(1, content.Enemies.Count);
            Assert.AreEqual(1, content.Waves.Count);
            Assert.AreEqual(3, content.Upgrades.Count);
            Assert.AreEqual(0, content.FindWeapon("bolt").Pierce);
            Assert.AreEqual(1, content.FindWeapon("bolt").Count);
            Assert.AreEqual(UpgradeKindsCount, SurvivorContent.UpgradeKinds.Length);
        }

        private const int UpgradeKindsCount = 8;

        // ---------- 测试夹具 ----------

        private static string F(float value)
        {
            return value.ToString("0.####", CultureInfo.InvariantCulture);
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

        private static string RunJson(string startWeapon = "bolt", int duration = 30, int maxEnemies = 50)
        {
            return "{\"durationSeconds\":" + duration + ",\"startWeaponId\":\"" + startWeapon + "\",\"maxEnemies\":" + maxEnemies + "}";
        }

        private static string DefaultUpgrades()
        {
            return "[" + Upgrade("sharp", "damage_pct", 0.2f) + "," + Upgrade("vitality", "max_hp", 25f) + "," + Upgrade("swift", "speed_pct", 0.1f) + "]";
        }

        private static string Json(
            string arena = null,
            string player = null,
            string run = null,
            string weapons = null,
            string enemies = null,
            string waves = null,
            string upgrades = null,
            bool extraRootField = false)
        {
            string a = arena ?? "{\"width\":20,\"height\":20}";
            string p = player ?? "{\"maxHp\":100,\"moveSpeed\":5,\"pickupRadius\":2,\"radius\":0.4}";
            string r = run ?? RunJson();
            string w = weapons ?? "[" + Weapon("bolt", 10, 0.5f, 5, 10) + "]";
            string e = enemies ?? "[" + Enemy("slime", 10, 2, 5, 0.4f, 3) + "]";
            string wv = waves ?? "[" + Wave(0, 30, 1, "slime", 1, 1) + "]";
            string u = upgrades ?? DefaultUpgrades();
            return "{\"schemaVersion\":1,\"id\":\"survivor-test\",\"title\":\"测试内容\"" + (extraRootField ? ",\"bogus\":1" : "")
                + ",\"arena\":" + a + ",\"player\":" + p + ",\"run\":" + r + ",\"weapons\":" + w + ",\"enemies\":" + e + ",\"waves\":" + wv + ",\"upgrades\":" + u + "}";
        }

        private static void AssertParseFails(string json, string expectedFragment)
        {
            try
            {
                SurvivorContent.Parse(json);
                Assert.Fail("应当抛出 FormatException（期望包含：" + expectedFragment + "）");
            }
            catch (FormatException ex)
            {
                Assert.IsTrue(ex.Message.Contains(expectedFragment), "错误信息应包含 \"" + expectedFragment + "\"，实际是：" + ex.Message);
            }
        }
    }
}