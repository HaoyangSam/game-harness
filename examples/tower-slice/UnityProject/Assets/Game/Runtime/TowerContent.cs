using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace GameHarness.Tower
{
    public struct TowerVec2
    {
        public float X;
        public float Y;
        public TowerVec2(float x, float y) { X = x; Y = y; }
    }

    public sealed class TowerDef
    {
        public string Id;
        public string Name;
        public int Cost;
        public int Damage;
        public float Range;
        public float CooldownSeconds;
        public float SlowFactor = 1f;
        public float SlowSeconds = 0f;
        public string ColorHex;
    }

    public sealed class TowerEnemyDef
    {
        public string Id;
        public string Name;
        public int Hp;
        public float Speed;
        public int Reward;
        public int LeakDamage;
        public float Radius;
        public string ColorHex;
    }

    public sealed class TowerWaveGroupDef
    {
        public string EnemyId;
        public int Count;
        public float Interval;
        public float Delay;
    }

    public sealed class TowerWaveDef
    {
        public int Index;
        public float Delay;
        public float HpScale = 1f;
        public List<TowerWaveGroupDef> Groups = new List<TowerWaveGroupDef>();
    }

    /// <summary>
    /// 塔防切片内容（Assets/Game/Resources/tower-content.json）。解析器零引擎依赖；
    /// 校验规则与 Node 侧 lib/tower-content.mjs 保持一致。
    /// </summary>
    public sealed class TowerContent
    {
        public int SchemaVersion { get; private set; }
        public string Id { get; private set; }
        public string Title { get; private set; }
        public int MapWidth { get; private set; }
        public int MapHeight { get; private set; }
        public IReadOnlyList<TowerVec2> Waypoints { get { return _waypoints; } }
        public int StartGold { get; private set; }
        public int BaseHp { get; private set; }
        public IReadOnlyList<TowerDef> Towers { get { return _towers; } }
        public IReadOnlyList<TowerEnemyDef> Enemies { get { return _enemies; } }
        public IReadOnlyList<TowerWaveDef> Waves { get { return _waves; } }

        private readonly List<TowerVec2> _waypoints = new List<TowerVec2>();
        private readonly List<TowerDef> _towers = new List<TowerDef>();
        private readonly List<TowerEnemyDef> _enemies = new List<TowerEnemyDef>();
        private readonly List<TowerWaveDef> _waves = new List<TowerWaveDef>();
        private readonly HashSet<int> _pathCells = new HashSet<int>();

        public const int MaxTowers = 8;
        public const int MaxEnemyKinds = 8;
        public const int MaxWaves = 20;
        public const int MinWaves = 5;

        public TowerDef FindTower(string id)
        {
            for (int i = 0; i < _towers.Count; i++) if (_towers[i].Id == id) return _towers[i];
            return null;
        }

        public TowerEnemyDef FindEnemy(string id)
        {
            for (int i = 0; i < _enemies.Count; i++) if (_enemies[i].Id == id) return _enemies[i];
            return null;
        }

        public bool IsPathCell(int x, int y)
        {
            if (x < 0 || y < 0 || x >= MapWidth || y >= MapHeight) return true;
            return _pathCells.Contains(y * MapWidth + x);
        }

        public int PathCellCount { get { return _pathCells.Count; } }

        public static TowerContent Parse(string json)
        {
            object rootRaw = MiniJson.Parse(json);
            Dictionary<string, object> root = AsObject(rootRaw, "$");
            CheckKeys(root, "$", new[] { "schemaVersion", "id", "title", "map", "run", "towers", "enemies", "waves" }, new[] { "schemaVersion", "id", "title", "map", "run", "towers", "enemies", "waves" });

            TowerContent content = new TowerContent();
            content.SchemaVersion = ReadInt(root, "schemaVersion", "$");
            if (content.SchemaVersion != 1) throw new FormatException("$.schemaVersion 目前只支持 1");
            content.Id = ReadId(root, "id", "$");
            content.Title = ReadText(root, "title", "$", 1, 60);

            Dictionary<string, object> map = AsObject(root["map"], "$.map");
            CheckKeys(map, "$.map", new[] { "width", "height", "waypoints" }, new[] { "width", "height", "waypoints" });
            content.MapWidth = ReadIntRange(map, "width", "$.map", 6, 24);
            content.MapHeight = ReadIntRange(map, "height", "$.map", 4, 16);
            List<object> wps = AsArray(map["waypoints"], "$.map.waypoints");
            if (wps.Count < 2 || wps.Count > 32) throw new FormatException("$.map.waypoints 数量必须在 2..32 之间");
            var cells = new List<TowerVec2>();
            int prevX = -9999, prevY = -9999;
            for (int i = 0; i < wps.Count; i++)
            {
                string p = "$.map.waypoints[" + i + "]";
                Dictionary<string, object> wp = AsObject(wps[i], p);
                CheckKeys(wp, p, new[] { "x", "y" }, new[] { "x", "y" });
                int wx = ReadInt(wp, "x", p);
                int wy = ReadInt(wp, "y", p);
                if (wx < 0 || wx >= content.MapWidth) throw new FormatException(p + ".x 必须在 0.." + (content.MapWidth - 1) + " 内");
                if (wy < 0 || wy >= content.MapHeight) throw new FormatException(p + ".y 必须在 0.." + (content.MapHeight - 1) + " 内");
                if (i > 0)
                {
                    int dx = wx - prevX, dy = wy - prevY;
                    if ((dx == 0 && dy == 0) || (dx != 0 && dy != 0)) throw new FormatException(p + " 与上一个 waypoint 必须水平或垂直且不能重合");
                    int sx = Math.Sign(dx), sy = Math.Sign(dy);
                    int steps = Math.Max(Math.Abs(dx), Math.Abs(dy));
                    for (int s = 1; s <= steps; s++)
                    {
                        if (!cells.Contains(new TowerVec2(prevX + sx * s, prevY + sy * s))) cells.Add(new TowerVec2(prevX + sx * s, prevY + sy * s));
                    }
                }
                else if (!cells.Contains(new TowerVec2(wx, wy)))
                {
                    cells.Add(new TowerVec2(wx, wy));
                }
                content._waypoints.Add(new TowerVec2(wx + 0.5f, wy + 0.5f));
                prevX = wx; prevY = wy;
            }
            for (int i = 0; i < cells.Count; i++)
            {
                int cx = (int)cells[i].X, cy = (int)cells[i].Y;
                content._pathCells.Add(cy * content.MapWidth + cx);
            }

            Dictionary<string, object> run = AsObject(root["run"], "$.run");
            CheckKeys(run, "$.run", new[] { "startGold", "baseHp" }, new[] { "startGold", "baseHp" });
            content.StartGold = ReadIntRange(run, "startGold", "$.run", 50, 1000);
            content.BaseHp = ReadIntRange(run, "baseHp", "$.run", 1, 50);

            List<object> towers = AsArray(root["towers"], "$.towers");
            if (towers.Count < 3 || towers.Count > MaxTowers) throw new FormatException("$.towers 数量必须在 3..8 之间");
            var towerIds = new HashSet<string>();
            for (int i = 0; i < towers.Count; i++)
            {
                string p = "$.towers[" + i + "]";
                Dictionary<string, object> t = AsObject(towers[i], p);
                CheckKeys(t, p, new[] { "id", "name", "cost", "damage", "range", "cooldown", "slowFactor", "slowSeconds", "color" }, new[] { "id", "name", "cost", "damage", "range", "cooldown", "slowFactor", "slowSeconds", "color" });
                TowerDef def = new TowerDef();
                def.Id = ReadId(t, "id", p);
                if (!towerIds.Add(def.Id)) throw new FormatException(p + ".id 重复：" + def.Id);
                def.Name = ReadText(t, "name", p, 1, 24);
                def.Cost = ReadIntRange(t, "cost", p, 10, 500);
                def.Damage = ReadIntRange(t, "damage", p, 1, 999);
                def.Range = ReadFloat(t, "range", p, 1f, 12f);
                def.CooldownSeconds = ReadFloat(t, "cooldown", p, 0.1f, 5f);
                def.SlowFactor = ReadFloat(t, "slowFactor", p, 0.1f, 1f);
                def.SlowSeconds = ReadFloat(t, "slowSeconds", p, 0f, 5f);
                def.ColorHex = ReadColor(t, "color", p);
                content._towers.Add(def);
            }

            List<object> enemies = AsArray(root["enemies"], "$.enemies");
            if (enemies.Count < 3 || enemies.Count > MaxEnemyKinds) throw new FormatException("$.enemies 数量必须在 3..8 之间");
            var enemyIds = new HashSet<string>();
            for (int i = 0; i < enemies.Count; i++)
            {
                string p = "$.enemies[" + i + "]";
                Dictionary<string, object> e = AsObject(enemies[i], p);
                CheckKeys(e, p, new[] { "id", "name", "hp", "speed", "reward", "leakDamage", "radius", "color" }, new[] { "id", "name", "hp", "speed", "reward", "leakDamage", "radius", "color" });
                TowerEnemyDef def = new TowerEnemyDef();
                def.Id = ReadId(e, "id", p);
                if (!enemyIds.Add(def.Id)) throw new FormatException(p + ".id 重复：" + def.Id);
                def.Name = ReadText(e, "name", p, 1, 24);
                def.Hp = ReadIntRange(e, "hp", p, 1, 9999);
                def.Speed = ReadFloat(e, "speed", p, 0.2f, 8f);
                def.Reward = ReadIntRange(e, "reward", p, 1, 999);
                def.LeakDamage = ReadIntRange(e, "leakDamage", p, 1, 5);
                def.Radius = ReadFloat(e, "radius", p, 0.1f, 1.5f);
                def.ColorHex = ReadColor(e, "color", p);
                content._enemies.Add(def);
            }

            List<object> waves = AsArray(root["waves"], "$.waves");
            if (waves.Count < MinWaves || waves.Count > MaxWaves) throw new FormatException("$.waves 数量必须在 5..20 之间");
            int prevIndex = 0;
            for (int i = 0; i < waves.Count; i++)
            {
                string p = "$.waves[" + i + "]";
                Dictionary<string, object> w = AsObject(waves[i], p);
                CheckKeys(w, p, new[] { "index", "delay", "hpScale", "groups" }, new[] { "index", "delay", "hpScale", "groups" });
                TowerWaveDef def = new TowerWaveDef();
                def.Index = ReadInt(w, "index", p);
                if (def.Index != prevIndex + 1) throw new FormatException(p + ".index 必须连续递增（期望 " + (prevIndex + 1) + "）");
                prevIndex = def.Index;
                def.Delay = ReadFloat(w, "delay", p, 0f, 30f);
                def.HpScale = ReadFloat(w, "hpScale", p, 0.1f, 20f);
                List<object> groups = AsArray(w["groups"], p + ".groups");
                if (groups.Count < 1 || groups.Count > 8) throw new FormatException(p + ".groups 数量必须在 1..8 之间");
                for (int g = 0; g < groups.Count; g++)
                {
                    string gp = p + ".groups[" + g + "]";
                    Dictionary<string, object> go = AsObject(groups[g], gp);
                    CheckKeys(go, gp, new[] { "enemyId", "count", "interval", "delay" }, new[] { "enemyId", "count", "interval", "delay" });
                    TowerWaveGroupDef gd = new TowerWaveGroupDef();
                    gd.EnemyId = ReadText(go, "enemyId", gp, 1, 40);
                    if (!enemyIds.Contains(gd.EnemyId)) throw new FormatException(gp + ".enemyId 引用了未定义的敌人：" + gd.EnemyId);
                    gd.Count = ReadIntRange(go, "count", gp, 1, 50);
                    gd.Interval = ReadFloat(go, "interval", gp, 0.05f, 10f);
                    gd.Delay = ReadFloat(go, "delay", gp, 0f, 120f);
                    def.Groups.Add(gd);
                }
                content._waves.Add(def);
            }

            return content;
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
            object raw;
            if (!obj.TryGetValue(key, out raw) || raw == null) return "";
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

        private static int ReadIntRange(Dictionary<string, object> obj, string key, string path, int min, int max)
        {
            int value = ReadInt(obj, key, path);
            if (value < min || value > max) throw new FormatException(path + "." + key + " 必须在 " + min + ".." + max + " 之间（当前 " + value + "）");
            return value;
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
