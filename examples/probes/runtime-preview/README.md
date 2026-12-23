# Runtime Preview 探针（V0.7.22）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的 `capture_runtime_preview` 能力——进入真实 Play Mode、等待指定帧后截图、采样运行态对象数量与时间快照、汇总 Console 错误摘要、截图后退出进程且不保存场景——并用自写逐帧运动脚本与错误注入脚本验证不同等待帧画面存在可见差异、Console 错误能被捕获，以及缺失相机路径的负向拒绝。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/RuntimeLab/` 下的材质、场景、自写运行时脚本与测试均为探针自建，只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 夹具生成 | `create_material` 生成 `Accent.mat`（0.9,0.42,0.16,1）与 `Floor.mat`（0.16,0.2,0.27,1）；`create_scene` 生成 `RuntimeLab.unity`（默认 Main Camera + Directional Light）与 `ErrorLab.unity`；`add_objects` 在两场景分别加入 Floor/Mover 与 ErrorCube；`add_component` 给 Mover 挂 `RuntimeLab.Mover`、给 ErrorCube 挂 `RuntimeLab.RuntimeErrorProbe`；`assign_material` 给 Floor 赋 `Floor.mat` | 全部真实动作 exit=0；`RuntimeLab.unity` SHA256 `FF2D5C3A47A7B1EC44C1FF499304EEDE114F8D2060BE38A5AAE13524C53068EC`；运行前后哈希一致，未保存场景 |
| 运行态预览 f3 | `capture_runtime_preview`：`scene_path: Assets/RuntimeLab/RuntimeLab.unity`、`camera_path: Main Camera`、`wait_frames: 3`、480×270、`output_path: Previews/runtime-f3.png` | `job-my07zykg-a7d3` exit=0：480×270、57822 字节；第 3 帧、游戏时间 0.025 秒、真实耗时 0.252 秒、对象 18、Console 错误 0；`Previews/runtime-f3.png` |
| 运行态预览 f35 | 同场景，`wait_frames: 35`、480×270、`output_path: Previews/runtime-f35.png` | `job-my0807ch-64ba` exit=0：480×270、56355 字节、第 35 帧、游戏时间 0.035 秒、真实耗时 0.265 秒、对象 18、Console 错误 0；`Previews/runtime-f35.png`；与 f3 字节内容不同，画面中方块位置/朝向明显变化 |
| 运行态 Console 错误摘要 | `ErrorLab.unity`（ErrorCube 挂 `RuntimeLab.RuntimeErrorProbe`，`Start` 调 `Debug.LogError`），默认相机、`wait_frames: 4`、320×180、`output_path: Previews/error-runtime.png` | `job-my080fqv-403b` exit=0：320×180、26670 字节、第 4 帧、对象 16、`runtime_console_error_count=1`、错误列表含 `[Error] RuntimeErrorProbe expected error`；`Previews/error-runtime.png` |
| 负向：缺失相机对象 | `camera_path: "NoSuchCamera"`、`wait_frames: 2`、160×90、`output_path: Previews/neg-camera.png` | `job-my080o4a-16c9` exit=1：`camera object not found: NoSuchCamera`；未生成 `neg-camera.png`，场景文件未改 |
| 负向：输入校验 | Node 侧省略 `scene_path`、非法 `scene_path`、越界 `wait_frames`/宽高、workspace 外输出、非 `.png`、非法 `camera_path`、静态/动画预览专属字段等 | 返回 `INVALID_INPUT`，不启动 Unity |
| EditMode 独立断言 | `preset unity_editmode_tests`：`RuntimePreviewTests` 两项——`RuntimeLabSceneHasMoverAndCamera`（场景含 Main Camera/Camera、Mover/Mover 组件、Floor，且编辑态不存在运行时 `RuntimeMarker`）与 `MoverPositionAdvancesDeterministicallyWithFrameCount`（`PositionAtFrame` 第 3/35 帧位置确定且位移 > 4） | `job-my07zl8w-66a9` **9/9 通过**（RollBall 7 + `RuntimePreviewTests` 2），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed | 最终证据使用 `job-my07zl8w-66a9`、`job-my07zykg-a7d3`、`job-my0807ch-64ba`、`job-my080fqv-403b` 回查通过；T1 保留早期桥复验证据；G1–G5 保持 pending |

### 真实 Unity 暴露的细节

- **Play Mode 必须保持进程存活**：带 `-quit` 的 Unity 批处理会在进入 Play Mode 后很快退出，无法等帧截图；运行态预览因此以带图形设备模式启动并省略 `-quit`，通过 `GAME_HARNESS_BRIDGE_KEEP_ALIVE=1` 与 `GAME_HARNESS_BRIDGE_STATE=<state path>` 让桥在域重载后从状态文件恢复，等待指定帧后写响应并由 `EditorApplication.Exit(0)` 主动退出进程结束 Play Mode。
- **跨域重载恢复**：进入 Play Mode 触发脚本域重载，普通静态回调会丢失；桥用 `[InitializeOnLoad]` 静态构造函数读取状态文件恢复 `RuntimePreviewState`，重新挂接 `EditorApplication.update` 与 `Application.logMessageReceived`，并用状态里的 `request_path / response_path / stage / started_utc_ticks` 继续等待与写回响应。
- **RollBall 模板自动启动**：`RollBallBootstrap` 带 `[RuntimeInitializeOnLoadMethod]`，会在任意场景进入 Play Mode 时自动启动 RollBallGame，因此 `RuntimeLab.unity` 编辑态 4 个对象、运行态 18 个（含 RollBall 运行时对象与 `Mover.Start` 生成的 `RuntimeMarker` 球），`ErrorLab.unity` 运行态为 16 个。运行态截图同时出现 RollBall 场景与探针的橙色移动方块/白色标记，不影响等待帧差异与 Console 摘要验证。
- **游戏时间与真实耗时**：`runtime_time_seconds` 为进入 Play Mode 后 `Time.time` 的差值，`runtime_realtime_seconds` 为 `Time.realtimeSinceStartup` 的差值；批处理运行态下每帧实际耗时很短（f3 0.025 秒 / f35 0.035 秒，真实耗时约 0.25–0.27 秒），所以等待帧仍能产生可见位移。RedRunner 自身 `Time.time` 为 0 时 `runtime_time_seconds` 为 0 属正常，真实耗时仍有值。
- **Console 错误摘要过滤噪声**：桥只收集 `LogType.Error / Exception / Assert` 摘要（最多 20 条，日志文件上限 256KB），并过滤 Unity 批处理内部 `UnityEditor.Search.SearchDatabase/SearchInit` 初始化异常噪声；探针注入的 `Debug.LogError` 被完整保留，退出阶段的 UDS/MemoryLeaks 日志不属于 Console 错误摘要。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\runtime-preview --name "Runtime Preview Probe" --genre "Unity Play Mode 运行态预览" --core-loop "用 capture_runtime_preview 在真实 Play Mode 中等待指定帧后截图并读取对象数量与 Console 错误摘要" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\runtime-preview --template rollball
# 自写探针脚本与测试已提交：UnityProject/Assets/RuntimeLab/Runtime/{Mover.cs,RuntimeErrorProbe.cs,RuntimeLab.Runtime.asmdef}
# 与 UnityProject/Assets/RuntimeLab/Tests/Editor/{GameHarness.RuntimeLab.Tests.EditMode.asmdef,RuntimePreviewTests.cs}
# 让 Unity 导入新增脚本后可先运行一次 EditMode 测试作为导入/编译确认。

node bin\game-harness.mjs editor create_material --workspace examples\probes\runtime-preview --json '{"material_path":"Assets/RuntimeLab/Accent.mat","color":[0.9,0.42,0.16,1]}'
node bin\game-harness.mjs editor create_material --workspace examples\probes\runtime-preview --json '{"material_path":"Assets/RuntimeLab/Floor.mat","color":[0.16,0.2,0.27,1]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","include_default_objects":true,"save":true}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","save":true,"objects":[{"name":"Floor","primitive":"plane","position":[0,0,1],"scale":[2,1,2]},{"name":"Mover","primitive":"cube","material_path":"Assets/RuntimeLab/Accent.mat","position":[0,1,1],"scale":[0.8,0.8,0.8]}]}'
node bin\game-harness.mjs editor add_component --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","object_path":"Mover","component_type":"RuntimeLab.Mover","save":true}'
node bin\game-harness.mjs editor assign_material --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","object_path":"Floor","material_path":"Assets/RuntimeLab/Floor.mat","save":true}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/ErrorLab.unity","include_default_objects":true,"save":true}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/ErrorLab.unity","save":true,"objects":[{"name":"ErrorCube","primitive":"cube","position":[0,1,0]}]}'
node bin\game-harness.mjs editor add_component --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/ErrorLab.unity","object_path":"ErrorCube","component_type":"RuntimeLab.RuntimeErrorProbe","save":true}'

node bin\game-harness.mjs tool game_task_create --workspace examples\probes\runtime-preview --json '{"title":"新建 runtime-preview 探针并真实 Unity 验证 V0.7.22","description":"在独立探针工程中通过真实编辑器动作创建带逐帧运动脚本的场景，验证 capture_runtime_preview 的等待帧、截图差异、运行态对象快照、Console 错误摘要与场景不落盘，并补 EditMode 数据测试。","acceptance":"RuntimePreviewTests 及探针 EditMode 测试全部通过；两个等待帧预览内容不同；ErrorLab 运行时 Console 错误摘要非空；场景文件哈希保持不变","area":"code","priority":"P0"}'

node bin\game-harness.mjs editor capture_runtime_preview --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","camera_path":"Main Camera","wait_frames":3,"width":480,"height":270,"output_path":"Previews/runtime-f3.png"}'
node bin\game-harness.mjs editor capture_runtime_preview --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","camera_path":"Main Camera","wait_frames":35,"width":480,"height":270,"output_path":"Previews/runtime-f35.png"}'
node bin\game-harness.mjs editor capture_runtime_preview --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/ErrorLab.unity","wait_frames":4,"width":320,"height":180,"output_path":"Previews/error-runtime.png"}'

# 负向示例：相机对象不存在，应失败且不生成 PNG
node bin\game-harness.mjs editor capture_runtime_preview --workspace examples\probes\runtime-preview --json '{"scene_path":"Assets/RuntimeLab/RuntimeLab.unity","camera_path":"NoSuchCamera","wait_frames":2,"width":160,"height":90,"output_path":"Previews/neg-camera.png"}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\runtime-preview
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\runtime-preview --json '{"id":"<editmode-job-id>","timeout_ms":240000}'
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\runtime-preview --json '{"id":"T1","status":"done","evidence":"<run-job-ids> passed；<editmode-job-id> passed；EditMode 9/9 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\runtime-preview --json '{"id":"G0","status":"passed","evidence":"<run-job-ids> passed；<editmode-job-id> passed；EditMode 9/9 通过"}'
```

`UnityProject/Assets/RuntimeLab/` 下的 `Accent.mat`、`Floor.mat`、`RuntimeLab.unity`、`ErrorLab.unity`、`Runtime/Mover.cs`、`Runtime/RuntimeErrorProbe.cs`、`Runtime/RuntimeLab.Runtime.asmdef`、`Tests/Editor/RuntimePreviewTests.cs` 与测试 asmdef、`Previews/runtime-f3.png`、`Previews/runtime-f35.png`、`Previews/error-runtime.png`，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，只验证 Unity 编辑器中 `capture_runtime_preview` 的真实 Play Mode 截图与快照链路；不是外部第三方工程验证，也不模拟键鼠/触屏输入、UI 点击、联网、音频输出或视频录制，不替代真人试玩记录。
- `capture_runtime_preview` 必须传 `scene_path`（`Assets/` 下 `.unity`）；`wait_frames` 为 0–600 整数、默认 30；`width`/`height` 64–2048、默认 960×540；`output_path` 必须在 workspace 内且为 `.png`（默认 `.game-harness/previews/runtime-*.png`）；`camera_path` 可选（省略时依次选 `Camera.main`、启用的场景相机、按 Renderer 包围盒临时创建自动相机）；`background_color` 仅用于无相机时临时相机；不接受 `asset_path / object_path / camera_position / camera_target / light_* / transparent_background / animation_*` 等静态或动画预览专属字段。
- 本次真实 Unity 验证使用显式 `Main Camera`（RuntimeLab）与默认相机（ErrorLab、RedRunner `Play.unity`）；无相机时临时自动相机、`background_color` 与 `wait_frames=0` 分支仅由 Node 单测覆盖，未单独做真实 Unity 截图验证。`RuntimeLab.unity` 实际由 RollBall 模板自动启动的 RollBallGame 叠加探针对象，属模板夹具现象，不是工具自动生成的内容。
- 运行态快照只统计活动场景根对象及全部后代 `Transform` 数、`Time.time` / `Time.realtimeSinceStartup` 差值与 Console 错误摘要（最多 20 条、过滤内部 Search 噪声），不提供对象字段、物理状态、帧率统计或 profiler 数据；截图后直接退出 Unity 进程结束 Play Mode，不保存场景，也不提供继续交互的 Play Mode 会话。
- 退出阶段 Unity 批处理仍会输出 UDS、MemoryLeaks、线程终止等引擎日志噪声；结果判断以 job 状态、exit code、响应 JSON 与场景文件哈希为准。旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `capture_runtime_preview` 会在启动 Unity 前按 `BridgeVersion >= 0.7.22` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。