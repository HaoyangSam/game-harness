using System;
using System.Collections;
using System.Globalization;
using GameHarness.Tower;
using UnityEngine;

namespace GameHarness.Presentation
{
    /// <summary>
    /// 塔防切片的表现层（IMGUI 占位美术：色块格子 + 圆点，零外部资源）。
    /// 规则全在 GameHarness.Tower.TowerRun 里，这里只负责读输入、画画面、切换界面。
    /// 启动参数 -gh-smoke：读内容跑 3 秒模拟并打印 [GameHarness] tower-smoke-ok 后退出。
    /// 启动参数 -gh-shot <png> [-gh-shot-mode title|battle|build]：截一张指定画面后退出。
    /// </summary>
    public sealed class TowerGameApp : MonoBehaviour
    {
        private const float VirtualWidth = 1280f;
        private const float VirtualHeight = 720f;
        private const string SmokeFlag = "-gh-smoke";
        private const string ShotFlag = "-gh-shot";
        private const string ShotModeFlag = "-gh-shot-mode";
        private const string ContentResourceName = "tower-content";

        private enum Mode { Title, Playing, Won, Lost }

        private TowerContent _content;
        private TowerRun _run;
        private Mode _mode = Mode.Title;
        private string _contentSource = "missing";
        private string _loadError = "";
        private Font _font;
        private Texture2D _circle;
        private bool _stylesReady;
        private bool _smokeMode;
        private bool _shotMode;
        private string _shotPath = "";
        private string _shotModeName = "battle";
        private readonly System.Random _seedSource = new System.Random();
        private int _selectedCellX = -1;
        private int _selectedCellY = -1;
        private Rect _mapRect;
        private float _cellSize = 48f;

        private GUIStyle _hudStyle;
        private GUIStyle _smallStyle;
        private GUIStyle _centerStyle;
        private GUIStyle _centerSmallStyle;
        private GUIStyle _bigTitleStyle;
        private GUIStyle _buttonStyle;

        private void Awake()
        {
            _font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei", "PingFang SC", "Arial" }, 18);
            _circle = CreateCircleTexture(64);
            _smokeMode = HasArg(SmokeFlag);
            _shotPath = ArgValue(ShotFlag);
            _shotMode = !string.IsNullOrEmpty(_shotPath);
            string sm = ArgValue(ShotModeFlag);
            if (!string.IsNullOrEmpty(sm)) _shotModeName = sm.ToLowerInvariant();
            LoadContent();
        }

        private static bool HasArg(string flag)
        {
            string[] args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length; i++) if (args[i] == flag) return true;
            return false;
        }

        private static string ArgValue(string flag)
        {
            string[] args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++) if (args[i] == flag) return args[i + 1];
            return "";
        }

        private void LoadContent()
        {
            TextAsset asset = Resources.Load<TextAsset>(ContentResourceName);
            if (asset == null)
            {
                _content = null;
                _contentSource = "missing";
                _loadError = "没有找到内容文件 Resources/" + ContentResourceName + ".json";
                return;
            }
            try
            {
                _content = TowerContent.Parse(asset.text);
                _contentSource = "resources";
                _loadError = "";
            }
            catch (Exception ex)
            {
                _content = null;
                _contentSource = "invalid";
                _loadError = "内容文件格式有误：" + ex.Message;
            }
        }

        private IEnumerator Start()
        {
            if (_shotMode) yield return RunShot();
            else if (_smokeMode) yield return RunSmoke();
        }

        private IEnumerator RunShot()
        {
            yield return null;
            yield return null;
            if (_content == null)
            {
                Debug.Log("[GameHarness] tower-shot-fail error=" + _loadError);
                Application.Quit(1);
                yield break;
            }
            float simTime = 0f;
            if (_shotModeName == "title")
            {
                _run = null;
                _mode = Mode.Title;
            }
            else
            {
                var run = new TowerRun(424242, _content);
                _run = run;
                _mode = Mode.Playing;
                if (_content.Towers.Count > 0) run.TryBuildTower(2, 2, _content.Towers[0].Id);
                if (_content.Towers.Count > 2) run.TryBuildTower(4, 3, _content.Towers[2].Id);
                float target = _shotModeName == "build" ? 1.5f : 2.0f;
                float dt = 1f / 60f;
                while (simTime < target && !run.IsOver)
                {
                    if (simTime > 5f && run.Towers.Count < 3 && _content.Towers.Count > 1 && run.Gold >= _content.Towers[1].Cost)
                    {
                        run.TryBuildTower(7, 4, _content.Towers[1].Id);
                    }
                    run.Tick(dt);
                    simTime += dt;
                }
                if (run.Defeat) _mode = Mode.Lost;
                else if (run.Victory) _mode = Mode.Won;
            }
            if (_shotModeName == "build")
            {
                _selectedCellX = 6;
                _selectedCellY = 3;
            }

            yield return new WaitForEndOfFrame();
            try
            {
                string dir = System.IO.Path.GetDirectoryName(_shotPath);
                if (!string.IsNullOrEmpty(dir)) System.IO.Directory.CreateDirectory(dir);
                if (System.IO.File.Exists(_shotPath)) System.IO.File.Delete(_shotPath);
            }
            catch (Exception ex)
            {
                Debug.Log("[GameHarness] tower-shot-fail error=" + ex.Message);
                Application.Quit(1);
                yield break;
            }
            ScreenCapture.CaptureScreenshot(_shotPath);
            float waited = 0f;
            while (waited < 1.5f)
            {
                waited += Time.unscaledDeltaTime;
                yield return null;
            }
            bool saved = System.IO.File.Exists(_shotPath) && new System.IO.FileInfo(_shotPath).Length > 0;
            Debug.Log((saved ? "[GameHarness] tower-shot-ok path=" : "[GameHarness] tower-shot-fail path=") + _shotPath
                + " mode=" + _shotModeName + " simTime=" + simTime.ToString("0.0", CultureInfo.InvariantCulture)
                + " towers=" + (_run != null ? _run.Towers.Count : 0)
                + " enemies=" + (_run != null ? _run.Enemies.Count : 0)
                + " kills=" + (_run != null ? _run.Kills : 0)
                + " wave=" + (_run != null ? _run.CurrentWave : 0));
            Application.Quit(saved ? 0 : 1);
        }

        private IEnumerator RunSmoke()
        {
            yield return null;
            yield return null;
            if (_content == null)
            {
                Debug.Log("[GameHarness] tower-smoke-fail error=" + _loadError);
                Application.Quit(1);
                yield break;
            }
            Debug.Log("[GameHarness] tower-content-loaded id=" + _content.Id + " schemaVersion=" + _content.SchemaVersion + " source=" + _contentSource);
            var run = new TowerRun(12345, _content);
            if (_content.Towers.Count > 0) run.TryBuildTower(2, 2, _content.Towers[0].Id);
            if (_content.Towers.Count > 2) run.TryBuildTower(4, 3, _content.Towers[2].Id);
            const float dt = 1f / 60f;
            for (int i = 0; i < 180; i++) run.Tick(dt);
            Debug.Log("[GameHarness] tower-smoke-ok content=" + _content.Id
                + " contentSource=" + _contentSource
                + " towers=" + _content.Towers.Count
                + " enemies=" + _content.Enemies.Count
                + " waves=" + _content.Waves.Count
                + " map=" + _content.MapWidth + "x" + _content.MapHeight
                + " pathCells=" + _content.PathCellCount
                + " simTime=" + run.Time.ToString("0.00", CultureInfo.InvariantCulture)
                + " built=" + run.Towers.Count
                + " gold=" + run.Gold.ToString("0.#", CultureInfo.InvariantCulture)
                + " spawned=" + run.SpawnedTotal
                + " alive=" + run.Enemies.Count
                + " kills=" + run.Kills
                + " baseHp=" + run.BaseHp);
            Application.Quit(0);
        }

        private void Update()
        {
            if (_smokeMode || _shotMode || _content == null) return;

            if (_mode == Mode.Title)
            {
                if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return) || Input.GetMouseButtonDown(0)) StartGame();
                return;
            }
            if (_mode == Mode.Won || _mode == Mode.Lost)
            {
                if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.R) || Input.GetMouseButtonDown(0)) StartGame();
                return;
            }
            if (_run == null || _run.IsOver) return;

            HandleCellClick();
            for (int i = 0; i < _content.Towers.Count && i < 9; i++)
            {
                KeyCode k1 = (KeyCode)((int)KeyCode.Alpha1 + i);
                KeyCode k2 = (KeyCode)((int)KeyCode.Keypad1 + i);
                if (Input.GetKeyDown(k1) || Input.GetKeyDown(k2))
                {
                    BuildSelected(i);
                }
            }
            if (Input.GetKeyDown(KeyCode.Escape)) { _selectedCellX = -1; _selectedCellY = -1; }
            _run.Tick(Time.deltaTime);
            if (_run.Defeat) _mode = Mode.Lost;
            else if (_run.Victory) _mode = Mode.Won;
        }

        private void StartGame()
        {
            if (_content == null) return;
            _run = new TowerRun(_seedSource.Next(1, 1000000), _content);
            _mode = Mode.Playing;
            _selectedCellX = -1;
            _selectedCellY = -1;
        }

        private void BuildSelected(int towerIndex)
        {
            if (_run == null || towerIndex < 0 || towerIndex >= _content.Towers.Count) return;
            if (_selectedCellX < 0 || _selectedCellY < 0) return;
            _run.TryBuildTower(_selectedCellX, _selectedCellY, _content.Towers[towerIndex].Id);
        }

        private void HandleCellClick()
        {
            if (!Input.GetMouseButtonDown(0)) return;
            float scale = Mathf.Min(Screen.width / VirtualWidth, Screen.height / VirtualHeight);
            if (scale <= 0f) return;
            float offsetX = (Screen.width - VirtualWidth * scale) * 0.5f;
            float offsetY = (Screen.height - VirtualHeight * scale) * 0.5f;
            float vx = (Input.mousePosition.x - offsetX) / scale;
            float vy = (Screen.height - Input.mousePosition.y - offsetY) / scale;
            if (!_mapRect.Contains(new Vector2(vx, vy))) return;
            int cx = Mathf.FloorToInt((vx - _mapRect.x) / _cellSize);
            int row = Mathf.FloorToInt((vy - _mapRect.y) / _cellSize);
            int cy = _content.MapHeight - 1 - row;
            if (cx >= 0 && cx < _content.MapWidth && cy >= 0 && cy < _content.MapHeight)
            {
                _selectedCellX = cx;
                _selectedCellY = cy;
            }
        }

        // ---------- 绘制 ----------

        private void EnsureStyles()
        {
            if (_stylesReady) return;
            _stylesReady = true;
            Font font = _font != null ? _font : GUI.skin.font;
            _hudStyle = NewLabelStyle(font, 19, FontStyle.Bold, new Color(0.95f, 0.97f, 1f), TextAnchor.MiddleLeft);
            _smallStyle = NewLabelStyle(font, 15, FontStyle.Normal, new Color(0.76f, 0.83f, 0.94f), TextAnchor.MiddleLeft);
            _centerStyle = NewLabelStyle(font, 21, FontStyle.Normal, new Color(0.86f, 0.91f, 0.99f), TextAnchor.MiddleCenter);
            _centerSmallStyle = NewLabelStyle(font, 17, FontStyle.Normal, new Color(0.62f, 0.71f, 0.86f), TextAnchor.MiddleCenter);
            _bigTitleStyle = NewLabelStyle(font, 40, FontStyle.Bold, Color.white, TextAnchor.MiddleCenter);
            _buttonStyle = new GUIStyle(GUI.skin.button)
            {
                font = font,
                fontSize = 18,
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter,
            };
        }

        private static GUIStyle NewLabelStyle(Font font, int size, FontStyle fontStyle, Color color, TextAnchor anchor)
        {
            var style = new GUIStyle(GUI.skin.label)
            {
                font = font,
                fontSize = size,
                fontStyle = fontStyle,
                alignment = anchor,
                wordWrap = false,
                richText = false,
            };
            style.normal.textColor = color;
            return style;
        }

        private static Texture2D CreateCircleTexture(int size)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.filterMode = FilterMode.Bilinear;
            float r = size * 0.5f;
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float dx = x + 0.5f - r;
                    float dy = y + 0.5f - r;
                    float d = Mathf.Sqrt(dx * dx + dy * dy);
                    tex.SetPixel(x, y, new Color(1f, 1f, 1f, Mathf.Clamp01(r - d)));
                }
            }
            tex.Apply();
            return tex;
        }

        private static void DrawRect(Rect rect, Color color)
        {
            Color previous = GUI.color;
            GUI.color = color;
            GUI.DrawTexture(rect, Texture2D.whiteTexture);
            GUI.color = previous;
        }

        private void DrawCircle(float cx, float cy, float radius, Color color)
        {
            Color previous = GUI.color;
            GUI.color = color;
            GUI.DrawTexture(new Rect(cx - radius, cy - radius, radius * 2f, radius * 2f), _circle);
            GUI.color = previous;
        }

        private static Color HexColor(string hex, Color fallback)
        {
            if (string.IsNullOrEmpty(hex) || hex.Length != 7 || hex[0] != '#') return fallback;
            int r, g, b;
            if (!int.TryParse(hex.Substring(1, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out r)) return fallback;
            if (!int.TryParse(hex.Substring(3, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out g)) return fallback;
            if (!int.TryParse(hex.Substring(5, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out b)) return fallback;
            return new Color(r / 255f, g / 255f, b / 255f, 1f);
        }

        private void OnGUI()
        {
            if (_smokeMode) return;
            EnsureStyles();
            float scale = Mathf.Min(Screen.width / VirtualWidth, Screen.height / VirtualHeight);
            if (scale <= 0f) scale = 1f;
            float offsetX = (Screen.width - VirtualWidth * scale) * 0.5f;
            float offsetY = (Screen.height - VirtualHeight * scale) * 0.5f;
            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = Matrix4x4.TRS(new Vector3(offsetX, offsetY, 0f), Quaternion.identity, new Vector3(scale, scale, 1f));

            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.035f, 0.05f, 0.085f, 1f));
            if (_content == null)
            {
                GUI.Label(new Rect(0f, 270f, VirtualWidth, 50f), "游戏内容加载失败", _bigTitleStyle);
                GUI.Label(new Rect(140f, 340f, VirtualWidth - 280f, 80f), _loadError, _centerSmallStyle);
                GUI.matrix = previous;
                return;
            }
            if (_mode == Mode.Title || _run == null)
            {
                DrawTitle();
                GUI.matrix = previous;
                return;
            }
            DrawWorld();
            DrawHud();
            DrawBuildBar();
            if (_mode == Mode.Won || _mode == Mode.Lost) DrawEndOverlay();
            GUI.matrix = previous;
        }

        private void DrawTitle()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.94f));
            GUI.Label(new Rect(0f, 140f, VirtualWidth, 70f), _content.Title, _bigTitleStyle);
            GUI.Label(new Rect(0f, 220f, VirtualWidth, 32f), "俯视角 2D 网格塔防 · 花金币在路边建塔，拦住 5 波敌人", _centerStyle);
            GUI.Label(new Rect(0f, 300f, VirtualWidth, 30f), "点格子选中位置，按 1 / 2 / 3 建塔；塔会自动打路过的敌人", _centerSmallStyle);
            GUI.Label(new Rect(0f, 340f, VirtualWidth, 30f), "矛头是敌人的终点，生命归零就输了；清完所有波次就赢", _centerSmallStyle);
            GUI.Label(new Rect(0f, 440f, VirtualWidth, 36f), "按 空格 或 回车 开始 · 也可以直接点鼠标", _centerStyle);
            GUI.Label(new Rect(0f, 520f, VirtualWidth, 28f), "塔：" + _content.Towers.Count + " 种 · 敌人：" + _content.Enemies.Count + " 种 · 波次：" + _content.Waves.Count, _centerSmallStyle);
        }

        private void DrawWorld()
        {
            const float left = 40f;
            const float top = 96f;
            const float maxW = 920f;
            const float maxH = 540f;
            _cellSize = Mathf.Min(maxW / _content.MapWidth, maxH / _content.MapHeight);
            float mapW = _content.MapWidth * _cellSize;
            float mapH = _content.MapHeight * _cellSize;
            _mapRect = new Rect(left, top, mapW, mapH);

            DrawRect(new Rect(left - 3f, top - 3f, mapW + 6f, mapH + 6f), new Color(0.2f, 0.27f, 0.4f, 1f));
            DrawRect(_mapRect, new Color(0.065f, 0.09f, 0.125f, 1f));

            for (int cy = 0; cy < _content.MapHeight; cy++)
            {
                for (int cx = 0; cx < _content.MapWidth; cx++)
                {
                    Rect cell = new Rect(left + cx * _cellSize, top + (_content.MapHeight - 1 - cy) * _cellSize, _cellSize - 1f, _cellSize - 1f);
                    if (_content.IsPathCell(cx, cy)) DrawRect(cell, new Color(0.25f, 0.24f, 0.2f, 1f));
                    else DrawRect(cell, new Color(0.09f, 0.14f, 0.2f, 1f));
                    if (cx == _selectedCellX && cy == _selectedCellY)
                    {
                        DrawRect(new Rect(cell.x, cell.y, cell.width, 3f), new Color(0.4f, 0.95f, 0.6f, 1f));
                        DrawRect(new Rect(cell.x, cell.y + cell.height - 3f, cell.width, 3f), new Color(0.4f, 0.95f, 0.6f, 1f));
                        DrawRect(new Rect(cell.x, cell.y, 3f, cell.height), new Color(0.4f, 0.95f, 0.6f, 1f));
                        DrawRect(new Rect(cell.x + cell.width - 3f, cell.y, 3f, cell.height), new Color(0.4f, 0.95f, 0.6f, 1f));
                    }
                }
            }

            // 画路径中心线，方便看清路线
            for (int i = 0; i + 1 < _run.Content.Waypoints.Count; i++)
            {
                TowerVec2 a = _run.Content.Waypoints[i];
                TowerVec2 b = _run.Content.Waypoints[i + 1];
                int steps = Mathf.Max(1, Mathf.CeilToInt(Mathf.Sqrt((b.X - a.X) * (b.X - a.X) + (b.Y - a.Y) * (b.Y - a.Y)) * 8f));
                for (int s = 0; s <= steps; s++)
                {
                    float t = s / (float)steps;
                    float wx = a.X + (b.X - a.X) * t;
                    float wy = a.Y + (b.Y - a.Y) * t;
                    float px = left + wx * _cellSize;
                    float py = top + (_content.MapHeight - wy) * _cellSize;
                    DrawCircle(px, py, 2.6f, new Color(1f, 0.85f, 0.5f, 0.28f));
                }
            }

            // 终点基地
            TowerVec2 end = _content.Waypoints[_content.Waypoints.Count - 1];
            float ex = left + end.X * _cellSize;
            float ey = top + (_content.MapHeight - end.Y) * _cellSize;
            DrawRect(new Rect(ex - _cellSize * 0.28f, ey - _cellSize * 0.28f, _cellSize * 0.56f, _cellSize * 0.56f), new Color(0.95f, 0.65f, 0.25f, 1f));

            // 塔和射程
            for (int i = 0; i < _run.Towers.Count; i++)
            {
                TowerState tower = _run.Towers[i];
                float tx = left + tower.X * _cellSize;
                float ty = top + (_content.MapHeight - tower.Y) * _cellSize;
                float r = _cellSize * 0.34f;
                DrawCircle(tx, ty, tower.Def.Range * _cellSize, new Color(0.35f, 0.7f, 1f, 0.035f));
                Color color = HexColor(tower.Def.ColorHex, new Color(0.4f, 0.7f, 1f, 1f));
                DrawRect(new Rect(tx - r, ty - r, r * 2f, r * 2f), color);
                DrawCircle(tx, ty, r * 0.45f, new Color(1f, 1f, 1f, 0.9f));
            }

            // 敌人
            for (int i = 0; i < _run.Enemies.Count; i++)
            {
                TowerEnemyState e = _run.Enemies[i];
                float px = left + e.X * _cellSize;
                float py = top + (_content.MapHeight - e.Y) * _cellSize;
                float r = Mathf.Max(5f, e.Def.Radius * _cellSize);
                Color color = HexColor(e.Def.ColorHex, new Color(0.92f, 0.36f, 0.36f, 1f));
                DrawCircle(px, py, r + 2.5f, new Color(0f, 0f, 0f, 0.35f));
                DrawCircle(px, py, r, color);
                if (e.SlowTimer > 0f) DrawCircle(px, py, r + 1f, new Color(0.4f, 0.9f, 1f, 0.35f));
                if (e.Hp < e.MaxHp - 0.01f)
                {
                    float bw = Mathf.Max(24f, r * 2f + 8f);
                    DrawRect(new Rect(px - bw * 0.5f, py - r - 10f, bw, 4f), new Color(0f, 0f, 0f, 0.7f));
                    DrawRect(new Rect(px - bw * 0.5f, py - r - 10f, bw * Mathf.Clamp01(e.Hp / e.MaxHp), 4f), new Color(0.96f, 0.36f, 0.36f, 1f));
                }
            }
        }

        private void DrawHud()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, 78f), new Color(0.03f, 0.045f, 0.08f, 0.96f));
            GUI.Label(new Rect(24f, 8f, 240f, 28f), "金币 " + Mathf.FloorToInt(_run.Gold), _hudStyle);
            GUI.Label(new Rect(24f, 40f, 260f, 26f), "基地生命 " + _run.BaseHp + " / " + _run.MaxBaseHp, _smallStyle);
            GUI.Label(new Rect(320f, 8f, 260f, 28f), "第 " + _run.CurrentWave + " / " + _run.TotalWaves + " 波", _hudStyle);
            GUI.Label(new Rect(320f, 40f, 300f, 26f), "场上敌人 " + _run.Enemies.Count + " · 击杀 " + _run.Kills + " · 漏怪 " + _run.Leaked, _smallStyle);
            GUI.Label(new Rect(640f, 8f, 260f, 28f), "已建塔 " + _run.Towers.Count + " · " + _content.Title, _hudStyle);
            GUI.Label(new Rect(640f, 40f, 520f, 26f), "点一个空格子，再按 1 / 2 / 3 建塔；选中格： " + (_selectedCellX >= 0 ? "(" + _selectedCellX + ", " + _selectedCellY + ")" : "未选"), _smallStyle);
            if (!string.IsNullOrEmpty(_run.LastError))
            {
                GUI.Label(new Rect(40f, 640f, 900f, 26f), "提示：" + _run.LastError, _smallStyle);
            }
        }

        private void DrawBuildBar()
        {
            DrawRect(new Rect(0f, 650f, VirtualWidth, 70f), new Color(0.03f, 0.045f, 0.08f, 0.92f));
            float x = 24f;
            for (int i = 0; i < _content.Towers.Count; i++)
            {
                TowerDef tower = _content.Towers[i];
                DrawRect(new Rect(x, 660f, 240f, 48f), new Color(0.1f, 0.15f, 0.23f, 1f));
                DrawRect(new Rect(x + 8f, 672f, 22f, 22f), HexColor(tower.ColorHex, Color.white));
                GUI.Label(new Rect(x + 38f, 660f, 198f, 24f), (i + 1) + ") " + tower.Name + " · " + tower.Cost + " 金币", _smallStyle);
                GUI.Label(new Rect(x + 38f, 682f, 198f, 24f), "伤害 " + tower.Damage + " · 射程 " + tower.Range.ToString("0.0", CultureInfo.InvariantCulture), _smallStyle);
                x += 252f;
            }
        }

        private void DrawEndOverlay()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.82f));
            string title = _mode == Mode.Won ? "守住了！所有波次都清完了" : "基地被攻破了";
            string hint = "按 空格 / R 或点击鼠标再来一局";
            GUI.Label(new Rect(0f, 250f, VirtualWidth, 70f), title, _bigTitleStyle);
            GUI.Label(new Rect(0f, 330f, VirtualWidth, 32f), "击杀 " + _run.Kills + " · 漏怪 " + _run.Leaked + " · 已建塔 " + _run.Towers.Count, _centerStyle);
            GUI.Label(new Rect(0f, 390f, VirtualWidth, 30f), hint, _centerSmallStyle);
        }
    }
}