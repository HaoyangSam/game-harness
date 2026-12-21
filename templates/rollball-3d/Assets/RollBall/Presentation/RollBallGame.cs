using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace GameHarness.RollBall
{
    /// <summary>
    /// 3D physics probe: a rolling sphere collects pickups while a chaser patrols a walled arena.
    /// Rules live in RollBallRules; this component builds the placeholder 3D world at runtime
    /// and forwards input/trigger events into the rules core.
    /// </summary>
    public sealed class RollBallGame : MonoBehaviour
    {
        private const float VirtualWidth = 1280f;
        private const float VirtualHeight = 720f;
        private const float ArenaHalf = 10f;
        private const float BallSpeed = 7.5f;
        private const float ChaserSpeed = 2.6f;
        private const float PickupReach = 0.95f;
        private const float ChaserReach = 1.35f;
        private const float DamageCooldownSeconds = 1.2f;

        private static readonly Vector3[] PickupPositions =
        {
            new Vector3(-6f, 0.6f, 5f),
            new Vector3(5f, 0.6f, 6f),
            new Vector3(-5f, 0.6f, -4f),
            new Vector3(6f, 0.6f, -3f),
            new Vector3(0f, 0.6f, 7f),
            new Vector3(0f, 0.6f, -7f),
        };

        private readonly Vector3 _ballStart = new Vector3(0f, 0.46f, 0f);
        private readonly Vector3 _chaserStart = new Vector3(6f, 0.8f, 6f);
        private readonly List<GameObject> _pickups = new List<GameObject>();
        private bool[] _pickupTaken = Array.Empty<bool>();

        private RollBallRules _rules;
        private Rigidbody _ballBody;
        private Transform _ball;
        private Transform _chaser;
        private Camera _camera;
        private Vector3 _moveInput;
        private float _damageCooldown;
        private bool _smokeDrive;
        private Vector3 _smokeDirection;
        private static Material _runtimeMaterialTemplate;

        private Font _font;
        private bool _stylesReady;
        private GUIStyle _titleStyle;
        private GUIStyle _hudStyle;
        private GUIStyle _bodyStyle;
        private GUIStyle _smallStyle;
        private GUIStyle _bigStyle;
        private GUIStyle _buttonStyle;

        private void Awake()
        {
            _rules = new RollBallRules();
            SetupCameraAndLight();
            BuildArena();
            BuildActors();
            Restart();
        }

        private void Start()
        {
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "-rb-smoke") >= 0)
            {
                StartCoroutine(SmokeRoutine());
            }
        }

        private void SetupCameraAndLight()
        {
            _camera = Camera.main;
            if (_camera == null)
            {
                var cameraGo = new GameObject("Main Camera");
                cameraGo.tag = "MainCamera";
                _camera = cameraGo.AddComponent<Camera>();
                cameraGo.AddComponent<AudioListener>();
            }
            _camera.clearFlags = CameraClearFlags.SolidColor;
            _camera.backgroundColor = new Color(0.045f, 0.06f, 0.11f, 1f);
            _camera.fieldOfView = 55f;
            _camera.transform.position = new Vector3(0f, 16f, -13f);
            _camera.transform.LookAt(Vector3.zero);

            if (UnityEngine.Object.FindFirstObjectByType<Light>() == null)
            {
                var lightGo = new GameObject("Directional Light");
                var light = lightGo.AddComponent<Light>();
                light.type = LightType.Directional;
                light.intensity = 1.15f;
                light.color = new Color(1f, 0.96f, 0.88f);
                lightGo.transform.rotation = Quaternion.Euler(52f, -32f, 0f);
            }
        }

        private void BuildArena()
        {
            CreatePrimitive(PrimitiveType.Plane, "Floor", new Vector3(0f, 0f, 0f), new Vector3(2.2f, 1f, 2.2f), new Color(0.09f, 0.12f, 0.2f));
            float edge = ArenaHalf + 0.5f;
            Color wallColor = new Color(0.22f, 0.28f, 0.42f);
            CreatePrimitive(PrimitiveType.Cube, "Wall North", new Vector3(0f, 0.5f, edge), new Vector3(22f, 1f, 1f), wallColor);
            CreatePrimitive(PrimitiveType.Cube, "Wall South", new Vector3(0f, 0.5f, -edge), new Vector3(22f, 1f, 1f), wallColor);
            CreatePrimitive(PrimitiveType.Cube, "Wall East", new Vector3(edge, 0.5f, 0f), new Vector3(1f, 1f, 22f), wallColor);
            CreatePrimitive(PrimitiveType.Cube, "Wall West", new Vector3(-edge, 0.5f, 0f), new Vector3(1f, 1f, 22f), wallColor);
        }

        private void BuildActors()
        {
            GameObject ball = CreatePrimitive(PrimitiveType.Sphere, "PlayerBall", _ballStart, new Vector3(0.9f, 0.9f, 0.9f), new Color(0.18f, 0.52f, 0.95f));
            _ball = ball.transform;
            _ballBody = ball.AddComponent<Rigidbody>();
            _ballBody.mass = 1f;
            _ballBody.linearDamping = 0.15f;
            _ballBody.angularDamping = 0.4f;
            _ballBody.interpolation = RigidbodyInterpolation.Interpolate;
            _ballBody.constraints = RigidbodyConstraints.FreezePositionY;

            _pickupTaken = new bool[PickupPositions.Length];
            for (int i = 0; i < PickupPositions.Length; i++)
            {
                GameObject pickup = CreatePrimitive(PrimitiveType.Cube, $"Pickup_{i}", PickupPositions[i], new Vector3(0.7f, 0.7f, 0.7f), new Color(1f, 0.78f, 0.22f));
                Collider collider = pickup.GetComponent<Collider>();
                if (collider != null) collider.isTrigger = true;
                var marker = pickup.AddComponent<RollBallPickup>();
                marker.Index = i;
                marker.Game = this;
                _pickups.Add(pickup);
            }

            GameObject chaser = CreatePrimitive(PrimitiveType.Capsule, "Chaser", _chaserStart, new Vector3(0.85f, 0.85f, 0.85f), new Color(0.88f, 0.25f, 0.23f));
            Collider chaserCollider = chaser.GetComponent<Collider>();
            if (chaserCollider != null) chaserCollider.enabled = false;
            _chaser = chaser.transform;
        }

        private static GameObject CreatePrimitive(PrimitiveType type, string name, Vector3 position, Vector3 scale, Color color)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            go.transform.position = position;
            go.transform.localScale = scale;
            Renderer renderer = go.GetComponent<Renderer>();
            if (renderer != null) renderer.sharedMaterial = CreateRuntimeMaterial(color);
            return go;
        }

        private static Material CreateRuntimeMaterial(Color color)
        {
            if (_runtimeMaterialTemplate == null) _runtimeMaterialTemplate = Resources.Load<Material>("RuntimeColor");
            Material material = _runtimeMaterialTemplate != null
                ? new Material(_runtimeMaterialTemplate)
                : new Material(Shader.Find("Standard"));
            material.color = color;
            return material;
        }

        private void Restart()
        {
            _rules.Reset();
            _moveInput = Vector3.zero;
            _smokeDrive = false;
            _damageCooldown = 0f;
            if (_ballBody != null)
            {
                _ballBody.position = _ballStart;
                _ballBody.rotation = Quaternion.identity;
                _ballBody.linearVelocity = Vector3.zero;
                _ballBody.angularVelocity = Vector3.zero;
            }
            if (_chaser != null) _chaser.position = _chaserStart;
            for (int i = 0; i < _pickups.Count; i++)
            {
                _pickupTaken[i] = false;
                if (_pickups[i] != null) _pickups[i].SetActive(true);
            }
        }

        private void Update()
        {
            if (_rules == null) return;
            if (Input.GetKeyDown(KeyCode.R))
            {
                Restart();
                return;
            }

            _damageCooldown = Mathf.Max(0f, _damageCooldown - Time.deltaTime);

            if (_rules.State != RollBallState.Playing)
            {
                _moveInput = Vector3.zero;
                return;
            }

            float x = 0f;
            float z = 0f;
            if (Input.GetKey(KeyCode.RightArrow) || Input.GetKey(KeyCode.D)) x += 1f;
            if (Input.GetKey(KeyCode.LeftArrow) || Input.GetKey(KeyCode.A)) x -= 1f;
            if (Input.GetKey(KeyCode.UpArrow) || Input.GetKey(KeyCode.W)) z += 1f;
            if (Input.GetKey(KeyCode.DownArrow) || Input.GetKey(KeyCode.S)) z -= 1f;
            _moveInput = new Vector3(x, 0f, z);
            if (_moveInput.sqrMagnitude > 1f) _moveInput.Normalize();

            _rules.Tick(Time.deltaTime);
            UpdatePickups();
            UpdateChaser();
        }

        private void FixedUpdate()
        {
            if (_ballBody == null) return;
            if (_rules.State != RollBallState.Playing)
            {
                _ballBody.linearVelocity = new Vector3(0f, _ballBody.linearVelocity.y, 0f);
                return;
            }
            Vector3 direction = _smokeDrive ? _smokeDirection : _moveInput;
            _ballBody.linearVelocity = new Vector3(direction.x * BallSpeed, _ballBody.linearVelocity.y, direction.z * BallSpeed);
        }

        private void LateUpdate()
        {
            if (_camera == null || _ball == null) return;
            Vector3 focus = new Vector3(_ball.position.x, 0.5f, _ball.position.z);
            Vector3 desired = focus + new Vector3(0f, 16f, -13f);
            float t = 1f - Mathf.Exp(-6f * Time.deltaTime);
            _camera.transform.position = Vector3.Lerp(_camera.transform.position, desired, t);
            _camera.transform.LookAt(focus);
        }

        private void UpdatePickups()
        {
            Vector3 ballPos = _ball != null ? _ball.position : _ballStart;
            for (int i = 0; i < _pickups.Count; i++)
            {
                if (_pickupTaken[i] || _pickups[i] == null) continue;
                Transform pickup = _pickups[i].transform;
                pickup.Rotate(0f, 70f * Time.deltaTime, 0f, Space.World);
                Vector3 delta = pickup.position - ballPos;
                delta.y = 0f;
                if (delta.sqrMagnitude <= PickupReach * PickupReach) CollectPickupInternal(i);
            }
        }

        public void OnPickupEntered(RollBallPickup pickup)
        {
            if (pickup == null) return;
            CollectPickupInternal(pickup.Index);
        }

        private void CollectPickupInternal(int index)
        {
            if (_rules.State != RollBallState.Playing) return;
            if (index < 0 || index >= _pickups.Count) return;
            if (_pickupTaken[index]) return;

            _pickupTaken[index] = true;
            if (_pickups[index] != null) _pickups[index].SetActive(false);
            _rules.CollectPickup();
        }

        private void UpdateChaser()
        {
            if (_chaser == null || _ball == null) return;
            Vector3 target = new Vector3(_ball.position.x, _chaserStart.y, _ball.position.z);
            _chaser.position = Vector3.MoveTowards(_chaser.position, target, ChaserSpeed * Time.deltaTime);
            Vector3 delta = _chaser.position - _ball.position;
            delta.y = 0f;
            if (delta.sqrMagnitude <= ChaserReach * ChaserReach && _damageCooldown <= 0f)
            {
                _rules.Damage(1);
                _damageCooldown = DamageCooldownSeconds;
                _chaser.position = _chaserStart;
            }
        }

        private IEnumerator SmokeRoutine()
        {
            yield return null;
            yield return null;
            Vector3 start = _ballBody != null ? _ballBody.position : Vector3.zero;
            _smokeDrive = true;
            _smokeDirection = Vector3.right;
            for (int i = 0; i < 28; i++) yield return new WaitForFixedUpdate();
            _smokeDrive = false;
            Vector3 afterMove = _ballBody != null ? _ballBody.position : Vector3.zero;
            float moved = Vector3.Distance(start, afterMove);

            int collected = 0;
            if (_pickups.Count > 0 && _ballBody != null)
            {
                _ballBody.linearVelocity = Vector3.zero;
                _ballBody.position = new Vector3(_pickups[0].transform.position.x, _ballStart.y, _pickups[0].transform.position.z);
                yield return new WaitForFixedUpdate();
                yield return new WaitForFixedUpdate();
                for (int i = 0; i < _pickupTaken.Length; i++) if (_pickupTaken[i]) collected++;
            }

            bool ok = _ballBody != null && moved > 0.5f && collected >= 1 && _rules.State == RollBallState.Playing;
            string message = $"[GameHarness] rollball-smoke-{(ok ? "ok" : "FAILED")} moved={moved:F2} collected={collected} pickups={_pickups.Count} hp={_rules.Health}/{_rules.MaxHealth} time={_rules.TimeLeft:F1} state={_rules.State}";
            if (ok) Debug.Log(message);
            else Debug.LogError(message);
            Application.Quit(ok ? 0 : 1);
        }

        private void EnsureStyles()
        {
            if (_stylesReady) return;
            _stylesReady = true;
            if (_font == null) _font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei", "Arial" }, 18);
            Font font = _font != null ? _font : GUI.skin.font;
            _titleStyle = Style(font, 28, FontStyle.Bold, new Color(0.95f, 0.97f, 1f), TextAnchor.MiddleLeft);
            _hudStyle = Style(font, 22, FontStyle.Bold, new Color(1f, 0.88f, 0.5f), TextAnchor.MiddleLeft);
            _bodyStyle = Style(font, 18, FontStyle.Normal, new Color(0.9f, 0.93f, 0.98f), TextAnchor.MiddleLeft);
            _smallStyle = Style(font, 16, FontStyle.Normal, new Color(0.72f, 0.79f, 0.9f), TextAnchor.MiddleLeft);
            _bigStyle = Style(font, 44, FontStyle.Bold, Color.white, TextAnchor.MiddleCenter);
            _buttonStyle = new GUIStyle(GUI.skin.button)
            {
                font = font,
                fontSize = 21,
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter,
            };
            _buttonStyle.normal.background = Texture2D.whiteTexture;
            _buttonStyle.hover.background = Texture2D.whiteTexture;
            _buttonStyle.active.background = Texture2D.whiteTexture;
            _buttonStyle.normal.textColor = Color.white;
            _buttonStyle.hover.textColor = Color.white;
            _buttonStyle.active.textColor = Color.white;
        }

        private static GUIStyle Style(Font font, int size, FontStyle fontStyle, Color color, TextAnchor anchor)
        {
            var style = new GUIStyle(GUI.skin.label)
            {
                font = font,
                fontSize = size,
                fontStyle = fontStyle,
                alignment = anchor,
            };
            style.normal.textColor = color;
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
            if (_rules == null) return;
            EnsureStyles();

            float scale = Mathf.Min(Screen.width / VirtualWidth, Screen.height / VirtualHeight);
            if (scale <= 0f) scale = 1f;
            float offsetX = (Screen.width - VirtualWidth * scale) * 0.5f;
            float offsetY = (Screen.height - VirtualHeight * scale) * 0.5f;
            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = Matrix4x4.TRS(new Vector3(offsetX, offsetY, 0f), Quaternion.identity, new Vector3(scale, scale, 1f));

            DrawRect(new Rect(20f, 18f, 480f, 130f), new Color(0.035f, 0.05f, 0.085f, 0.88f));
            GUI.Label(new Rect(38f, 28f, 440f, 40f), "滚滚收集 · 3D 物理探针", _titleStyle);
            GUI.Label(new Rect(38f, 74f, 450f, 30f),
                $"光球 {_rules.Score}/{_rules.TotalPickups}    时间 {Mathf.CeilToInt(_rules.TimeLeft)}s    生命 {_rules.Health}/{_rules.MaxHealth}",
                _hudStyle);
            GUI.Label(new Rect(38f, 112f, 450f, 24f), "WASD / 方向键滚动 · 别被红色追猎者碰到 · R 重开", _smallStyle);

            if (_rules.State == RollBallState.Won)
            {
                DrawOverlay("收集完成！", new Color(1f, 0.86f, 0.45f),
                    $"剩余 {_rules.TimeLeft:F1} 秒 · 生命 {_rules.Health}/{_rules.MaxHealth}");
            }
            else if (_rules.State == RollBallState.Lost)
            {
                string reason = _rules.Health <= 0 ? "被追猎者抓住了……" : "时间到！";
                DrawOverlay(reason, new Color(1f, 0.62f, 0.58f),
                    $"已收集 {_rules.Score}/{_rules.TotalPickups} 颗光球");
            }

            GUI.matrix = previous;
        }

        private void DrawOverlay(string title, Color titleColor, string subtitle)
        {
            DrawRect(new Rect(0f, 0f, VirtualWidth, VirtualHeight), new Color(0.02f, 0.03f, 0.06f, 0.72f));
            DrawRect(new Rect(400f, 190f, 480f, 320f), new Color(0.09f, 0.12f, 0.2f, 1f));
            DrawRect(new Rect(400f, 190f, 480f, 5f), new Color(0.86f, 0.66f, 0.24f, 1f));
            _bigStyle.normal.textColor = titleColor;
            GUI.Label(new Rect(420f, 220f, 440f, 64f), title, _bigStyle);
            GUI.Label(new Rect(430f, 300f, 420f, 30f), subtitle, _hudStyle);
            Color previous = GUI.backgroundColor;
            GUI.backgroundColor = new Color(0.2f, 0.44f, 0.78f);
            if (GUI.Button(new Rect(510f, 400f, 260f, 56f), "再来一局 (R)", _buttonStyle)) Restart();
            GUI.backgroundColor = previous;
        }
    }
}