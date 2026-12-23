using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using GameHarness.Game;
using GameHarness.MetaSave;
using UnityEngine;

namespace GameHarness.Presentation
{
    /// <summary>
    /// Placeholder IMGUI presentation for the first playable slice.
    /// All rules live in GridRun; this class only renders state and forwards input.
    /// </summary>
    public sealed class GridGameApp : MonoBehaviour
    {
        private const float VirtualWidth = 1280f;
        private const float VirtualHeight = 720f;
        private const float CellSize = 84f;
        private const float CellGap = 6f;
        private const float GridLeft = 44f;
        private const float GridTop = 108f;

        private GridRun _run;
        private GridContent _content;
        private string _contentSource = "unknown";
        private readonly System.Random _seedSource = new System.Random();
        private string _toast = "";
        private float _toastUntil;
        private Font _font;
        private bool _stylesReady;
        private GUIStyle _titleStyle;
        private GUIStyle _subtitleStyle;
        private GUIStyle _hudStyle;
        private GUIStyle _labelStyle;
        private GUIStyle _smallStyle;
        private GUIStyle _rosterStyle;
        private GUIStyle _cellStyle;
        private GUIStyle _buttonStyle;
        private GUIStyle _upgradeStyle;
        private GUIStyle _bigTitleStyle;
        private GUIStyle _floatStyle;

        private struct EnemySnapshot
        {
            public EnemyState Enemy;
            public int X;
            public int Y;
            public int Hp;
        }

        private struct FloatText
        {
            public string Text;
            public Vector2 Position;
            public Color Color;
            public float Start;
            public float Duration;
        }

        private readonly List<FloatText> _floatTexts = new List<FloatText>();
        private float _shakeUntil;
        private float _hurtFlashUntil;
        private float _enemyFlashUntil;
        private int _enemyFlashX = -1;
        private int _enemyFlashY = -1;
        private MetaRecord _meta;
        private string _metaPath;
        private bool _runRecorded;
        private bool _newBestFloor;
        private bool _newBestKills;
        private bool _newBestWinSteps;

        private void Awake()
        {
            _font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei", "Arial" }, 18);
            _metaPath = MetaProgressStore.DefaultPath(Application.persistentDataPath, "gridrun-meta.txt");
            _meta = MetaProgressStore.LoadOrCreate(_metaPath);
            _content = LoadContent();
            Restart();
        }

        private GridContent LoadContent()
        {
            try
            {
                TextAsset asset = Resources.Load<TextAsset>("grid-content");
                if (asset == null)
                {
                    _contentSource = "default-missing";
                    Debug.LogWarning("[GameHarness] grid-content-fallback id=gridrun-default reason=missing-asset");
                    return GridContent.CreateDefault();
                }
                GridContent content = GridContent.Parse(asset.text);
                _contentSource = "resources";
                Debug.Log($"[GameHarness] grid-content-loaded id={content.Id} schemaVersion={content.SchemaVersion} source=resources");
                return content;
            }
            catch (Exception error)
            {
                _contentSource = "default-fallback";
                Debug.LogWarning($"[GameHarness] grid-content-fallback id=gridrun-default reason=parse-error detail={error.Message}");
                return GridContent.CreateDefault();
            }
        }

        private void Start()
        {
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "-gh-smoke") >= 0)
            {
                StartCoroutine(SmokeRoutine());
            }
        }

        private IEnumerator SmokeRoutine()
        {
            yield return null;
            yield return null;
            if (_run != null && !_run.IsOver && !_run.AwaitingUpgrade)
            {
                _run.Wait();
            }
            int enemyHpTotal = 0;
            var enemyNames = new List<string>();
            foreach (EnemyState enemy in _run.Enemies)
            {
                enemyHpTotal += enemy.MaxHp;
                enemyNames.Add(enemy.Name);
            }
            Debug.Log($"[GameHarness] smoke-ok seed={_run.Seed} floor={_run.Floor} hp={_run.Hp}/{_run.MaxHp} enemies={_run.Enemies.Count} enemyHp={enemyHpTotal} enemyNames={string.Join("|", enemyNames)} exit=({_run.Exit.X},{_run.Exit.Y}) content={_content.Id} contentSource={_contentSource}");
            Application.Quit(0);
        }

        private void Restart()
        {
            int seed = _seedSource.Next(1, 999999);
            _run = new GridRun(seed, _content ?? GridContent.CreateDefault());
            _toast = "";
            _toastUntil = 0f;
            _floatTexts.Clear();
            _shakeUntil = 0f;
            _hurtFlashUntil = 0f;
            _enemyFlashUntil = 0f;
            _enemyFlashX = -1;
            _enemyFlashY = -1;
            _runRecorded = false;
            _newBestFloor = false;
            _newBestKills = false;
            _newBestWinSteps = false;
        }

        private void Update()
        {
            if (_run == null) return;

            float now = Time.unscaledTime;
            for (int i = _floatTexts.Count - 1; i >= 0; i--)
            {
                if (now - _floatTexts[i].Start > _floatTexts[i].Duration) _floatTexts.RemoveAt(i);
            }
            RecordRunIfFinished();

            if (Input.GetKeyDown(KeyCode.R))
            {
                Restart();
                return;
            }

            if (_run.AwaitingUpgrade)
            {
                if (Input.GetKeyDown(KeyCode.Alpha1) || Input.GetKeyDown(KeyCode.Keypad1)) ChooseUpgrade(0);
                else if (Input.GetKeyDown(KeyCode.Alpha2) || Input.GetKeyDown(KeyCode.Keypad2)) ChooseUpgrade(1);
                else if (Input.GetKeyDown(KeyCode.Alpha3) || Input.GetKeyDown(KeyCode.Keypad3)) ChooseUpgrade(2);
                return;
            }

            if (_run.IsOver) return;

            if (Input.GetKeyDown(KeyCode.UpArrow) || Input.GetKeyDown(KeyCode.W)) DoMove(Direction.Up);
            else if (Input.GetKeyDown(KeyCode.DownArrow) || Input.GetKeyDown(KeyCode.S)) DoMove(Direction.Down);
            else if (Input.GetKeyDown(KeyCode.LeftArrow) || Input.GetKeyDown(KeyCode.A)) DoMove(Direction.Left);
            else if (Input.GetKeyDown(KeyCode.RightArrow) || Input.GetKeyDown(KeyCode.D)) DoMove(Direction.Right);
            else if (Input.GetKeyDown(KeyCode.Space)) DoWait();
        }

        private void DoMove(Direction direction)
        {
            if (_run.IsOver || _run.AwaitingUpgrade) return;
            RunTrackedAction(() => _run.Move(direction));
        }

        private void DoWait()
        {
            if (_run.IsOver || _run.AwaitingUpgrade) return;
            RunTrackedAction(() => _run.Wait());
        }

        private void ChooseUpgrade(int index)
        {
            if (_run == null || !_run.AwaitingUpgrade) return;
            if (index < 0 || index >= _run.Offered.Count) return;
            UpgradeOption chosen = _run.ChooseUpgrade(index);
            _toast = $"获得强化：{chosen.Name}";
            _toastUntil = Time.unscaledTime + 2.2f;
        }

        private List<EnemySnapshot> CaptureEnemies()
        {
            var snapshot = new List<EnemySnapshot>(_run.Enemies.Count);
            for (int i = 0; i < _run.Enemies.Count; i++)
            {
                EnemyState enemy = _run.Enemies[i];
                snapshot.Add(new EnemySnapshot { Enemy = enemy, X = enemy.X, Y = enemy.Y, Hp = enemy.Hp });
            }
            return snapshot;
        }

        /// <summary>
        /// Runs one rules action and turns state deltas into presentation feedback:
        /// damage numbers, hit flashes, subtle screen shake, and an exit-unlocked toast.
        /// </summary>
        private void RunTrackedAction(Func<bool> action)
        {
            int hpBefore = _run.Hp;
            int enemiesBefore = _run.Enemies.Count;
            List<EnemySnapshot> before = CaptureEnemies();
            bool changed = action();
            if (!changed) return;

            float now = Time.unscaledTime;
            for (int i = 0; i < before.Count; i++)
            {
                EnemySnapshot old = before[i];
                int newHp = 0;
                bool stillAlive = false;
                for (int j = 0; j < _run.Enemies.Count; j++)
                {
                    EnemyState current = _run.Enemies[j];
                    if (ReferenceEquals(current, old.Enemy))
                    {
                        newHp = current.Hp;
                        stillAlive = true;
                        break;
                    }
                }
                if (newHp < old.Hp)
                {
                    int damage = old.Hp - newHp;
                    AddFloatText($"-{damage}", CellCenter(old.X, old.Y), new Color(1f, 0.86f, 0.35f));
                    _enemyFlashX = old.X;
                    _enemyFlashY = old.Y;
                    _enemyFlashUntil = now + 0.18f;
                }
                if (!stillAlive)
                {
                    // Enemy died: leave the flash on its last cell for a beat.
                    _enemyFlashX = old.X;
                    _enemyFlashY = old.Y;
                    _enemyFlashUntil = now + 0.18f;
                }
            }

            if (_run.Hp < hpBefore)
            {
                int damage = hpBefore - _run.Hp;
                AddFloatText($"-{damage}", CellCenter(_run.Player.X, _run.Player.Y), new Color(1f, 0.36f, 0.32f));
                _hurtFlashUntil = now + 0.25f;
                _shakeUntil = now + 0.20f;
            }

            if (enemiesBefore > 0 && _run.Enemies.Count == 0 && !_run.AwaitingUpgrade && !_run.IsOver)
            {
                _toast = "敌人已清空，出口已开启！";
                _toastUntil = now + 2.5f;
            }

            RecordRunIfFinished();
        }

        private void RecordRunIfFinished()
        {
            if (_run == null || !_run.IsOver || _runRecorded) return;
            _runRecorded = true;

            _newBestFloor = _run.Floor > _meta.BestFloor;
            _newBestKills = _run.Kills > _meta.BestKills;
            _newBestWinSteps = _run.Victory && (_meta.BestWinSteps <= 0 || _run.Steps < _meta.BestWinSteps);
            _meta.RecordRun(_run.Victory, _run.Floor, _run.Kills, _run.Steps);
            try
            {
                MetaProgressStore.Save(_metaPath, _meta);
            }
            catch (Exception error)
            {
                Debug.LogWarning($"[GameHarness] meta-save-failed path={_metaPath} {error.Message}");
            }
        }

        private void AddFloatText(string text, Vector2 position, Color color)
        {
            _floatTexts.Add(new FloatText
            {
                Text = text,
                Position = position,
                Color = color,
                Start = Time.unscaledTime,
                Duration = 0.85f,
            });
        }

        private void OnCellClicked(int x, int y)
        {
            if (_run.IsOver || _run.AwaitingUpgrade) return;
            int dx = x - _run.Player.X;
            int dy = y - _run.Player.Y;
            if (Mathf.Abs(dx) + Mathf.Abs(dy) != 1)
            {
                _toast = "只能点击相邻格子，或用方向键 / WASD 移动。";
                _toastUntil = Time.unscaledTime + 2.5f;
                return;
            }
            if (dx == 1) DoMove(Direction.Right);
            else if (dx == -1) DoMove(Direction.Left);
            else if (dy == 1) DoMove(Direction.Up);
            else DoMove(Direction.Down);
        }

        private void EnsureStyles()
        {
            if (_stylesReady) return;
            _stylesReady = true;
            Font font = _font != null ? _font : GUI.skin.font;

            _titleStyle = NewLabelStyle(font, 28, FontStyle.Bold, new Color(0.95f, 0.97f, 1f));
            _subtitleStyle = NewLabelStyle(font, 17, FontStyle.Normal, new Color(0.68f, 0.76f, 0.9f));
            _hudStyle = NewLabelStyle(font, 20, FontStyle.Bold, new Color(0.95f, 0.97f, 1f));
            _labelStyle = NewLabelStyle(font, 16, FontStyle.Normal, new Color(0.9f, 0.93f, 0.98f));
            _labelStyle.wordWrap = true;
            _smallStyle = NewLabelStyle(font, 15, FontStyle.Normal, new Color(0.82f, 0.87f, 0.95f));
            _smallStyle.wordWrap = false;
            _rosterStyle = NewLabelStyle(font, 15, FontStyle.Normal, new Color(0.86f, 0.90f, 0.97f));
            _rosterStyle.wordWrap = true;
            _rosterStyle.alignment = TextAnchor.UpperLeft;
            _bigTitleStyle = NewLabelStyle(font, 42, FontStyle.Bold, Color.white);
            _bigTitleStyle.alignment = TextAnchor.MiddleCenter;
            _floatStyle = NewLabelStyle(font, 24, FontStyle.Bold, Color.white);
            _floatStyle.alignment = TextAnchor.MiddleCenter;

            _cellStyle = NewButtonStyle(font, 17, FontStyle.Bold, TextAnchor.MiddleCenter);
            _cellStyle.wordWrap = true;
            _buttonStyle = NewButtonStyle(font, 19, FontStyle.Bold, TextAnchor.MiddleCenter);
            _upgradeStyle = NewButtonStyle(font, 18, FontStyle.Bold, TextAnchor.MiddleLeft);
            _upgradeStyle.wordWrap = true;
            _upgradeStyle.padding = new RectOffset(18, 12, 10, 10);
        }

        private static GUIStyle NewLabelStyle(Font font, int size, FontStyle fontStyle, Color color)
        {
            var style = new GUIStyle(GUI.skin.label)
            {
                font = font,
                fontSize = size,
                fontStyle = fontStyle,
                alignment = TextAnchor.MiddleLeft,
                wordWrap = false,
                richText = false,
            };
            style.normal.textColor = color;
            style.hover.textColor = color;
            style.active.textColor = color;
            style.focused.textColor = color;
            return style;
        }

        private static GUIStyle NewButtonStyle(Font font, int size, FontStyle fontStyle, TextAnchor alignment)
        {
            var style = new GUIStyle(GUI.skin.button)
            {
                font = font,
                fontSize = size,
                fontStyle = fontStyle,
                alignment = alignment,
                wordWrap = true,
                richText = false,
            };
            style.normal.background = Texture2D.whiteTexture;
            style.hover.background = Texture2D.whiteTexture;
            style.active.background = Texture2D.whiteTexture;
            style.focused.background = Texture2D.whiteTexture;
            style.normal.textColor = Color.white;
            style.hover.textColor = Color.white;
            style.active.textColor = Color.white;
            style.focused.textColor = Color.white;
            return style;
        }

        private static void DrawRect(Rect rect, Color color)
        {
            Color previous = GUI.color;
            GUI.color = color;
            GUI.DrawTexture(rect, Texture2D.whiteTexture);
            GUI.color = previous;
        }

        private void OnGUI()
        {
            if (_run == null) return;
            EnsureStyles();

            float scale = Mathf.Min(Screen.width / VirtualWidth, Screen.height / VirtualHeight);
            if (scale <= 0f) scale = 1f;
            float offsetX = (Screen.width - VirtualWidth * scale) * 0.5f;
            float offsetY = (Screen.height - VirtualHeight * scale) * 0.5f;
            float now = Time.unscaledTime;
            if (now < _shakeUntil)
            {
                float strength = Mathf.Clamp01((_shakeUntil - now) / 0.20f);
                offsetX += Mathf.Sin(now * 95f) * 5f * strength;
                offsetY += Mathf.Cos(now * 110f) * 3f * strength;
            }
            Matrix4x4 previousMatrix = GUI.matrix;
            GUI.matrix = Matrix4x4.TRS(new Vector3(offsetX, offsetY, 0f), Quaternion.identity, new Vector3(scale, scale, 1f));

            DrawBackground();
            DrawHeader();
            DrawGrid();
            DrawStatusFeedback();
            DrawFloatTexts();
            DrawSidePanel();
            DrawFooter();

            if (_run.AwaitingUpgrade) DrawUpgradeOverlay();
            if (_run.Victory || _run.Defeat) DrawEndOverlay();

            GUI.matrix = previousMatrix;
        }

        private void DrawBackground()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.055f, 0.075f, 0.12f, 1f));
            // Subtle vertical band behind the grid.
            DrawRect(new Rect(20f, 88f, 582f, 542f), new Color(0.08f, 0.11f, 0.18f, 1f));
        }

        private void DrawHeader()
        {
            GUI.Label(new Rect(GridLeft, 20f, 760f, 38f), "格子肉鸽 · 第一切片", _titleStyle);
            GUI.Label(new Rect(GridLeft, 60f, 900f, 24f),
                $"第 {_run.Floor} / {_run.MaxFloor} 层  ·  清空敌人后走到出口  ·  种子 #{_run.Seed}", _subtitleStyle);
        }

        private Rect CellRect(int x, int y)
        {
            // Screen y grows downward; grid y grows upward so Up = row toward the top.
            int rowFromTop = _run.Height - 1 - y;
            return new Rect(
                GridLeft + x * (CellSize + CellGap),
                GridTop + rowFromTop * (CellSize + CellGap),
                CellSize,
                CellSize);
        }

        private Vector2 CellCenter(int x, int y)
        {
            Rect rect = CellRect(x, y);
            return new Vector2(rect.x + rect.width * 0.5f, rect.y + rect.height * 0.5f);
        }

        private void DrawGrid()
        {
            bool interactive = !_run.IsOver && !_run.AwaitingUpgrade;
            for (int y = 0; y < _run.Height; y++)
            {
                for (int x = 0; x < _run.Width; x++)
                {
                    Rect rect = CellRect(x, y);

                    Color color;
                    string text;
                    Color textColor = Color.white;
                    bool isExit = x == _run.Exit.X && y == _run.Exit.Y;
                    bool isPlayer = x == _run.Player.X && y == _run.Player.Y;
                    EnemyState enemy = EnemyAt(x, y);

                    if (isPlayer)
                    {
                        color = new Color(0.16f, 0.45f, 0.86f);
                        text = $"你\nHP {_run.Hp}";
                    }
                    else if (enemy != null)
                    {
                        color = enemy.Name == "重甲兽" ? new Color(0.78f, 0.30f, 0.22f) : new Color(0.16f, 0.56f, 0.34f);
                        text = $"{enemy.Name}\n{enemy.Hp} HP";
                    }
                    else if (isExit)
                    {
                        if (_run.ExitOpen)
                        {
                            color = new Color(0.72f, 0.52f, 0.12f);
                            text = "出口\n已开启";
                            textColor = new Color(0.07f, 0.06f, 0.03f);
                        }
                        else
                        {
                            color = new Color(0.28f, 0.32f, 0.40f);
                            text = "出口\n封锁";
                            textColor = new Color(0.76f, 0.80f, 0.88f);
                        }
                    }
                    else
                    {
                        color = new Color(0.13f, 0.18f, 0.28f);
                        text = "";
                    }

                    bool previousEnabled = GUI.enabled;
                    GUI.enabled = interactive;
                    Color previousBg = GUI.backgroundColor;
                    Color previousContent = GUI.contentColor;
                    GUI.backgroundColor = color;
                    GUI.contentColor = textColor;
                    if (GUI.Button(rect, text, _cellStyle)) OnCellClicked(x, y);
                    GUI.backgroundColor = previousBg;
                    GUI.contentColor = previousContent;
                    GUI.enabled = previousEnabled;
                }
            }

            // Wait button under the grid.
            DrawActionButton(new Rect(GridLeft, 646f, 250f, 44f), "等待一回合 (Space)", new Color(0.22f, 0.30f, 0.46f), DoWait);

            if (!string.IsNullOrEmpty(_toast) && Time.unscaledTime < _toastUntil)
            {
                Color previous = GUI.color;
                GUI.color = new Color(1f, 0.88f, 0.55f, 1f);
                GUI.Label(new Rect(GridLeft, 614f, 540f, 24f), _toast, _subtitleStyle);
                GUI.color = previous;
            }
        }

        private static void DrawBorder(Rect rect, Color color, float thickness)
        {
            DrawRect(new Rect(rect.x, rect.y, rect.width, thickness), color);
            DrawRect(new Rect(rect.x, rect.yMax - thickness, rect.width, thickness), color);
            DrawRect(new Rect(rect.x, rect.y, thickness, rect.height), color);
            DrawRect(new Rect(rect.xMax - thickness, rect.y, thickness, rect.height), color);
        }

        private void DrawStatusFeedback()
        {
            float now = Time.unscaledTime;
            if (_run.Hp < _run.MaxHp * 0.25f && !_run.IsOver)
            {
                // Low-HP warning vignette.
                float pulse = 0.10f + 0.05f * Mathf.Sin(now * 5f);
                DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.82f, 0.10f, 0.10f, pulse));
            }

            if (_enemyFlashX >= 0 && now < _enemyFlashUntil)
            {
                float alpha = Mathf.Clamp01((_enemyFlashUntil - now) / 0.18f) * 0.9f;
                DrawBorder(CellRect(_enemyFlashX, _enemyFlashY), new Color(1f, 0.90f, 0.50f, alpha), 5f);
            }

            if (now < _hurtFlashUntil)
            {
                float alpha = Mathf.Clamp01((_hurtFlashUntil - now) / 0.25f) * 0.95f;
                DrawBorder(CellRect(_run.Player.X, _run.Player.Y), new Color(1f, 0.28f, 0.24f, alpha), 6f);
                DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.85f, 0.06f, 0.05f, alpha * 0.08f));
            }
        }

        private void DrawFloatTexts()
        {
            if (_floatTexts.Count == 0) return;
            float now = Time.unscaledTime;
            for (int i = 0; i < _floatTexts.Count; i++)
            {
                FloatText item = _floatTexts[i];
                float t = Mathf.Clamp01((now - item.Start) / item.Duration);
                float alpha = 1f - t * t;
                float y = item.Position.y - 14f - t * 34f;
                Color previous = GUI.color;
                GUI.color = new Color(item.Color.r, item.Color.g, item.Color.b, alpha);
                GUI.Label(new Rect(item.Position.x - 70f, y, 140f, 30f), item.Text, _floatStyle);
                GUI.color = previous;
            }
        }

        private void DrawSidePanel()
        {
            float left = 638f;
            float top = 88f;
            float width = 600f;
            DrawRect(new Rect(left, top, width, 548f), new Color(0.075f, 0.105f, 0.17f, 1f));

            GUI.Label(new Rect(left + 22f, top + 16f, width - 44f, 30f),
                $"HP {_run.Hp}/{_run.MaxHp}     攻击 {_run.Attack}     击杀回复 {_run.HealOnKill}", _hudStyle);
            GUI.Label(new Rect(left + 22f, top + 46f, width - 44f, 24f),
                $"层数 {_run.Floor}/{_run.MaxFloor}     击杀 {_run.Kills}     步数 {_run.Steps}", _labelStyle);

            // HP bar.
            float barX = left + 22f;
            float barY = top + 80f;
            float barW = width - 44f;
            DrawRect(new Rect(barX, barY, barW, 14f), new Color(0.16f, 0.19f, 0.27f, 1f));
            float hpRatio = _run.MaxHp > 0 ? Mathf.Clamp01((float)_run.Hp / _run.MaxHp) : 0f;
            Color hpColor = hpRatio > 0.5f ? new Color(0.20f, 0.72f, 0.42f) : hpRatio > 0.25f ? new Color(0.88f, 0.66f, 0.18f) : new Color(0.84f, 0.27f, 0.25f);
            DrawRect(new Rect(barX, barY, barW * hpRatio, 14f), hpColor);

            // Enemy roster: give wrapped summaries enough room so they never collide with the log title.
            GUI.Label(new Rect(left + 22f, top + 108f, width - 44f, 66f), BuildEnemySummary(), _rosterStyle);

            // Log.
            GUI.Label(new Rect(left + 22f, top + 184f, width - 44f, 24f), "行动日志", _subtitleStyle);
            int count = _run.Log.Count;
            int start = Mathf.Max(0, count - 9);
            float logY = top + 214f;
            for (int i = start; i < count; i++)
            {
                GUI.Label(new Rect(left + 22f, logY, width - 44f, 22f), _run.Log[i], _smallStyle);
                logY += 22f;
            }

            // Restart button.
            DrawActionButton(new Rect(left + 22f, top + 486f, 200f, 42f), "重新开始 (R)", new Color(0.38f, 0.25f, 0.28f), Restart);
        }

        private void DrawFooter()
        {
            GUI.Label(new Rect(GridLeft, 694f, 1180f, 20f),
                "操作：方向键 / WASD 或点击相邻格移动 · 撞向敌人攻击 · 空格等待 · 数字键 1–3 选升级 · R 重新开始",
                _subtitleStyle);
        }

        private void DrawActionButton(Rect rect, string label, Color color, Action onClick)
        {
            Color previousBg = GUI.backgroundColor;
            Color previousContent = GUI.contentColor;
            GUI.backgroundColor = color;
            GUI.contentColor = Color.white;
            if (GUI.Button(rect, label, _buttonStyle)) onClick?.Invoke();
            GUI.backgroundColor = previousBg;
            GUI.contentColor = previousContent;
        }

        private void DrawUpgradeOverlay()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.72f));
            var card = new Rect(650f, 156f, 570f, 410f);
            DrawRect(card, new Color(0.09f, 0.12f, 0.20f, 1f));
            DrawRect(new Rect(card.x, card.y, card.width, 4f), new Color(0.86f, 0.66f, 0.24f, 1f));
            GUI.Label(new Rect(card.x + 26f, card.y + 22f, card.width - 52f, 34f),
                $"第 {_run.Floor} 层出口 · 三选一升级", _titleStyle);
            GUI.Label(new Rect(card.x + 26f, card.y + 62f, card.width - 52f, 24f),
                "选择一项强化，然后进入下一层。", _subtitleStyle);

            Color[] colors =
            {
                new Color(0.16f, 0.42f, 0.80f),
                new Color(0.16f, 0.54f, 0.36f),
                new Color(0.70f, 0.42f, 0.16f),
            };
            for (int i = 0; i < _run.Offered.Count && i < 3; i++)
            {
                UpgradeOption option = _run.Offered[i];
                var rect = new Rect(card.x + 30f, card.y + 100f + i * 86f, card.width - 60f, 72f);
                DrawActionButton(rect, $"{i + 1}.  {option.Name}\n     {option.Description}", colors[i], () => ChooseUpgrade(i));
            }

            GUI.Label(new Rect(card.x + 30f, card.y + 366f, card.width - 60f, 24f),
                "也可以按数字键 1 / 2 / 3 选择。", _subtitleStyle);
        }

        private void DrawEndOverlay()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.78f));
            var card = new Rect(400f, 188f, 480f, 340f);
            DrawRect(card, new Color(0.09f, 0.12f, 0.20f, 1f));
            bool win = _run.Victory;
            DrawRect(new Rect(card.x, card.y, card.width, 5f), win ? new Color(0.86f, 0.66f, 0.24f) : new Color(0.76f, 0.27f, 0.24f));
            _bigTitleStyle.normal.textColor = win ? new Color(1f, 0.86f, 0.45f) : new Color(1f, 0.60f, 0.56f);
            GUI.Label(new Rect(card.x + 20f, card.y + 28f, card.width - 40f, 60f), win ? "胜利！" : "你倒下了……", _bigTitleStyle);
            GUI.Label(new Rect(card.x + 40f, card.y + 112f, card.width - 80f, 28f),
                $"到达第 {_run.Floor} 层 · 击杀 {_run.Kills} · 步数 {_run.Steps}", _hudStyle);
            GUI.Label(new Rect(card.x + 40f, card.y + 150f, card.width - 80f, 26f),
                $"种子 #{_run.Seed}（同种子可复现同一局）", _subtitleStyle);
            string bestLine = $"历史最佳：第 {_meta.BestFloor} 层 · 最高击杀 {_meta.BestKills}";
            if (_meta.BestWinSteps > 0) bestLine += $" · 最少通关步数 {_meta.BestWinSteps}";
            GUI.Label(new Rect(card.x + 40f, card.y + 186f, card.width - 80f, 24f), bestLine, _subtitleStyle);
            if (_newBestFloor || _newBestKills || _newBestWinSteps)
            {
                Color previous = GUI.color;
                GUI.color = new Color(1f, 0.86f, 0.45f, 1f);
                GUI.Label(new Rect(card.x + 40f, card.y + 212f, card.width - 80f, 24f), "新纪录！已保存到本地。", _labelStyle);
                GUI.color = previous;
            }
            DrawActionButton(new Rect(card.x + 110f, card.y + 242f, 260f, 58f),
                win ? "再来一局 (R)" : "重新挑战 (R)", new Color(0.20f, 0.44f, 0.78f), Restart);
        }

        private EnemyState EnemyAt(int x, int y)
        {
            for (int i = 0; i < _run.Enemies.Count; i++)
            {
                EnemyState enemy = _run.Enemies[i];
                if (enemy.X == x && enemy.Y == y) return enemy;
            }
            return null;
        }

        private string BuildEnemySummary()
        {
            if (_run.Enemies.Count == 0) return "本层敌人：已清空，出口已开启";
            var sb = new StringBuilder("本层敌人（").Append(_run.Enemies.Count).Append("）：\n");
            for (int i = 0; i < _run.Enemies.Count; i++)
            {
                if (i > 0) sb.Append("  ·  ");
                EnemyState enemy = _run.Enemies[i];
                sb.Append(enemy.Name).Append(' ').Append(enemy.Hp).Append('/').Append(enemy.Attack);
            }
            return sb.ToString();
        }
    }
}