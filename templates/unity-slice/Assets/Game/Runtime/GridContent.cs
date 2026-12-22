using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace GameHarness.Game
{
    public sealed class GridBoardDefinition
    {
        public int Width { get; }
        public int Height { get; }

        public GridBoardDefinition(int width, int height)
        {
            Width = width;
            Height = height;
        }
    }

    public sealed class GridRunRules
    {
        public int MaxFloor { get; }
        public int StartHp { get; }
        public int StartAttack { get; }
        public int FloorClearHeal { get; }
        public int MinMaxHp { get; }
        public int UpgradeChoices { get; }

        public GridRunRules(int maxFloor, int startHp, int startAttack, int floorClearHeal, int minMaxHp, int upgradeChoices)
        {
            MaxFloor = maxFloor;
            StartHp = startHp;
            StartAttack = startAttack;
            FloorClearHeal = floorClearHeal;
            MinMaxHp = minMaxHp;
            UpgradeChoices = upgradeChoices;
        }
    }

    public sealed class GridEnemyDefinition
    {
        public string Id { get; }
        public string Name { get; }
        public int HpBase { get; }
        public int HpPerFloor { get; }
        public int AttackBase { get; }
        public int AttackPerFloorDivisor { get; }

        public GridEnemyDefinition(string id, string name, int hpBase, int hpPerFloor, int attackBase, int attackPerFloorDivisor)
        {
            Id = id;
            Name = name;
            HpBase = hpBase;
            HpPerFloor = hpPerFloor;
            AttackBase = attackBase;
            AttackPerFloorDivisor = attackPerFloorDivisor;
        }

        public int HpForFloor(int floor)
        {
            int f = Math.Max(1, floor);
            return HpBase + HpPerFloor * f;
        }

        public int AttackForFloor(int floor)
        {
            int f = Math.Max(1, floor);
            return AttackBase + f / AttackPerFloorDivisor;
        }
    }

    public sealed class GridFloorSpawn
    {
        public string EnemyId { get; }
        public int Count { get; }

        public GridFloorSpawn(string enemyId, int count)
        {
            EnemyId = enemyId;
            Count = count;
        }
    }

    public sealed class GridFloorDefinition
    {
        public int Floor { get; }
        public IReadOnlyList<GridFloorSpawn> Spawns { get; }

        public GridFloorDefinition(int floor, IReadOnlyList<GridFloorSpawn> spawns)
        {
            Floor = floor;
            Spawns = spawns ?? Array.Empty<GridFloorSpawn>();
        }
    }

    public sealed class GridUpgradeDefinition
    {
        public string Id { get; }
        public string Name { get; }
        public string Description { get; }
        public int AttackBonus { get; }
        public int MaxHpBonus { get; }
        public int HealOnKillBonus { get; }
        public int HealNowBonus { get; }

        public GridUpgradeDefinition(string id, string name, string description, int attackBonus, int maxHpBonus, int healOnKillBonus, int healNowBonus)
        {
            Id = id;
            Name = name;
            Description = description;
            AttackBonus = attackBonus;
            MaxHpBonus = maxHpBonus;
            HealOnKillBonus = healOnKillBonus;
            HealNowBonus = healNowBonus;
        }
    }

    /// <summary>
    /// Data-driven content + rules for GridRun (board, run rules, enemies, floor spawn tables, upgrade pool).
    /// Pure C# (no UnityEngine references) and parsed from Resources/grid-content.json at runtime.
    /// Default content matches the original hard-coded first slice; edit JSON to add floors/enemies/upgrades.
    /// </summary>
    public sealed class GridContent
    {
        private static readonly Regex IdPattern = new Regex("^[a-z0-9][a-z0-9-]{0,39}$", RegexOptions.CultureInvariant);
        private readonly List<GridEnemyDefinition> _enemies = new List<GridEnemyDefinition>();
        private readonly List<GridFloorDefinition> _floors = new List<GridFloorDefinition>();
        private readonly List<GridUpgradeDefinition> _upgrades = new List<GridUpgradeDefinition>();

        public int SchemaVersion { get; private set; }
        public string Id { get; private set; }
        public string Title { get; private set; }
        public GridBoardDefinition Board { get; private set; }
        public GridRunRules Run { get; private set; }
        public IReadOnlyList<GridEnemyDefinition> Enemies => _enemies;
        public IReadOnlyList<GridFloorDefinition> Floors => _floors;
        public IReadOnlyList<GridUpgradeDefinition> Upgrades => _upgrades;

        public GridEnemyDefinition FindEnemy(string id)
        {
            foreach (GridEnemyDefinition enemy in _enemies)
            {
                if (enemy.Id == id) return enemy;
            }
            return null;
        }

        public GridFloorDefinition FindFloor(int floor)
        {
            foreach (GridFloorDefinition definition in _floors)
            {
                if (definition.Floor == floor) return definition;
            }
            return null;
        }

        public static GridContent CreateDefault()
        {
            var content = new GridContent
            {
                SchemaVersion = 1,
                Id = "gridrun-default",
                Title = "格子肉鸽默认内容",
                Board = new GridBoardDefinition(6, 6),
                Run = new GridRunRules(10, 20, 3, 4, 8, 3),
            };
            content._enemies.Add(new GridEnemyDefinition("slime", "史莱姆", 2, 1, 1, 5));
            content._enemies.Add(new GridEnemyDefinition("brute", "重甲兽", 4, 1, 2, 4));

            int[] slimeCounts = { 2, 2, 1, 1, 2, 1, 2, 1, 2, 2 };
            int[] bruteCounts = { 0, 1, 2, 2, 2, 2, 2, 3, 2, 3 };
            for (int floor = 1; floor <= 10; floor++)
            {
                var spawns = new List<GridFloorSpawn>();
                int slimes = slimeCounts[floor - 1];
                int brutes = bruteCounts[floor - 1];
                if (slimes > 0) spawns.Add(new GridFloorSpawn("slime", slimes));
                if (brutes > 0) spawns.Add(new GridFloorSpawn("brute", brutes));
                content._floors.Add(new GridFloorDefinition(floor, spawns));
            }

            content._upgrades.Add(new GridUpgradeDefinition("sharp-edge", "锋利边缘", "+2 攻击", 2, 0, 0, 0));
            content._upgrades.Add(new GridUpgradeDefinition("heavy-strike", "重击", "+3 攻击，-3 最大生命", 3, -3, 0, 0));
            content._upgrades.Add(new GridUpgradeDefinition("iron-skin", "铁皮身躯", "+5 最大生命并回复 5", 0, 5, 0, 0));
            content._upgrades.Add(new GridUpgradeDefinition("deep-breath", "深呼吸", "立刻回复 12 点生命", 0, 0, 0, 12));
            content._upgrades.Add(new GridUpgradeDefinition("battle-rhythm", "战斗节奏", "+1 攻击，+3 最大生命", 1, 3, 0, 0));
            content._upgrades.Add(new GridUpgradeDefinition("devour", "吞噬", "每次击杀回复 2 生命", 0, 0, 2, 0));
            return content;
        }

        public static GridContent Parse(string json)
        {
            if (string.IsNullOrWhiteSpace(json)) throw new FormatException("内容 JSON 为空");
            object root = new JsonParser(json).ParseDocument();
            return FromNode(root);
        }

        private static GridContent FromNode(object root)
        {
            Dictionary<string, object> obj = V.Obj(root, "$");
            V.Only(obj, new[] { "schemaVersion", "id", "title", "board", "run", "enemies", "floors", "upgrades" }, "$");

            var content = new GridContent
            {
                SchemaVersion = V.Int(V.Req(obj, "schemaVersion", "$"), "$.schemaVersion", 1, 1),
                Id = V.Id(V.Req(obj, "id", "$"), "$.id"),
                Title = V.Str(V.Req(obj, "title", "$"), "$.title", 1, 60),
            };

            Dictionary<string, object> board = V.Obj(V.Req(obj, "board", "$"), "$.board");
            V.Only(board, new[] { "width", "height" }, "$.board");
            int width = V.Int(V.Req(board, "width", "$.board"), "$.board.width", 2, 16);
            int height = V.Int(V.Req(board, "height", "$.board"), "$.board.height", 2, 16);
            content.Board = new GridBoardDefinition(width, height);

            Dictionary<string, object> run = V.Obj(V.Req(obj, "run", "$"), "$.run");
            V.Only(run, new[] { "maxFloor", "startHp", "startAttack", "floorClearHeal", "minMaxHp", "upgradeChoices" }, "$.run");
            content.Run = new GridRunRules(
                V.Int(V.Req(run, "maxFloor", "$.run"), "$.run.maxFloor", 1, 50),
                V.Int(V.Req(run, "startHp", "$.run"), "$.run.startHp", 1, 999),
                V.Int(V.Req(run, "startAttack", "$.run"), "$.run.startAttack", 0, 99),
                V.Int(V.Req(run, "floorClearHeal", "$.run"), "$.run.floorClearHeal", 0, 99),
                V.Int(V.Req(run, "minMaxHp", "$.run"), "$.run.minMaxHp", 1, 999),
                V.Int(V.Req(run, "upgradeChoices", "$.run"), "$.run.upgradeChoices", 1, 8));

            var enemyIds = new HashSet<string>();
            List<object> enemyNodes = V.Arr(V.Req(obj, "enemies", "$"), "$.enemies", 1, 16);
            for (int i = 0; i < enemyNodes.Count; i++)
            {
                string path = "$.enemies[" + i + "]";
                Dictionary<string, object> node = V.Obj(enemyNodes[i], path);
                V.Only(node, new[] { "id", "name", "hpBase", "hpPerFloor", "attackBase", "attackPerFloorDivisor" }, path);
                string id = V.Id(V.Req(node, "id", path), path + ".id");
                if (!enemyIds.Add(id)) throw new FormatException(path + ".id 重复：" + id);
                content._enemies.Add(new GridEnemyDefinition(
                    id,
                    V.Str(V.Req(node, "name", path), path + ".name", 1, 24),
                    V.Int(V.Req(node, "hpBase", path), path + ".hpBase", 1, 999),
                    V.Int(V.Req(node, "hpPerFloor", path), path + ".hpPerFloor", 0, 99),
                    V.Int(V.Req(node, "attackBase", path), path + ".attackBase", 0, 99),
                    V.Int(V.Req(node, "attackPerFloorDivisor", path), path + ".attackPerFloorDivisor", 1, 99)));
            }

            int capacity = width * height - 2;
            var floorNumbers = new HashSet<int>();
            List<object> floorNodes = V.Arr(V.Req(obj, "floors", "$"), "$.floors", 1, 50);
            for (int i = 0; i < floorNodes.Count; i++)
            {
                string path = "$.floors[" + i + "]";
                Dictionary<string, object> node = V.Obj(floorNodes[i], path);
                V.Only(node, new[] { "floor", "spawns" }, path);
                int floor = V.Int(V.Req(node, "floor", path), path + ".floor", 1, content.Run.MaxFloor);
                if (!floorNumbers.Add(floor)) throw new FormatException(path + ".floor 重复：" + floor);
                List<object> spawnNodes = V.Arr(V.Req(node, "spawns", path), path + ".spawns", 1, 8);
                var spawns = new List<GridFloorSpawn>();
                int total = 0;
                for (int j = 0; j < spawnNodes.Count; j++)
                {
                    string spawnPath = path + ".spawns[" + j + "]";
                    Dictionary<string, object> spawnNode = V.Obj(spawnNodes[j], spawnPath);
                    V.Only(spawnNode, new[] { "enemyId", "count" }, spawnPath);
                    string enemyId = V.Str(V.Req(spawnNode, "enemyId", spawnPath), spawnPath + ".enemyId", 1, 40);
                    if (!enemyIds.Contains(enemyId)) throw new FormatException(spawnPath + ".enemyId 引用了未定义的敌人：" + enemyId);
                    int count = V.Int(V.Req(spawnNode, "count", spawnPath), spawnPath + ".count", 1, 64);
                    total += count;
                    spawns.Add(new GridFloorSpawn(enemyId, count));
                }
                if (total > capacity)
                {
                    throw new FormatException(path + " 敌人总数 " + total + " 超过棋盘可容纳上限 " + capacity);
                }
                content._floors.Add(new GridFloorDefinition(floor, spawns));
            }
            if (floorNumbers.Count != content.Run.MaxFloor)
            {
                throw new FormatException("$.floors 必须恰好覆盖 1.." + content.Run.MaxFloor + " 层（当前只有 " + floorNumbers.Count + " 层）");
            }
            for (int floor = 1; floor <= content.Run.MaxFloor; floor++)
            {
                if (!floorNumbers.Contains(floor)) throw new FormatException("$.floors 缺少第 " + floor + " 层定义");
            }

            var upgradeIds = new HashSet<string>();
            List<object> upgradeNodes = V.Arr(V.Req(obj, "upgrades", "$"), "$.upgrades", 1, 32);
            for (int i = 0; i < upgradeNodes.Count; i++)
            {
                string path = "$.upgrades[" + i + "]";
                Dictionary<string, object> node = V.Obj(upgradeNodes[i], path);
                V.Only(node, new[] { "id", "name", "description", "attackBonus", "maxHpBonus", "healOnKillBonus", "healNowBonus" }, path);
                string id = V.Id(V.Req(node, "id", path), path + ".id");
                if (!upgradeIds.Add(id)) throw new FormatException(path + ".id 重复：" + id);
                content._upgrades.Add(new GridUpgradeDefinition(
                    id,
                    V.Str(V.Req(node, "name", path), path + ".name", 1, 24),
                    V.Str(V.Req(node, "description", path), path + ".description", 1, 80),
                    V.Int(V.Req(node, "attackBonus", path), path + ".attackBonus", -99, 99),
                    V.Int(V.Req(node, "maxHpBonus", path), path + ".maxHpBonus", -99, 99),
                    V.Int(V.Req(node, "healOnKillBonus", path), path + ".healOnKillBonus", 0, 99),
                    V.Int(V.Req(node, "healNowBonus", path), path + ".healNowBonus", 0, 999)));
            }
            if (content._upgrades.Count < content.Run.UpgradeChoices)
            {
                throw new FormatException("$.upgrades 数量 " + content._upgrades.Count + " 少于 run.upgradeChoices=" + content.Run.UpgradeChoices);
            }

            return content;
        }

        private static class V
        {
            public static Dictionary<string, object> Obj(object value, string path)
            {
                if (value is Dictionary<string, object> obj) return obj;
                throw new FormatException(path + " 必须是对象");
            }

            public static List<object> Arr(object value, string path, int min, int max)
            {
                if (!(value is List<object> list)) throw new FormatException(path + " 必须是数组");
                if (list.Count < min || list.Count > max)
                    throw new FormatException(path + " 元素数量必须在 " + min + ".." + max + " 之间（当前 " + list.Count + "）");
                return list;
            }

            public static void Only(Dictionary<string, object> obj, string[] allowed, string path)
            {
                foreach (string key in obj.Keys)
                {
                    if (Array.IndexOf(allowed, key) < 0) throw new FormatException(path + " 含未知字段：" + key);
                }
            }

            public static object Req(Dictionary<string, object> obj, string key, string path)
            {
                if (!obj.TryGetValue(key, out object value)) throw new FormatException(path + "." + key + " 缺失");
                return value;
            }

            public static string Str(object value, string path, int min, int max)
            {
                if (!(value is string text)) throw new FormatException(path + " 必须是字符串");
                if (string.IsNullOrWhiteSpace(text)) throw new FormatException(path + " 不能为空");
                if (text.Length < min || text.Length > max)
                    throw new FormatException(path + " 长度必须在 " + min + ".." + max + " 之间");
                return text;
            }

            public static int Int(object value, string path, int min, int max)
            {
                if (!(value is long number)) throw new FormatException(path + " 必须是整数");
                if (number < min || number > max)
                    throw new FormatException(path + " 必须在 " + min + ".." + max + " 之间（当前 " + number + "）");
                return (int)number;
            }

            public static string Id(object value, string path)
            {
                if (!(value is string text)) throw new FormatException(path + " 必须是字符串");
                if (!IdPattern.IsMatch(text)) throw new FormatException(path + " 必须匹配 ^[a-z0-9][a-z0-9-]{0,39}$（当前 \"" + text + "\"）");
                return text;
            }
        }

        private sealed class JsonParser
        {
            private readonly string _text;
            private int _pos;

            public JsonParser(string text)
            {
                _text = text;
            }

            public object ParseDocument()
            {
                SkipWhitespace();
                object value = ParseValue();
                SkipWhitespace();
                if (_pos != _text.Length) throw Error("文档结尾存在多余字符");
                return value;
            }

            private object ParseValue()
            {
                SkipWhitespace();
                if (_pos >= _text.Length) throw Error("期望一个值，但已到结尾");
                char ch = _text[_pos];
                switch (ch)
                {
                    case '{': return ParseObject();
                    case '[': return ParseArray();
                    case '"': return ParseString();
                    case 't': ExpectLiteral("true"); return true;
                    case 'f': ExpectLiteral("false"); return false;
                    case 'n': ExpectLiteral("null"); return null;
                    default:
                        if (ch == '-' || (ch >= '0' && ch <= '9')) return ParseNumber();
                        throw Error("意外的字符 '" + ch + "'");
                }
            }

            private Dictionary<string, object> ParseObject()
            {
                var obj = new Dictionary<string, object>();
                _pos++;
                SkipWhitespace();
                if (Peek('}')) { _pos++; return obj; }
                while (true)
                {
                    SkipWhitespace();
                    if (!Peek('"')) throw Error("对象的键必须是字符串");
                    string key = ParseString();
                    if (obj.ContainsKey(key)) throw Error("对象字段 \"" + key + "\" 重复");
                    SkipWhitespace();
                    if (!Peek(':')) throw Error("字段 \"" + key + "\" 后缺少 ':'");
                    _pos++;
                    obj[key] = ParseValue();
                    SkipWhitespace();
                    if (Peek('}')) { _pos++; return obj; }
                    if (!Peek(',')) throw Error("对象缺少 ',' 或 '}'");
                    _pos++;
                    SkipWhitespace();
                    if (Peek('}')) throw Error("对象结尾多余逗号");
                }
            }

            private List<object> ParseArray()
            {
                var list = new List<object>();
                _pos++;
                SkipWhitespace();
                if (Peek(']')) { _pos++; return list; }
                while (true)
                {
                    list.Add(ParseValue());
                    SkipWhitespace();
                    if (Peek(']')) { _pos++; return list; }
                    if (!Peek(',')) throw Error("数组缺少 ',' 或 ']'");
                    _pos++;
                    SkipWhitespace();
                    if (Peek(']')) throw Error("数组结尾多余逗号");
                }
            }

            private string ParseString()
            {
                _pos++;
                var sb = new StringBuilder();
                while (true)
                {
                    if (_pos >= _text.Length) throw Error("字符串没有闭合");
                    char ch = _text[_pos++];
                    if (ch == '"') return sb.ToString();
                    if (ch < 0x20) throw Error("字符串包含未转义的控制字符");
                    if (ch != '\\')
                    {
                        sb.Append(ch);
                        continue;
                    }
                    if (_pos >= _text.Length) throw Error("转义序列不完整");
                    char esc = _text[_pos++];
                    switch (esc)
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
                            if (_pos + 4 > _text.Length) throw Error("\\u 转义不足 4 位");
                            string hex = _text.Substring(_pos, 4);
                            if (!int.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out int code))
                                throw Error("\\u 转义不是合法十六进制");
                            sb.Append((char)code);
                            _pos += 4;
                            break;
                        default: throw Error("不支持的转义 '\\" + esc + "'");
                    }
                }
            }

            private object ParseNumber()
            {
                int start = _pos;
                if (Peek('-')) _pos++;
                if (_pos >= _text.Length) throw Error("数字不完整");
                if (Peek('0'))
                {
                    _pos++;
                }
                else if (_text[_pos] >= '1' && _text[_pos] <= '9')
                {
                    while (_pos < _text.Length && char.IsDigit(_text[_pos])) _pos++;
                }
                else
                {
                    throw Error("数字格式无效");
                }
                bool isFloat = false;
                if (Peek('.'))
                {
                    isFloat = true;
                    _pos++;
                    int digits = _pos;
                    while (_pos < _text.Length && char.IsDigit(_text[_pos])) _pos++;
                    if (_pos == digits) throw Error("小数点后缺少数字");
                }
                if (Peek('e') || Peek('E'))
                {
                    isFloat = true;
                    _pos++;
                    if (Peek('+') || Peek('-')) _pos++;
                    int digits = _pos;
                    while (_pos < _text.Length && char.IsDigit(_text[_pos])) _pos++;
                    if (_pos == digits) throw Error("指数部分缺少数字");
                }
                string token = _text.Substring(start, _pos - start);
                if (!isFloat)
                {
                    if (long.TryParse(token, NumberStyles.Integer, CultureInfo.InvariantCulture, out long integer)) return integer;
                }
                if (double.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out double number)) return number;
                throw Error("数字超出可解析范围");
            }

            private void ExpectLiteral(string literal)
            {
                if (_pos + literal.Length > _text.Length || _text.Substring(_pos, literal.Length) != literal)
                    throw Error("无效字面量");
                _pos += literal.Length;
            }

            private bool Peek(char ch) => _pos < _text.Length && _text[_pos] == ch;

            private void SkipWhitespace()
            {
                while (_pos < _text.Length)
                {
                    char ch = _text[_pos];
                    if (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n') _pos++;
                    else break;
                }
            }

            private FormatException Error(string message)
            {
                int line = 1;
                int column = 1;
                for (int i = 0; i < _pos && i < _text.Length; i++)
                {
                    if (_text[i] == '\n') { line++; column = 1; }
                    else column++;
                }
                return new FormatException("JSON 语法错误：" + message + "（第 " + line + " 行第 " + column + " 列）");
            }
        }
    }
}