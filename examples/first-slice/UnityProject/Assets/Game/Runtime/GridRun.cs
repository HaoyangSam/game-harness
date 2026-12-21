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

    public sealed class UpgradeOption
    {
        public string Id { get; }
        public string Name { get; }
        public int AttackBonus { get; }
        public int MaxHpBonus { get; }

        public UpgradeOption(string id, string name, int attackBonus, int maxHpBonus)
        {
            Id = id;
            Name = name;
            AttackBonus = attackBonus;
            MaxHpBonus = maxHpBonus;
        }
    }

    /// <summary>
    /// Deterministic core loop for the first slice:
    /// move on a grid -> reach the exit -> choose 1 of 3 upgrades -> next floor.
    /// UI and scene code should call this class rather than reimplement rules.
    /// </summary>
    public sealed class GridRun
    {
        public const int DefaultWidth = 5;
        public const int DefaultHeight = 5;
        public const int DefaultMaxFloor = 3;

        private readonly Random _rng;
        private List<UpgradeOption> _offered = new List<UpgradeOption>();

        public int Width { get; }
        public int Height { get; }
        public int MaxFloor { get; }
        public GridPos Player { get; private set; }
        public GridPos Exit { get; }
        public int Floor { get; private set; }
        public int Hp { get; private set; }
        public int MaxHp { get; private set; }
        public int Attack { get; private set; }
        public int Steps { get; private set; }
        public bool AwaitingUpgrade { get; private set; }
        public bool Victory { get; private set; }
        public IReadOnlyList<UpgradeOption> Offered => _offered;

        public GridRun(int seed = 1, int width = DefaultWidth, int height = DefaultHeight, int maxFloor = DefaultMaxFloor)
        {
            if (width < 2 || height < 2) throw new ArgumentOutOfRangeException(nameof(width), "Grid must be at least 2x2.");
            if (maxFloor < 1) throw new ArgumentOutOfRangeException(nameof(maxFloor), "MaxFloor must be at least 1.");

            _rng = new Random(seed);
            Width = width;
            Height = height;
            MaxFloor = maxFloor;
            Exit = new GridPos(width - 1, height - 1);
            Floor = 1;
            MaxHp = 10;
            Hp = MaxHp;
            Attack = 2;
            Player = new GridPos(0, 0);
        }

        public bool Move(Direction direction)
        {
            if (Victory || AwaitingUpgrade) return false;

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

            Player = new GridPos(nx, ny);
            Steps += 1;
            if (Player.Equals(Exit))
            {
                AwaitingUpgrade = true;
                _offered = BuildOffers();
            }
            return true;
        }

        public UpgradeOption ChooseUpgrade(int index)
        {
            if (!AwaitingUpgrade) throw new InvalidOperationException("No upgrade is being offered.");
            if (index < 0 || index >= _offered.Count) throw new ArgumentOutOfRangeException(nameof(index));

            UpgradeOption chosen = _offered[index];
            Attack += chosen.AttackBonus;
            MaxHp += chosen.MaxHpBonus;
            Hp = Math.Min(MaxHp, Hp + Math.Max(2, chosen.MaxHpBonus));

            if (Floor >= MaxFloor)
            {
                Victory = true;
                AwaitingUpgrade = false;
                _offered = new List<UpgradeOption>();
                return chosen;
            }

            Floor += 1;
            Player = new GridPos(0, 0);
            AwaitingUpgrade = false;
            _offered = new List<UpgradeOption>();
            return chosen;
        }

        private List<UpgradeOption> BuildOffers()
        {
            var pool = new List<UpgradeOption>
            {
                new UpgradeOption("sharp-edge", "锋利边缘", 1, 0),
                new UpgradeOption("iron-skin", "铁皮身躯", 0, 3),
                new UpgradeOption("battle-rhythm", "战斗节奏", 1, 1),
                new UpgradeOption("deep-breath", "深呼吸", 0, 5),
                new UpgradeOption("heavy-strike", "重击", 2, 0),
            };

            // Fisher-Yates partial shuffle: deterministic for a given seed and call order.
            for (int i = pool.Count - 1; i > 0; i--)
            {
                int j = _rng.Next(i + 1);
                UpgradeOption tmp = pool[i];
                pool[i] = pool[j];
                pool[j] = tmp;
            }
            return pool.GetRange(0, 3);
        }
    }
}