using System;
using System.Collections.Generic;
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

            // 模板内容是给玩家/AI 改的数据（意图动词 tune_wave / add_enemy / add_upgrade 会直接改它），
            // 所以这里只校验「结构不变量」和范围，不写死默认数值——否则任何合法的数值调整都会让测试变红。
            Assert.AreEqual(1, content.SchemaVersion);
            Assert.IsNotEmpty(content.Id, "id 不能为空");
            Assert.IsNotEmpty(content.Title, "title 不能为空");
            Assert.GreaterOrEqual(content.ArenaWidth, 8f);
            Assert.LessOrEqual(content.ArenaWidth, 60f);
            Assert.GreaterOrEqual(content.ArenaHeight, 8f);
            Assert.LessOrEqual(content.ArenaHeight, 60f);
            Assert.GreaterOrEqual(content.PlayerMaxHp, 10f);
            Assert.GreaterOrEqual(content.DurationSeconds, 30f);
            Assert.LessOrEqual(content.DurationSeconds, 1800f);
            Assert.GreaterOrEqual(content.MaxEnemies, 10);
            Assert.LessOrEqual(content.MaxEnemies, 400);

            Assert.GreaterOrEqual(content.Weapons.Count, 1);
            Assert.LessOrEqual(content.Weapons.Count, 8);
            Assert.GreaterOrEqual(content.Enemies.Count, 1);
            Assert.LessOrEqual(content.Enemies.Count, 12);
            Assert.GreaterOrEqual(content.Waves.Count, 1);
            Assert.LessOrEqual(content.Waves.Count, 32);
            Assert.GreaterOrEqual(content.Upgrades.Count, 3, "升级三选一至少要有 3 个升级");
            Assert.LessOrEqual(content.Upgrades.Count, 32);

            // 引用完整性：开局武器、武器/敌人 id 唯一、升级引用的武器存在。
            Assert.IsNotNull(content.StartWeapon(), "run.startWeaponId 必须指向已有武器");
            Assert.AreEqual(content.StartWeaponId, content.StartWeapon().Id);
            var weaponIds = new HashSet<string>();
            for (int i = 0; i < content.Weapons.Count; i++)
            {
                Assert.IsTrue(weaponIds.Add(content.Weapons[i].Id), "武器 id 重复：" + content.Weapons[i].Id);
            }
            var enemyIds = new HashSet<string>();
            for (int i = 0; i < content.Enemies.Count; i++)
            {
                Assert.IsTrue(enemyIds.Add(content.Enemies[i].Id), "敌人 id 重复：" + content.Enemies[i].Id);
            }
            var upgradeIds = new HashSet<string>();
            for (int i = 0; i < content.Upgrades.Count; i++)
            {
                SurvivorUpgradeDef upgrade = content.Upgrades[i];
                Assert.IsTrue(upgradeIds.Add(upgrade.Id), "升级 id 重复：" + upgrade.Id);
                if (!string.IsNullOrEmpty(upgrade.WeaponId))
                {
                    Assert.IsNotNull(content.FindWeapon(upgrade.WeaponId), "升级 " + upgrade.Id + " 引用了不存在的武器 " + upgrade.WeaponId);
                }
            }

            // 波次都引用已存在的敌人，并且开局第一秒就有敌人。
            bool hasOpening = false;
            for (int i = 0; i < content.Waves.Count; i++)
            {
                Assert.IsNotNull(content.FindEnemy(content.Waves[i].EnemyId), "波次引用了不存在的敌人 " + content.Waves[i].EnemyId);
                Assert.Greater(content.Waves[i].EndSecond, content.Waves[i].StartSecond, "波次结束时间必须晚于开始时间");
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
            AssertParseFails(Json(ui: "{\"title\":\"  \"}"), "title");
            AssertParseFails(Json(ui: "{\"bogus\":1}"), "未知字段");
            AssertParseFails(Json(ui: "{\"tips\":[\"a\",\"\",\"c\"]}"), "tips");
            AssertParseFails(Json(fx: "{\"hitFlash\":2}"), "hitFlash");
            AssertParseFails(Json(fx: "{\"sound\":\"yes\"}"), "sound");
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
            // 没写可选的 ui / fx 字段时用默认文案，反馈全关。
            Assert.AreEqual("你倒下了", content.Ui.LoseTitle);
            Assert.AreEqual(0, content.Ui.Tips.Count);
            Assert.AreEqual("再来一局", content.Ui.RestartLabel);
            Assert.AreEqual(0f, content.Fx.HitFlash, 0.0001f);
            Assert.IsFalse(content.Fx.Sound);

            SurvivorContent withExtras = SurvivorContent.Parse(Json(ui: "{\"title\":\"自定义标题\",\"tips\":[\"提示一\",\"提示二\"],\"loseTitle\":\"再来一次\"}", fx: "{\"hitFlash\":0.5,\"shake\":0.3,\"sound\":true,\"volume\":0.4}"));
            Assert.AreEqual("自定义标题", withExtras.Ui.Title);
            Assert.AreEqual(2, withExtras.Ui.Tips.Count);
            Assert.AreEqual("再来一次", withExtras.Ui.LoseTitle);
            Assert.AreEqual(0.5f, withExtras.Fx.HitFlash, 0.0001f);
            Assert.AreEqual(0.3f, withExtras.Fx.Shake, 0.0001f);
            Assert.IsTrue(withExtras.Fx.Sound);
            Assert.AreEqual(0.4f, withExtras.Fx.Volume, 0.0001f);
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
            bool extraRootField = false,
            string ui = null,
            string fx = null)
        {
            string a = arena ?? "{\"width\":20,\"height\":20}";
            string p = player ?? "{\"maxHp\":100,\"moveSpeed\":5,\"pickupRadius\":2,\"radius\":0.4}";
            string r = run ?? RunJson();
            string w = weapons ?? "[" + Weapon("bolt", 10, 0.5f, 5, 10) + "]";
            string e = enemies ?? "[" + Enemy("slime", 10, 2, 5, 0.4f, 3) + "]";
            string wv = waves ?? "[" + Wave(0, 30, 1, "slime", 1, 1) + "]";
            string u = upgrades ?? DefaultUpgrades();
            return "{\"schemaVersion\":1,\"id\":\"survivor-test\",\"title\":\"测试内容\"" + (extraRootField ? ",\"bogus\":1" : "")
                + ",\"arena\":" + a + ",\"player\":" + p + ",\"run\":" + r + ",\"weapons\":" + w + ",\"enemies\":" + e + ",\"waves\":" + wv + ",\"upgrades\":" + u
                + (ui != null ? ",\"ui\":" + ui : "") + (fx != null ? ",\"fx\":" + fx : "") + "}";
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