# 跨项目验证与自建样本验证（2026-12-22）

> **范围与证据边界**：本文件记录 V0.7.1 的自建样本验证，以及 2026-12-22 新增的两项外部验证：
>
> 1. **陌生开源 Unity 源码工程**：`Unity-Technologies/UnityPlayground`（MIT）。在隔离副本上跑通 `inspect`、`reference-study`、`unity_compile`、编辑器桥 `project_info` / `get_hierarchy`；`unity_editmode_tests` 因工程没有测试用例执行 0/0，被正确判为“未验证/失败”；`unity_build_windows` 因未套用本仓库脚手架、缺少 `BuildGame.cs` 失败，记为明确边界。
> 2. **外部 Mono 构建**：`Interkarma/daggerfall-unity` `v1.1.1-cve-2025` 的 Windows 64 位 Release（MIT 代码）。`reference-study --authorized` 对 6/6 个用户程序集分析成功。
>
> 这里的“跨项目验证”仅指上述已列明能力及边界，**不代表全部能力在所有外部项目上通用**；仍属自建样本的证据单独列在第 4 节。对应代码：Game Harness V0.7.1（23 个工具，36 项 Node 单元测试）。

## 1. 外部验证 A：陌生开源 Unity 工程 UnityPlayground

### 1.1 参考对象与隔离

- 仓库：`Unity-Technologies/UnityPlayground`（<https://github.com/Unity-Technologies/UnityPlayground>），`License.md` 为 MIT（Copyright (c) 2016 Unity Technologies - Evangelism Team）。
- 验证基线：commit `1784663d1790de7015b3adaa29e57c3276a8f19d`（2026-11-03，`Reserialized many assets`）；工程声明 Unity 版本 `6000.0.66f2`。
- 隔离位置：浅克隆到仓库外的 `C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\UnityProject`，本仓库未复制第三方源码或素材。
- 实际编辑器：`C:\Program Files\Unity\Hub\Editor\6000.7.1f1\Editor\Unity.exe`（Unity 6000.7.1f1）。Unity 首次用更高版本打开时自动升级了包和 9 个受控文件（`ProjectVersion.txt`、`Packages/manifest.json`、`Packages/packages-lock.json`、URP 与 ProjectSettings 资源），因此外部工程必须在干净副本或 VCS 上运行并检查 diff。
  - 包升级示例：`com.unity.inputsystem` 1.18.0 → 6.7.0、`com.unity.render-pipelines.universal` 17.3.0 → 17.7.0、`com.unity.ugui` 2.0.0 → 2.7.0、Rider/Visual Studio 包同步升级；新增若干内置模块，移除 `com.unity.modules.vr`。

### 1.2 工具层执行结果

| 能力 | 命令 / 动作 | 真实结果（job / 输出） | 结论 / 边界 |
| --- | --- | --- | --- |
| 只读检查 | `node bin\game-harness.mjs inspect --workspace <ws>` | 初始（升级前）：Unity `6000.0.66f2`、包 39 个、Test Framework 未配置、场景 7、预制体 30、材质 7、脚本 91、asmdef 0；6 个构建场景中仅 `MazeLevel1.unity` 启用；提示尚未安装桥。升级后：Unity `6000.7.1f1`、包 46 个、脚本 92、asmdef 1（桥） | 检查通过。边界：`inspect` 只看 `manifest.json` 直接声明，工程升级后 `packages-lock.json` 已有内置 `com.unity.test-framework@1.9.0`，但 `inspect` 仍提示“未配置 / EditMode 测试预设不可用”，该提示偏保守且不准确 |
| REA 源码参考拆解 | `node bin\game-harness.mjs reference-study <ws>\UnityProject --authorized --output-dir <ws>\reference-study` | `kind=unity-project`；`rea-agents@6.0.0`；文件 367、扫描脚本 91/91（未截断）、场景 7、预制体 30、贴图 214、模型 3、材质 7；103 个类（MonoBehaviour 18 / ScriptableObject 1 / Editor 49 / Test 0）；14 类设计信号；报告与 `study.json` 在 `<ws>\reference-study` | 陌生开源工程源码拆解通过。该工程是教学示例集合，没有测试，不能当作外部测试通过证据 |
| 批处理编译 | `preset unity_compile --timeout-ms 900000` | `job-mxy2ifx9-061b`：`passed` / exit=0，约 2 分 10 秒；`diagnose` 输出“通过”，编译错误 0；仅包内警告（如 `CS0618`、`UAL0010`、`UAL0013`） | 编译链路在陌生工程通过；首次导入耗时主要来自包下载与 39→46 个包的资源导入 |
| 编辑器桥读工程 | `editor project_info --workspace <ws>` | `job-mxy2mgzq-93a5`：exit=0；自动安装 `Assets/GameHarness/Editor/HarnessBridge.cs`（41,713 字节）与 `GameHarness.Bridge.Editor.asmdef`；返回 Unity 6000.7.1f1、工程路径与 6 个构建场景条目 | 桥在陌生工程可自动补装并执行只读动作 |
| 编辑器桥读场景 | `editor get_hierarchy --workspace <ws> --json '{"scene_path":"Assets/UnityTechnologies/Playground/Examples/Maze/MazeLevel1.unity"}'` | `job-mxy2tzz7-aff0`：exit=0；读取 50 个对象（Main Camera、Alien、EndofLevel、UserInterface、Layout、Coins、GreenHills 等）及组件、预制体来源 | 桥解析陌生工程真实场景通过；仅验证读动作，10 个桥动作未全部在外部工程逐项验证 |
| EditMode 测试 | `preset unity_editmode_tests --timeout-ms 300000` | `job-mxy2myhd-b60a`：job `passed` / exit=0，约 13 秒；日志 `No tests were executed.`；XML `total="0" passed="0" failed="0" result="Passed"`；`diagnose` 输出“未通过/未验证 · … passed (exit=0)”，原因“测试 XML 没有有效测试用例，测试未验证” | 0/0 判定逻辑在外部工程通过。边界：工程无测试用例，尚未在外部工程跑出真实测试通过路径；Unity 6.7 内置/传递解析的测试框架仍会产出一个 0 用例 XML |
| Windows 构建 | `preset unity_build_windows --timeout-ms 300000` | `job-mxy2rw7y-873e`：`failed` / exit=1，约 13 秒；日志 `executeMethod class 'BuildGame' could not be found.`；`diagnose` 输出“未通过/未验证”，列出失败信号并报缺少 Windows 构建成功标记 | **失败边界**：构建预设调用 `GameHarness.EditorTools.BuildGame.BuildWindows`，该脚本只由 `game_unity_scaffold` 模板安装；不会自动补装到任意已有 Unity 工程，因此对“不套用本仓库脚手架的外部工程”当前不可直接用 |

### 1.3 证据回查复核

在隔离工作区创建任务并调用 `game_task_update`：

- 用编译 job 标 `done`：`evidence = "job-mxy2ifx9-061b passed；unity_compile 编译错误 0"` 被接受，输出 `[已验证 job-mxy2ifx9-061b passed exit=0]`。
- 用 EditMode job 尝试标 `done`：`evidence = "job-mxy2myhd-b60a passed；EditMode 0/0 通过"` 被拒：`EVIDENCE_TESTS_NOT_PASSED`（`total=0, passed=0, failed=0, skipped=0, inconclusive=0, result=Passed`）；随后改为 `blocked` 并写明原因。
- 失败边界保留：编译任务 `job-mxy2ifx9-061b` 接受；0/0 测试任务 `job-mxy2myhd-b60a` 拒绝；构建失败任务 `job-mxy2rw7y-873e` 诊断未通过。

原始产物（仓库外，保留在验证机）：

- `C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\.game-harness\jobs\job-mxy2ifx9-061b.json` / `.log`
- `...\.game-harness\jobs\job-mxy2mgzq-93a5.json`（project_info）、`job-mxy2tzz7-aff0.json`（get_hierarchy）
- `...\.game-harness\jobs\job-mxy2myhd-b60a.json`、`...\.game-harness\test-results\editmode-job-mxy2myhd-b60a.xml`（0/0）
- `...\.game-harness\jobs\job-mxy2rw7y-873e.json` / `.log`（`executeMethod class 'BuildGame' could not be found.`）
- `...\reference-study\REFERENCE_STUDY.md`、`study.json`

## 2. 外部验证 B：外部 Mono 构建 Daggerfall Unity

### 2.1 对象与许可证

- 仓库：`Interkarma/daggerfall-unity`（MIT，GitHub 3,622 stars）。
- 使用官方 GitHub Release `v1.1.1-cve-2025`（2025-10-05 发布）附件 `dfu_windows_64bit-v1.1.1.zip`（50,240,819 字节，约 47.91 MB）：
  <https://github.com/Interkarma/daggerfall-unity/releases/download/v1.1.1-cve-2025/dfu_windows_64bit-v1.1.1.zip>
- 解压到仓库外 `C:\Users\admin\Documents\game-harness-validation\external-mono-build\daggerfall-unity-v1.1.1`；仅做托管程序集静态分析，不运行游戏、不复制游戏素材。该 Release 是代码构建，不包含需另行提供的原版游戏数据。
- 后端确认：存在 `MonoBleedingEdge/`、`DaggerfallUnity_Data\Managed\Assembly-CSharp.dll`；不存在 `GameAssembly.dll`；`study.json` 的 `build.il2cpp=false`。

### 2.2 REA 托管分析结果

命令：

```powershell
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\external-mono-build\daggerfall-unity-v1.1.1 --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\external-mono-build\reference-study
```

结果概览（`study.json` 与 CLI 输出）：

- `kind=unity-build`；`build_name=daggerfall-unity-v1.1.1`；`data_dir=DaggerfallUnity_Data`；可执行标记 `DaggerfallUnity.exe`、`UnityCrashHandler64.exe`、`UnityPlayer.dll`；`rea-agents@6.0.0`。
- 数据清点：关卡 2、sharedassets 2、`.assets` 4 个（24.30 MB）、StreamingAssets 434 个（6.67 MB）、AssetBundle 0。
- `Managed` 共 126 个 DLL，过滤引擎/系统程序集后取**前 6 个用户程序集**；6/6 状态 `ok`、覆盖率均为 `complete`；合计用户类型 3,145、方法 27,594；原始证据 `raw/` 共 12 个文件 196.96 MB（其中 `Assembly-CSharp.members.json` 约 133.8 MB、`mcs.members.json` 约 66.2 MB）。

| 程序集 | 类型（总数 / 用户） | 方法（有 IL 方法体） | 字段 | 调用边 | 状态 |
| --- | --- | --- | --- | --- | --- |
| `Assembly-CSharp.dll` | 2249 / 2023 | 16511（15480） | 17125 | 92601 | ok，complete |
| `Assembly-CSharp-firstpass.dll` | 12 / 11 | 46（46） | 41 | 528 | ok，complete |
| `Accessibility.dll` | 4 / 3 | 21（0） | 41 | 0 | ok，complete |
| `FullSerializer - Unity.dll` | 78 / 70 | 465（453） | 145 | 2414 | ok，complete |
| `INIFileParser.dll` | 21 / 18 | 206（203） | 58 | 621 | ok，complete |
| `mcs.dll` | 1059 / 1020 | 10345（9999） | 4520 | 46921 | ok，complete |

边界与读数注意：

- **最多 6 个程序集**：126 个 DLL 中只分析前 6 个用户程序集，不能视为完整构建覆盖；大工程会截断。
- **过滤噪声**：`mcs.dll` 是 Mono 编译器程序集（1020 用户类型 / 10345 方法），`Accessibility.dll` 是系统辅助库，`FullSerializer`、`INIFileParser` 是第三方库；它们都被计入 3,145 / 27,594 的总数。真正的游戏逻辑主要在 `Assembly-CSharp.dll`（2023 用户类型、16,511 方法、92,601 调用边）。
- **证据规模**：仅 6 个程序集就生成约 197 MB 原始 JSON；后续需要按命名空间/域过滤与输出限量。
- **静态证据不是行为规格**：类型/方法/字段/调用边只给出结构坐标，不证明运行时行为，也不替代自有行为规格与验收用例；仍不复制源码/素材、不破解、不脱壳。

## 3. 跨项目验证矩阵（严格按证据）

| 能力 | 自建样本 | 陌生开源 Unity 工程（UnityPlayground） | 外部 Mono 构建（Daggerfall Unity） | 当前可宣称 |
| --- | --- | --- | --- | --- |
| 只读工程检查 `inspect` | 通过 | 通过（含版本/包/资源/构建场景/桥提醒） | 不适用 | 已跨项目验证 |
| REA 源码参考拆解 | 通过（RollBall 源码、自建 JS 探针） | 通过（103 类、14 类设计信号） | 不适用 | 已跨项目验证（外部 JS 应用仍未验证） |
| REA 托管构建参考拆解 | 通过（RollBall 构建 2/2，7 类型/57 方法/422 调用边） | 不适用 | 通过（6/6 分析成功；最多 6 个程序集、含过滤噪声） | 已跨项目验证，但受 6 个程序集上限与程序集过滤边界限制 |
| 编辑器桥只读动作 | 通过（tool-layer 12 次成功调用） | 通过（`project_info`、`get_hierarchy` 50 对象） | 不适用 | 已跨项目验证（仅只读两动作；写动作未在外部工程验证） |
| 批处理编译 `unity_compile` | 通过 | 通过（`job-mxy2ifx9-061b`，exit=0，错误 0） | 不适用 | 已跨项目验证 |
| EditMode 测试判定 | 通过（自建 7/7、19/19 等） | 0/0 被正确拒判；工程无真实测试 | 不适用 | 判定逻辑已验证；外部项目真实测试通过路径尚未验证 |
| Windows 构建预设 | 通过（自建模板工程） | **失败**：缺少 `BuildGame.cs`（`executeMethod class 'BuildGame' could not be found`） | 不适用 | **未跨项目通过**；仅对套用本仓库脚手架/带 `BuildGame.cs` 的工程可用 |
| 证据回查 `verifyEvidence` | 通过（7/7 接受、8/8 拒绝） | 通过（编译 job 接受；0/0 job 以 `EVIDENCE_TESTS_NOT_PASSED` 拒绝） | 不适用 | 已跨项目验证 |
| 外部 JS/ASAR、IL2CPP、FBX/GLB | 仅自建 JS 探针；IL2CPP 仅清点；FBX/GLB 未实测 | 不适用 | 不适用 | 未验证，不宣称 |

## 4. 自建样本验证（基线）

### 4.1 GridRun（2D 规则 + IMGUI + 真实试玩）

样本：`examples/first-slice`，模板：`templates/unity-slice`。

- 规则核心：6×6 网格、10 层、35 个敌人、三选一升级、层间回复、确定性种子；规则层不依赖 Unity 引擎，可跑 EditMode 测试。
- V0.5 真实验证：EditMode 通过、Windows 构建通过、`-gh-smoke` 退出 0；实机试玩 2 条（V0.3 种子 `#515902` fun 2/5；V0.5 种子 `#17518` 10 层通关、HP 13/35、35 击杀、100 步、约 10–12 分钟，fun 3.5/5）。
- 整合内容：`MetaProgress.cs` 本地最佳记录与结算展示；模板与示例源码 hash 一致。
- 局限：仍为占位美术/无音效；真人试玩仅 2/5；内容仍主要在 C# 中，尚未数据化。

### 4.2 REA JavaScript 参考样本

样本：`examples/probes/reference-js`，分析结果：`examples/probes/reference-js-analysis`。

- `rea-agents@6.0.0 analyze-javascript-application` 真实跑通：3 个 JS 文件、1092 个 AST 节点、7 个具名函数、4 条模块依赖、114 条静态未知项。
- 适配器 `game-harness rea-analyze ... --authorized` 生成证据与摘要约 8.3 秒；据此编写的 11 条行为验收用例全部通过。
- 边界：自建授权样本，只证明“REA 证据 → 行为规格 → 验收用例”的流程；静态结果不等于运行证明，也未验证第三方 JS/ASAR 应用。

### 4.3 RollBall 同源样本组

基础样本：`examples/probes/roll-ball`，模板：`templates/rollball-3d`。其下探针共享同一套 RollBall 规则、模板与基础测试集，只是各自附加不同能力夹具。

#### 4.3.1 基础样本：RollBall 3D 物理

- 验证内容：3D 场景、Rigidbody 移动、触发器拾取、追猎者伤害、Resources 材质、失败/胜利遮罩。
- 真实验证：独立工程 Windows 构建通过、`-rb-smoke` 退出 0、窗口渲染/移动/超时失败遮罩验证；从 `templates/rollball-3d` 新目录 `init → scaffold → unity_editmode_tests` 复验通过，`-rb-smoke` 日志 `moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`。
- 整合结论：3D 物理路线可用，已固化为可选模板 `rollball`；同一 Unity 工程只能单选一个玩法模板，避免两套启动逻辑互相遮挡。

以下变体**不并列展示全套测试通过数**：它们都复用基础 RollBall 规则与模板，因此只列相对基础样本新增的验证内容。

| 同源变体 | 新增验证内容（相对基础 RollBall） | 与基础样本的关系 / 结论 |
| --- | --- | --- |
| `examples/probes/meta-save`（本地最佳记录 / 存档） | 新增 `MetaProgress` 的 3 条规则测试；Windows 构建通过；`-meta-smoke` 真实写入 `persistentDataPath/meta-progress.txt` 并退出 0（`runs=2 wins=1 bestFloor=10 bestKills=35 bestWinSteps=100`）；覆盖损坏/缺失/负数降级 | 探针测试包含基础 RollBall 测试集再加自身 3 条，合并总数不是独立项目证据。已验证的 `MetaProgress.cs` 才被复制进 GridRun 与模板。 |
| `examples/probes/tool-layer`（Unity 工具层探针） | `inspect` 读出 Unity 版本/Test Framework/asmdef；Editor 桥 9 类动作共 12 次成功调用（另有 1 次漏传 `scene_path` 的错误路径验证），创建场景、材质、对象、预制体并读回 5 个对象层级；临时写入 `Broken.cs` 后诊断返回 `Assets\ToolDemo\Broken.cs(5,9) [CS0103]` 文件/行号 | 工程仍由 RollBall 模板生成，测试集为基础模板测试；该探针证明的是工具层，不是新的独立玩法工程。已整合 `lib/unity.mjs`、`lib/unity-diagnostics.mjs`、`lib/engines.mjs` 的桥命令与 `game_unity_inspect/editor/diagnose`。 |
| `examples/probes/art-pipeline`（3D 美术管线探针） | `create_procedural_mesh` 真实生成 6 种网格（Ramp 18 顶点/8 三角、Stairs 100/50、Arch 224/112、Column 80/32、Platform 240/96、Rock 240/80）；`Showcase.unity` 放入 7 个网格对象（含 Column 子对象）并读回 MeshFilter/MeshRenderer/MeshCollider；`art-inspect` 识别 6 个 `.asset` 程序化网格；Windows 构建 + `-rb-smoke` 通过 | 同一 RollBall 模板工程与基础测试集。已整合 `lib/assets.mjs`、`game_art_inspect`、`create_procedural_mesh` 与 `add_object(mesh_path)`。Blender 未安装；真实 FBX/GLB 导入未实测。 |
| `examples/probes/reference-unity-study`（REA 参考拆解探针） | 对自建 RollBall Windows Mono 构建运行 `reference-study --authorized`：119 个 DLL 过滤出 2 个用户程序集（`RollBall.Core.dll`、`RollBall.Presentation.dll`），2/2 分析成功；用户类型 7、方法 57、调用边 422、覆盖率 complete；源码工程扫描 13 类、8 脚本、2 场景、1 预制体、14 类设计信号；报告含 9 条“怎么做成一款游戏”拆解清单 | 分析对象是本仓库自建 RollBall 构建/源码，不是第三方或陌生开源工程。已整合 `lib/reference.mjs`、`game_reference_study`、CLI `reference-study`。只分析有权分析的对象；不复制源码/素材；IL2CPP 只清点不脱壳；不提供破解/去 DRM/加密资源包解包。 |

### 4.4 V0.7.1 真实 Unity 复核（自建 RollBall 同源工程）

对 `examples/probes/art-pipeline`（RollBall 同源模板工程）用 CLI 运行 `preset unity_editmode_tests --timeout-ms 180000`：

- 命令约 318 ms 返回 job `job-mxy1sg8j-822e`（pid 18636，状态 running），后台独立监管进程继续执行；
- 等待结束：`passed`、exit=0、耗时约 10.1 s；测试快照 `total=7, passed=7, failed=0, skipped=0, result=Passed`；
- 测试 XML 输出到隔离路径 `.game-harness/test-results/editmode-job-mxy1sg8j-822e.xml`（旧共享 `editmode.xml` 未被读取/覆盖为本次结果）；
- `diagnose job-mxy1sg8j-822e` 输出“诊断：通过 · 7/7 通过 · result=Passed”并给出本任务 XML 路径；
- `verifyEvidence` 接受 `job-mxy1sg8j-822e passed；EditMode 7/7 通过，failed=0`；把声明改成 `8/8 通过` 被拒：`EVIDENCE_CLAIM_MISMATCH`。

同源 RollBall 工程与 V0.7.1 复核仍作为能力基线，不用作陌生项目证据。

## 5. 从验证得到的整合原则

1. **能力先独立探针验证，再回写核心**：只有真实跑通并留下日志/测试 XML/job 记录的能力才写进工具与模板；未运行的层不写成已通过。
2. **同源样本不冒充跨项目证据**：RollBall 的基础与变体共享规则/模板，合并后的测试数不是独立项目数；跨项目结论必须写明参考对象来源、许可证、版本/commit、命令、job id 与失败边界。
3. **模板按项目单选**：`grid` 与 `rollball` 二选一，已有工程不覆盖；单工程混用两套启动逻辑会互相遮挡。
4. **验证分四层**：规则 EditMode 测试 → 真实构建与确定性 smoke → 窗口/输入/试玩记录 → REA 行为规格与自有验收用例。没有运行的层不写成已通过。
5. **证据必须可回查**：`evidence` 必须带真实 `job_id`，由工具回查 `jobs/*.json` 的 `status`/`exit_code`、日志与测试数；EditMode 测试 XML 按 job 隔离（`test-results/editmode-<jobId>.xml`），`tests === null` 或缺 XML 一律判未验证/失败；没有有效测试用例的 `0/0`（即使 `result=Passed`、exit=0）也判未验证/失败，不能标 `done`。
6. **运行模式只能由用户切换**：`guided` / `free` 只能由用户在终端通过 `game-harness mode guided|free` 切换；`free` 只放宽 WIP/P0 与阶段门硬约束，任务 `done` 仍要求可回查的 job 证据。
7. **后台任务受监管**：每个 job 有独立监管进程记录 `pid`、执行超时、支持取消（终止进程树）并释放启动锁；同一 Unity 工程同一时间只允许一个引擎任务。
8. **工具不锁强 AI，但不伪装能力**：`game_custom_run` 与编辑器脚本保留自由度；当前只支持 Unity，Unreal 探测与预设已移除，不再作任何 Unreal 支持宣称。
9. **示例游戏是夹具，不是主线**：GridRun/RollBall 只用于验证执行闭环、体验与工具能力；能力进步通过独立能力探针衡量。
10. **REA 只做证据索引，不替 AI 下结论**：摘要只给文件、模块依赖、函数源位置、类型/方法/调用边与未知项；行为规则必须由源位置核对并用自有验收用例验证；程序集过滤与数量上限要写明，禁止复制源码/素材或用于绕过付费、会员、广告、DRM、访问控制。
11. **外部项目先隔离再运行**：陌生 Unity 工程用更高版本编辑器打开可能自动升级包并改写 ProjectSettings/资源，必须在仓库外干净副本上执行，记录版本漂移与 diff，不直接把第三方工程提交进本仓库。

## 6. 尚未完成 / 明确风险

- **Windows 构建预设未跨项目通过**：`unity_build_windows` 依赖脚手架安装的 `Assets/Game/Editor/BuildGame.cs`；陌生外部工程（UnityPlayground）运行即报 `executeMethod class 'BuildGame' could not be found`。在改为可自举或明确要求先 scaffold 前，不宣称构建预设适用于任意已有工程。
- **外部工程真实测试通过路径未验证**：UnityPlayground 没有测试，EditMode 运行产出 0/0 XML 且被正确拒绝；尚需一个带真实测试/asmdef 的陌生开源 Unity 工程跑出通过测试并验证证据回查。
- **`inspect` 对 Test Framework 的提示偏保守**：只查 `manifest.json` 直接依赖，会把内置/传递解析的 `com.unity.test-framework` 报成“未配置 / 预设不可用”（UnityPlayground 实测 0/0 XML 已生成）；后续应读取 `packages-lock.json` 或改为更准确措辞。
- **Unity 版本漂移**：UnityPlayground 声明 `6000.0.66f2`，用 `6000.7.1f1` 打开后自动升级包并改写 9 个受控文件；外部工程验证必须在干净副本或 VCS 上进行并检查改动。
- **Unity 编辑器桥**只有 10 个固定动作（`project_info / list_assets / get_hierarchy / create_scene / add_object / create_material / create_prefab / assign_material / set_build_scenes / create_procedural_mesh`）；没有删除/移动对象、任意组件属性设置、批量预制体变体或 Play Mode 控制。复杂逻辑仍需写 C#/Editor 脚本或 `game_custom_run`。
- **批处理每次都是新 Unity 进程**：`add_object/assign_material/create_prefab/get_hierarchy` 等必须显式传 `scene_path`，否则使用未保存空场景并报错。
- **诊断覆盖范围**：已支持按 job 隔离的 EditMode NUnit XML、日志编译错误与 Windows 构建成功标记；PlayMode 测试 XML、构建报告 JSON 与更细的编辑器异常栈尚未解析。
- **GridRun 体验**：真人试玩记录仍为 2/5；无音效、动画与内容数据化；`MetaProgress` 只记录历史最佳，不提供解锁奖励。
- **RollBall 只是能力探针**：计时收集 6 光球，不是完整产品；尚未与更深玩法结合。
- **REA 覆盖范围与规模**：已验证 JavaScript 应用、Unity 源码工程与 Unity Mono 托管构建（`rea-dotnet-static`）；IL2CPP 构建仅清点、不脱壳；原生二进制/APK/ASAR 未验证。外部 Mono 构建只分析前 6 个用户程序集，且过滤会把 `mcs.dll` 等系统/第三方程序集计入用户类型；大构建原始证据近 200 MB（本次约 196.96 MB）。任何第三方参考程序都必须先确认授权；本仓库只包含自建样本。
- **3D 美术**：程序化低模与检查工具已实测；Blender 未安装（脚本建模路线未实测）；`ArtIncoming/` 尚未放入真实 FBX/GLB 走完导入；角色/绑定/动画/复杂着色器仍依赖外部工具与用户素材。

## 7. 复现外部验证摘要

```powershell
# 外部工程（仓库外干净副本）
node bin\game-harness.mjs init --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --name "UnityPlayground 外部开源工程验证" --genre "2D 物理教学示例" --core-loop "验证工具层在陌生开源 Unity 工程上的检查、拆解、编译与诊断" --slice-minutes 5
node bin\game-harness.mjs inspect --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\UnityProject --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\reference-study
node bin\game-harness.mjs preset unity_compile --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --timeout-ms 900000
node bin\game-harness.mjs editor project_info --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace
node bin\game-harness.mjs preset unity_editmode_tests --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --timeout-ms 300000
node bin\game-harness.mjs preset unity_build_windows --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --timeout-ms 300000

# 外部 Mono 构建
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\external-mono-build\daggerfall-unity-v1.1.1 --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\external-mono-build\reference-study
```