using System;
using System.Collections.Generic;

namespace GameHarness.Tower
{
    public sealed class TowerState
    {
        public TowerDef Def;
        public int CellX;
        public int CellY;
        public float X;
        public float Y;
        public float Cooldown;
        public int Shots;
        public int Kills;
        public int DamageDealt;
    }

    public sealed class TowerEnemyState
    {
        public int Id;
        public TowerEnemyDef Def;
        public float X;
        public float Y;
        public float Hp;
        public float MaxHp;
        public float Speed;
        public float Traveled;
        public int WaypointIndex;
        public float SlowFactor = 1f;
        public float SlowTimer = 0f;
    }

    /// <summary>
    /// 塔防切片的一局规则（纯 C#、无 UnityEngine 依赖、固定步长可无头跑）：
    /// 敌人沿固定 waypoints 路径前进；塔自动索敌（优先走得最远的敌人）、按冷却造成伤害并击杀给钱；
    /// 玩家花金币在非路径格建塔；敌人走到终点扣基地生命；全部波次清完胜利，基地生命归零失败。
    /// </summary>
    public sealed class TowerRun
    {
        public TowerContent Content { get; private set; }
        public int Seed { get; private set; }
        public float Time { get; private set; }
        public float Gold { get; private set; }
        public int BaseHp { get; private set; }
        public int MaxBaseHp { get; private set; }
        public int Kills { get; private set; }
        public int Leaked { get; private set; }
        public int SpawnedTotal { get; private set; }
        public bool Victory { get; private set; }
        public bool Defeat { get; private set; }
        public bool IsOver { get { return Victory || Defeat; } }
        public string LastError { get; private set; }
        public int CurrentWave { get { return Math.Min(_waveIndex + 1, Content.Waves.Count); } }
        public int TotalWaves { get { return Content.Waves.Count; } }
        public bool WaveActive { get { return _waveActive; } }
        public IReadOnlyList<TowerState> Towers { get { return _towers; } }
        public IReadOnlyList<TowerEnemyState> Enemies { get { return _enemies; } }

        private readonly List<TowerState> _towers = new List<TowerState>();
        private readonly List<TowerEnemyState> _enemies = new List<TowerEnemyState>();
        private readonly List<float> _groupNextSpawn = new List<float>();
        private readonly List<int> _groupSpawned = new List<int>();
        private int _waveIndex = 0;
        private bool _waveActive = false;
        private float _waveDelayLeft = 0f;
        private float _waveElapsed = 0f;
        private int _nextEnemyId = 1;

        public TowerRun(int seed, TowerContent content)
        {
            if (content == null) throw new ArgumentNullException("content");
            Seed = seed;
            Content = content;
            Gold = content.StartGold;
            BaseHp = content.BaseHp;
            MaxBaseHp = content.BaseHp;
            _waveIndex = 0;
            _waveActive = false;
            _waveDelayLeft = content.Waves.Count > 0 ? content.Waves[0].Delay : 0f;
            LastError = "";
        }

        public TowerState TowerAt(int x, int y)
        {
            for (int i = 0; i < _towers.Count; i++)
            {
                if (_towers[i].CellX == x && _towers[i].CellY == y) return _towers[i];
            }
            return null;
        }

        public bool CanBuildTower(int x, int y, string towerId, out string reason)
        {
            reason = "";
            if (IsOver) { reason = "这一局已经结束了"; return false; }
            TowerDef def = Content.FindTower(towerId);
            if (def == null) { reason = "没有这种塔：" + towerId; return false; }
            if (x < 0 || y < 0 || x >= Content.MapWidth || y >= Content.MapHeight) { reason = "格子超出地图范围"; return false; }
            if (Content.IsPathCell(x, y)) { reason = "不能建在敌人走的路径上"; return false; }
            if (TowerAt(x, y) != null) { reason = "这个格子已经有塔了"; return false; }
            if (Gold < def.Cost) { reason = "金币不够（需要 " + def.Cost + "，现在 " + Gold + "）"; return false; }
            return true;
        }

        public bool TryBuildTower(int x, int y, string towerId)
        {
            string reason;
            if (!CanBuildTower(x, y, towerId, out reason))
            {
                LastError = reason;
                return false;
            }
            TowerDef def = Content.FindTower(towerId);
            Gold -= def.Cost;
            _towers.Add(new TowerState
            {
                Def = def,
                CellX = x,
                CellY = y,
                X = x + 0.5f,
                Y = y + 0.5f,
                Cooldown = 0f,
            });
            LastError = "";
            return true;
        }

        public void Tick(float dt)
        {
            if (IsOver) return;
            if (dt <= 0f) return;
            if (dt > 0.1f) dt = 0.1f;
            Time += dt;
            if (!_waveActive)
            {
                _waveDelayLeft -= dt;
                if (_waveDelayLeft > 0f) return;
                ActivateWave();
            }
            if (_waveActive) UpdateSpawning(dt);
            if (IsOver) return;
            UpdateEnemies(dt);
            if (IsOver) return;
            UpdateTowers(dt);
            if (IsOver) return;
            CheckWaveCleared();
        }

        private void ActivateWave()
        {
            TowerWaveDef wave = Content.Waves[_waveIndex];
            _waveActive = true;
            _waveElapsed = 0f;
            _groupNextSpawn.Clear();
            _groupSpawned.Clear();
            for (int i = 0; i < wave.Groups.Count; i++)
            {
                _groupNextSpawn.Add(wave.Groups[i].Delay);
                _groupSpawned.Add(0);
            }
        }

        private void UpdateSpawning(float dt)
        {
            TowerWaveDef wave = Content.Waves[_waveIndex];
            _waveElapsed += dt;
            for (int g = 0; g < wave.Groups.Count; g++)
            {
                TowerWaveGroupDef group = wave.Groups[g];
                while (_groupSpawned[g] < group.Count && _waveElapsed >= _groupNextSpawn[g])
                {
                    SpawnEnemy(group.EnemyId, wave.HpScale);
                    _groupSpawned[g] += 1;
                    _groupNextSpawn[g] += group.Interval;
                }
            }
        }

        private void SpawnEnemy(string enemyId, float hpScale)
        {
            TowerEnemyDef def = Content.FindEnemy(enemyId);
            if (def == null) return;
            float hp = (float)Math.Round(def.Hp * hpScale);
            if (hp < 1f) hp = 1f;
            TowerVec2 start = Content.Waypoints[0];
            _enemies.Add(new TowerEnemyState
            {
                Id = _nextEnemyId++,
                Def = def,
                X = start.X,
                Y = start.Y,
                Hp = hp,
                MaxHp = hp,
                Speed = def.Speed,
                Traveled = 0f,
                WaypointIndex = 1,
                SlowFactor = 1f,
                SlowTimer = 0f,
            });
            SpawnedTotal += 1;
        }

        private void UpdateEnemies(float dt)
        {
            for (int i = _enemies.Count - 1; i >= 0; i--)
            {
                TowerEnemyState e = _enemies[i];
                if (e.SlowTimer > 0f)
                {
                    e.SlowTimer -= dt;
                    if (e.SlowTimer <= 0f)
                    {
                        e.SlowTimer = 0f;
                        e.SlowFactor = 1f;
                    }
                }
                float remaining = e.Speed * e.SlowFactor * dt;
                while (remaining > 0f && e.WaypointIndex < Content.Waypoints.Count)
                {
                    TowerVec2 target = Content.Waypoints[e.WaypointIndex];
                    float dx = target.X - e.X;
                    float dy = target.Y - e.Y;
                    float dist = (float)Math.Sqrt(dx * dx + dy * dy);
                    if (dist <= remaining || dist < 0.00001f)
                    {
                        e.X = target.X;
                        e.Y = target.Y;
                        e.Traveled += dist;
                        remaining -= dist;
                        e.WaypointIndex += 1;
                    }
                    else
                    {
                        float step = remaining / dist;
                        e.X += dx * step;
                        e.Y += dy * step;
                        e.Traveled += remaining;
                        remaining = 0f;
                    }
                }
                if (e.WaypointIndex >= Content.Waypoints.Count)
                {
                    _enemies.RemoveAt(i);
                    Leaked += 1;
                    BaseHp -= e.Def.LeakDamage;
                    if (BaseHp <= 0)
                    {
                        BaseHp = 0;
                        Defeat = true;
                        return;
                    }
                }
            }
        }

        private void UpdateTowers(float dt)
        {
            for (int t = 0; t < _towers.Count; t++)
            {
                TowerState tower = _towers[t];
                if (tower.Cooldown > 0f)
                {
                    tower.Cooldown -= dt;
                    if (tower.Cooldown > 0f) continue;
                }
                TowerEnemyState target = null;
                float rangeSq = tower.Def.Range * tower.Def.Range;
                for (int i = 0; i < _enemies.Count; i++)
                {
                    TowerEnemyState e = _enemies[i];
                    float dx = e.X - tower.X;
                    float dy = e.Y - tower.Y;
                    if (dx * dx + dy * dy > rangeSq) continue;
                    if (target == null || e.Traveled > target.Traveled) target = e;
                }
                if (target == null) continue;

                int dealt = Math.Min(tower.Def.Damage, (int)Math.Ceiling(target.Hp));
                target.Hp -= tower.Def.Damage;
                tower.Shots += 1;
                tower.DamageDealt += dealt;
                tower.Cooldown = tower.Def.CooldownSeconds;
                if (tower.Def.SlowFactor < 1f && tower.Def.SlowSeconds > 0f)
                {
                    if (tower.Def.SlowFactor < target.SlowFactor) target.SlowFactor = tower.Def.SlowFactor;
                    if (tower.Def.SlowSeconds > target.SlowTimer) target.SlowTimer = tower.Def.SlowSeconds;
                }
                if (target.Hp <= 0f)
                {
                    KillEnemy(target);
                    tower.Kills += 1;
                }
            }
        }

        private void KillEnemy(TowerEnemyState enemy)
        {
            int index = _enemies.IndexOf(enemy);
            if (index < 0) return;
            _enemies.RemoveAt(index);
            Kills += 1;
            Gold += enemy.Def.Reward;
        }

        private void CheckWaveCleared()
        {
            if (!_waveActive) return;
            TowerWaveDef wave = Content.Waves[_waveIndex];
            for (int g = 0; g < wave.Groups.Count; g++)
            {
                if (_groupSpawned[g] < wave.Groups[g].Count) return;
            }
            if (_enemies.Count > 0) return;
            if (_waveIndex >= Content.Waves.Count - 1)
            {
                Victory = true;
                _waveActive = false;
                return;
            }
            _waveIndex += 1;
            _waveActive = false;
            _waveElapsed = 0f;
            _waveDelayLeft = Content.Waves[_waveIndex].Delay;
        }
    }
}