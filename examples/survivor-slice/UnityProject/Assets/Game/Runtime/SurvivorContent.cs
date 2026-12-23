using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace GameHarness.Survivor
{
    /// <summary>一种自动武器（数据驱动）。</summary>
    public sealed class SurvivorWeaponDef
    {
        public string Id;
        public string Name;
        public float Damage;
        public float CooldownSeconds;
        public float Range;
        public float ProjectileSpeed;
        public int Pierce;
        public int Count;
        public float SpreadDegrees;
        public float AoeRadius;
        public float ProjectileRadius;
        public string ColorHex;
    }

    /// <summary>一种敌人（数据驱动）。</summary>
    public sealed class SurvivorEnemyDef
    {
        public string Id;
        public string Name;
        public float Hp;
        public float Speed;
        public float Damage;
        public float Radius;
        public int Xp;
        public string ColorHex;
    }

    /// <summary>一波敌人生成节奏：【startSecond, endSecond) 内每 spawnInterval 秒生成 count 只 enemyId。</summary>
    public sealed class SurvivorWaveDef
    {
        public float StartSecond;
        public float EndSecond;
        public float SpawnInterval;
        public string EnemyId;
        public int Count;
        public float HpScale = 1f;
    }

    /// <summary>一次升级选项（数据驱动）。</summary>
    public sealed class SurvivorUpgradeDef
    {
        public string Id;
        public string Name;
        public string Description;
        public string Kind;
        public float Value;
        public string WeaponId;
    }

    /// <summary>可选的内容配置：开始/结算菜单文案（来自 survivor-content.json 的可选 ui 字段；不写就用默认文案）。</summary>
    public sealed class SurvivorUiConfig
    {
        public string Title = "";
        public string StartHint = "按 空格 或 点击鼠标 开始";
        public List<string> Tips = new List<string>();
        public string WinTitle = "胜利！你撑到了最后";
        public string WinHint = "按 空格 或 点击鼠标 再来一局";
        public string LoseTitle = "你倒下了";
        public string LoseHint = "按 空格 或 点击鼠标 再来一局";
        public string RestartLabel = "再来一局";
    }

    /// <summary>可选的内容配置：受击反馈/音效（来自 survivor-content.json 的可选 fx 字段；不写就全关）。</summary>
    public sealed class SurvivorFxConfig
    {
        public float HitFlash = 0f;
        public float Shake = 0f;
        public bool Sound = false;
        public float Volume = 0.5f;
    }

    /// <summary>
    /// 割草幸存者内容（Assets/Game/Resources/survivor-content.json）。
    /// 解析器零引擎依赖：在 EditMode 测试与独立构建里都能用；校验规则与 Node 侧 lib/survivor-content.mjs 保持一致。
    /// </summary>
    public sealed class SurvivorContent
    {
        public int SchemaVersion { get; private set; }
        public string Id { get; private set; }
        public string Title { get; private set; }
        public float ArenaWidth { get; private set; }
        public float ArenaHeight { get; private set; }
        public float PlayerMaxHp { get; private set; }
        public float PlayerMoveSpeed { get; private set; }
        public float PlayerPickupRadius { get; private set; }
        public float PlayerRadius { get; private set; }
        public float DurationSeconds { get; private set; }
        public int MaxEnemies { get; private set; }
        public string StartWeaponId { get; private set; }
        public IReadOnlyList<SurvivorWeaponDef> Weapons => _weapons;
        public IReadOnlyList<SurvivorEnemyDef> Enemies => _enemies;
        public IReadOnlyList<SurvivorWaveDef> Waves => _waves;
        public IReadOnlyList<SurvivorUpgradeDef> Upgrades => _upgrades;
        public SurvivorUiConfig Ui { get; private set; } = new SurvivorUiConfig();
        public SurvivorFxConfig Fx { get; private set; } = new SurvivorFxConfig();

        private readonly List<SurvivorWeaponDef> _weapons = new List<SurvivorWeaponDef>();
        private readonly List<SurvivorEnemyDef> _enemies = new List<SurvivorEnemyDef>();
        private readonly List<SurvivorWaveDef> _waves = new List<SurvivorWaveDef>();
        private readonly List<SurvivorUpgradeDef> _upgrades = new List<SurvivorUpgradeDef>();

        public const int MaxWeapons = 8;
        public const int MaxEnemyKinds = 12;
        public const int MaxWaves = 32;
        public const int MaxUpgrades = 32;
        public const int MaxWaveCount = 20;

        public SurvivorWeaponDef FindWeapon(string id)
        {
            for (int i = 0; i < _weapons.Count; i++) if (_weapons[i].Id == id) return _weapons[i];
            return null;
        }

        public SurvivorEnemyDef FindEnemy(string id)
        {
            for (int i = 0; i < _enemies.Count; i++) if (_enemies[i].Id == id) return _enemies[i];
            return null;
        }

        public SurvivorUpgradeDef FindUpgrade(string id)
        {
            for (int i = 0; i < _upgrades.Count; i++) if (_upgrades[i].Id == id) return _upgrades[i];
            return null;
        }

        public SurvivorWeaponDef StartWeapon()
        {
            SurvivorWeaponDef weapon = FindWeapon(StartWeaponId);
            if (weapon == null && _weapons.Count > 0) weapon = _weapons[0];
            return weapon;
        }

        public static SurvivorContent Parse(string json)
        {
            object rootRaw = MiniJson.Parse(json);
            Dictionary<string, object> root = AsObject(rootRaw, "$");
            CheckKeys(root, "$", new[] { "schemaVersion", "id", "title", "arena", "player", "run", "weapons", "enemies", "waves", "upgrades", "ui", "fx" }, new[] { "schemaVersion", "id", "title", "arena", "player", "run", "weapons", "enemies", "waves", "upgrades" });

            SurvivorContent content = new SurvivorContent();
            content.SchemaVersion = ReadInt(root, "schemaVersion", "$");
            if (content.SchemaVersion != 1) throw new FormatException("$.schemaVersion 目前只支持 1");
            content.Id = ReadId(root, "id", "$");
            content.Title = ReadText(root, "title", "$", 1, 60);

            Dictionary<string, object> arena = AsObject(root["arena"], "$.arena");
            CheckKeys(arena, "$.arena", new[] { "width", "height" }, new[] { "width", "height" });
            content.ArenaWidth = ReadFloat(arena, "width", "$.arena", 8f, 60f);
            content.ArenaHeight = ReadFloat(arena, "height", "$.arena", 8f, 60f);

            Dictionary<string, object> player = AsObject(root["player"], "$.player");
            CheckKeys(player, "$.player", new[] { "maxHp", "moveSpeed", "pickupRadius", "radius" }, new[] { "maxHp", "moveSpeed", "pickupRadius", "radius" });
            content.PlayerMaxHp = ReadFloat(player, "maxHp", "$.player", 10f, 9999f);
            content.PlayerMoveSpeed = ReadFloat(player, "moveSpeed", "$.player", 0.5f, 20f);
            content.PlayerPickupRadius = ReadFloat(player, "pickupRadius", "$.player", 0.5f, 12f);
            content.PlayerRadius = ReadFloat(player, "radius", "$.player", 0.1f, 2f);

            Dictionary<string, object> run = AsObject(root["run"], "$.run");
            CheckKeys(run, "$.run", new[] { "durationSeconds", "startWeaponId", "maxEnemies" }, new[] { "durationSeconds", "startWeaponId", "maxEnemies" });
            content.DurationSeconds = ReadInt(run, "durationSeconds", "$.run");
            if (content.DurationSeconds < 30f || content.DurationSeconds > 1800f) throw new FormatException("$.run.durationSeconds 必须在 30..1800 之间");
            content.MaxEnemies = ReadInt(run, "maxEnemies", "$.run");
            if (content.MaxEnemies < 10 || content.MaxEnemies > 400) throw new FormatException("$.run.maxEnemies 必须在 10..400 之间");
            content.StartWeaponId = ReadText(run, "startWeaponId", "$.run", 1, 40);

            List<object> weapons = AsArray(root["weapons"], "$.weapons");
            if (weapons.Count < 1 || weapons.Count > MaxWeapons) throw new FormatException("$.weapons 元素数量必须在 1.." + MaxWeapons + " 之间（当前 " + weapons.Count + "）");
            var weaponIds = new HashSet<string>();
            for (int i = 0; i < weapons.Count; i++)
            {
                string path = "$.weapons[" + i + "]";
                Dictionary<string, object> item = AsObject(weapons[i], path);
                CheckKeys(item, path, new[] { "id", "name", "damage", "cooldown", "range", "projectileSpeed", "pierce", "count", "spreadDegrees", "aoeRadius", "projectileRadius", "color" },
                    new[] { "id", "name", "damage", "cooldown", "range", "projectileSpeed", "pierce", "count", "spreadDegrees", "aoeRadius", "projectileRadius", "color" });
                var weapon = new SurvivorWeaponDef();
                weapon.Id = ReadId(item, "id", path);
                if (!weaponIds.Add(weapon.Id)) throw new FormatException(path + ".id 重复：" + weapon.Id);
                weapon.Name = ReadText(item, "name", path, 1, 24);
                weapon.Damage = ReadFloat(item, "damage", path, 1f, 999f);
                weapon.CooldownSeconds = ReadFloat(item, "cooldown", path, 0.05f, 10f);
                weapon.Range = ReadFloat(item, "range", path, 0.5f, 30f);
                weapon.ProjectileSpeed = ReadFloat(item, "projectileSpeed", path, 2f, 40f);
                weapon.Pierce = ReadInt(item, "pierce", path);
                if (weapon.Pierce < 0 || weapon.Pierce > 10) throw new FormatException(path + ".pierce 必须在 0..10 之间");
                weapon.Count = ReadInt(item, "count", path);
                if (weapon.Count < 1 || weapon.Count > 12) throw new FormatException(path + ".count 必须在 1..12 之间");
                weapon.SpreadDegrees = ReadFloat(item, "spreadDegrees", path, 0f, 180f);
                weapon.AoeRadius = ReadFloat(item, "aoeRadius", path, 0f, 6f);
                weapon.ProjectileRadius = ReadFloat(item, "projectileRadius", path, 0.05f, 1f);
                weapon.ColorHex = ReadColor(item, "color", path);
                content._weapons.Add(weapon);
            }

            List<object> enemies = AsArray(root["enemies"], "$.enemies");
            if (enemies.Count < 1 || enemies.Count > MaxEnemyKinds) throw new FormatException("$.enemies 元素数量必须在 1.." + MaxEnemyKinds + " 之间（当前 " + enemies.Count + "）");
            var enemyIds = new HashSet<string>();
            for (int i = 0; i < enemies.Count; i++)
            {
                string path = "$.enemies[" + i + "]";
                Dictionary<string, object> item = AsObject(enemies[i], path);
                CheckKeys(item, path, new[] { "id", "name", "hp", "speed", "damage", "radius", "xp", "color" }, new[] { "id", "name", "hp", "speed", "damage", "radius", "xp", "color" });
                var enemy = new SurvivorEnemyDef();
                enemy.Id = ReadId(item, "id", path);
                if (!enemyIds.Add(enemy.Id)) throw new FormatException(path + ".id 重复：" + enemy.Id);
                enemy.Name = ReadText(item, "name", path, 1, 24);
                enemy.Hp = ReadFloat(item, "hp", path, 1f, 9999f);
                enemy.Speed = ReadFloat(item, "speed", path, 0.1f, 12f);
                enemy.Damage = ReadFloat(item, "damage", path, 0f, 999f);
                enemy.Radius = ReadFloat(item, "radius", path, 0.1f, 3f);
                enemy.Xp = ReadInt(item, "xp", path);
                if (enemy.Xp < 1 || enemy.Xp > 999) throw new FormatException(path + ".xp 必须在 1..999 之间");
                enemy.ColorHex = ReadColor(item, "color", path);
                content._enemies.Add(enemy);
            }

            List<object> waves = AsArray(root["waves"], "$.waves");
            if (waves.Count < 1 || waves.Count > MaxWaves) throw new FormatException("$.waves 元素数量必须在 1.." + MaxWaves + " 之间（当前 " + waves.Count + "）");
            bool hasOpeningWave = false;
            for (int i = 0; i < waves.Count; i++)
            {
                string path = "$.waves[" + i + "]";
                Dictionary<string, object> item = AsObject(waves[i], path);
                CheckKeys(item, path, new[] { "startSecond", "endSecond", "spawnInterval", "enemyId", "count", "hpScale" }, new[] { "startSecond", "endSecond", "spawnInterval", "enemyId", "count", "hpScale" });
                var wave = new SurvivorWaveDef();
                wave.StartSecond = ReadFloat(item, "startSecond", path, 0f, content.DurationSeconds);
                wave.EndSecond = ReadFloat(item, "endSecond", path, 0f, content.DurationSeconds);
                if (wave.EndSecond <= wave.StartSecond) throw new FormatException(path + ".endSecond 必须大于 startSecond");
                wave.SpawnInterval = ReadFloat(item, "spawnInterval", path, 0.05f, 120f);
                wave.EnemyId = ReadText(item, "enemyId", path, 1, 40);
                if (!enemyIds.Contains(wave.EnemyId)) throw new FormatException(path + ".enemyId 引用了未定义的敌人：" + wave.EnemyId);
                wave.Count = ReadInt(item, "count", path);
                if (wave.Count < 1 || wave.Count > MaxWaveCount) throw new FormatException(path + ".count 必须在 1.." + MaxWaveCount + " 之间");
                wave.HpScale = ReadFloat(item, "hpScale", path, 0.1f, 20f);
                if (wave.StartSecond <= 0f) hasOpeningWave = true;
                content._waves.Add(wave);
            }
            if (!hasOpeningWave) throw new FormatException("$.waves 至少要有一波从第 0 秒开始（startSecond = 0）");

            List<object> upgrades = AsArray(root["upgrades"], "$.upgrades");
            if (upgrades.Count < 3 || upgrades.Count > MaxUpgrades) throw new FormatException("$.upgrades 元素数量必须在 3.." + MaxUpgrades + " 之间（升级三选一至少要有 3 个；当前 " + upgrades.Count + "）");
            var upgradeIds = new HashSet<string>();
            for (int i = 0; i < upgrades.Count; i++)
            {
                string path = "$.upgrades[" + i + "]";
                Dictionary<string, object> item = AsObject(upgrades[i], path);
                CheckKeys(item, path, new[] { "id", "name", "description", "kind", "value", "weaponId" }, new[] { "id", "name", "description", "kind", "value", "weaponId" });
                var upgrade = new SurvivorUpgradeDef();
                upgrade.Id = ReadId(item, "id", path);
                if (!upgradeIds.Add(upgrade.Id)) throw new FormatException(path + ".id 重复：" + upgrade.Id);
                upgrade.Name = ReadText(item, "name", path, 1, 24);
                upgrade.Description = ReadText(item, "description", path, 1, 60);
                upgrade.Kind = ReadText(item, "kind", path, 1, 40);
                upgrade.Value = ReadNumber(item, "value", path);
                upgrade.WeaponId = ReadOptionalText(item, "weaponId", path, 40);
                ValidateUpgrade(upgrade, path, weaponIds);
                content._upgrades.Add(upgrade);
            }

            if (root.ContainsKey("ui"))
            {
                Dictionary<string, object> ui = AsObject(root["ui"], "$.ui");
                CheckKeys(ui, "$.ui", new[] { "title", "startHint", "tips", "winTitle", "winHint", "loseTitle", "loseHint", "restartLabel" }, new string[0]);
                var cfg = new SurvivorUiConfig();
                if (ui.ContainsKey("title")) cfg.Title = ReadText(ui, "title", "$.ui", 1, 24);
                if (ui.ContainsKey("startHint")) cfg.StartHint = ReadText(ui, "startHint", "$.ui", 1, 60);
                if (ui.ContainsKey("tips"))
                {
                    List<object> tips = AsArray(ui["tips"], "$.ui.tips");
                    if (tips.Count > 6) throw new FormatException("$.ui.tips 元素数量必须在 0..6 之间（当前 " + tips.Count + "）");
                    for (int i = 0; i < tips.Count; i++)
                    {
                        string tip = tips[i] as string;
                        if (tip == null) throw new FormatException("$.ui.tips[" + i + "] 必须是字符串");
                        if (tip.Trim().Length < 1) throw new FormatException("$.ui.tips[" + i + "] 不能为空");
                        if (tip.Length > 60) throw new FormatException("$.ui.tips[" + i + "] 过长（上限 60 字符）");
                        cfg.Tips.Add(tip);
                    }
                }
                if (ui.ContainsKey("winTitle")) cfg.WinTitle = ReadText(ui, "winTitle", "$.ui", 1, 24);
                if (ui.ContainsKey("winHint")) cfg.WinHint = ReadText(ui, "winHint", "$.ui", 1, 60);
                if (ui.ContainsKey("loseTitle")) cfg.LoseTitle = ReadText(ui, "loseTitle", "$.ui", 1, 24);
                if (ui.ContainsKey("loseHint")) cfg.LoseHint = ReadText(ui, "loseHint", "$.ui", 1, 60);
                if (ui.ContainsKey("restartLabel")) cfg.RestartLabel = ReadText(ui, "restartLabel", "$.ui", 1, 12);
                content.Ui = cfg;
            }
            if (root.ContainsKey("fx"))
            {
                Dictionary<string, object> fx = AsObject(root["fx"], "$.fx");
                CheckKeys(fx, "$.fx", new[] { "hitFlash", "shake", "sound", "volume" }, new string[0]);
                var cfg = new SurvivorFxConfig();
                if (fx.ContainsKey("hitFlash")) cfg.HitFlash = ReadFloat(fx, "hitFlash", "$.fx", 0f, 1f);
                if (fx.ContainsKey("shake")) cfg.Shake = ReadFloat(fx, "shake", "$.fx", 0f, 1f);
                if (fx.ContainsKey("sound"))
                {
                    if (!(fx["sound"] is bool)) throw new FormatException("$.fx.sound 必须是 true 或 false");
                    cfg.Sound = (bool)fx["sound"];
                }
                if (fx.ContainsKey("volume")) cfg.Volume = ReadFloat(fx, "volume", "$.fx", 0f, 1f);
                content.Fx = cfg;
            }

            if (!weaponIds.Contains(content.StartWeaponId)) throw new FormatException("$.run.startWeaponId 引用了未定义的武器：" + content.StartWeaponId);
            return content;
        }

        public static readonly string[] UpgradeKinds = { "damage_pct", "cooldown_pct", "max_hp", "heal", "speed_pct", "pickup_pct", "weapon", "weapon_count" };

        private static void ValidateUpgrade(SurvivorUpgradeDef upgrade, string path, HashSet<string> weaponIds)
        {
            bool known = false;
            for (int i = 0; i < UpgradeKinds.Length; i++) if (UpgradeKinds[i] == upgrade.Kind) known = true;
            if (!known) throw new FormatException(path + ".kind 不支持：" + upgrade.Kind + "（可选 " + string.Join(" / ", UpgradeKinds) + "）");
            float v = upgrade.Value;
            switch (upgrade.Kind)
            {
                case "damage_pct":
                    if (v < 0.05f || v > 5f) throw new FormatException(path + ".value 对 damage_pct 必须在 0.05..5 之间");
                    break;
                case "cooldown_pct":
                    if (v < 0.05f || v > 0.9f) throw new FormatException(path + ".value 对 cooldown_pct 必须在 0.05..0.9 之间");
                    break;
                case "max_hp":
                    if (v < 1f || v > 500f) throw new FormatException(path + ".value 对 max_hp 必须在 1..500 之间");
                    break;
                case "heal":
                    if (v < 1f || v > 999f) throw new FormatException(path + ".value 对 heal 必须在 1..999 之间");
                    break;
                case "speed_pct":
                    if (v < 0.02f || v > 2f) throw new FormatException(path + ".value 对 speed_pct 必须在 0.02..2 之间");
                    break;
                case "pickup_pct":
                    if (v < 0.05f || v > 5f) throw new FormatException(path + ".value 对 pickup_pct 必须在 0.05..5 之间");
                    break;
                case "weapon":
                    if (Math.Abs(v) > 0.0001f) throw new FormatException(path + ".value 对 weapon 必须是 0");
                    if (string.IsNullOrEmpty(upgrade.WeaponId)) throw new FormatException(path + ".weaponId 对 weapon 升级不能为空");
                    if (!weaponIds.Contains(upgrade.WeaponId)) throw new FormatException(path + ".weaponId 引用了未定义的武器：" + upgrade.WeaponId);
                    break;
                case "weapon_count":
                    if (v < 1f || v > 5f || Math.Abs(v - Math.Round(v)) > 0.0001f) throw new FormatException(path + ".value 对 weapon_count 必须是 1..5 的整数");
                    if (string.IsNullOrEmpty(upgrade.WeaponId)) throw new FormatException(path + ".weaponId 对 weapon_count 升级不能为空");
                    if (!weaponIds.Contains(upgrade.WeaponId)) throw new FormatException(path + ".weaponId 引用了未定义的武器：" + upgrade.WeaponId);
                    break;
            }
            if (upgrade.Kind != "weapon" && upgrade.Kind != "weapon_count" && upgrade.WeaponId.Length > 0 && !weaponIds.Contains(upgrade.WeaponId))
            {
                throw new FormatException(path + ".weaponId 引用了未定义的武器：" + upgrade.WeaponId);
            }
        }

        // ---------- 解析辅助 ----------

        internal static Dictionary<string, object> AsObject(object value, string path)
        {
            Dictionary<string, object> obj = value as Dictionary<string, object>;
            if (obj == null) throw new FormatException(path + " 必须是对象");
            return obj;
        }

        internal static List<object> AsArray(object value, string path)
        {
            List<object> list = value as List<object>;
            if (list == null) throw new FormatException(path + " 必须是数组");
            return list;
        }

        internal static void CheckKeys(Dictionary<string, object> obj, string path, string[] allowed, string[] required)
        {
            foreach (string key in obj.Keys)
            {
                bool ok = false;
                for (int i = 0; i < allowed.Length; i++) if (allowed[i] == key) ok = true;
                if (!ok) throw new FormatException(path + "." + key + " 是未知字段");
            }
            for (int i = 0; i < required.Length; i++)
            {
                if (!obj.ContainsKey(required[i])) throw new FormatException(path + "." + required[i] + " 缺失必填字段");
            }
        }

        private static string ReadId(Dictionary<string, object> obj, string key, string path)
        {
            string value = ReadText(obj, key, path, 1, 40);
            if (!IsId(value)) throw new FormatException(path + "." + key + " 必须匹配 ^[a-z0-9][a-z0-9-]{0,39}$（当前 \"" + value + "\"）");
            return value;
        }

        private static bool IsId(string value)
        {
            if (string.IsNullOrEmpty(value) || value.Length > 40) return false;
            for (int i = 0; i < value.Length; i++)
            {
                char c = value[i];
                bool lower = c >= 'a' && c <= 'z';
                bool digit = c >= '0' && c <= '9';
                bool dash = c == '-';
                if (i == 0 && !(lower || digit)) return false;
                if (!(lower || digit || dash)) return false;
            }
            return true;
        }

        private static string ReadText(Dictionary<string, object> obj, string key, string path, int min, int max)
        {
            object raw = obj[key];
            string s = raw as string;
            if (s == null) throw new FormatException(path + "." + key + " 必须是字符串");
            string trimmed = s.Trim();
            if (trimmed.Length < min) throw new FormatException(path + "." + key + " 不能为空");
            if (s.Length > max) throw new FormatException(path + "." + key + " 过长（上限 " + max + " 字符）");
            return s;
        }

        private static string ReadOptionalText(Dictionary<string, object> obj, string key, string path, int max)
        {
            object raw = obj[key];
            if (raw == null) return "";
            string s = raw as string;
            if (s == null) throw new FormatException(path + "." + key + " 必须是字符串");
            if (s.Length > max) throw new FormatException(path + "." + key + " 过长（上限 " + max + " 字符）");
            return s;
        }

        private static float ReadNumber(Dictionary<string, object> obj, string key, string path)
        {
            object raw = obj[key];
            if (raw is bool || !(raw is double)) throw new FormatException(path + "." + key + " 必须是数字");
            double d = (double)raw;
            if (double.IsNaN(d) || double.IsInfinity(d)) throw new FormatException(path + "." + key + " 不是有效数字");
            return (float)d;
        }

        private static float ReadFloat(Dictionary<string, object> obj, string key, string path, float min, float max)
        {
            float value = ReadNumber(obj, key, path);
            if (value < min || value > max) throw new FormatException(path + "." + key + " 必须在 " + min.ToString(CultureInfo.InvariantCulture) + ".." + max.ToString(CultureInfo.InvariantCulture) + " 之间（当前 " + value.ToString(CultureInfo.InvariantCulture) + "）");
            return value;
        }

        private static int ReadInt(Dictionary<string, object> obj, string key, string path)
        {
            object raw = obj[key];
            if (raw is bool || !(raw is double)) throw new FormatException(path + "." + key + " 必须是整数");
            double d = (double)raw;
            if (Math.Abs(d - Math.Round(d)) > 0.0001 || d < -2147483648.0 || d > 2147483647.0) throw new FormatException(path + "." + key + " 必须是整数（当前 " + d.ToString(CultureInfo.InvariantCulture) + "）");
            return (int)Math.Round(d);
        }

        private static string ReadColor(Dictionary<string, object> obj, string key, string path)
        {
            string value = ReadOptionalText(obj, key, path, 9);
            if (value.Length != 7 || value[0] != '#') throw new FormatException(path + "." + key + " 必须是 #rrggbb 颜色");
            for (int i = 1; i < value.Length; i++)
            {
                char c = value[i];
                bool hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
                if (!hex) throw new FormatException(path + "." + key + " 必须是 #rrggbb 颜色");
            }
            return value;
        }
    }

    /// <summary>极简严格 JSON 解析器：对象→Dictionary，数组→List，数字→double，拒绝重复键与结尾多余内容。</summary>
    internal static class MiniJson
    {
        public static object Parse(string text)
        {
            if (text == null) throw new FormatException("JSON 为空");
            int index = 0;
            object value = ParseValue(text, ref index);
            SkipWhitespace(text, ref index);
            if (index != text.Length) throw new FormatException("JSON 结尾存在多余字符（位置 " + index + "）");
            return value;
        }

        private static void SkipWhitespace(string s, ref int i)
        {
            while (i < s.Length)
            {
                char c = s[i];
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n') i++;
                else break;
            }
        }

        private static bool Match(string s, int i, string word)
        {
            return i + word.Length <= s.Length && string.CompareOrdinal(s, i, word, 0, word.Length) == 0;
        }

        private static object ParseValue(string s, ref int i)
        {
            SkipWhitespace(s, ref i);
            if (i >= s.Length) throw new FormatException("JSON 提前结束（位置 " + i + "）");
            char c = s[i];
            if (c == '{') return ParseObject(s, ref i);
            if (c == '[') return ParseArray(s, ref i);
            if (c == '"') return ParseString(s, ref i);
            if (c == '-' || (c >= '0' && c <= '9')) return ParseNumber(s, ref i);
            if (Match(s, i, "true")) { i += 4; return true; }
            if (Match(s, i, "false")) { i += 5; return false; }
            if (Match(s, i, "null")) { i += 4; return null; }
            throw new FormatException("JSON 意外的字符 '" + c + "'（位置 " + i + "）");
        }

        private static Dictionary<string, object> ParseObject(string s, ref int i)
        {
            var result = new Dictionary<string, object>();
            i++; // {
            SkipWhitespace(s, ref i);
            if (i < s.Length && s[i] == '}') { i++; return result; }
            while (true)
            {
                SkipWhitespace(s, ref i);
                if (i >= s.Length || s[i] != '"') throw new FormatException("JSON 对象的字段名必须是字符串（位置 " + i + "）");
                string key = ParseString(s, ref i);
                if (result.ContainsKey(key)) throw new FormatException("JSON 对象字段重复：" + key);
                SkipWhitespace(s, ref i);
                if (i >= s.Length || s[i] != ':') throw new FormatException("JSON 字段 \"" + key + "\" 后缺少 ':'");
                i++;
                result[key] = ParseValue(s, ref i);
                SkipWhitespace(s, ref i);
                if (i >= s.Length) throw new FormatException("JSON 对象没有闭合");
                if (s[i] == '}') { i++; return result; }
                if (s[i] != ',') throw new FormatException("JSON 对象缺少 ',' 或 '}'（位置 " + i + "）");
                i++;
            }
        }

        private static List<object> ParseArray(string s, ref int i)
        {
            var result = new List<object>();
            i++; // [
            SkipWhitespace(s, ref i);
            if (i < s.Length && s[i] == ']') { i++; return result; }
            while (true)
            {
                result.Add(ParseValue(s, ref i));
                SkipWhitespace(s, ref i);
                if (i >= s.Length) throw new FormatException("JSON 数组没有闭合");
                if (s[i] == ']') { i++; return result; }
                if (s[i] != ',') throw new FormatException("JSON 数组缺少 ',' 或 ']'（位置 " + i + "）");
                i++;
            }
        }

        private static string ParseString(string s, ref int i)
        {
            var sb = new StringBuilder();
            i++; // opening quote
            while (i < s.Length)
            {
                char c = s[i++];
                if (c == '"') return sb.ToString();
                if (c == '\\')
                {
                    if (i >= s.Length) throw new FormatException("JSON 转义序列不完整");
                    char e = s[i++];
                    switch (e)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (i + 4 > s.Length) throw new FormatException("JSON \\u 转义不完整");
                            sb.Append((char)Convert.ToInt32(s.Substring(i, 4), 16));
                            i += 4;
                            break;
                        default: throw new FormatException("JSON 未知转义 \\" + e);
                    }
                }
                else
                {
                    sb.Append(c);
                }
            }
            throw new FormatException("JSON 字符串没有闭合");
        }

        private static double ParseNumber(string s, ref int i)
        {
            int start = i;
            if (s[i] == '-') i++;
            while (i < s.Length)
            {
                char c = s[i];
                if ((c >= '0' && c <= '9') || c == '.' || c == 'e' || c == 'E' || c == '+' || c == '-') i++;
                else break;
            }
            string token = s.Substring(start, i - start);
            double value;
            if (!double.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out value)) throw new FormatException("JSON 数字无效：" + token);
            return value;
        }
    }
}