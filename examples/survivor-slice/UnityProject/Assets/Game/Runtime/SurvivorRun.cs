using System;
using System.Collections.Generic;

namespace GameHarness.Survivor
{
    /// <summary>纯数学二维向量（零引擎依赖，规则层可脱离 Unity 单测）。</summary>
    public struct Vec2
    {
        public float X;
        public float Y;

        public Vec2(float x, float y)
        {
            X = x;
            Y = y;
        }

        public float Length
        {
            get { return (float)Math.Sqrt(X * X + Y * Y); }
        }

        public static Vec2 operator +(Vec2 a, Vec2 b) { return new Vec2(a.X + b.X, a.Y + b.Y); }
        public static Vec2 operator -(Vec2 a, Vec2 b) { return new Vec2(a.X - b.X, a.Y - b.Y); }
        public static Vec2 operator *(Vec2 a, float s) { return new Vec2(a.X * s, a.Y * s); }
    }

    public sealed class SurvivorEnemyState
    {
        public int Id;
        public string DefId;
        public string Name;
        public float X;
        public float Y;
        public float Hp;
        public float MaxHp;
        public float Speed;
        public float Damage;
        public float Radius;
        public int Xp;
        public string ColorHex;
        public float ContactCooldown;
    }

    public sealed class SurvivorProjectileState
    {
        public float X;
        public float Y;
        public float Vx;
        public float Vy;
        public float Damage;
        public float Radius;
        public float AoeRadius;
        public float Ttl;
        public int Pierce;
        public string ColorHex;
        public HashSet<int> HitIds;
    }

    public sealed class SurvivorPickupState
    {
        public float X;
        public float Y;
        public int Value;
    }

    public sealed class SurvivorWeaponState
    {
        public SurvivorWeaponDef Def;
        public float Cooldown;
        public int ExtraCount;
    }

    /// <summary>
    /// 割草幸存者的一局规则：纯 C#、带种子可复现。
    /// 玩法：WASD 移动；武器自动攻击范围内最近的敌人；敌人碰到玩家扣血（同一敌人 0.9 秒冷却）；击杀掉经验球；
    /// 经验球在拾取范围内自动吸收；升级时从升级池随机抽 3 个选项（AwaitingUpgrade=true 期间时间暂停）；撑过时长即胜利。
    /// </summary>
    public sealed class SurvivorRun
    {
        public const float ContactCooldownSeconds = 0.9f;
        public const int MaxLevel = 60;
        public const int UpgradeChoicesPerLevel = 3;

        public SurvivorContent Content { get; private set; }
        public int Seed { get; private set; }
        public float Time { get; private set; }
        public float DurationSeconds { get { return Content.DurationSeconds; } }
        public Vec2 Player { get; private set; }
        public float Hp { get; private set; }
        public float MaxHp { get; private set; }
        public float MoveSpeed { get; private set; }
        public float DamageMultiplier { get; private set; }
        public float CooldownMultiplier { get; private set; }
        public float PickupRadius { get; private set; }
        public int Level { get; private set; }
        public int Xp { get; private set; }
        public int XpToNext { get; private set; }
        public int Kills { get; private set; }
        public int SpawnedTotal { get; private set; }
        public int PendingLevelUps { get; private set; }
        public bool AwaitingUpgrade { get; private set; }
        public bool Victory { get; private set; }
        public bool Defeat { get; private set; }
        public bool IsOver { get { return Victory || Defeat; } }
        public IReadOnlyList<SurvivorEnemyState> Enemies { get { return _enemies; } }
        public IReadOnlyList<SurvivorProjectileState> Projectiles { get { return _projectiles; } }
        public IReadOnlyList<SurvivorPickupState> Pickups { get { return _pickups; } }
        public IReadOnlyList<SurvivorWeaponState> Weapons { get { return _weapons; } }
        public IReadOnlyList<SurvivorUpgradeDef> Offered { get { return _offered; } }

        private readonly Random _rng;
        private readonly List<SurvivorEnemyState> _enemies = new List<SurvivorEnemyState>();
        private readonly List<SurvivorProjectileState> _projectiles = new List<SurvivorProjectileState>();
        private readonly List<SurvivorPickupState> _pickups = new List<SurvivorPickupState>();
        private readonly List<SurvivorWeaponState> _weapons = new List<SurvivorWeaponState>();
        private readonly List<SurvivorUpgradeDef> _offered = new List<SurvivorUpgradeDef>();
        private readonly float[] _waveTimers;
        private int _nextEnemyId;

        public SurvivorRun(int seed, SurvivorContent content)
        {
            if (content == null) throw new ArgumentNullException("content");
            Content = content;
            Seed = seed;
            _rng = new Random(seed);
            Time = 0f;
            MaxHp = content.PlayerMaxHp;
            Hp = MaxHp;
            MoveSpeed = content.PlayerMoveSpeed;
            PickupRadius = content.PlayerPickupRadius;
            DamageMultiplier = 1f;
            CooldownMultiplier = 1f;
            Player = new Vec2(content.ArenaWidth * 0.5f, content.ArenaHeight * 0.5f);
            Level = 1;
            Xp = 0;
            XpToNext = XpForLevel(1);
            _waveTimers = new float[content.Waves.Count];
            SurvivorWeaponDef start = content.StartWeapon();
            if (start != null) _weapons.Add(new SurvivorWeaponState { Def = start, Cooldown = 0.2f });
        }

        /// <summary>从 1 级升到 2 级需要的经验。</summary>
        public static int XpForLevel(int level)
        {
            if (level < 1) level = 1;
            return 10 + (level - 1) * 8;
        }

        public bool HasWeapon(string weaponId)
        {
            for (int i = 0; i < _weapons.Count; i++) if (_weapons[i].Def.Id == weaponId) return true;
            return false;
        }

        /// <summary>推进一帧。moveX / moveY 取值 -1..1（对角线会被归一化）。AwaitingUpgrade / IsOver 时直接忽略。</summary>
        public void Tick(float dt, float moveX, float moveY)
        {
            if (IsOver || AwaitingUpgrade) return;
            if (dt <= 0f) return;
            if (dt > 0.1f) dt = 0.1f;
            Time += dt;

            Vec2 dir = new Vec2(moveX, moveY);
            float len = dir.Length;
            if (len > 1f) dir = dir * (1f / len);
            Player = Player + dir * (MoveSpeed * dt);
            Player = new Vec2(
                Clamp(Player.X, Content.PlayerRadius, Content.ArenaWidth - Content.PlayerRadius),
                Clamp(Player.Y, Content.PlayerRadius, Content.ArenaHeight - Content.PlayerRadius));

            SpawnDueWaves(dt);
            if (UpdateEnemies(dt)) return;
            UpdateWeapons(dt);
            UpdateProjectiles(dt);
            UpdatePickups();

            if (Time >= Content.DurationSeconds)
            {
                Time = Content.DurationSeconds;
                Victory = true;
            }
        }

        /// <summary>选一个升级选项（0..Offered.Count-1），应用效果；如果还有攒着的升级会继续给出下一组三选一。</summary>
        public SurvivorUpgradeDef ChooseUpgrade(int index)
        {
            if (!AwaitingUpgrade) throw new InvalidOperationException("当前没有待选择的升级");
            if (index < 0 || index >= _offered.Count) throw new ArgumentOutOfRangeException("index");
            SurvivorUpgradeDef chosen = _offered[index];
            switch (chosen.Kind)
            {
                case "damage_pct":
                    DamageMultiplier += chosen.Value;
                    break;
                case "cooldown_pct":
                    CooldownMultiplier = Math.Max(0.3f, CooldownMultiplier - chosen.Value);
                    break;
                case "max_hp":
                    MaxHp += chosen.Value;
                    Hp = Math.Min(MaxHp, Hp + chosen.Value);
                    break;
                case "heal":
                    Hp = Math.Min(MaxHp, Hp + chosen.Value);
                    break;
                case "speed_pct":
                    MoveSpeed *= 1f + chosen.Value;
                    break;
                case "pickup_pct":
                    PickupRadius *= 1f + chosen.Value;
                    break;
                case "weapon":
                    AddWeapon(chosen.WeaponId);
                    break;
                case "weapon_count":
                    for (int i = 0; i < _weapons.Count; i++)
                    {
                        if (_weapons[i].Def.Id == chosen.WeaponId) _weapons[i].ExtraCount += (int)Math.Round(chosen.Value);
                    }
                    break;
            }
            PendingLevelUps = Math.Max(0, PendingLevelUps - 1);
            _offered.Clear();
            AwaitingUpgrade = false;
            if (PendingLevelUps > 0) RollOffers();
            return chosen;
        }

        /// <summary>该升级现在是否可能出现（已拥有的新武器不再出现；没有对应武器时不会出现“多一发”；满血不出现回血）。</summary>
        public bool IsUpgradeApplicable(SurvivorUpgradeDef upgrade)
        {
            if (upgrade == null) return false;
            switch (upgrade.Kind)
            {
                case "weapon": return !HasWeapon(upgrade.WeaponId);
                case "weapon_count": return HasWeapon(upgrade.WeaponId);
                case "heal": return Hp < MaxHp - 0.5f;
                default: return true;
            }
        }

        private void AddWeapon(string weaponId)
        {
            if (HasWeapon(weaponId)) return;
            SurvivorWeaponDef def = Content.FindWeapon(weaponId);
            if (def == null) return;
            _weapons.Add(new SurvivorWeaponState { Def = def, Cooldown = 0.1f });
        }

        private void RollOffers()
        {
            _offered.Clear();
            var pool = new List<SurvivorUpgradeDef>();
            for (int i = 0; i < Content.Upgrades.Count; i++)
            {
                if (IsUpgradeApplicable(Content.Upgrades[i])) pool.Add(Content.Upgrades[i]);
            }
            for (int i = pool.Count - 1; i > 0; i--)
            {
                int j = _rng.Next(i + 1);
                SurvivorUpgradeDef tmp = pool[i];
                pool[i] = pool[j];
                pool[j] = tmp;
            }
            int take = Math.Min(UpgradeChoicesPerLevel, pool.Count);
            for (int i = 0; i < take; i++) _offered.Add(pool[i]);
            if (_offered.Count > 0)
            {
                AwaitingUpgrade = true;
            }
            else
            {
                AwaitingUpgrade = false;
                PendingLevelUps = 0;
            }
        }

        private void SpawnDueWaves(float dt)
        {
            for (int i = 0; i < Content.Waves.Count; i++)
            {
                SurvivorWaveDef wave = Content.Waves[i];
                if (Time < wave.StartSecond || Time >= wave.EndSecond) continue;
                _waveTimers[i] -= dt;
                int guard = 0;
                while (_waveTimers[i] <= 0f && guard < 4)
                {
                    guard++;
                    _waveTimers[i] += wave.SpawnInterval;
                    SpawnWave(wave);
                }
                if (_waveTimers[i] > wave.SpawnInterval) _waveTimers[i] = wave.SpawnInterval;
            }
        }

        private void SpawnWave(SurvivorWaveDef wave)
        {
            SurvivorEnemyDef def = Content.FindEnemy(wave.EnemyId);
            if (def == null) return;
            for (int k = 0; k < wave.Count; k++)
            {
                if (_enemies.Count >= Content.MaxEnemies) return;
                float margin = def.Radius + 0.2f;
                Vec2 position = RandomEdgePoint(margin);
                _nextEnemyId++;
                float hp = def.Hp * wave.HpScale;
                _enemies.Add(new SurvivorEnemyState
                {
                    Id = _nextEnemyId,
                    DefId = def.Id,
                    Name = def.Name,
                    X = position.X,
                    Y = position.Y,
                    Hp = hp,
                    MaxHp = hp,
                    Speed = def.Speed,
                    Damage = def.Damage,
                    Radius = def.Radius,
                    Xp = def.Xp,
                    ColorHex = def.ColorHex,
                });
                SpawnedTotal++;
            }
        }

        private Vec2 RandomEdgePoint(float margin)
        {
            float w = Content.ArenaWidth;
            float h = Content.ArenaHeight;
            float spanX = Math.Max(0.01f, w - margin * 2f);
            float spanY = Math.Max(0.01f, h - margin * 2f);
            switch (_rng.Next(4))
            {
                case 0: return new Vec2(margin + (float)_rng.NextDouble() * spanX, margin);
                case 1: return new Vec2(margin + (float)_rng.NextDouble() * spanX, h - margin);
                case 2: return new Vec2(margin, margin + (float)_rng.NextDouble() * spanY);
                default: return new Vec2(w - margin, margin + (float)_rng.NextDouble() * spanY);
            }
        }

        private bool UpdateEnemies(float dt)
        {
            float playerRadius = Content.PlayerRadius;
            for (int i = 0; i < _enemies.Count; i++)
            {
                SurvivorEnemyState enemy = _enemies[i];
                float dx = Player.X - enemy.X;
                float dy = Player.Y - enemy.Y;
                float dist = (float)Math.Sqrt(dx * dx + dy * dy);
                float stopDistance = enemy.Radius + playerRadius;
                if (dist > stopDistance && dist > 1e-4f)
                {
                    float move = enemy.Speed * dt;
                    float maxMove = dist - stopDistance;
                    if (move > maxMove) move = maxMove;
                    enemy.X += dx / dist * move;
                    enemy.Y += dy / dist * move;
                    dist -= move;
                }
                if (enemy.ContactCooldown > 0f) enemy.ContactCooldown -= dt;
                if (dist <= stopDistance + 0.03f && enemy.ContactCooldown <= 0f && enemy.Damage > 0f)
                {
                    Hp -= enemy.Damage;
                    enemy.ContactCooldown = ContactCooldownSeconds;
                    if (Hp <= 0f)
                    {
                        Hp = 0f;
                        Defeat = true;
                        return true;
                    }
                }
            }
            return false;
        }

        private void UpdateWeapons(float dt)
        {
            for (int w = 0; w < _weapons.Count; w++)
            {
                SurvivorWeaponState state = _weapons[w];
                if (state.Cooldown > 0f) state.Cooldown -= dt;
                if (state.Cooldown > 0f) continue;

                SurvivorEnemyState target = FindNearestEnemy(Player.X, Player.Y, state.Def.Range);
                if (target == null)
                {
                    state.Cooldown = 0f;
                    continue;
                }

                int total = state.Def.Count + state.ExtraCount;
                if (total < 1) total = 1;
                float baseAngle = (float)Math.Atan2(target.Y - Player.Y, target.X - Player.X);
                float spreadRad = state.Def.SpreadDegrees * (float)Math.PI / 180f;
                float perpX = -(float)Math.Sin(baseAngle);
                float perpY = (float)Math.Cos(baseAngle);
                for (int k = 0; k < total; k++)
                {
                    float angle = baseAngle;
                    float offsetX = 0f;
                    float offsetY = 0f;
                    if (total > 1 && spreadRad > 0f)
                    {
                        angle = baseAngle + ((float)k / (total - 1) - 0.5f) * spreadRad;
                    }
                    else if (total > 1)
                    {
                        float lateral = (k - (total - 1) * 0.5f) * 0.24f;
                        offsetX = perpX * lateral;
                        offsetY = perpY * lateral;
                    }
                    float cos = (float)Math.Cos(angle);
                    float sin = (float)Math.Sin(angle);
                    _projectiles.Add(new SurvivorProjectileState
                    {
                        X = Player.X + offsetX,
                        Y = Player.Y + offsetY,
                        Vx = cos * state.Def.ProjectileSpeed,
                        Vy = sin * state.Def.ProjectileSpeed,
                        Damage = state.Def.Damage * DamageMultiplier,
                        Radius = state.Def.ProjectileRadius,
                        AoeRadius = state.Def.AoeRadius,
                        Ttl = state.Def.Range / state.Def.ProjectileSpeed + 0.05f,
                        Pierce = state.Def.Pierce,
                        ColorHex = state.Def.ColorHex,
                        HitIds = new HashSet<int>(),
                    });
                }
                state.Cooldown = Math.Max(0.05f, state.Def.CooldownSeconds * CooldownMultiplier);
            }
        }

        private SurvivorEnemyState FindNearestEnemy(float x, float y, float range)
        {
            SurvivorEnemyState best = null;
            float bestDistSq = range * range;
            for (int i = 0; i < _enemies.Count; i++)
            {
                SurvivorEnemyState enemy = _enemies[i];
                float dx = enemy.X - x;
                float dy = enemy.Y - y;
                float distSq = dx * dx + dy * dy;
                if (distSq <= bestDistSq)
                {
                    bestDistSq = distSq;
                    best = enemy;
                }
            }
            return best;
        }

        private void UpdateProjectiles(float dt)
        {
            float minX = -1.5f;
            float maxX = Content.ArenaWidth + 1.5f;
            float minY = -1.5f;
            float maxY = Content.ArenaHeight + 1.5f;
            for (int p = _projectiles.Count - 1; p >= 0; p--)
            {
                SurvivorProjectileState proj = _projectiles[p];
                proj.Ttl -= dt;
                float travel = (float)Math.Sqrt(proj.Vx * proj.Vx + proj.Vy * proj.Vy) * dt;
                int steps = Math.Max(1, (int)Math.Ceiling(travel / 0.25f));
                if (steps > 8) steps = 8;
                float stepDt = dt / steps;
                bool remove = false;
                for (int s = 0; s < steps && !remove; s++)
                {
                    proj.X += proj.Vx * stepDt;
                    proj.Y += proj.Vy * stepDt;
                    SurvivorEnemyState hit = FindHitEnemy(proj);
                    if (hit == null) continue;
                    ApplyHit(proj, hit);
                    if (proj.AoeRadius > 0f)
                    {
                        for (int e = _enemies.Count - 1; e >= 0; e--)
                        {
                            SurvivorEnemyState other = _enemies[e];
                            float dx = other.X - proj.X;
                            float dy = other.Y - proj.Y;
                            float reach = proj.AoeRadius + other.Radius;
                            if (dx * dx + dy * dy <= reach * reach) ApplyHit(proj, other);
                        }
                    }
                    if (proj.Pierce > 0) proj.Pierce--;
                    else remove = true;
                }
                if (proj.X < minX || proj.X > maxX || proj.Y < minY || proj.Y > maxY) remove = true;
                if (proj.Ttl <= 0f) remove = true;
                if (remove) _projectiles.RemoveAt(p);
            }
        }

        private SurvivorEnemyState FindHitEnemy(SurvivorProjectileState proj)
        {
            for (int i = 0; i < _enemies.Count; i++)
            {
                SurvivorEnemyState enemy = _enemies[i];
                if (enemy.Hp <= 0f || proj.HitIds.Contains(enemy.Id)) continue;
                float dx = enemy.X - proj.X;
                float dy = enemy.Y - proj.Y;
                float reach = enemy.Radius + proj.Radius;
                if (dx * dx + dy * dy <= reach * reach) return enemy;
            }
            return null;
        }

        private void ApplyHit(SurvivorProjectileState proj, SurvivorEnemyState enemy)
        {
            if (enemy == null || enemy.Hp <= 0f) return;
            if (proj.HitIds.Contains(enemy.Id)) return;
            proj.HitIds.Add(enemy.Id);
            enemy.Hp -= proj.Damage;
            if (enemy.Hp <= 0f)
            {
                enemy.Hp = 0f;
                Kills++;
                _pickups.Add(new SurvivorPickupState { X = enemy.X, Y = enemy.Y, Value = enemy.Xp });
                _enemies.Remove(enemy);
            }
        }

        private void UpdatePickups()
        {
            float radiusSq = PickupRadius * PickupRadius;
            for (int i = _pickups.Count - 1; i >= 0; i--)
            {
                SurvivorPickupState pickup = _pickups[i];
                float dx = pickup.X - Player.X;
                float dy = pickup.Y - Player.Y;
                if (dx * dx + dy * dy > radiusSq) continue;
                _pickups.RemoveAt(i);
                Xp += pickup.Value;
                CheckLevelUp();
            }
        }

        private void CheckLevelUp()
        {
            while (Xp >= XpToNext && Level < MaxLevel)
            {
                Xp -= XpToNext;
                Level++;
                PendingLevelUps++;
                XpToNext = XpForLevel(Level);
            }
            if (Level >= MaxLevel) Xp = 0;
            if (PendingLevelUps > 0 && !AwaitingUpgrade && !IsOver) RollOffers();
        }

        private static float Clamp(float value, float min, float max)
        {
            if (value < min) return min;
            if (value > max) return max;
            return value;
        }
    }
}