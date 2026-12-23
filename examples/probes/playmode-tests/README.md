# PlayMode Test 探针（V0.7.12）

目标：用真实 Unity 6000.7.1f1 验证新的 `unity_playmode_tests` 预设与证据链——在批处理 PlayMode 中运行运行时测试、按 job 隔离 XML、校验 NUnit XML 的 `platform` 字段，并让任务验收按 `EditMode` / `PlayMode` 区分测试证据。工程由 RollBall 模板脚手架生成，只新增一组 PlayMode 测试夹具；不是打磨某款游戏。

## 新增夹具

- `Assets/RollBall/Tests/PlayMode/RollBall.Tests.PlayMode.asmdef`（引用 `RollBall.Core`、`RollBall.Presentation`、`UnityEngine.TestRunner`）。
- `Assets/RollBall/Tests/PlayMode/RollBallPlayModeTests.cs`：
  1. `BootstrapBuildsRuntimeWorldInPlayMode`：等待运行时引导，断言 `RollBallGame`、`PlayerBall`（带 `Rigidbody`）、`Floor`、`Chaser` 与 `RollBallPickup` 已生成；
  2. `PhysicsMovesBallAndPickupCollectionWorksInPlayMode`：通过 `RollBallGame` 内部 `_smokeDrive/_smokeDirection` 测试缝驱动真实 `FixedUpdate`，等待物理步后断言球位移；再把球移到拾取物位置，断言拾取物被收集并停用。

这两条测试只能在 PlayMode 下运行（依赖 `[UnityTest]`、运行时物理步与 `RuntimeInitializeOnLoadMethod` 引导）。同样两份文件已同步进 `templates/rollball-3d/Assets/RollBall/Tests/PlayMode/`，单测守护模板与探针副本一致。

## 验证结果

| 能力 | 命令 | 结果 |
| --- | --- | --- |
| 首次失败可诊断 | `preset unity_playmode_tests` | `job-mxzieizl-14c0`：`failed` / exit=2，测试 1/2、1 失败；`diagnose` 输出 `PlayMode 测试：1/2 未全部通过/未验证，1 失败` 并定位 `PhysicsMovesBallAndPickupCollectionWorksInPlayMode`（期望 x 位移 > 0.1，实际 0.0）。原因是 `RollBallGame.FixedUpdate` 每步按输入重设速度，测试直接改 `linearVelocity` 被覆盖；改为设置 `_smokeDrive/_smokeDirection` 驱动后通过 |
| PlayMode 通过 | `preset unity_playmode_tests` | `job-mxzifflm-f505`：`passed` / exit=0，约 11 秒，**2/2 通过**，XML `test-results/playmode-job-mxzifflm-f505.xml` 含 `<property name="platform" value="PlayMode" />`；`diagnose` 输出 `PlayMode 测试：2/2 通过` |
| 同工程 EditMode 共存 | `preset unity_editmode_tests` | `job-mxzifrwk-243e`：`passed` / exit=0，约 10 秒，**7/7 通过**，XML `test-results/editmode-job-mxzifrwk-243e.xml`；两类 XML 前缀分别为 `playmode-` / `editmode-`，互不覆盖 |
| 账本真实证据 | 先创建 T1/T2，再运行测试 | PlayMode `job-mxzigb7h-945f`（2/2，XML `playmode-job-mxzigb7h-945f.xml`，platform=PlayMode）；EditMode `job-mxzigjgq-d3ba`（7/7，XML `editmode-job-mxzigjgq-d3ba.xml`） |
| 平台不匹配拒判 | `game_task_update` 用 EditMode job 给验收含 “PlayMode 测试” 的 T1 标 done | 拒绝：`EVIDENCE_TESTS_REQUIRED`（任务验收提到 PlayMode 测试，但没有 `unity_playmode_tests` 且本任务 XML 全部通过的 job）；任务未写入 done |
| 按平台回填 | T1 用 `job-mxzigb7h-945f passed；PlayMode 2/2 通过`；T2 用 `job-mxzigjgq-d3ba passed；EditMode 7/7 通过` | 均通过签名、日志/XML 摘要、平台与时效校验，T1/T2 `done`；G0 用 `job-mxzigb7h-945f` 标 `passed` |
| 静态检查 | `inspect` | 诊断错误 0 · 静态提醒 0；另有常规提醒“EditorBuildSettings 中没有启用的场景”（模板默认，未构建）；脚本 9、asmdef 6（含 `RollBall.Tests.PlayMode`）、场景 1、材质 1 |

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\playmode-tests --name "PlayMode Test Probe" --genre "Unity PlayMode 运行时测试预设" --core-loop "用 unity_playmode_tests 在真实运行时验证物理、触发器拾取与签名证据账本" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\playmode-tests --template rollball
node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\playmode-tests --timeout-ms 300000
node bin\game-harness.mjs wait <editmode-job-id> --workspace examples\probes\playmode-tests
node bin\game-harness.mjs preset unity_playmode_tests --workspace examples\probes\playmode-tests --timeout-ms 300000
node bin\game-harness.mjs wait <playmode-job-id> --workspace examples\probes\playmode-tests
node bin\game-harness.mjs diagnose <playmode-job-id> --workspace examples\probes\playmode-tests
```

`Assets/RollBall/Tests/PlayMode/`、`T2` 所需的 `tasks.json` / `project.json` 与 `docs/` 随探针提交；`.game-harness/jobs/`、`.game-harness/test-results/` 与 `UnityProject/Library|Logs|obj|Temp` 被忽略，不提交。

## 边界

- 这是**自建 RollBall 同源探针**，验证的是 `unity_playmode_tests` 预设、按 job 隔离的 `playmode-<jobId>.xml`、XML `platform` 校验和按平台任务验收；不是外部第三方工程验证，也没有在外部工程上跑过 PlayMode 测试。
- 当前 PlayMode 使用 `-batchmode -nographics`，覆盖运行时引导、物理步、拾取逻辑与测试结果回查；**不验证渲染画面、输入设备、真实窗口或帧率**。这些仍由 Windows 构建 + 窗口冒烟/真人试玩负责。
- 仍**不支持**测试过滤（`-testFilter`）、覆盖率、Unity Test Framework 之外的测试运行器；NUnit XML 若缺少 `platform` 属性，平台一致性检查会跳过（旧的 EditMode 输出兼容），不会据缺失值拒判。
- 探针测试通过反射访问 `RollBallGame._smokeDrive/_smokeDirection` 作为确定性测试缝；以后若重命名这两个字段，需要同步更新探针与模板测试。
- 证据链仍是本机 HMAC 防误改/防手写，不是 OS 权限隔离；`-nographics` 批处理日志仍有 Unity UDS/MemoryLeaks 噪声，判定以 job 状态、exit code、编译错误和 XML 为准。