using System;
using System.Collections;
using System.Globalization;
using GameHarness.Survivor;
using UnityEngine;

namespace GameHarness.Presentation
{
    /// <summary>
    /// 割草幸存者的表现层（IMGUI 占位美术：圆 + 方块，零外部资源）。
    /// 规则全在 GameHarness.Survivor.SurvivorRun 里，这里只负责读输入、画画面、切换界面。
    /// 启动参数 -gh-smoke：不进入界面，读资源跑 3 秒模拟并打印 [GameHarness] survivor-smoke-ok 后退出。
    /// 启动参数 -gh-shot <png>：固定种子自动玩 15 秒（绕场跑、升级总选第 1 个）→ 截一张游戏画面存到 <png> → 退出（给意图动词/studio 用）。
    /// </summary>
    public sealed class SurvivorGameApp : MonoBehaviour
    {
        private const float VirtualWidth = 1280f;
        private const float VirtualHeight = 720f;
        private const string SmokeFlag = "-gh-smoke";
        private const string ShotFlag = "-gh-shot";
        private const string ContentResourceName = "survivor-content";

        private enum Mode { Title, Playing, Upgrade, Won, Lost }

        private SurvivorContent _content;
        private SurvivorRun _run;
        private Mode _mode = Mode.Title;
        private string _contentSource = "missing";
        private string _loadError = "";
        private Font _font;
        private Texture2D _circle;
        private bool _stylesReady;
        private bool _smokeMode;
        private bool _shotMode;
        private string _shotPath = "";
        private float _flash;
        private float _shake;
        private float _lastHp = -1f;
        private int _lastKills = -1;
        private AudioSource _audio;
        private AudioClip _beep;
        private readonly System.Random _seedSource = new System.Random();

        private GUIStyle _hudStyle;
        private GUIStyle _smallStyle;
        private GUIStyle _centerStyle;
        private GUIStyle _centerSmallStyle;
        private GUIStyle _bigTitleStyle;
        private GUIStyle _cardTitleStyle;
        private GUIStyle _cardBodyStyle;
        private GUIStyle _buttonStyle;

        private void Awake()
        {
            _font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei", "PingFang SC", "Arial" }, 18);
            _circle = CreateCircleTexture(64);
            _smokeMode = HasArg(SmokeFlag);
            _shotPath = ArgValue(ShotFlag);
            _shotMode = !string.IsNullOrEmpty(_shotPath);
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
                _content = SurvivorContent.Parse(asset.text);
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

        /// <summary>给意图动词/studio 的自动截图：固定种子绕场跑 15 秒（升级总选第 1 个），截当前画面后退出。</summary>
        private IEnumerator RunShot()
        {
            yield return null;
            yield return null;
            if (_content == null)
            {
                Debug.Log("[GameHarness] survivor-shot-fail error=" + _loadError);
                Application.Quit(1);
                yield break;
            }
            var run = new SurvivorRun(424242, _content);
            _run = run;
            _mode = Mode.Playing;
            const float dt = 1f / 60f;
            float elapsed = 0f;
            while (elapsed < 15f && !run.Defeat && !run.Victory)
            {
                if (run.AwaitingUpgrade) run.ChooseUpgrade(0);
                float h = Mathf.Cos(elapsed * 0.55f);
                float v = 0.62f * Mathf.Sin(elapsed * 0.55f);
                float len = Mathf.Sqrt(h * h + v * v);
                if (len > 0.0001f) { h /= len; v /= len; }
                run.Tick(dt, h, v);
                elapsed += dt;
            }
            if (run.Defeat) _mode = Mode.Lost;
            else if (run.Victory) _mode = Mode.Won;
            else if (run.AwaitingUpgrade) _mode = Mode.Upgrade;
            else _mode = Mode.Playing;

            yield return new WaitForEndOfFrame();
            try
            {
                string dir = System.IO.Path.GetDirectoryName(_shotPath);
                if (!string.IsNullOrEmpty(dir)) System.IO.Directory.CreateDirectory(dir);
                if (System.IO.File.Exists(_shotPath)) System.IO.File.Delete(_shotPath);
            }
            catch (Exception ex)
            {
                Debug.Log("[GameHarness] survivor-shot-fail error=" + ex.Message);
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
            Debug.Log((saved ? "[GameHarness] survivor-shot-ok path=" : "[GameHarness] survivor-shot-fail path=") + _shotPath
                + " mode=" + _mode + " simTime=" + elapsed.ToString("0.0", CultureInfo.InvariantCulture)
                + " hp=" + run.Hp.ToString("0.#", CultureInfo.InvariantCulture) + " kills=" + run.Kills
                + " enemies=" + _content.Enemies.Count + " waves=" + _content.Waves.Count + " upgrades=" + _content.Upgrades.Count);
            Application.Quit(saved ? 0 : 1);
        }

        private IEnumerator RunSmoke()
        {
            yield return null;
            yield return null;
            if (_content == null)
            {
                Debug.Log("[GameHarness] survivor-smoke-fail error=" + _loadError);
                Application.Quit(1);
                yield break;
            }
            Debug.Log("[GameHarness] survivor-content-loaded id=" + _content.Id + " schemaVersion=" + _content.SchemaVersion + " source=" + _contentSource);
            var run = new SurvivorRun(12345, _content);
            const float dt = 1f / 60f;
            for (int i = 0; i < 180; i++) run.Tick(dt, 0f, 0f);
            Debug.Log("[GameHarness] survivor-smoke-ok content=" + _content.Id
                + " contentSource=" + _contentSource
                + " weapons=" + _content.Weapons.Count
                + " enemies=" + _content.Enemies.Count
                + " waves=" + _content.Waves.Count
                + " upgrades=" + _content.Upgrades.Count
                + " duration=" + _content.DurationSeconds.ToString("0.#", CultureInfo.InvariantCulture)
                + " simTime=" + run.Time.ToString("0.00", CultureInfo.InvariantCulture)
                + " spawned=" + run.SpawnedTotal
                + " alive=" + run.Enemies.Count
                + " projectiles=" + run.Projectiles.Count
                + " hp=" + run.Hp.ToString("0.#", CultureInfo.InvariantCulture)
                + " kills=" + run.Kills);
            Application.Quit(0);
        }

        private void Update()
        {
            if (_smokeMode || _shotMode || _content == null) return;
            UpdateFeedback();

            if (_mode == Mode.Title)
            {
                if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return) || Input.GetMouseButtonDown(0)) StartGame();
                return;
            }
            if (_mode == Mode.Upgrade)
            {
                if (Input.GetKeyDown(KeyCode.Alpha1) || Input.GetKeyDown(KeyCode.Keypad1)) PickUpgrade(0);
                else if (Input.GetKeyDown(KeyCode.Alpha2) || Input.GetKeyDown(KeyCode.Keypad2)) PickUpgrade(1);
                else if (Input.GetKeyDown(KeyCode.Alpha3) || Input.GetKeyDown(KeyCode.Keypad3)) PickUpgrade(2);
                return;
            }
            if (_mode == Mode.Won || _mode == Mode.Lost)
            {
                if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.R) || Input.GetMouseButtonDown(0)) StartGame();
                return;
            }

            float h = 0f;
            float v = 0f;
            if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) h -= 1f;
            if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) h += 1f;
            if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) v -= 1f;
            if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) v += 1f;

            _run.Tick(Time.deltaTime, h, v);
            if (_run.Defeat) _mode = Mode.Lost;
            else if (_run.Victory) _mode = Mode.Won;
            else if (_run.AwaitingUpgrade) _mode = Mode.Upgrade;
        }

        private void StartGame()
        {
            if (_content == null) return;
            int seed = _seedSource.Next(1, 1000000);
            _run = new SurvivorRun(seed, _content);
            _mode = Mode.Playing;
            _flash = 0f;
            _shake = 0f;
            _lastHp = -1f;
            _lastKills = -1;
        }

        /// <summary>可选反馈包（内容里的 fx 字段）：受击红屏/震屏衰减 + 击杀提示音（程序合成，零资源）。</summary>
        private void UpdateFeedback()
        {
            float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime);
            if (_flash > 0f) _flash = Mathf.Max(0f, _flash - dt * 2.5f);
            if (_shake > 0f) _shake = Mathf.Max(0f, _shake - dt * 2.2f);
            if (_run == null) return;
            SurvivorFxConfig fx = _content.Fx;
            if (fx.HitFlash > 0f || fx.Shake > 0f)
            {
                if (_lastHp >= 0f && _run.Hp < _lastHp - 0.01f)
                {
                    if (fx.HitFlash > 0f) _flash = 1f;
                    if (fx.Shake > 0f) _shake = Mathf.Max(_shake, 0.6f);
                }
            }
            _lastHp = _run.Hp;
            if (_lastKills >= 0 && _run.Kills > _lastKills && fx.Sound)
            {
                EnsureBeepAudio();
                if (_audio != null && _beep != null) _audio.PlayOneShot(_beep, Mathf.Clamp01(fx.Volume));
            }
            _lastKills = _run.Kills;
        }

        private void EnsureBeepAudio()
        {
            if (_audio != null) return;
            _beep = CreateBeepClip();
            _audio = gameObject.AddComponent<AudioSource>();
            _audio.playOnAwake = false;
        }

        private static AudioClip CreateBeepClip()
        {
            const int sampleRate = 44100;
            const int samples = 2205; // 0.05 秒
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sampleRate;
                float env = 1f - i / (float)samples;
                data[i] = (Mathf.Sin(2f * Mathf.PI * 660f * t) >= 0f ? 1f : -1f) * 0.35f * env;
            }
            AudioClip clip = AudioClip.Create("gh_feedback_beep", samples, 1, sampleRate, false);
            clip.SetData(data, 0);
            return clip;
        }

        private void PickUpgrade(int index)
        {
            if (_run == null || !_run.AwaitingUpgrade) return;
            if (index < 0 || index >= _run.Offered.Count) return;
            _run.ChooseUpgrade(index);
            if (_run.Defeat) _mode = Mode.Lost;
            else if (_run.Victory) _mode = Mode.Won;
            else if (_run.AwaitingUpgrade) _mode = Mode.Upgrade;
            else _mode = Mode.Playing;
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
            _cardTitleStyle = NewLabelStyle(font, 23, FontStyle.Bold, new Color(1f, 0.92f, 0.66f), TextAnchor.MiddleLeft);
            _cardBodyStyle = NewLabelStyle(font, 19, FontStyle.Normal, new Color(0.9f, 0.94f, 0.99f), TextAnchor.UpperLeft);
            _cardBodyStyle.wordWrap = true;

            _buttonStyle = new GUIStyle(GUI.skin.button)
            {
                font = font,
                fontSize = 20,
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
                    float alpha = Mathf.Clamp01(r - d);
                    tex.SetPixel(x, y, new Color(1f, 1f, 1f, alpha));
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

        private static string FormatTime(float seconds)
        {
            if (seconds < 0f) seconds = 0f;
            int total = Mathf.FloorToInt(seconds);
            return (total / 60).ToString("00") + ":" + (total % 60).ToString("00");
        }

        private void OnGUI()
        {
            if (_smokeMode) return;
            EnsureStyles();

            float scale = Mathf.Min(Screen.width / VirtualWidth, Screen.height / VirtualHeight);
            if (scale <= 0f) scale = 1f;
            float offsetX = (Screen.width - VirtualWidth * scale) * 0.5f;
            float offsetY = (Screen.height - VirtualHeight * scale) * 0.5f;
            float shakeX = 0f;
            float shakeY = 0f;
            if (_shake > 0f && _content != null && _content.Fx.Shake > 0f)
            {
                float strength = 14f * _content.Fx.Shake * _shake;
                shakeX = Mathf.Sin(Time.unscaledTime * 61f) * strength;
                shakeY = Mathf.Cos(Time.unscaledTime * 53f) * strength;
            }
            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = Matrix4x4.TRS(new Vector3(offsetX + shakeX, offsetY + shakeY, 0f), Quaternion.identity, new Vector3(scale, scale, 1f));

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
                DrawTitleOverlay();
                GUI.matrix = previous;
                return;
            }

            DrawWorld();
            DrawHud();
            if (_mode == Mode.Upgrade) DrawUpgradeOverlay();
            if (_mode == Mode.Won || _mode == Mode.Lost) DrawEndOverlay();
            if (_flash > 0f && _content.Fx.HitFlash > 0f)
            {
                DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.95f, 0.16f, 0.16f, Mathf.Clamp01(_flash * _content.Fx.HitFlash)));
            }
            GUI.matrix = previous;
        }

        private void DrawWorld()
        {
            const float areaLeft = 20f;
            const float areaTop = 76f;
            float areaW = VirtualWidth - 40f;
            float areaH = VirtualHeight - areaTop - 8f;
            float worldW = _content.ArenaWidth;
            float worldH = _content.ArenaHeight;
            float unit = Mathf.Min(areaW / worldW, areaH / worldH);
            float arenaPxW = worldW * unit;
            float arenaPxH = worldH * unit;
            float left = areaLeft + (areaW - arenaPxW) * 0.5f;
            float top = areaTop + (areaH - arenaPxH) * 0.5f;

            DrawRect(new Rect(left - 3f, top - 3f, arenaPxW + 6f, arenaPxH + 6f), new Color(0.2f, 0.27f, 0.4f, 1f));
            DrawRect(new Rect(left, top, arenaPxW, arenaPxH), new Color(0.065f, 0.09f, 0.125f, 1f));

            Color gridColor = new Color(1f, 1f, 1f, 0.055f);
            for (float gx = 2f; gx < worldW; gx += 2f) DrawRect(new Rect(left + gx * unit - 0.5f, top, 1f, arenaPxH), gridColor);
            for (float gy = 2f; gy < worldH; gy += 2f) DrawRect(new Rect(left, top + gy * unit - 0.5f, arenaPxW, 1f), gridColor);

            // 经验球
            Color pickupColor = new Color(0.42f, 0.95f, 0.84f, 0.95f);
            for (int i = 0; i < _run.Pickups.Count; i++)
            {
                SurvivorPickupState pickup = _run.Pickups[i];
                float cx = left + pickup.X * unit;
                float cy = top + (worldH - pickup.Y) * unit;
                DrawCircle(cx, cy, 6f, new Color(0.42f, 0.95f, 0.84f, 0.25f));
                DrawCircle(cx, cy, 3.6f, pickupColor);
            }

            // 敌人
            for (int i = 0; i < _run.Enemies.Count; i++)
            {
                SurvivorEnemyState enemy = _run.Enemies[i];
                float cx = left + enemy.X * unit;
                float cy = top + (worldH - enemy.Y) * unit;
                float r = enemy.Radius * unit;
                Color body = HexColor(enemy.ColorHex, new Color(0.92f, 0.36f, 0.36f, 1f));
                DrawCircle(cx, cy, r + 2.5f, new Color(0f, 0f, 0f, 0.35f));
                DrawCircle(cx, cy, r, body);
                if (enemy.Hp < enemy.MaxHp - 0.01f)
                {
                    float bw = Mathf.Max(24f, r * 2f + 6f);
                    float bx = cx - bw * 0.5f;
                    float by = cy - r - 10f;
                    DrawRect(new Rect(bx, by, bw, 4f), new Color(0f, 0f, 0f, 0.7f));
                    DrawRect(new Rect(bx, by, bw * Mathf.Clamp01(enemy.Hp / enemy.MaxHp), 4f), new Color(0.96f, 0.36f, 0.36f, 1f));
                }
            }

            // 子弹
            for (int i = 0; i < _run.Projectiles.Count; i++)
            {
                SurvivorProjectileState proj = _run.Projectiles[i];
                float cx = left + proj.X * unit;
                float cy = top + (worldH - proj.Y) * unit;
                float r = Mathf.Max(3.4f, proj.Radius * unit);
                DrawCircle(cx, cy, r + 2f, new Color(1f, 1f, 1f, 0.16f));
                DrawCircle(cx, cy, r, HexColor(proj.ColorHex, new Color(1f, 0.85f, 0.4f, 1f)));
            }

            // 玩家
            float px = left + _run.Player.X * unit;
            float py = top + (worldH - _run.Player.Y) * unit;
            float pr = _content.PlayerRadius * unit;
            DrawCircle(px, py, pr + 4f, new Color(0.34f, 0.68f, 1f, 0.22f));
            DrawCircle(px, py, pr, new Color(0.36f, 0.69f, 1f, 1f));
            DrawCircle(px, py, pr * 0.42f, new Color(1f, 1f, 1f, 0.92f));
        }

        private void DrawHud()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, 68f), new Color(0.03f, 0.045f, 0.08f, 0.96f));

            float hpRatio = _run.MaxHp > 0f ? Mathf.Clamp01(_run.Hp / _run.MaxHp) : 0f;
            GUI.Label(new Rect(24f, 6f, 280f, 26f), "生命 " + Mathf.CeilToInt(_run.Hp) + " / " + Mathf.CeilToInt(_run.MaxHp), _hudStyle);
            DrawRect(new Rect(24f, 38f, 260f, 16f), new Color(0.15f, 0.18f, 0.25f, 1f));
            DrawRect(new Rect(24f, 38f, 260f * hpRatio, 16f), Color.Lerp(new Color(0.95f, 0.32f, 0.32f, 1f), new Color(0.34f, 0.86f, 0.45f, 1f), hpRatio));

            float xpRatio = _run.XpToNext > 0 ? Mathf.Clamp01((float)_run.Xp / _run.XpToNext) : 0f;
            GUI.Label(new Rect(320f, 8f, 260f, 26f), "等级 " + _run.Level + "  ·  经验 " + _run.Xp + "/" + _run.XpToNext, _smallStyle);
            DrawRect(new Rect(320f, 40f, 220f, 10f), new Color(0.15f, 0.18f, 0.25f, 1f));
            DrawRect(new Rect(320f, 40f, 220f * xpRatio, 10f), new Color(0.36f, 0.72f, 0.98f, 1f));

            GUI.Label(new Rect(580f, 8f, 200f, 30f), FormatTime(_run.Time) + " / " + FormatTime(_run.DurationSeconds), _hudStyle);
            GUI.Label(new Rect(790f, 8f, 160f, 30f), "击杀 " + _run.Kills, _hudStyle);

            float wx = 580f;
            for (int i = 0; i < _run.Weapons.Count; i++)
            {
                SurvivorWeaponState weapon = _run.Weapons[i];
                DrawRect(new Rect(wx, 46f, 11f, 11f), HexColor(weapon.Def.ColorHex, Color.white));
                string label = weapon.Def.Name + (weapon.ExtraCount > 0 ? " +" + weapon.ExtraCount : "");
                GUI.Label(new Rect(wx + 15f, 38f, 150f, 26f), label, _smallStyle);
                wx += 166f;
            }
        }

        private void DrawTitleOverlay()
        {
            SurvivorUiConfig ui = _content.Ui;
            string title = string.IsNullOrEmpty(ui.Title) ? _content.Title : ui.Title;
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.94f));
            GUI.Label(new Rect(0f, 120f, VirtualWidth, 70f), title, _bigTitleStyle);
            GUI.Label(new Rect(0f, 200f, VirtualWidth, 32f), "俯视角割草幸存者 · 用 WASD 走位，武器会自动攻击", _centerStyle);

            if (ui.Tips != null && ui.Tips.Count > 0)
            {
                for (int i = 0; i < ui.Tips.Count; i++)
                {
                    GUI.Label(new Rect(0f, 290f + i * 36f, VirtualWidth, 30f), ui.Tips[i], _centerSmallStyle);
                }
            }
            else
            {
                GUI.Label(new Rect(0f, 290f, VirtualWidth, 30f), "WASD / 方向键 移动", _centerSmallStyle);
                GUI.Label(new Rect(0f, 326f, VirtualWidth, 30f), "武器自动攻击射程内最近的敌人", _centerSmallStyle);
                GUI.Label(new Rect(0f, 362f, VirtualWidth, 30f), "捡经验球升级，每次从三个强化里挑一个", _centerSmallStyle);
                GUI.Label(new Rect(0f, 398f, VirtualWidth, 30f), "撑过 " + FormatTime(_content.DurationSeconds) + " 就赢", _centerSmallStyle);
            }
            GUI.Label(new Rect(0f, 480f, VirtualWidth, 34f), ui.StartHint, _centerStyle);
            GUI.Label(new Rect(0f, 660f, VirtualWidth, 26f), "占位美术版本 · 内容来源 " + _contentSource + " · id " + _content.Id, _centerSmallStyle);
        }

        private void DrawUpgradeOverlay()
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.8f));
            GUI.Label(new Rect(0f, 140f, VirtualWidth, 56f), "升级！挑一个强化", _bigTitleStyle);
            GUI.Label(new Rect(0f, 198f, VirtualWidth, 28f), "按 1 / 2 / 3 或直接点击下面的按钮", _centerSmallStyle);

            int count = _run.Offered.Count;
            float cardW = 340f;
            float cardH = 240f;
            float gap = 30f;
            float total = count * cardW + Mathf.Max(0, count - 1) * gap;
            float startX = (VirtualWidth - total) * 0.5f;
            for (int i = 0; i < count; i++)
            {
                SurvivorUpgradeDef upgrade = _run.Offered[i];
                Rect card = new Rect(startX + i * (cardW + gap), 260f, cardW, cardH);
                DrawRect(card, new Color(0.11f, 0.15f, 0.25f, 0.98f));
                DrawRect(new Rect(card.x, card.y, card.width, 6f), new Color(0.45f, 0.75f, 1f, 1f));
                GUI.Label(new Rect(card.x + 22f, card.y + 22f, card.width - 44f, 32f), (i + 1) + "  " + upgrade.Name, _cardTitleStyle);
                GUI.Label(new Rect(card.x + 22f, card.y + 68f, card.width - 44f, 90f), upgrade.Description, _cardBodyStyle);
                if (GUI.Button(new Rect(card.x + 22f, card.y + cardH - 64f, card.width - 44f, 44f), "选这个（" + (i + 1) + "）", _buttonStyle))
                {
                    PickUpgrade(i);
                }
            }
        }

        private void DrawEndOverlay()
        {
            SurvivorUiConfig ui = _content.Ui;
            bool won = _run.Victory;
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.86f));
            GUI.Label(new Rect(0f, 190f, VirtualWidth, 70f), won ? ui.WinTitle : ui.LoseTitle, _bigTitleStyle);
            GUI.Label(new Rect(0f, 272f, VirtualWidth, 34f), "存活 " + FormatTime(_run.Time) + "  ·  击杀 " + _run.Kills + "  ·  等级 " + _run.Level, _centerStyle);
            GUI.Label(new Rect(0f, 330f, VirtualWidth, 30f), won ? ui.WinHint : ui.LoseHint, _centerSmallStyle);
            if (GUI.Button(new Rect(VirtualWidth * 0.5f - 120f, 390f, 240f, 54f), ui.RestartLabel, _buttonStyle))
            {
                StartGame();
            }
        }
    }
}