using System;
using System.Collections.Generic;

namespace GameHarness.Game
{
    public enum Direction
    {
        Up,
        Down,
        Left,
        Right
    }

    public readonly struct GridPos : IEquatable<GridPos>
    {
        public readonly int X;
        public readonly int Y;

        public GridPos(int x, int y)
        {
            X = x;
            Y = y;
        }

        public bool Equals(GridPos other) => X == other.X && Y == other.Y;
        public override bool Equals(object obj) => obj is GridPos other && Equals(other);
        public override int GetHashCode() => (X * 397) ^ Y;
        public override string ToString() => $"({X},{Y})";
    }

    public sealed class EnemySpec
    {
        public string Name { get; }
        public int X { get; }
        public int Y { get; }
        public int Hp { get; }
        public int Attack { get; }

        public EnemySpec(string name, int x, int y, int hp, int attack)
        {
            Name = string.IsNullOrWhiteSpace(name) ? "敌人" : name;
            X = x;
            Y = y;
            Hp = Math.Max(1, hp);
            Attack = Math.Max(0, attack);
        }
    }

    public sealed class EnemyState
    {
        public string Name { get; }
        public int X { get; internal set; }
        public int Y { get; internal set; }
        public int Hp { get; internal set; }
        public int MaxHp { get; }
        public int Attack { get; }
        public GridPos Position => new GridPos(X, Y);

        internal EnemyState(EnemySpec spec)
        {
            Name = spec.Name;
            X = spec.X;
            Y = spec.Y;
            Hp = spec.Hp;
            MaxHp = spec.Hp;
            Attack = spec.Attack;
        }
    }

    public sealed class UpgradeOption
    {
        public string Id { get; }
        public string Name { get; }
        public string Description { get; }
        public int AttackBonus { get; }
        public int MaxHpBonus { get; }
        public int HealOnKillBonus { get; }
        public int HealNowBonus { get; }

        public UpgradeOption(string id, string name, string description, int attackBonus, int maxHpBonus, int healOnKillBonus, int healNowBonus = 0)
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
    /// Deterministic rules core for the first playable slice.
    /// Loop: move on a grid, bump-attack enemies, clear the floor to unlock the exit,
    /// reach the exit, choose 1 of 3 upgrades, descend to the next floor.
    /// Pure C# (no UnityEngine references) so it is fast to test in EditMode.
    /// </summary>
    public sealed class GridRun
    {
        public const int DefaultWidth = 6;
        public const int DefaultHeight = 6;
        public const int DefaultMaxFloor = 10;
        public const int DefaultStartHp = 20;
        public const int DefaultStartAttack = 3;
        public const int FloorClearHeal = 4;
        private const int MaxLogEntries = 10;

        private readonly Random _rng;
        private readonly List<EnemyState> _enemies = new List<EnemyState>();
        private readonly List<string> _log = new List<string>();
        private readonly List<UpgradeOption> _upgradePool;
        private readonly GridContent _content;
        private readonly int _minMaxHp;
        private readonly int _floorClearHeal;
        private readonly int _upgradeChoices;
        private List<UpgradeOption> _offered = new List<UpgradeOption>();

        public int Seed { get; }
        public int Width { get; }
        public int Height { get; }
        public int MaxFloor { get; }
        public GridContent Content => _content;
        public GridPos Player { get; private set; }
        public GridPos Exit { get; }
        public int Floor { get; private set; }
        public int Hp { get; private set; }
        public int MaxHp { get; private set; }
        public int Attack { get; private set; }
        public int HealOnKill { get; private set; }
        public int Steps { get; private set; }
        public int Kills { get; private set; }
        public bool AwaitingUpgrade { get; private set; }
        public bool Victory { get; private set; }
        public bool Defeat { get; private set; }
        public bool ExitOpen => _enemies.Count == 0;
        public bool IsOver => Victory || Defeat;
        public IReadOnlyList<EnemyState> Enemies => _enemies;
        public IReadOnlyList<UpgradeOption> Offered => _offered;
        public IReadOnlyList<string> Log => _log;

        public GridRun(
            int seed = 1,
            int width = DefaultWidth,
            int height = DefaultHeight,
            int maxFloor = DefaultMaxFloor,
            IEnumerable<EnemySpec> initialEnemies = null)
            : this(seed, GridContent.CreateDefault(), width, height, maxFloor, initialEnemies)
        {
        }

        /// <summary>
        /// Build a run from a validated GridContent. Passing -1 (default) for width/height/maxFloor
        /// uses the values from the content file; explicit positive values override the board/floor count.
        /// </summary>
        public GridRun(
            int seed,
            GridContent content,
            int width = -1,
            int height = -1,
            int maxFloor = -1,
            IEnumerable<EnemySpec> initialEnemies = null)
        {
            _content = content ?? GridContent.CreateDefault();
            int resolvedWidth = width == -1 ? _content.Board.Width : width;
            int resolvedHeight = height == -1 ? _content.Board.Height : height;
            int resolvedMaxFloor = maxFloor == -1 ? _content.Run.MaxFloor : maxFloor;
            if (resolvedWidth < 2 || resolvedHeight < 2) throw new ArgumentOutOfRangeException(nameof(width), "Grid must be at least 2x2.");
            if (resolvedMaxFloor < 1) throw new ArgumentOutOfRangeException(nameof(maxFloor), "MaxFloor must be at least 1.");

            Seed = seed;
            _rng = new Random(seed);
            Width = resolvedWidth;
            Height = resolvedHeight;
            MaxFloor = resolvedMaxFloor;
            Exit = new GridPos(Width - 1, Height - 1);
            Floor = 1;
            _minMaxHp = _content.Run.MinMaxHp;
            _floorClearHeal = _content.Run.FloorClearHeal;
            _upgradeChoices = Math.Min(_content.Run.UpgradeChoices, _content.Upgrades.Count);
            _upgradePool = new List<UpgradeOption>();
            foreach (GridUpgradeDefinition upgrade in _content.Upgrades)
            {
                _upgradePool.Add(new UpgradeOption(
                    upgrade.Id,
                    upgrade.Name,
                    upgrade.Description,
                    upgrade.AttackBonus,
                    upgrade.MaxHpBonus,
                    upgrade.HealOnKillBonus,
                    upgrade.HealNowBonus));
            }
            MaxHp = _content.Run.StartHp;
            Hp = MaxHp;
            Attack = _content.Run.StartAttack;
            Player = new GridPos(0, 0);

            if (initialEnemies != null)
            {
                foreach (EnemySpec spec in initialEnemies)
                {
                    if (spec == null) continue;
                    if (spec.X < 0 || spec.X >= Width || spec.Y < 0 || spec.Y >= Height)
                        throw new ArgumentOutOfRangeException(nameof(initialEnemies), "Enemy spawn is outside the grid.");
                    if ((spec.X == 0 && spec.Y == 0) || (spec.X == Exit.X && spec.Y == Exit.Y))
                        throw new ArgumentException("Enemy cannot spawn on the player start or the exit.", nameof(initialEnemies));
                    if (EnemyAt(new GridPos(spec.X, spec.Y)) != null)
                        throw new ArgumentException("Two enemies cannot spawn on the same cell.", nameof(initialEnemies));
                    _enemies.Add(new EnemyState(spec));
                }
                AddLog($"第 1 层：清空 {_enemies.Count} 个敌人后，走到出口选择升级。");
            }
            else
            {
                SpawnFloorEnemies();
                AddLog($"第 1 层：清空 {_enemies.Count} 个敌人后，走到出口选择升级。");
            }
        }

        public bool Move(Direction direction)
        {
            if (Victory || Defeat || AwaitingUpgrade) return false;

            int nx = Player.X;
            int ny = Player.Y;
            switch (direction)
            {
                case Direction.Up: ny += 1; break;
                case Direction.Down: ny -= 1; break;
                case Direction.Left: nx -= 1; break;
                case Direction.Right: nx += 1; break;
                default: throw new ArgumentOutOfRangeException(nameof(direction));
            }

            if (nx < 0 || nx >= Width || ny < 0 || ny >= Height) return false;
            GridPos target = new GridPos(nx, ny);
            EnemyState enemy = EnemyAt(target);
            if (enemy != null)
            {
                enemy.Hp -= Attack;
                if (enemy.Hp <= 0)
                {
                    _enemies.Remove(enemy);
                    Kills += 1;
                    AddLog($"你击败了{enemy.Name}。");
                    if (HealOnKill > 0 && Hp < MaxHp)
                    {
                        int heal = Math.Min(HealOnKill, MaxHp - Hp);
                        Hp += heal;
                        AddLog($"吞噬回复 {heal} HP。");
                    }
                    if (_enemies.Count == 0) AddLog("敌人已清空，出口已开启！");
                }
                else
                {
                    AddLog($"你攻击{enemy.Name}，造成 {Attack} 伤害（剩余 {enemy.Hp} HP）。");
                }
                RunEnemyTurn();
                return true;
            }

            if (target.Equals(Exit) && _enemies.Count > 0)
            {
                AddLog("出口被敌人封锁：先清空本层敌人。");
                return false;
            }

            Player = target;
            Steps += 1;
            if (target.Equals(Exit))
            {
                HandleExitReached();
                return true;
            }

            RunEnemyTurn();
            return true;
        }

        public bool Wait()
        {
            if (Victory || Defeat || AwaitingUpgrade) return false;
            AddLog(_enemies.Count > 0 ? "你原地等待，敌人行动。" : "你原地等待。");
            RunEnemyTurn();
            return true;
        }

        public UpgradeOption ChooseUpgrade(int index)
        {
            if (!AwaitingUpgrade) throw new InvalidOperationException("No upgrade is being offered.");
            if (index < 0 || index >= _offered.Count) throw new ArgumentOutOfRangeException(nameof(index));

            UpgradeOption chosen = _offered[index];
            Attack += chosen.AttackBonus;

            int previousMaxHp = MaxHp;
            MaxHp = Math.Max(_minMaxHp, MaxHp + chosen.MaxHpBonus);
            int maxHpGain = MaxHp - previousMaxHp;
            if (maxHpGain > 0)
            {
                Hp = Math.Min(MaxHp, Hp + maxHpGain);
            }
            else if (chosen.MaxHpBonus < 0)
            {
                // A tradeoff that lowers max HP also clamps current HP.
                Hp = Math.Min(Hp, MaxHp);
            }
            if (chosen.HealNowBonus > 0)
            {
                Hp = Math.Min(MaxHp, Hp + chosen.HealNowBonus);
            }
            HealOnKill += chosen.HealOnKillBonus;
            AddLog($"选择升级：{chosen.Name}（{chosen.Description}）。");

            Floor += 1;
            Player = new GridPos(0, 0);
            AwaitingUpgrade = false;
            _offered = new List<UpgradeOption>();

            if (Hp < MaxHp)
            {
                int heal = Math.Min(_floorClearHeal, MaxHp - Hp);
                Hp += heal;
                AddLog($"短暂休整，回复 {heal} HP。");
            }

            SpawnFloorEnemies();
            AddLog($"—— 第 {Floor} 层：{_enemies.Count} 个敌人 ——");
            return chosen;
        }

        private void HandleExitReached()
        {
            if (Floor >= MaxFloor)
            {
                Victory = true;
                AddLog($"你突破了全部 {MaxFloor} 层，胜利！");
                return;
            }
            AwaitingUpgrade = true;
            _offered = BuildOffers();
            AddLog($"到达第 {Floor} 层出口：三选一升级。");
        }

        private void RunEnemyTurn()
        {
            if (Defeat || _enemies.Count == 0) return;

            // Snapshot so removing/iterating is safe; enemies act in spawn order.
            var snapshot = new List<EnemyState>(_enemies);
            foreach (EnemyState enemy in snapshot)
            {
                if (Defeat) break;
                if (!_enemies.Contains(enemy)) continue;

                int distance = Math.Abs(enemy.X - Player.X) + Math.Abs(enemy.Y - Player.Y);
                if (distance == 1)
                {
                    int damage = enemy.Attack;
                    Hp = Math.Max(0, Hp - damage);
                    AddLog($"{enemy.Name} 攻击你，-{damage} HP。");
                    if (Hp <= 0)
                    {
                        Defeat = true;
                        AddLog("你倒下了……");
                        break;
                    }
                    continue;
                }

                MoveEnemyTowardPlayer(enemy);
            }
        }

        private void MoveEnemyTowardPlayer(EnemyState enemy)
        {
            int dx = Math.Sign(Player.X - enemy.X);
            int dy = Math.Sign(Player.Y - enemy.Y);
            int adx = Math.Abs(Player.X - enemy.X);
            int ady = Math.Abs(Player.Y - enemy.Y);

            if (adx >= ady)
            {
                if (TryEnemyStep(enemy, enemy.X + dx, enemy.Y)) return;
                TryEnemyStep(enemy, enemy.X, enemy.Y + dy);
            }
            else
            {
                if (TryEnemyStep(enemy, enemy.X, enemy.Y + dy)) return;
                TryEnemyStep(enemy, enemy.X + dx, enemy.Y);
            }
        }

        private bool TryEnemyStep(EnemyState enemy, int nx, int ny)
        {
            if (nx < 0 || nx >= Width || ny < 0 || ny >= Height) return false;
            if (nx == Player.X && ny == Player.Y) return false;
            if (nx == Exit.X && ny == Exit.Y) return false;
            foreach (EnemyState other in _enemies)
            {
                if (!ReferenceEquals(other, enemy) && other.X == nx && other.Y == ny) return false;
            }
            enemy.X = nx;
            enemy.Y = ny;
            return true;
        }

        private EnemyState EnemyAt(GridPos cell)
        {
            foreach (EnemyState enemy in _enemies)
            {
                if (enemy.X == cell.X && enemy.Y == cell.Y) return enemy;
            }
            return null;
        }

        /// <summary>Number of slimes spawned on a floor. Exposed for tests and future data-driven tuning.</summary>
        public static int SlimeCountForFloor(int floor)
        {
            switch (floor)
            {
                case 1: return 2;
                case 2: return 2;
                case 3: return 1;
                case 4: return 1;
                case 5: return 2;
                case 6: return 1;
                case 7: return 2;
                case 8: return 1;
                case 9: return 2;
                default: return 2;
            }
        }

        /// <summary>Number of brutes spawned on a floor. Exposed for tests and future data-driven tuning.</summary>
        public static int BruteCountForFloor(int floor)
        {
            switch (floor)
            {
                case 1: return 0;
                case 2: return 1;
                case 3: return 2;
                case 4: return 2;
                case 5: return 2;
                case 6: return 2;
                case 7: return 2;
                case 8: return 3;
                case 9: return 2;
                default: return 3;
            }
        }

        public static int EnemyHpForFloor(bool brute, int floor)
        {
            return brute ? 4 + floor : 2 + floor;
        }

        public static int EnemyAttackForFloor(bool brute, int floor)
        {
            return brute ? 2 + floor / 4 : 1 + floor / 5;
        }

        private void SpawnFloorEnemies()
        {
            _enemies.Clear();
            GridFloorDefinition definition = _content.FindFloor(Floor);
            if (definition == null) throw new InvalidOperationException($"grid-content 缺少第 {Floor} 层定义。");

            // Spawn order follows the JSON spawn order (slime then brute in the default content).
            var queue = new List<GridEnemyDefinition>();
            foreach (GridFloorSpawn spawn in definition.Spawns)
            {
                GridEnemyDefinition enemy = _content.FindEnemy(spawn.EnemyId);
                if (enemy == null) throw new InvalidOperationException($"grid-content 未定义敌人：{spawn.EnemyId}");
                for (int i = 0; i < spawn.Count; i++) queue.Add(enemy);
            }

            int total = queue.Count;
            var strict = new List<GridPos>();
            var relaxed = new List<GridPos>();
            for (int y = 0; y < Height; y++)
            {
                for (int x = 0; x < Width; x++)
                {
                    var cell = new GridPos(x, y);
                    if (x == 0 && y == 0) continue;
                    if (cell.Equals(Exit)) continue;
                    relaxed.Add(cell);
                    if (x + y >= 2) strict.Add(cell);
                }
            }
            List<GridPos> pool = strict.Count >= total ? strict : relaxed;
            Shuffle(pool);

            for (int i = 0; i < total && i < pool.Count; i++)
            {
                GridEnemyDefinition enemy = queue[i];
                _enemies.Add(new EnemyState(new EnemySpec(
                    enemy.Name,
                    pool[i].X,
                    pool[i].Y,
                    enemy.HpForFloor(Floor),
                    enemy.AttackForFloor(Floor))));
            }
        }

        private List<UpgradeOption> BuildOffers()
        {
            var pool = new List<UpgradeOption>(_upgradePool);
            Shuffle(pool);
            return pool.GetRange(0, Math.Min(_upgradeChoices, pool.Count));
        }

        private void Shuffle<T>(IList<T> items)
        {
            for (int i = items.Count - 1; i > 0; i--)
            {
                int j = _rng.Next(i + 1);
                T tmp = items[i];
                items[i] = items[j];
                items[j] = tmp;
            }
        }

        private void AddLog(string message)
        {
            _log.Add(message);
            while (_log.Count > MaxLogEntries) _log.RemoveAt(0);
        }
    }
}