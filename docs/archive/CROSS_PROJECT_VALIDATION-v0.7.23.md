# 跨项目验证与自建样本验证（2026-12-23，V0.7.23 新增 UI 画布与布局验证）

> **范围与证据边界**：本文件记录 V0.7.1 的自建样本验证，以及 2026-12-22/23 的外部验证与修复复验：
>
> 1. **陌生开源 Unity 源码工程 `Unity-Technologies/UnityPlayground`（MIT）**：跑通 `inspect`、`reference-study`、`unity_compile`、编辑器桥 `project_info` / `get_hierarchy`；`unity_editmode_tests` 因工程没有测试用例产出 0/0，被正确判为“未验证/失败”。修复后 `inspect` 能通过 `packages-lock.json` 识别内置 Test Framework（1.9.0，builtin）；`unity_build_windows` 自动补装通用 `BuildGame.cs` 后构建通过（`job-mxy3hygf-69c8`，exit=0）。
> 2. **陌生开源 Unity 测试工程 `varadig/UnitySystemsShowcase`（MIT）**：工程自带真实 EditMode 测试；原样运行因 Unity Package Manager 拉取 GitHub git 依赖时连接被重置而失败（`job-mxy3nzoh-fe3b`，exit=1、无测试 XML，被诊断为未验证/失败）。在隔离副本中仅把 `VContainer 1.20.0` 的 git 依赖替换为同版本本地包后（测试与业务源码未改），EditMode 测试 **85/85 通过**（`job-mxy3pzqd-cca0`，exit=0），并通过 `game_gate_set` 证据回查。
> 3. **外部 Mono 构建 `Interkarma/daggerfall-unity` `v1.1.1-cve-2025` 的 Windows 64 位 Release（MIT 代码）**：`reference-study --authorized` 对 6/6 个用户程序集分析成功。
> 4. **awesome-unity 样本 `Unity-Technologies/2d-gamedemo-robodash`（MIT，commit `51793174…`，声明 Unity 2019.3.0f3）**：仓库外副本经 Unity 6000.7.1f1 打开后，跑通 `inspect`（含 V0.7.3 只读诊断）→ `reference-study` → `unity_compile` → `unity_editmode_tests`（验证副本新增 1 条最小夹具，**1/1 通过**）→ `unity_build_windows`（exit=0，产出 `GameHarness.exe` 139,380,561 bytes）。原工程无测试；旧 `TilemapCollider2D` 场景在 6000.7.1 的 `EditorSceneManager.OpenScene` 下会崩溃，详见第 4 节。
> 5. **陌生开源 Unity 6 游戏工程 `BayatGames/RedRunner`（MIT，master commit `0d96182b…`，声明 Unity 6000.2.6f2）**：仓库外副本经 6000.7.1f1 打开（包 43→50、Test Framework 1.6.0→1.9.0）；跑通 `inspect`、`reference-study`（120 类 / 17 类设计信号）、`unity_compile`（`job-mxzh5qqb-2c28`）、自建 EditMode 夹具 **2/2**（`job-mxzh6lx8-2b5d`）、Windows 构建（`job-mxzh7a6n-77b8`，仅打包 `Assets/Scenes/Play.unity`）、V0.7.11 当时全部 18 个编辑器桥动作与真实签名证据账本（T1–T5 done、G0 passed，G1–G5 pending）；V0.7.16 在验证副本将桥更新到 0.7.16，复验 V0.7.13–V0.7.16 的材质读写、网格几何/拓扑编辑、场景/资产预览与渲染器材质槽动作（T6 done，8 个核心 job 全 exit=0，见第 7.15 节）；V0.7.17 复验 `set_mesh_attributes / set_mesh_vertices / get_mesh include_geometry`（T7 done，6 个核心 job 全 exit=0，见第 7.16 节）；V0.7.18 复验参数化预览（透明资产/正交透明资产/场景相机与光照覆盖，T8 done，3 个核心 job 全 exit=0，见第 7.17 节）；V0.7.19–V0.7.22 依次复验非可读模型网格复制与引用刷新、预制体读取/批处理编辑、动画片段采样与 Play Mode 运行态预览（T9–T12 done，见第 7.18–7.21 节）；V0.7.23 复验 UI 画布、元素层级与布局查询（T13 done，见第 7.22 节）；负向实测旧 job `EVIDENCE_JOB_STALE`、跨任务复用 `EVIDENCE_JOB_REUSED`。该工程使用 Unity 二进制序列化场景/预制体/Build Settings，暴露静态 `inspect` 误报“0 对象/0 构建场景”的边界，V0.7.11 已修复并补单测；同时用真实 Claude Code 2.1.337 MCP 客户端调用 `game_project_get` / `game_unity_inspect` 验证接入。详见第 5 节。
>
> 这里的“跨项目验证”仅指上述已列明能力及边界，**不代表全部能力在所有外部项目上通用**；仍属自建样本的证据单独列在第 7 节（V0.7.12 的 PlayMode 测试预设、V0.7.13 的材质属性读写、V0.7.14 的网格资产读取与几何编辑、V0.7.15 的网格拓扑编辑与预览截图、V0.7.16 的渲染器材质槽读写与预览边界补齐、V0.7.17 的网格属性与顶点编辑、V0.7.18 的参数化预览、V0.7.19 的网格编辑闭环、V0.7.20 的预制体资产读写与批处理编辑、V0.7.21 的动画片段与预览采样、V0.7.22 的 Play Mode 运行态预览、V0.7.23 的 UI 画布与布局均在自建探针验证；其中 V0.7.13–V0.7.23 的桥动作另在 RedRunner 外部验证副本复验，不计入原工程业务测试）。对应代码：Game Harness V0.7.23（27 个工具、37 个编辑器动作，68 项 Node 单元测试；V0.7.22 为 34 动作/67 项；V0.7.21 为 33 动作/66 项；V0.7.20 为 31 动作/65 项；V0.7.19 为 29 动作/64 项；V0.7.18 为 27 个动作/63 项；V0.7.16 为 25 个动作/62 项；V0.7.15 为 61 项；V0.7.14 为 60 项；V0.7.13 为 59 项；V0.7.12 为 58 项；V0.7.11 为 56 项；V0.7.10 为 55 项；V0.7.9 为 51 项；V0.7.8 为 50 项；V0.7.7 为 49 项；V0.7.6 为 48 项；V0.7.5 为 47 项；V0.7.4 为 25 个工具/44 项测试；V0.7.3 为 23 个工具/41 项测试；V0.7.2 为 40 项，V0.7.1 跨工程验证时为 38 项）。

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
| 只读检查 | `node bin\game-harness.mjs inspect --workspace <ws>` | 初始（升级前）：Unity `6000.0.66f2`、包 39 个、Test Framework 未配置、场景 7、预制体 30、材质 7、脚本 91、asmdef 0；6 个构建场景中仅 `MazeLevel1.unity` 启用。升级后：Unity `6000.7.1f1`、包 46 个、脚本 92、asmdef 1（桥）。**修复后复跑**：`6000.7.1f1 · 包 46 · Test Framework 1.9.0（builtin）`，不再误报未配置测试框架；仅提醒 `BuildGame.cs` 会在首次构建自动补装 | 检查通过。`inspect` 现在读取 `manifest.json` 直接依赖，缺失时回退读取 `packages-lock.json` 的 `dependencies['com.unity.test-framework']`，并返回 `testFrameworkSource`；若两处都没有才给出警告 |
| REA 源码参考拆解 | `node bin\game-harness.mjs reference-study <ws>\UnityProject --authorized --output-dir <ws>\reference-study` | `kind=unity-project`；`rea-agents@6.0.0`；文件 367、扫描脚本 91/91（未截断）、场景 7、预制体 30、贴图 214、模型 3、材质 7；103 个类（MonoBehaviour 18 / ScriptableObject 1 / Editor 49 / Test 0）；14 类设计信号；报告与 `study.json` 在 `<ws>\reference-study` | 陌生开源工程源码拆解通过。该工程是教学示例集合，没有测试，不能当作外部测试通过证据 |
| 批处理编译 | `preset unity_compile --timeout-ms 900000` | `job-mxy2ifx9-061b`：`passed` / exit=0，约 2 分 10 秒；`diagnose` 输出“通过”，编译错误 0；仅包内警告（如 `CS0618`、`UAL0010`、`UAL0013`） | 编译链路在陌生工程通过；首次导入耗时主要来自包下载与 39→46 个包的资源导入 |
| 编辑器桥读工程 | `editor project_info --workspace <ws>` | `job-mxy2mgzq-93a5`：exit=0；自动安装 `Assets/GameHarness/Editor/HarnessBridge.cs`（41,713 字节）与 `GameHarness.Bridge.Editor.asmdef`；返回 Unity 6000.7.1f1、工程路径与 6 个构建场景条目 | 桥在陌生工程可自动补装并执行只读动作 |
| 编辑器桥读场景 | `editor get_hierarchy --workspace <ws> --json '{"scene_path":"Assets/UnityTechnologies/Playground/Examples/Maze/MazeLevel1.unity"}'` | `job-mxy2tzz7-aff0`：exit=0；读取 50 个对象（Main Camera、Alien、EndofLevel、UserInterface、Layout、Coins、GreenHills 等）及组件、预制体来源 | 桥解析陌生工程真实场景通过；仅验证读动作，10 个桥动作未全部在外部工程逐项验证 |
| EditMode 测试 | `preset unity_editmode_tests --timeout-ms 300000` | `job-mxy2myhd-b60a`：job `passed` / exit=0，约 13 秒；日志 `No tests were executed.`；XML `total="0" passed="0" failed="0" result="Passed"`；`diagnose` 输出“未通过/未验证 · … passed (exit=0)”，原因“测试 XML 没有有效测试用例，测试未验证” | 0/0 判定逻辑在外部工程通过；真实外部测试通过路径见第 2 节 |
| Windows 构建（修复前） | `preset unity_build_windows --timeout-ms 300000` | `job-mxy2rw7y-873e`：`failed` / exit=1，约 13 秒；日志 `executeMethod class 'BuildGame' could not be found.`；`diagnose` 输出“未通过/未验证”，列出失败信号并报缺少 Windows 构建成功标记 | 修复前失败边界：构建预设依赖脚手架安装的 `BuildGame.cs`，不会自动补装到已有工程 |
| Windows 构建（修复后） | `preset unity_build_windows --timeout-ms 900000` | `job-mxy3hygf-69c8`：`started=2026-12-22T02:39:13.841Z`，`finished=2026-12-22T02:41:44.193Z`，`passed` / exit=0；自动补装 `UnityProject\Assets\GameHarness\Editor\BuildGame.cs`；日志 `[GameHarness] Windows build scenes (1): Assets/UnityTechnologies/Playground/Examples/Maze/MazeLevel1.unity` 与 `[GameHarness] Windows build succeeded: ...\Builds\Windows\GameHarness.exe (109426318 bytes)`；`diagnose` 输出“通过” | **跨项目构建通过**。产物为 Mono 构建：存在 `GameHarness.exe`、`GameHarness_Data\Managed\Assembly-CSharp.dll`、`MonoBleedingEdge/`，无 `GameAssembly.dll`；未在此工程运行试玩或 smoke |

### 1.3 证据回查复核

在隔离工作区创建任务并调用 `game_task_update`：

- 用编译 job 标 `done`：`evidence = "job-mxy2ifx9-061b passed；unity_compile 编译错误 0"` 被接受，输出 `[已验证 job-mxy2ifx9-061b passed exit=0]`。
- 用 EditMode job 尝试标 `done`：`evidence = "job-mxy2myhd-b60a passed；EditMode 0/0 通过"` 被拒：`EVIDENCE_TESTS_NOT_PASSED`（`total=0, passed=0, failed=0, skipped=0, inconclusive=0, result=Passed`）；随后改为 `blocked` 并写明原因。
- 失败边界保留：编译任务 `job-mxy2ifx9-061b` 接受；0/0 测试任务 `job-mxy2myhd-b60a` 拒绝；构建失败任务 `job-mxy2rw7y-873e` 诊断未通过。

原始产物（仓库外，保留在验证机）：

- `C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\.game-harness\jobs\job-mxy2ifx9-061b.json` / `.log`
- `...\.game-harness\jobs\job-mxy2mgzq-93a5.json`（project_info）、`job-mxy2tzz7-aff0.json`（get_hierarchy）
- `...\.game-harness\jobs\job-mxy2myhd-b60a.json`、`...\.game-harness\test-results\editmode-job-mxy2myhd-b60a.xml`（0/0）
- `...\.game-harness\jobs\job-mxy2rw7y-873e.json` / `.log`（修复前失败）
- `...\.game-harness\jobs\job-mxy3hygf-69c8.json` / `.log`（修复后构建通过）
- `...\UnityProject\Assets\GameHarness\Editor\BuildGame.cs`（自动补装产物）
- `...\UnityProject\Builds\Windows\*`（Windows 构建产物）
- `...\reference-study\REFERENCE_STUDY.md`、`study.json`

## 2. 外部验证 B：陌生开源 Unity 测试工程 UnitySystemsShowcase

### 2.1 参考对象、隔离与依赖适配

- 仓库：`varadig/UnitySystemsShowcase`（<https://github.com/varadig/UnitySystemsShowcase>），`LICENSE` 为 MIT（Copyright (c) 2026 Gabor Varadi），GitHub 0 stars。
- 验证基线：`main` commit `5c37fc79a0a3de6ae116389d331156f70aae768d`（2026-12-17）；工程声明 Unity `6000.3.10f1`。
- 隔离位置：通过 `https://codeload.github.com/varadig/UnitySystemsShowcase/zip/refs/heads/main` 下载 zip 解压到仓库外 `C:\Users\admin\Documents\game-harness-validation\unitysystems-workspace\UnityProject`；本仓库未复制第三方源码或素材。
- 工程内容（`inspect`）：包 10、Test Framework 1.6.0、场景 1、预制体 6、材质 0、脚本 89、asmdef 10；包含测试程序集 `Showcase.Tests.EditMode`（Editor）与 `Showcase.Tests.PlayMode`，测试文件位于 `Assets/Showcase/Tests/EditMode/` 与 `PlayMode/`。
- 实际编辑器：Unity 6000.7.1f1。首次运行日志显示 Unity 用 6000.7.1 打开 6000.3 工程时自动升级了 `com.unity.test-framework` 1.6.0 → 1.9.0、`com.unity.ide.rider` 3.0.39 → 3.1.2、`com.unity.ide.visualstudio` 2.0.26 → 2.0.29、`com.unity.ugui` 2.0.0 → 2.7.0，并新增若干内置模块。

**原样运行失败边界（环境/外部 git 依赖）**：

- 原 `Packages/manifest.json` 声明 `jp.hadashikick.vcontainer: https://github.com/hadashiA/VContainer.git?path=VContainer/Assets/VContainer#1.20.0`。
- 首次运行 `preset unity_editmode_tests`：`job-mxy3nzoh-fe3b`，`started=2026-12-22T02:43:55.364Z`，`finished=2026-12-22T02:44:28.047Z`，`failed` / exit=1。
- 根因：Unity Package Manager 执行 git 拉取时 `fatal: unable to access 'https://github.com/hadashiA/VContainer.git/': Recv failure: Connection was reset`，包解析失败，Unity 直接退出；没有测试 XML。
- `diagnose` 输出：“未通过/未验证 · failed (exit=1) · 缺少本任务测试结果 XML（editmode-job-mxy3nzoh-fe3b.xml），测试未验证”。这是网络/外部依赖导致的失败，不是测试判定 bug。

**隔离副本中的依赖适配（仅改动依赖声明，不改业务/测试源码）**：

1. 通过 `https://codeload.github.com/hadashiA/VContainer/zip/refs/tags/1.20.0` 下载同版本 `VContainer 1.20.0`（MIT）解压到 `C:\Users\admin\Documents\game-harness-validation\vendor\VContainer-1.20.0`。
2. 仅把隔离副本 `UnityProject\Packages\manifest.json` 中 `jp.hadashikick.vcontainer` 的值改为 `file:C:/Users/admin/Documents/game-harness-validation/vendor/VContainer-1.20.0/VContainer/Assets/VContainer`；删除 `Packages\packages-lock.json` 让 Unity 重新解析。
3. 未改动 `Assets/` 下任何 C# 测试或业务源码，也未改动场景/预制体。

因此本节的通过结果应准确表述为：**外部工程在隔离副本中替换了 git 依赖解析方式后的真实 EditMode 测试通过**，不是“原 manifest 未经任何改动直接通过”。

### 2.2 工具层执行结果

| 能力 | 命令 / 动作 | 真实结果（job / 输出） | 结论 / 边界 |
| --- | --- | --- | --- |
| 只读检查 | `inspect --workspace <ws>` | Unity `6000.3.10f1`、包 10、Test Framework 1.6.0、场景 1、预制体 6、材质 0、脚本 89、asmdef 10；列出 `Showcase.Tests.EditMode [Editor]` 引用 `UnityEngine.TestRunner` / `UnityEditor.TestRunner` 等；提示桥与 `BuildGame.cs` 未安装 | 检查通过；能识别测试程序集；`inspect` 首次读取的是升级前 manifest 版本 |
| EditMode 测试（原样） | `preset unity_editmode_tests --timeout-ms 900000` | `job-mxy3nzoh-fe3b`：`failed` / exit=1，约 33 秒；VContainer git 连接重置；无 XML；`diagnose` 判“未通过/未验证” | 外部 git 依赖在当前网络下无法拉取时的明确失败边界 |
| EditMode 测试（本地包适配后） | 同上 | `job-mxy3pzqd-cca0`：`started=2026-12-22T02:45:28.744Z`，`finished=2026-12-22T02:45:55.585Z`（约 27 秒）；`passed` / exit=0；测试 **85/85 通过**，`result=Passed`；XML `test-results/editmode-job-mxy3pzqd-cca0.xml`，测试程序集 `Showcase.Tests.EditMode.dll`；`diagnose` 输出“通过”，编译错误 0；警告为 `UAC0009 DEVELOPMENT_BUILD preprocessor directive has been deprecated` 等 | **真实外部工程的 EditMode 测试通过路径已验证**（依赖本地化条件下）；仅跑 EditMode，未跑 PlayMode |
| 证据回查 | `game_gate_set` `id=G0, status=passed, evidence="job-mxy3pzqd-cca0 passed；EditMode 85/85 通过"` | 接受并输出 `G0 环境就绪: passed（1 条证据；最新：job-mxy3pzqd-cca0 passed；EditMode 85/85 通过）` | 外部工程真实通过 job 的 85/85 测试数经工具回查一致；错误数字/缺失 XML 拒绝路径由自建样本测试与 0/0 外部工程覆盖 |

原始产物（仓库外，保留在验证机）：

- `C:\Users\admin\Documents\game-harness-validation\unitysystems-workspace\.game-harness\jobs\job-mxy3nzoh-fe3b.json` / `.log`（原样失败）
- `...\.game-harness\jobs\job-mxy3pzqd-cca0.json` / `.log`（适配后通过）
- `...\.game-harness\test-results\editmode-job-mxy3pzqd-cca0.xml`（85/85，Passed）
- `...\UnityProject\Packages\manifest.json`（仅 VContainer 依赖值变化）、`packages-lock.json`（重新生成）
- `C:\Users\admin\Documents\game-harness-validation\vendor\VContainer-1.20.0\`（本地包缓存，属于验证环境，不提交本仓库）

## 3. 外部验证 C：外部 Mono 构建 Daggerfall Unity

### 3.1 对象与许可证

- 仓库：`Interkarma/daggerfall-unity`（MIT，GitHub 3,622 stars）。
- 使用官方 GitHub Release `v1.1.1-cve-2025`（2025-10-05 发布）附件 `dfu_windows_64bit-v1.1.1.zip`（50,240,819 字节，约 47.91 MB）：
  <https://github.com/Interkarma/daggerfall-unity/releases/download/v1.1.1-cve-2025/dfu_windows_64bit-v1.1.1.zip>
- 解压到仓库外 `C:\Users\admin\Documents\game-harness-validation\external-mono-build\daggerfall-unity-v1.1.1`；仅做托管程序集静态分析，不运行游戏、不复制游戏素材。该 Release 是代码构建，不包含需另行提供的原版游戏数据。
- 后端确认：存在 `MonoBleedingEdge/`、`DaggerfallUnity_Data\Managed\Assembly-CSharp.dll`；不存在 `GameAssembly.dll`；`study.json` 的 `build.il2cpp=false`。

### 3.2 REA 托管分析结果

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

## 4. 外部验证 D：RoboDash（awesome-unity 样本，V0.7.3 P1）

### 4.1 参考对象、隔离与版本漂移

- 仓库：`Unity-Technologies/2d-gamedemo-robodash`（<https://github.com/Unity-Technologies/2d-gamedemo-robodash>），根 `LICENSE.md` 为 MIT（Copyright (c) 2016 Unity Technologies）；基线 commit `517931743ef3da8440af44ff3f2efb415e9599bd`（2020-01-31，`2019.3/update (#5)`）。
- 下载：`https://codeload.github.com/Unity-Technologies/2d-gamedemo-robodash/zip/refs/heads/master`（12.4 MB），解压到仓库外 `C:\Users\admin\Documents\game-harness-validation\robodash-workspace\UnityProject`；本仓库未复制其源码、场景或素材。
- 工程声明 Unity `2019.3.0f3`。首次被 Unity `6000.7.1f1` 打开后（仓库外副本），`ProjectVersion.txt` 升级为 `6000.7.1f1`，包 39 → 49，Test Framework 1.1.3 → 1.9.0；这些自动改写只发生在仓库外验证副本。
- 原工程**没有测试文件与 asmdef**；为验证真实 `unity_editmode_tests` 通过路径，仅在仓库外验证副本新增 `Assets/Validation/EditMode/RoboDash.Validation.EditModeTests.asmdef` 与 `BuildSceneValidationTests.cs` 两个夹具文件，未改 RoboDash 业务源码、场景或预制体。

### 4.2 工具层执行结果

| 能力 | 命令 / 动作 | 真实结果（job / 输出） | 结论 / 边界 |
| --- | --- | --- | --- |
| 只读检查 + 静态诊断（导入前） | `inspect --workspace <ws>` | Unity `2019.3.0f3`、包 39、Test Framework 1.1.3、场景 1、预制体 28、材质 11、脚本 56、asmdef 0；构建场景 1/1 启用、磁盘场景 1、缺失 0；诊断 **错误 0 / 提醒 2**：缺失脚本 0、未解析脚本 GUID 1、未解析资源引用 11（尚未导入、无 `Library/PackageCache` 时包内引用会被提示），桥与 `BuildGame.cs` 未装；场景 `Assets/Scenes/main.unity` 结构化读出 **9 对象 / 9 Transform / 58 嵌套预制体 · 根对象 `Grid`**；预制体结构如 `Hero.prefab` 22 对象/1 嵌套预制体、`Hurt` 等；报告写入 `inspect-before-import.txt` | 诊断在真实 2D 示例工程可读；导入前未解析提示符合预期 |
| 只读检查 + 静态诊断（导入后） | `inspect --workspace <ws>` | Unity `6000.7.1f1`、包 49、Test Framework 1.9.0；资源计数不变；诊断仍为 **错误 0 / 提醒 2**：未解析脚本 GUID 1、未解析资源引用 11（如 `Assets/Materials/bg.mat` 等引用 `4f94d1c0…`、`9237d782…`、`a7f4e931…`、`5834d9d9…`、`c981ca63…`，以及 `Assets/Prefabs/Canvas stack.prefab` 的旧 UGUI 脚本 GUID `f70555f1…`）；这些 GUID 确实不在 `Assets/Packages/Library/PackageCache` 的 `.meta` 索引中，属于 2019.3→6000.7.1 升级后遗留的旧内置/UGUI 引用，编译与构建均通过；`BuildGame.cs` 仍未装 | 提醒不是缺失脚本（错误 0），但需人工核对旧包引用；`inspect` 只做 GUID 级检查，不判断旧内置 GUID 的引擎兼容映射 |
| REA 源码参考拆解 | `reference-study <ws>\UnityProject --authorized --output-dir <ws>\reference-study` | `kind=unity-project`；类 **68**（MonoBehaviour 26 / ScriptableObject 0）、脚本 56、场景 1、预制体 28、设计信号 15 类；输出 `REFERENCE_STUDY.md`、`study.json` 在 `<ws>\reference-study` | MIT 外部工程源码拆解通过；只证明静态拆解，不复制源码/素材 |
| 批处理编译（导入前首跑） | `preset unity_compile --timeout-ms 900000` | `job-mxy4x9u6-4fea`：`passed` / exit=0，03:19:08.049Z → 03:20:08.428Z（约 60 秒，pid 19928）；Unity 6000.7.1f1 自动导入并编译成功 | 编译链路在 2019.3 老工程升级副本通过 |
| 批处理编译（加夹具后复跑） | 同上 | `job-mxy55gmh-b67b`：`passed` / exit=0，约 11 秒 | 新增最小 EditMode 夹具可编译 |
| EditMode 测试（原样/打开场景夹具，失败记录） | `preset unity_editmode_tests --timeout-ms 600000` | `job-mxy52tfq-fa42`、`job-mxy53k8b-8488`、`job-mxy54eu1-fd75`：均 `failed` / exit=`3221225477`（0xC0000005 access violation）；首跑用了会 `EditorSceneManager.OpenScene(scenes[0].path)` 的夹具，日志在 `Loaded scene 'Assets/Scenes/main.unity'` 后记录 `TilemapCollider2D object at version 1, below the supported minimum (2)` 并崩溃 | Unity 6000.7.1 在批处理 EditMode 中直接打开该 2019.3 旧场景会崩；不是工具判定问题；这 3 次失败不算通过 |
| EditMode 测试（最小夹具，通过） | 同上（验证副本夹具改为只断言构建场景已注册、启用、`SceneAsset` 可加载、文件存在，不打开场景） | `job-mxy56exh-0cd4`：`passed` / exit=0，03:26:14.551Z → 03:26:26.712Z；测试 **1/1 通过**，`result=Passed`；XML `test-results/editmode-job-mxy56exh-0cd4.xml` | **验证副本新增的最小测试夹具通过 1/1**；不代表原工程自带测试通过（原工程 0 测试）；未验证旧场景在 EditMode 中打开/编辑 |
| Windows 构建 | `preset unity_build_windows --timeout-ms 900000` | `job-mxy56sli-b125`：`passed` / exit=0，03:26:32.264Z → 03:27:15.550Z（约 43 秒）；自动补装 `UnityProject\Assets\GameHarness\Editor\BuildGame.cs`；日志 `Build Finished, Result: Success.` 与 `[GameHarness] Windows build succeeded: ...\UnityProject\Builds\Windows\GameHarness.exe (139380561 bytes)` | **跨项目构建通过**（2019.3 工程升级到 6000.7.1 的仓库外副本）；产物未做试玩/smoke 验证，不宣称可玩性 |

原始产物（仓库外，保留在验证机）：

- `C:\Users\admin\Documents\game-harness-validation\robodash-workspace\inspect-before-import.txt`、`inspect-after-import.txt`
- `...\reference-study\REFERENCE_STUDY.md`、`study.json`
- `...\.game-harness\jobs\job-mxy4x9u6-4fea.json` / `.log`（首跑编译）
- `...\.game-harness\jobs\job-mxy55gmh-b67b.json` / `.log`（夹具编译）
- `...\.game-harness\jobs\job-mxy52tfq-fa42.json`、`job-mxy53k8b-8488.json`、`job-mxy54eu1-fd75.json`（打开旧场景崩溃的失败记录）
- `...\.game-harness\jobs\job-mxy56exh-0cd4.json` / `.log`、`test-results\editmode-job-mxy56exh-0cd4.xml`（1/1 通过）
- `...\.game-harness\jobs\job-mxy56sli-b125.json` / `.log`（构建通过）
- `...\UnityProject\Assets\Validation\EditMode\*`（仅验证副本的最小夹具）
- `...\UnityProject\Assets\GameHarness\Editor\BuildGame.cs`（自动补装）
- `...\UnityProject\Builds\Windows\GameHarness.exe`（139,380,561 bytes）及同目录数据文件

### 4.3 边界与读数注意

1. **原工程无自带测试**：1/1 通过的是验证副本新增的最小夹具，只证明 `unity_editmode_tests` 生成按 job 隔离 XML 并正确读取 NUnit 结果；不能当作 RoboDash 原业务规则的外部测试覆盖。真实外部自带测试仍只有 UnitySystemsShowcase 的 85/85。
2. **旧场景兼容性边界**：RoboDash 的 `Assets/Scenes/main.unity` 含 2019.3 版 `TilemapCollider2D` v1（Unity 6000.7.1 日志提示最低支持 v2）。用 `EditorSceneManager.OpenScene` 打开会崩溃（exit `3221225477`）；从新场景重建或先在合适 Unity 版本重存场景未在本轮验证。`unity_build_windows` 构建该场景却能成功，不能反推“EditMode 打开场景已通过”。
3. **未解析旧内置 GUID 提醒**：升级后仍有 1 个脚本 GUID + 11 个资源引用 GUID 不在 `.meta` 索引中，均源于旧 UGUI/资源引用，`错误 0` 且编译/构建通过。`game_unity_inspect` 只按 GUID 报告未解析，不替引擎判断旧版本内置兼容映射；不要直接把它全部当“坏资源”，但也不能忽略。
4. **UDS 日志噪声**：本机 Unity 6000.7.1 批处理日志在项目加载阶段记录 `Failed to initialise UDS client ...` 与 `Aborting batchmode due to fatal error`，但进程 exit=0、编译/构建成功标记和 EditMode XML 均正常；工具判定以 job `status`/`exit_code`、测试 XML 与构建成功标记综合为准（`job-mxy56exh-0cd4` 的 `diagnose` 也判通过），不能只看单行日志。

## 5. 外部验证 E：RedRunner（MIT，Unity 6 开源游戏，18 个桥动作与签名账本）

### 5.1 对象、隔离与版本漂移

- 仓库：`BayatGames/RedRunner`（<https://github.com/BayatGames/RedRunner>），MIT；基线为 master commit `0d96182b50cfcb8d16e01e34ffd4f532b96fd2ef`。
- 下载：`https://codeload.github.com/BayatGames/RedRunner/zip/refs/heads/master`（99,999,100 字节），解压到仓库外 `C:\Users\admin\Documents\game-harness-validation\redrunner-workspace\UnityProject`；本仓库未复制其源码、素材或场景。
- 原工程（`inspect` 初始统计）：声明 Unity `6000.2.6f2`；场景 8、预制体 104、脚本 90、asmdef 0、无测试；原 `ProjectSettings/EditorBuildSettings.asset` 指向不存在的 `Assets/Scenes/Gooose.unity`。
- **二进制序列化边界（本轮暴露的 inspect 缺陷）**：RedRunner 的场景、预制体、Build Settings 等是 Unity 二进制序列化资源（文件头非 `%YAML`，前 64 字节含 NUL）。V0.7.10 的静态 `inspect` 按 UTF-8 文本读入后当成空的 YAML，误报场景“0 对象/根对象未识别”与“构建配置启用场景 0/0”。V0.7.11 改为检测二进制头并显式标记 `binary_serialized`，不再把这些文件当空 YAML 解析（见 7.10）。
- 用 Unity `6000.7.1f1` 首次打开后自动升级（仅发生在仓库外副本）：`ProjectVersion.txt` 从 `6000.2.6f2` 变为 `6000.7.1f1`，包 43 → 50，Test Framework 1.6.0 → 1.9.0。
- 验证副本新增夹具（不进入本仓库）：`Assets/Validation/EditMode/RedRunner.Validation.EditModeTests.asmdef` 与 `ExternalProjectValidationTests.cs`（2 条：Build Settings 中 `Play.unity` 启用且存在；EditMode 能打开二进制 `Play.unity` 并存在 `Canvas`/`EventSystem` 根对象）；验证场景/资产 `Assets/Validation/RedRunnerValidationScene.unity`、`RedRunnerValidationScene2.unity`、`M_Validation*.mat`、`ProcRamp*.asset`、`ValidationMarker*.prefab`。桥与构建脚本由工具自动补装到 `Assets/GameHarness/Editor/`。

### 5.2 工具层执行结果

| 能力 | 命令 / 动作 | 真实结果（job / 输出） | 结论 / 边界 |
| --- | --- | --- | --- |
| 只读检查（二进制修复） | `inspect --workspace <ws>` | 修复后：Unity `6000.7.1f1`、场景 10（含 2 个验证场景）、预制体 106、脚本 93；诊断“错误 0 · 提醒 2 · 缺失脚本 0 · 未解析脚本 GUID 4 · 未解析资源引用 0 · 二进制资源 155”；所有 RedRunner 场景显示“二进制序列化（静态 inspect 未解析层级，可用 game_unity_editor get_hierarchy 读取）”，Build Settings 显示“二进制序列化（静态 inspect 未解析，请用 game_unity_editor project_info 读取）” | 不再误报 0 对象/0 构建场景；仍有 4 个真实 `UNRESOLVED_SCRIPT_GUID` 提醒，来自上游 5 个 YAML Standard Assets 控制预制体引用 `f5f67c52d1564df4a8936ccd202a3bd8`（`.meta` 中不存在），属上游既有状态，不是二进制误报 |
| REA 源码参考拆解 | `reference-study <ws>\UnityProject --authorized --output-dir <ws>\reference-study` | `kind=unity-project`；120 个类（MonoBehaviour 36 / ScriptableObject 1）、脚本 90、场景 8、预制体 104、设计信号 17 类；输出 `REFERENCE_STUDY.md`、`study.json` 在 `<ws>\reference-study` | 外部 Unity 6 游戏工程源码静态拆解通过；不复制源码/素材 |
| 批处理编译 | `preset unity_compile` | `job-mxzh5qqb-2c28`：`passed` / exit=0（约 11 秒），编译错误 0；仅有旧 Standard Assets 的 `CS0618` / `UAL0010` / `UAL0013` 警告 | 陌生 Unity 6 游戏工程在 6000.7.1f1 副本编译通过 |
| 编辑器桥读取与场景设置 | `editor project_info` / `editor set_build_scenes` | 首次 `project_info`（`job-mxzgwecq-0883`）自动补装桥并返回原 Build Settings 的失效路径 `Assets/Scenes/Gooose.unity`；`set_build_scenes` `job-mxzh93ii-eac5` 显式改为 `Assets/Scenes/Play.unity`；复跑 `project_info` `job-mxzh8vea-3dd6` 确认只返回 `Play.unity`；V0.7.11 桥同步后复跑 `project_info` `job-mxzhl8yl-2f8d` 仍返回 `Play.unity` | 二进制工程必须通过编辑器桥读取 Build Settings；静态 inspect 无法解析时不会伪造场景列表 |
| EditMode 测试夹具 | `preset unity_editmode_tests` | `job-mxzh6lx8-2b5d`：`passed` / exit=0，测试 **2/2 通过**（`result=Passed`），XML 在 `test-results\editmode-job-mxzh6lx8-2b5d.xml`；其中一条实际 `EditorSceneManager.OpenScene("Assets/Scenes/Play.unity")` 打开二进制场景并断言根对象 | 验证副本新增夹具 2/2 通过，证明二进制 `Play.unity` 可在 EditMode 打开；原工程无自带测试，不算原业务测试覆盖 |
| Windows 构建 | `preset unity_build_windows` | `job-mxzh7a6n-77b8`：`passed` / exit=0（约 13 秒）；自动补装 `Assets/GameHarness/Editor/BuildGame.cs`；日志 `[GameHarness] Windows build scenes (1): Assets/Scenes/Play.unity` 与 `[GameHarness] Windows build succeeded: ...\Builds\Windows\GameHarness.exe` | 跨项目构建通过，且只打包显式启用的 `Play.unity`；未做运行/试玩/smoke，不宣称可玩性 |
| 编辑器桥 18 动作 | `editor` 逐项调用（见下方 job 列表） | T4 任务以全部 18 个 job id 为证据通过；18 个动作在验证场景与新生成材质/程序化网格/预制体上全部 exit=0 | **18 个桥动作首次在陌生外部工程逐项跑通**；只修改仓库外验证副本的 `Assets/Validation/` 与自动补装目录，未改 RedRunner 业务源码/原场景 |
| 签名证据账本 | `game_task_create` / `game_task_update` / `game_gate_set` | T1–T5 全部 `done`；G0 `passed`（`job-mxzheavw-ae37`）；G1–G5 保持 `pending`（未伪造试玩/阶段门）。用任务创建前的旧 job 回填被 `EVIDENCE_JOB_STALE` 拒绝；把 `job-mxzh8vea-3dd6` 复用到 T5 被 `EVIDENCE_JOB_REUSED` 拒绝；按任务基线重跑后的 T1/T2/T3/T4 与单独重跑的 T5 `project_info`（`job-mxzhdx2y-26d1`）被接受 | 签名、时效、跨任务复用与数字声明回查在真实外部项目上生效；G3 试玩与 G5 仍 pending |

18 个桥动作及对应通过 job：`create_scene job-mxzh8mg5-25ae`、`project_info job-mxzh8vea-3dd6`、`set_build_scenes job-mxzh93ii-eac5`、`get_hierarchy job-mxzh9boy-3d6d`、`list_assets job-mxzh9k8z-203c`、`create_material job-mxzh9se9-e1c4`、`create_procedural_mesh job-mxzha6wg-eb85`、`add_object job-mxzhafvg-8101`、`add_objects job-mxzhao6s-e10f`、`add_component job-mxzhawjc-7ec6`、`get_component job-mxzhb5gq-75da`、`set_component job-mxzhbdku-8db3`、`instantiate_prefab job-mxzhc9r6-7940`、`assign_material job-mxzhchwb-1dda`、`set_object job-mxzhcpt8-1e72`、`create_prefab job-mxzhcy6c-276a`、`remove_component job-mxzhd6hc-a85e`、`delete_object job-mxzhdezm-3122`。以上均 `status=passed`、`exit_code=0`。

### 5.3 真实 Claude Code MCP 客户端验证

- 客户端：`C:\Users\admin\AppData\Roaming\npm\claude.ps1`，`claude --version` 为 `2.1.337 (Claude Code)`；支持 `--mcp-config`、`--strict-mcp-config`、`--allowedTools`。
- 临时配置（在仓库外，不修改用户全局 MCP 配置）：`C:\Users\admin\Documents\game-harness-validation\redrunner-workspace\mcp-test-config.json`，`mcpServers.game-harness = { command: "node", args: ["C:\\Users\\admin\\Documents\\game-harness\\bin\\game-harness.mjs", "mcp", "--workspace", "C:\\Users\\admin\\Documents\\game-harness-validation\\redrunner-workspace"] }`。
- 正向调用：`claude --mcp-config <cfg> --strict-mcp-config --allowedTools 'mcp__game-harness__game_project_get,mcp__game-harness__game_unity_inspect' -p "<要求读取项目与 inspect 的提示>"`。客户端实际调用了两个 MCP 工具并返回结果：`RedRunner 项目为 guided 模式，G0 已通过，G1-G5 待完成，任务 done=5。Unity 6000.7.1f1，场景10/预制体106/脚本93，二进制资源155，Build Settings 为二进制序列化。调用工具：game_project_get、game_unity_inspect。`
- 错误路径：仅允许 `mcp__game-harness__game_job_status` 时，客户端传非法 id 调用后收到 `Game Harness error [INVALID_ID]: 无效的 job id`（客户端同时确认参数名为 `id` 而非 `job_id`）。
- 边界：本次只验证 Claude Code 2.1.337 的只读工具调用与错误结果回传；未在真实 Claude Code 会话中测试写动作、长任务等待或资源/提示模板读取；其他 MCP 客户端（Claude Desktop / Cursor / Codex）未逐一实测。stdio 协议握手、`tools/list`、`tools/call`、`resources`、`prompts` 由原有单测与 CLI 覆盖。

原始产物（仓库外，保留在验证机）：

- `C:\Users\admin\Documents\game-harness-validation\redrunner-workspace\.game-harness\project.json`、`tasks.json`、`jobs\`（含 45 条 job 记录/日志）、`test-results\editmode-job-mxzh6lx8-2b5d.xml`
- `...\reference-study\REFERENCE_STUDY.md`、`study.json`
- `...\mcp-test-config.json`
- `...\UnityProject\Builds\Windows\*`（构建产物）
- `...\UnityProject\Assets\Validation\*`、`...\UnityProject\Assets\GameHarness\Editor\*`（验证夹具与自动补装脚本，均只在仓库外副本）

## 6. 跨项目与外部验证矩阵（严格按证据）

| 能力 | 自建样本 | 陌生开源 Unity 工程（UnityPlayground） | 外部测试工程（UnitySystemsShowcase，依赖本地化） | 外部 Mono 构建（Daggerfall Unity） | awesome-unity 示例（RoboDash，验证副本加夹具） | 陌生 Unity 6 游戏（RedRunner，验证副本加夹具） | 当前可宣称 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 只读工程检查 `inspect` | 通过 | 通过；修复后识别 `Test Framework 1.9.0（builtin）` | 通过（识别 10 个 asmdef 与测试程序集） | 不适用 | 通过（升级前 2019.3.0f3 / 升级后 6000.7.1f1；诊断错误 0、提醒 2） | 通过（修复后识别 155 个二进制资源为未解析，不误报 0 对象；4 个上游 YAML 未解析脚本 GUID 提醒） | 已跨项目验证（含 packages-lock 回退与二进制序列化边界） |
| 只读静态诊断（V0.7.3） | 通过（单测覆盖缺失脚本/未解析 GUID/asmdef/构建配置/结构/截断） | 未专项运行（不宣称） | 未运行（不宣称） | 不适用 | 通过：1 场景 9 对象/9 Transform/58 嵌套预制体、28 预制体结构、构建 1/1、不存在缺失脚本；旧 UGUI 遗留 GUID 提醒 2 类 | 通过：错误 0 / 提醒 2；二进制场景与预制体跳过层级解析并显式标注，4 个上游 YAML 脚本 GUID 提醒 | 已有合成单测与 2 个真实工程（RoboDash、RedRunner）验证；二进制层级需用编辑器桥读取 |
| REA 源码参考拆解 | 通过（RollBall 源码、自建 JS 探针） | 通过（103 类、14 类设计信号） | 未运行 | 不适用 | 通过（68 类、56 脚本、1 场景、28 预制体、15 类设计信号） | 通过（120 类、90 脚本、8 场景、104 预制体、17 类设计信号） | 已跨项目验证（外部 JS 应用仍未验证） |
| REA 托管构建参考拆解 | 通过（RollBall 构建 2/2，7 类型/57 方法/422 调用边） | 不适用 | 不适用 | 通过（6/6 分析成功；最多 6 个程序集、含过滤噪声） | 不适用 | 不适用（源码工程） | 已跨项目验证，但受 6 个程序集上限与程序集过滤边界限制 |
| 编辑器桥动作 | 通过（tool-layer 12 次成功调用） | 通过（`project_info`、`get_hierarchy` 50 对象） | 未运行 | 不适用 | 未运行（不宣称） | **18/18 动作通过**（验证副本新增场景/资产；T4 的 18 个 job 全 exit=0） | 18 动作已在外部工程逐项验证（读写均含）；复杂脚本/Editor 逻辑仍走 `game_custom_run` |
| 批处理编译 `unity_compile` | 通过（含 `job-mxy3sjxo-2d76` 前编译） | 通过（`job-mxy2ifx9-061b`，exit=0，错误 0） | 未单列编译任务；测试任务编译错误 0 | 不适用 | 通过（`job-mxy4x9u6-4fea` exit=0；加夹具后 `job-mxy55gmh-b67b` exit=0） | 通过（`job-mxzh5qqb-2c28` exit=0，约 11 秒） | 已跨项目验证 |
| EditMode 测试判定 | 通过（自建 V0.7.4 **23/23**，`job-mxyae2or-b3da`；V0.7.3 为 19/19） | 0/0 被正确拒判；工程无真实测试 | 通过（依赖本地化后 **85/85**，`job-mxy3pzqd-cca0`，证据回查接受） | 不适用 | 通过（验证副本新增夹具 **1/1**，`job-mxy56exh-0cd4`；原工程无测试；旧场景 `OpenScene` 崩溃 3 次记录） | 通过（验证副本新增夹具 **2/2**，`job-mxzh6lx8-2b5d`，真实打开二进制 `Play.unity`；原工程无测试） | 已跨项目验证；外部自带测试通过仍只有 UnitySystemsShowcase 85/85，另两例为验证副本新增夹具 |
| Windows 构建预设 | 通过（自建 `job-mxy3rbd8-b8d6`，19/19 测试 `job-mxy3sjxo-2d76`） | **通过**：自动补装 `BuildGame.cs` 后 `job-mxy3hygf-69c8`，exit=0，Mono 构建 | 未运行（不宣称） | 不适用 | **通过**：自动补装 `BuildGame.cs` 后 `job-mxy56sli-b125`，exit=0，产出 `GameHarness.exe` 139,380,561 bytes | **通过**：自动补装 `BuildGame.cs` 后 `job-mxzh7a6n-77b8`，exit=0，仅打包 `Assets/Scenes/Play.unity` | 已跨项目验证（UnityPlayground + RoboDash + RedRunner 三例）；产物均未做 smoke/试玩 |
| 证据回查 `verifyEvidence` | 通过（7/7 接受、8/8 拒绝、缺失 XML/0/0 拒绝） | 通过（编译 job 接受；0/0 job 以 `EVIDENCE_TESTS_NOT_PASSED` 拒绝） | 通过（`G0` 接受 `job-mxy3pzqd-cca0 passed；EditMode 85/85 通过`） | 不适用 | 未运行（不宣称） | 通过：T1–T5 done、G0 passed；旧 job `EVIDENCE_JOB_STALE`、复用 `EVIDENCE_JOB_REUSED` 被拒；G1–G5 pending | 已跨项目验证（含签名账本完整回填与负向拒绝） |
| 真实 MCP 客户端 | — | — | — | — | — | Claude Code 2.1.337：`game_project_get` / `game_unity_inspect` 成功，非法 job id 返回 `INVALID_ID` | Claude Code 只读与错误路径实测；其他客户端与写动作未逐一验证 |
| 外部 JS/ASAR、IL2CPP、FBX/GLB | 仅自建 JS 探针；IL2CPP 仅清点；FBX/GLB 未实测 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 未验证，不宣称 |

## 7. 自建样本验证（基线）

### 7.1 GridRun（2D 规则 + IMGUI + 真实试玩）

样本：`examples/first-slice`，模板：`templates/unity-slice`。

- 规则核心：6×6 网格、10 层、35 个敌人、三选一升级、层间回复、确定性种子；规则层不依赖 Unity 引擎，可跑 EditMode 测试。V0.7.4 起棋盘/规则数值/敌人/楼层生成表/升级池移入 `Assets/Game/Resources/grid-content.json` + `grid-content.schema.json`，由纯 C# `GridContent` 解析校验，`GridGameApp` 通过 `Resources.Load<TextAsset>("grid-content")` 读取并在缺失/无效时回退内置默认内容。
- V0.5 真实验证：EditMode 通过、Windows 构建通过、`-gh-smoke` 退出 0；实机试玩 2 条（V0.3 种子 `#515902` fun 2/5；V0.5 种子 `#17518` 10 层通关、HP 13/35、35 击杀、100 步、约 10–12 分钟，fun 3.5/5）。
- V0.7.4 内容数据化验证：`examples/first-slice` EditMode **23/23** 通过（`job-mxyae2or-b3da`，含 `ResourcesGridContent_LoadsAndParsesTemplateJson`）；临时把示例 `grid-content.json` 改为棋盘 5×5、`startHp=17`，`content-validate` 通过，构建 `job-mxyaeqm0-76c1` passed/exit=0，产物 `GameHarness.exe -batchmode -nographics -gh-smoke` 退出 0 并输出 `[GameHarness] smoke-ok ... hp=17/17 enemies=2 exit=(4,4)`，证明构建运行时确实加载了修改后的数据；随后恢复默认内容，模板与示例 `Assets/Game` 哈希一致。
- 整合内容：`MetaProgress.cs` 本地最佳记录与结算展示；模板与示例源码 hash 一致。
- 2026-12-22 构建脚本改动后复验：`job-mxy3rbd8-b8d6`（`unity_build_windows`，passed / exit=0，约 12 秒），日志 `[GameHarness] Windows build scenes (1): Assets/Game/Scenes/Main.unity`、`[GameHarness] Windows build succeeded: ... (96065894 bytes)`；`job-mxy3sjxo-2d76`（`unity_editmode_tests`，passed / exit=0，19/19，result=Passed）。
- 局限：规则逻辑仍在 C#（数据覆盖棋盘/规则数值/敌人/楼层/升级表，新机制仍需改代码）；仍为占位美术/无音效；真人试玩仅 2/5。

### 7.2 REA JavaScript 参考样本

样本：`examples/probes/reference-js`，分析结果：`examples/probes/reference-js-analysis`。

- `rea-agents@6.0.0 analyze-javascript-application` 真实跑通：3 个 JS 文件、1092 个 AST 节点、7 个具名函数、4 条模块依赖、114 条静态未知项。
- 适配器 `game-harness rea-analyze ... --authorized` 生成证据与摘要约 8.3 秒；据此编写的 11 条行为验收用例全部通过。
- 边界：自建授权样本，只证明“REA 证据 → 行为规格 → 验收用例”的流程；静态结果不等于运行证明，也未验证第三方 JS/ASAR 应用。

### 7.3 RollBall 同源样本组

基础样本：`examples/probes/roll-ball`，模板：`templates/rollball-3d`。其下探针共享同一套 RollBall 规则、模板与基础测试集，只是各自附加不同能力夹具。

#### 7.3.1 基础样本：RollBall 3D 物理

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

### 7.4 V0.7.1 真实 Unity 复核（自建 RollBall 同源工程）

对 `examples/probes/art-pipeline`（RollBall 同源模板工程）用 CLI 运行 `preset unity_editmode_tests --timeout-ms 180000`：

- 命令约 318 ms 返回 job `job-mxy1sg8j-822e`（pid 18636，状态 running），后台独立监管进程继续执行；
- 等待结束：`passed`、exit=0、耗时约 10.1 s；测试快照 `total=7, passed=7, failed=0, skipped=0, result=Passed`；
- 测试 XML 输出到隔离路径 `.game-harness/test-results/editmode-job-mxy1sg8j-822e.xml`（旧共享 `editmode.xml` 未被读取/覆盖为本次结果）；
- `diagnose job-mxy1sg8j-822e` 输出“诊断：通过 · 7/7 通过 · result=Passed”并给出本任务 XML 路径；
- `verifyEvidence` 接受 `job-mxy1sg8j-822e passed；EditMode 7/7 通过，failed=0`；把声明改成 `8/8 通过` 被拒：`EVIDENCE_CLAIM_MISMATCH`。

同源 RollBall 工程与 V0.7.1 复核仍作为能力基线，不用作陌生项目证据。

### 7.5 V0.7.6 Sculta 道具模板与 3D 组装探针（自建样本）

样本：`examples/probes/sculta-props`（由 `init → scaffold rollball` 创建，仍属 RollBall 同源工程，新增 `ScultaPropTests` 2 项）。

- 生成：对 `templates/sculta-props/` 的 8 个内置 recipe（`crate/barrel/platform/door/barrier/wall_module/pipe/gear`）用真实 `npx -y sculta-3d@0.4.7 --strict --json` 生成；全部水密，尺寸/三角数与 `recipes.json` 的 `expected` 一致（例如 crate 0.98×0.98×0.8m / 88 顶点 / 172 三角，gear 0.84×0.84×0.18m / 352 顶点 / 704 三角）。
- 导入与检查：`game_art_inspect` 识别 `Assets/Art/Sculta/` 下 8 个 OBJ 与 4 个材质（3 个自建 Wood/Stone/Metal + RollBall 自带 `RuntimeColor.mat`）；`game_unity_inspect` 错误 0、提醒 0（仅默认提醒 Build Settings 未启用场景）。
- 场景组装：`Assets/Art/ScultaShowcase.unity` 中 `ScultaAssembly/PlatformDeck` 下有 4 块 `platform`；`ScultaAssembly` 下共 11 个子对象，其中 14 个网格对象（平台×4、模块墙×2、门、木箱×2 叠放、木桶、路障、齿轮、管道立放/横放）全部含 `[Transform, MeshFilter, MeshRenderer, MeshCollider]`；最终 `get_hierarchy` job `job-mxytxz7v-54b3`（18 对象）。
- 尺寸/碰撞/组装断言：`unity_editmode_tests` job `job-mxytwjgq-b4b8` **9/9 通过**（exit=0，result=Passed；7 项 RollBall 原有测试 + 2 项 `ScultaPropTests`）。`ScultaPropTests` 逐项断言 8 个 OBJ 在 Unity 导入后的包围盒尺寸（容差 0.03）与三角数、场景 14 个 MeshCollider/材质赋值、`ScultaAssembly` 11 个子对象、`PlatformDeck` 4 个子对象、`CrateTop` 与 `Crate` 高度差 0.8m、横放 `PipeLying` 底面贴平台顶面 y=0.25m（`y=0.53-0.28`）。
- 首轮失败与修正：`wall_module` 初版用布尔开槽，Sculta 报 316 三角而 Unity 导入为 276 三角（首轮 job `job-mxytusk2-b110` 8/9 失败）；改成上下横梁 + 三立柱全盒体框架脚本后，Sculta 112 顶点/228 面/228 三角/水密，Unity 导入亦为 228 三角，复跑 9/9 通过。
- 边界：这是**自建样本验证**，不是外部工程或完整游戏；V0.7.6 时未运行 Windows 构建/冒烟（V0.7.7 已补 `ScultaArena.unity` 的构建与 `-rb-smoke`）；OBJ 仍无 UV/法线，只验证纯色低模原型；不能据此宣称 Sculta 可替代 Blender 或已完成贴图/角色/有机美术路线。

### 7.6 V0.7.7 批量搭建与可玩 3D 竞技场（自建样本）

样本仍为 `examples/probes/sculta-props`（RollBall 同源工程，新增 `ScultaArena.unity`、`sculta-arena-kit.json` 与第 3 项 `ScultaPropTests`），不把它算作独立外部项目。

- **批量动作**：`game_unity_editor add_objects` 用 `sculta-arena-kit.json` 在已创建的 `Assets/Game/ScultaArena.unity` 一次创建 19 个对象（空父对象 `ScultaArena` + 18 个带材质/MeshCollider 的道具网格），job `job-mxyugiee-9e7f` exit=0；`get_hierarchy` job `job-mxyugtcc-6872` 读回 21 个对象（含 Main Camera、Directional Light），`ScultaArena` 下 18 个子对象均为 `[Transform, MeshFilter, MeshRenderer, MeshCollider]`。
- **预校验/失败不落盘**：提交“首项合法空对象 `ShouldNotExist` + 次项引用缺失网格 `Assets/Art/Sculta/missing.obj`”的批量请求，桥返回 `objects[1].mesh asset not found`（job `job-mxyuh4zm-feb3`），场景文件未出现 `ShouldNotExist`（`Select-String` 计数 0）。
- **场景与可玩性断言**：`ScultaArena.unity` 设为唯一 Build Settings 场景（`editor set_build_scenes` job `job-mxyui88y-9572`）；`unity_editmode_tests` job `job-mxyuhssn-28c4` **10/10 通过**（exit=0，result=Passed）。新增 `PlayableArenaSceneHasBatchAssembledPropsAndClearSmokePath` 断言：18 个网格对象、18 个 MeshCollider、18 个材质赋值、叠放木箱 `Crate_A_Top` 高差 0.8m、横放 `Pipe_Lying` 底面落 y=0；并检查所有碰撞体包围盒不遮挡 `+X` 冒烟通道（x∈[-0.5,4.8], z∈[-1.2,1.2]），且与 6 个 RollBall 拾取点保持 >0.8m 的水平净距。
- **真实构建与冒烟**：`unity_build_windows` job `job-mxyuij8p-e62b` passed/exit=0（约 27.5 秒）；构建产物 `examples/probes/sculta-props/UnityProject/Builds/Windows/GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`（日志存放在仓库外 `game-harness-validation/sculta-arena-smoke.log`）。
- **静态检查**：`inspect` 错误 0/提醒 0（场景 3，构建场景 1/1 启用，场景文件 0 缺失；`ScultaArena.unity` 21 对象/21 Transform/0 嵌套预制体）。
- **边界**：这是自建 RollBall 同源探针，验证的是批量搭建、存盘、EditMode 断言与 Windows 构建/启动闭环；不是完整游戏，也不是外部项目验证。`add_objects` 不提供删除/移动/组件属性修改，且只在成功后保存一次场景。

### 7.7 V0.7.8 场景对象编辑与预制体实例化（自建样本）

样本为独立建立的 `examples/probes/scene-edit`（RollBall 同源夹具，新增 `Assets/Game/EditLab.unity`、`Accent.mat`、`Marker.prefab` 与 `SceneEditTests.cs`），不把它算作独立外部项目。

- **正向编辑链路**：`add_objects` 用 `scene-edit-kit.json` 一次创建 6 个初始对象（`job-mxyv6wy4-ab55`，exit=0）；`set_object` 将 `EditLab/Target` 改名 `Hero`、设局部变换 `position [1,2,3]` / `rotation [0,90,0]` / `scale [2,2,2]`、`active:false`（`job-mxyv78b1-070c`），随后 `get_hierarchy` job `job-mxyv7fuq-4833` 读回 8 个对象，`EditLab/Hero (inactive)` 且 `Child` 变成 `EditLab/Hero/Child`；`set_object` 把 `EditLab/Hero/Child` 重挂到 `EditLab/Group` 并改名 `MovedChild`（`job-mxyv8bxs-dbcb`）；`set_object` 设 `Hero active:true`（`job-mxyv8k2r-2141`）；`create_prefab` 从 `EditLab/Template` 生成 `Assets/Game/EditLab/Marker.prefab`（`job-mxyv8rmz-c0e2`）；`instantiate_prefab` 创建 `Marker_A`（Group 下，`job-mxyv9403-815d`）与 `Marker_B`（EditLab 下，`job-mxyv9bys-6792`）；`set_object` 用 `parent:""` 将 `Marker_B` 移到场景根（`job-mxyv9jj0-19da`）；`delete_object` 删除 `Template`（`job-mxyv9r29-f56c`）与 `DeleteMe`（`job-mxyv9yt3-d533`）；`set_object` 将 `Group` 抬到 y=2 保持 `-rb-smoke` +X 通道净空（`job-mxyvcexv-9468`）。最终 `get_hierarchy` job `job-mxyvg205-04e7` 读回 8 个对象与 2 个标注 `(prefab: Assets/Game/EditLab/Marker.prefab)` 的实例。
- **负向与拒绝**：循环挂父（`Hero` 挂到 `Hero/Child`）`job-mxyv7sj2-6786`、删除缺失对象 `job-mxyv80oc-3dd3`（`object not found: EditLab/NoSuchObject`）、实例化缺失预制体 `job-mxyvajhh-2227`（`prefab asset not found`）、重复实例路径 `job-mxyvarf1-6508`（`target object path already exists: EditLab/Group/Marker_A`）均失败，且未写入多余对象（测试断言无 `Ghost`）。
- **测试与静态检查**：`inspect` 错误 0/提醒 0（场景 2、预制体 1、材质 2、脚本 9、asmdef 6；`EditLab.unity` 构建场景 1/1）；`SceneEditTests` 通过独立 EditMode 程序集断言根对象数量、`Hero` 局部变换/激活、`MovedChild` 重挂与局部/世界变换、删除结果、`Marker_A`/`Marker_B` 的 `PrefabInstanceStatus.Connected`/变换/`Accent` 材质/`BoxCollider`、预制体资产组件与材质；最终 `unity_editmode_tests` job `job-mxyvd9gq-959b` **8/8 通过**（7 项 RollBall + 1 项 SceneEdit）。调整 Group 后首轮复跑 `job-mxyvcuci-6df1` 为 7/8，原因是新增测试把 `Marker_A` 世界 y 期望误写为 3（实际为 Group y=2 + local y=0 = 2），修正断言后 8/8 通过，非桥缺陷。
- **真实构建与冒烟**：`set_build_scenes` job `job-mxyvbfaf-c32d` 把 `EditLab.unity` 设为唯一启用构建场景；`unity_build_windows` job `job-mxyvdkzc-8149` passed/exit=0（约 27.8 秒）；`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `game-harness-validation/scene-edit-smoke.log` 记录 `[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`。
- **边界**：这是自建 RollBall 同源探针，不是外部工程或完整游戏验证；`set_object` 只覆盖名称、局部变换、父级与激活状态，不添加/移除组件、不改材质/网格/组件字段，也不编辑 `.prefab` 资产内部；没有批量编辑或跨调用事务回滚；旧工作区中已有的旧版 `HarnessBridge.cs` 不会被自动覆盖，使用新动作前需手动更新。

### 7.8 V0.7.9 组件字段配置与批量预制体实例化（自建样本）

样本为独立建立的 `examples/probes/component-edit`（RollBall 同源夹具，新增 `Assets/Game/ComponentLab/Lab.unity`、`Accent.mat`、`Marker.prefab`、原创 `ProbeTunable.cs` 与 `ComponentEditTests.cs`），不把它算作独立外部项目。

- **批量预制体**：`create_material` `job-mxyxwthg-9aff`、`create_scene` `job-mxyxxf5u-a5e8`、初始 `add_objects`（`Lab` y=2 + `Template` 立方体）`job-mxyxxqij-42da`、`create_prefab` 生成 `Assets/Game/ComponentLab/Marker.prefab` `job-mxyxy1bw-7288`、`delete_object` 删除 `Lab/Template` `job-mxyxy996-62b1`；随后一次 `add_objects` 用 `objects[].prefab_path` 创建 `Hero`、`Anchor`、`Props`、`Marker_A`、`Marker_B`、`Marker_C` 共 6 个对象（`job-mxyxykdl-1942`，exit=0）；`get_hierarchy` job `job-mxyxyv5r-e36d` 读回 9 个对象，其中 `Marker_A/B/C` 均标注 `(prefab: Assets/Game/ComponentLab/Marker.prefab)`。
- **组件字段读写**：`add_component` 给 `Lab/Hero` 加 `Rigidbody`（`job-mxyxz68d-bd77`）；`get_component` job `job-mxyxzel9-baf2` 返回 14 个字段（`m_Mass`/`m_UseGravity`/`m_IsKinematic` 等，Quaternion 与 LayerMask 标 `unsupported`+`editable:false`）；`set_component` 写 `m_Mass=2.5`、`m_UseGravity=false`、`m_IsKinematic=true`（`job-mxyxzppz-1c9a`）。再加原创 `ProbeTunable`（`job-mxyxzxw3-64c2`）、`SphereCollider`（`job-mxyy05v3-1aad`）；首轮 `get_component` ProbeTunable `job-mxyy0dud-48fe` 暴露 Unity 把 string 字段的 `isArray` 报为 `true`，导致 `label` 被误标为 array/只读；修正桥后 `set_component` 一次写入 12 个字段（float/int/bool/string/vector2/vector3/vector4/color/enum/object×3，`job-mxyy0vfs-5e1f`），`get_component` job `job-mxyy1489-6dc9` 读回 `label=hello-harness · string`、`mode=Fast`、`target=Lab/Anchor · Transform`、`accentMaterial=Assets/Game/ComponentLab/Accent.mat`、`markerPrefab=Assets/Game/ComponentLab/Marker.prefab` 等全部一致；`ProbeTunable` 12 项覆盖了探针脚本的全部序列化字段。
- **增删组件与同时配置属性**：`remove_component` 从 `Lab/Hero` 移除 `SphereCollider`（`job-mxyy1gqs-2dab`）；`add_component` 给 `Lab/Anchor` 加 `SphereCollider` 同时传 `m_Radius=0.4`（`job-mxyy1ohs-b802`），`get_component` job `job-mxyy1wgm-a150` 读回 `m_Radius=0.400000006`。最终 `get_hierarchy` job `job-mxyy5201-e883` 读回 9 个对象：`Lab/Hero [Transform, MeshFilter, BoxCollider, MeshRenderer, Rigidbody, ProbeTunable]`、`Lab/Anchor [Transform, SphereCollider]`、`Props` 下两个 Connected 预制体实例与 `Lab/Marker_C`。
- **负向拒绝**：`remove_component` `Transform`（`job-mxyy2ay2-462e`，`Transform cannot be added or removed; use set_object for position/rotation/scale`）、用 `int` 写 `m_Mass`（`job-mxyy2jbl-0016`，`properties[0] (m_Mass) is Float, not int`）、未知组件类型（`job-mxyy2qui-4241`，`component type not found`）、`add_component` `Transform`（`job-mxyy2ys7-cfb3`）均失败且未保存；随后 `get_component` Rigidbody job `job-mxyy4tmw-22df` 仍读回 `m_Mass=2.5`、`m_UseGravity=false`、`m_IsKinematic=true`。旧 `examples/probes/scene-edit` 工程调用 `get_component` 在启动 Unity 前被 `BRIDGE_OUTDATED` 拒绝，旧工程未被改写（V0.7.10 已把各探针桥统一同步到 0.7.10；旧桥拒绝改由单测桩 `BridgeVersion` 场景覆盖）。
- **测试、构建与冒烟**：`inspect` 错误 0/提醒 0（场景 2、预制体 1、材质 2、脚本 10、asmdef 7；`Lab.unity` 构建场景 1/1）；`set_build_scenes` job `job-mxyy3bol-8316`；`ComponentEditTests` 通过独立 EditMode 程序集断言最终场景的组件字段、对象引用、组件移除、预制体实例链接与变换；`unity_editmode_tests` job `job-mxyy3mnq-d058` **8/8 通过**（7 项 RollBall + 1 项 ComponentEdit）；`unity_build_windows` job `job-mxyy3x79-9423` passed/exit=0（约 27 秒）；`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `game-harness-validation/component-edit-smoke.log` 记录 `[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`。
- **边界**：仍是自建 RollBall 同源探针，不是外部工程或完整游戏验证；组件动作基于 `SerializedObject` 顶层简单字段，不支持数组/列表、嵌套 struct、Quaternion/LayerMask、子资产或 `.prefab` 资产内部/变体编辑，也无跨调用事务回滚；`add_objects` 的 `prefab_path` 不能与 `primitive`/`mesh_path`/`material_path`/`add_collider:true` 同用。

### 7.9 V0.7.10 证据链、内容/桥/构建边界与 Sculta/APK 加固（自建样本与单测）

V0.7.10 不新增玩法能力，针对 V0.7.1–V0.7.9 审查清单做收口。全部为单测/静态验证与自建 `examples/first-slice` 账本回填；未新增外部项目结论。

- **证据链（tamper-evident，而非 OS 隔离）**：`lib/ledger.mjs` 为每个 job 记录写 HMAC-SHA256（`integrity` 字段），密钥默认 `~/.game-harness/ledger.key`，可 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖；runner 结束时写入 `log_sha256` 与测试 XML 的 `xml_sha256`。`verifyEvidence` 依次校验签名、状态/退出码、日志存在与 SHA256、测试 XML 摘要/解析/计数，并拒绝早于任务工作基线或已被其他任务使用的 job。任务标 `done` 时会重验全部已存证据；验收文本含 `测试|用例|test|editmode|playmode` 时必须有 `unity_editmode_tests` 且 XML 全部通过的证据。**边界**：这是防误改/防直接手写 job，不是操作系统权限隔离；能读取密钥的人仍可重签。旧版无签名 job 不再被接受，需为任务重新运行验证。
- **模式字段校验**：`readProject` 要求 `mode_policy === "user_only"` 且 mode 合法；用户执行 `game-harness mode` 时可由 user 上下文修复损坏字段，代理改 mode 仍报 `MODE_USER_ONLY`。README/文档统一表述为“工具不提供代理切换入口、靠流程约束”，不再声称硬隔离。
- **内容校验与运行时对齐**：`lib/content.mjs` 在 JSON.parse 后扫描 token，拒绝重复对象键与带 `.`/`e`/`E` 的数字字面量（`20.0`、`3e0` 等），与 C# `GridContent.Parse` 一致；模板/示例 `GridGameApp.cs` 加载成功写 `[GameHarness] grid-content-loaded id=... source=...`，失败回退写 `grid-content-fallback ... reason=...`，smoke 输出 `content=... contentSource=...`；`diagnoseUnityJob` 把回退判为 `ok=false`。
- **桥版本与互斥**：`HarnessBridge.cs` 增加 `public const string BridgeVersion = "0.7.10";`；`assertBridgeActionSupport` 先比对版本（`MIN_BRIDGE_VERSION`），缺失/低于 0.7.10 或缺少动作都报 `BRIDGE_OUTDATED`；`add_objects` 的 `primitive` 与 `mesh_path` 在 Node 与 C# 两侧都判互斥。两份模板桥与 5 个探针工程桥同步为同一哈希。
- **构建场景不回退**：`BuildGame.cs` 只构建 `EditorBuildSettings` 中 enabled 且磁盘存在的场景；启用的场景缺失或没有任何启用场景直接抛错并提示 `set_build_scenes`，删除 `Assets` 全量发现与占位场景回退。日志输出 `Windows build scenes (N): ...`，诊断解析并校验数量；两份模板与 8 个示例工程副本哈希一致（单测守护）。
- **Sculta 适配加固**：原生二进制必须 `--version` 报告固定支持版本 `0.4.7`；PATH 中不兼容时回退 npx，显式 `sculta_bin` 不兼容直接报错；`script_path` 必须位于 workspace 内（含 realpath 防符号链接逃逸）且只接受 `.sculta`；同名目标默认拒绝（`SCULTA_TARGET_EXISTS`），`overwrite: true` 时先备份为 `.bak-<时间戳>` 并移除本次未生成的旧 PNG/GLB。npx 路线保持固定 `sculta-3d@0.4.7`。
- **APK 只读清点防恶意输入**：ZIP 中央目录/条目数设上限；条目数据改为 64 KB 分块流式读取与解压，解压输出按调用上限硬截断（声明 `uncompSize=0` 的 zip-bomb 也会触发 `APK_ENTRY_TOO_LARGE`）；`libunity.so` 版本检测逐块扫描，不再把 120 MB 读成 Buffer + 字符串两份。
- **其它**：`listJobs` 跳过遗留 `*.spec.json` 及结构非法 JSON；`startJob` 等待 runner 发布 pid 的时间放宽到 5000 ms；README 去掉状态表与版本历史双重记账；新增模板桥/构建脚本/示例副本/package 版本同步守护测试。单测全部通过（数量以实际 `npm test` 输出为准），`npm run check` 纳入 `lib/ledger.mjs`。

### 7.10 V0.7.11 二进制序列化 inspect 边界与 RedRunner 收口（自建单测 + 真实外部复验）

- `lib/unity.mjs` 新增 `readFileHeadBuffer` 与 `isUnityBinarySerialized`：前 256 字节不是 `%YAML` 且前 64 字节含 NUL 时判为 Unity 二进制序列化；`parseBuildScenes` 返回 `format: yaml|binary|missing`；`buildDiagnostics` 对二进制 `.unity` / `.prefab` / `.asset` / `.mat` / `.controller` 跳过 YAML 结构/GUID 分析，生成 `binary_serialized:true, parsed:false` 的结构占位项并计入 `summary.binary_serialized_files/scenes/prefabs/other`，同时发出 `BINARY_SERIALIZED_ASSET` 提醒；`build_config` 增加 `settings_format` / `settings_binary`。
- `formatInspection` 对二进制场景/预制体输出“二进制序列化（静态 inspect 未解析层级，可用 game_unity_editor get_hierarchy 读取）”，对二进制 Build Settings 输出“静态 inspect 未解析，请用 game_unity_editor project_info 读取”，不再显示“0 对象”“启用场景 0/0”；`lib/context.mjs` 透传 `settings_format` / `settings_binary`，Markdown 上下文对二进制构建配置单独提示。
- 单测新增 `inspectUnityProject marks binary serialized assets and Build Settings as unparsed instead of reporting empty`：覆盖二进制场景/预制体/Build Settings、二进制内容中的伪 GUID 不产生 `UNRESOLVED_SCRIPT_GUID`、YAML 场景仍正常解析、格式化输出文案。全量 `npm test` 全部通过（以实际输出为准）（约 27.9 秒），`npm run check` 通过；`package.json`、`MIN_BRIDGE_VERSION`、两份模板桥与 5 个探针桥同步为 `0.7.11`（桥逻辑未改，仅版本常量与 inspect 修复；RedRunner 副本桥同步后 `project_info job-mxzhl8yl-2f8d` 通过）。
- 边界：静态 `inspect` 只做字节级识别，不解码二进制层级/组件/引用；二进制资源计入数量并提醒，实际层级以编辑器桥读取为准；YAML 资源与原有诊断逻辑保持不变。

### 7.11 V0.7.12 PlayMode 运行时测试预设（自建探针 + 真实 Unity）

- **探针 `examples/probes/playmode-tests`**：由 `templates/rollball-3d` 脚手架生成，只新增 `Assets/RollBall/Tests/PlayMode/`（asmdef + 2 条 `[UnityTest]`：运行时引导生成 `RollBallGame`/`PlayerBall`/`Floor`/`Chaser`/拾取物；驱动真实 `FixedUpdate` 物理步后断言球位移，并把球移到拾取物处验证收集停用）。同样文件已同步进模板，单测守护模板与探针副本一致。
- **真实 Unity 6000.7.1f1 结果**：
  - 首轮 `unity_playmode_tests` `job-mxzieizl-14c0`：`failed` / exit=2，测试 **1/2**（1 失败）；`diagnose` 正确输出 `PlayMode 测试：1/2 未全部通过/未验证，1 失败` 及失败用例、断言差异；原因是测试直接设 `linearVelocity` 被 `RollBallGame.FixedUpdate` 按输入覆盖，改为设置 `_smokeDrive/_smokeDirection` 测试缝后通过。该失败说明 XML 解析、平台校验与失败诊断对 PlayMode 同样生效。
  - 通过：`job-mxzifflm-f505`（`passed` / exit=0，约 11 秒，**2/2**，XML `test-results/playmode-job-mxzifflm-f505.xml`，`platform=PlayMode`）；再次 `job-mxzigb7h-945f`（2/2）作为 T1 证据。
  - 同工程 EditMode 共存：`job-mxzifrwk-243e` 与 `job-mxzigjgq-d3ba` 均 **7/7**、exit=0，XML `editmode-job-mxzigjgq-d3ba.xml`；`playmode-` 与 `editmode-` 前缀隔离。
  - 签名账本：先创建 T1（验收 `PlayMode 测试覆盖并通过`）与 T2（验收 `EditMode 测试通过`）再运行 job；用 `job-mxzigjgq-d3ba`（EditMode 7/7）给 T1 标 done 被拒 `EVIDENCE_TESTS_REQUIRED`；T1 用 `job-mxzigb7h-945f passed；PlayMode 2/2 通过`、T2 用 `job-mxzigjgq-d3ba passed；EditMode 7/7 通过` 均 done，G0 用 PlayMode job passed。
- **实现要点**：`lib/unity-parsers.mjs` 增加 `TEST_PRESET_INFO` 与 XML `platform` 解析/比对；`lib/engines.mjs` 预设命令按平台生成 `-testPlatform PlayMode` 与 `playmode-{{jobId}}.xml`；`job-runner` 快照记录 `tests.platform`；`evidence` / `unity-diagnostics` 平台不匹配分别抛 `EVIDENCE_TESTS_PLATFORM_MISMATCH` / 诊断未通过；`harness.mjs` 按验收文本点名平台判定所需证据，通用“测试”任选其一，两平台都点名则都要有。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增命令参数/XML 路径、PlayMode 快照与平台诊断、平台错配拒判、任务验收平台匹配与组合）；`npm run check` 通过；版本 0.7.12。
- **边界**：PlayMode 采用 `-batchmode -nographics`，不验证渲染画面、输入设备、真实窗口或帧率（仍靠构建 + 冒烟/真人试玩）；未在外部工程运行 PlayMode，未做测试过滤/覆盖率；XML 缺少 `platform` 属性时跳过平台比对；探针依赖 `RollBallGame._smokeDrive/_smokeDirection` 字段名；该探针属于自建样本，不计入外部工程验证。

### 7.12 V0.7.13 材质属性读写（自建探针 + 真实 Unity）

- **探针 `examples/probes/material-edit`**：由 `templates/rollball-3d` 脚手架生成（`mode free`），在 RollBall 基础 7 项 EditMode 测试之上新增 `Assets/Game/MaterialLab/`：原创最小 unlit shader `ProbeSurface.shader`（`_Color` Color、`_Metallic`/`_Glossiness` Range、`_Mode` Float、`_TintVector` Vector、`_SampleCount` **Integer**、`_MainTex` 2D、`[Toggle(_CUSTOM_EMISSION)] _Emission` Float）、自生成 4×4 棋盘贴图 `Grid.png`（84 bytes，无第三方素材）、两份材质 `ProbeSurface.mat` / `ProbeSurfaceClear.mat`、`MaterialEditTests` 2 项（共 9 项 EditMode）。README 记录验证表、API 发现与边界。
- **真实 Unity 6000.7.1f1 结果**：
  - 读取/写入：`get_material` 初读 `job-mxzj0pu1-550f` 返回 8 项（`_SampleCount=3 · int`、`_MainTex=（空）` scale=1,1 offset=0,0）；`set_material` `job-mxzj11iv-d7d8` 一次写入 8 项（颜色 `(0.15,0.35,0.6,0.85)`、range/float、vector `(0.5,0.25,0.125,0.75)`、int `7`、贴图 `Grid.png` scale `(2,3)` offset `(0.1,0.2)`、`_Emission=1`）；仅改关键字 `job-mxzj19ig-2b53`（`keywords:["_CUSTOM_EMISSION"]`）；读回 `job-mxzj1guq-c33b` 属性与关键字均保持。
  - 清除语义：`job-mxzj291v-80fd` 设 `_MainTex=null`、`keywords:[]`，读回 `job-mxzj2geg-2796` 显示 `Keywords：（无）`、`_MainTex=（空）`，其余默认属性未被改动。
  - 负向拒绝（均 exit=1 且未落盘）：类型不符 `job-mxzj2ubp-e8a9`（`range` 属性传 `int`）、未知属性 `job-mxzj32bs-bb36`（提示可用属性名）、缺失贴图 `job-mxzj39v3-8623`、重复属性 `job-mxzj3h7p-714d`；随后 `get_material` `job-mxzj3ori-d9c8` 确认 `ProbeSurface.mat` 全部未变。
  - EditMode：首轮 `job-mxzj404m-ad61` `failed` / exit=2（**8/9**，测试用旧 `Material.GetInt` 读 `Integer` 得 0）；测试改用 `GetInteger` 后 `job-mxzj4fyj-b5c0` `passed` / exit=0，**9/9**、`result=Passed`、`platform=EditMode`；用它回填 T1 done 与 G0 passed，G1–G5 pending。
  - 真实 API 发现：ShaderLab 旧式 `Int` 实际以 float 存储，`ShaderUtil` 报 `Float`；真正整数须声明 `Integer`，且桥必须用 `Material.GetInteger/SetInteger`（`GetInt/SetInt` 读不到 `Integer` 槽位）。首次用旧 `Int` 创建的材质产生 `m_Floats`/`m_Ints` 双份脏数据，已删除并重建探针材质。
- **实现要点**：`HarnessBridge.cs` 用 `ShaderUtil.GetPropertyCount/GetPropertyType/GetPropertyName` 枚举并映射 Color/Vector/Float/Range/Int(`Integer`)/TexEnv；`FillMaterialResponse` 输出 `shader / keywords / material_properties`（含 `editable`、`scale/offset`、`properties_truncated`，上限 256），`PlanMaterialProperty` 整批校验（类型精确匹配，float/range 互通；color 3/4 数字；vector 4 数字；texture 路径存在；scale/offset 各 2 数字；重复/未知/超 64 项拒绝）后 `SetDirty + SaveAssets + Refresh` 一次保存。Node 侧预校验同形状并格式化输出，`set_material` 允许 `keywords` 单独提交或空 `{}` 仅改关键字，拒绝 `properties: []` 与非 texture 带 scale/offset。`MIN_BRIDGE_VERSION=0.7.13`，`EDITOR_ACTIONS` 增至 20。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增材质动作 payload/负向输入/格式化、工具 schema、桥关键实现、探针 shader 须用 `Integer`、测试须用 `GetInteger`、探针账本与 9 份桥同步守护）；`npm run check` 通过；版本 `0.7.13`。
- **边界**：只编辑 `Assets/` 下已有 `.mat` 资产，不改 shader、不验证关键字是否为 shader 声明；不验证渲染结果、材质实例（`renderer.material`）或预制体内嵌材质覆写；不支持数组/纹理数组/矩阵/自定义 drawer 属性；texture 仅实测 `Texture2D`（贴图路径按 `AssetDatabase.LoadAssetAtPath<Texture>` 读取），不支持从零新建贴图；`keywords` 是替换语义；跨调用无事务回滚；该探针为自建样本；V0.7.16 已在 RedRunner 外部副本复验材质读写（见第 7.15 节）。

### 7.13 V0.7.14 网格资产读取与几何编辑（自建探针 + 真实 Unity）

- **探针 `examples/probes/mesh-edit`**：由 `templates/rollball-3d` 脚手架生成（`mode free`），在 RollBall 基础 7 项 EditMode 测试之上新增 `Assets/Game/MeshLab/`：`create_procedural_mesh` 生成的 `ProbeMesh.asset`（ramp，`[2,1,1]`，18 顶点/8 三角形，`job-mxzjlqf3-1747`）与 `ProbeMeshFlip.asset`（column，`[1,2,1]`，segments 4，40 顶点/16 三角形，`job-mxzjmay7-7b99`）、`MeshEditTests` 2 项（共 9 项 EditMode）及测试 asmdef；无第三方素材。README 记录验证表、API 发现与边界。
- **真实 Unity 6000.7.1f1 结果**：
  - 摘要/几何读取：`get_mesh` `job-mxzjmm9d-d66b` 读 `ProbeMesh.asset`（`include_geometry: true`）返回 2×1×1 包围盒、中心 `0,0.5,0`、属性 `normal, uv0`、子网格 `[0] triangles · 24 索引 / 8 三角形`、18 顶点与 8 三角形（首三角形 `[0,1,2]`）。
  - 顶点缩放/平移：`set_mesh` `job-mxzjmxom-ddd2` 传 `scale:[2,1,0.5]`、`translate:[0,0.5,0]`，输出包围盒 4×1×0.5、中心 `0,1,0`，仍 18/8 且属性保持 `normal, uv0`；`get_mesh` `job-mxzjq1kv-f31e` 读回首顶点 `-2,0.5,-0.25`、三角形索引未变。
  - 绕序与切线：`ProbeMeshFlip.asset` 初始摘要 `job-mxzjn97h-92b0`（1×2×1，属性 `normal, uv0`）；`set_mesh` `job-mxzjngsz-cbc7` 传 `flip_winding:true, recalculate_normals:true, recalculate_tangents:true` 后属性变为 `normal, tangent, uv0`；`get_mesh` `job-mxzjo462-f019` 读回首三角形 `[0,2,1]`（由 `[0,1,2]` 反转）。
  - 负向拒绝与边界：已有切线时传 `scale:[1,1,2]` 但不传 `recalculate_tangents`，`job-mxzjns9n-0eb3` exit=1（`mesh has tangents; non-uniform scale requires recalculate_tangents: true`），随后读回 `job-mxzjo462-f019` 确认包围盒仍 1×2×1；补 `recalculate_tangents:true` 后 `job-mxzjobw8-342e` exit=0，包围盒 1×2×2、属性保持 `normal, tangent, uv0`。缺失网格 `job-mxzjomr8-2770` exit=1（`mesh not found: Assets/Game/MeshLab/Missing.asset`）。
  - EditMode：首轮 `job-mxzjpdso-0249` `failed` / exit=1（测试误写 `Mesh.submeshCount`，Unity 成员为 `subMeshCount`）；修正后 `job-mxzjppdx-1d35` `passed` / exit=0，**9/9**、`result=Passed`、`platform=EditMode`（RollBall 原有 7 项 + `MeshEditTests` 2 项：断言 18/8 与 4×1×0.5 包围盒/首顶点/法线归一化，及 40/16 与 1×2×2 包围盒/翻转后首三角形/切线长度与归一化）；用它回填 T1 done 与 G0 passed，G1–G5 pending。
- **实现要点**：`HarnessBridge.cs` 增 `LoadMeshAsset` / `FillMeshResponse` / `GetMesh` / `SetMesh` 与 `BridgeMeshSubmeshInfo`；`get_mesh` 输出 `vertex_count / triangle_count / submesh_count / bounds_size / bounds_center / mesh_attributes / mesh_readable / mesh_submeshes / geometry_truncated`，`include_geometry` 上限 128 顶点/128 三角形且不可读时报错；`set_mesh` 要求可读、拒绝 `include_geometry`、至少一项有效修改，整批校验并预生成数组后一次 `SetVertices/SetTriangles/RecalculateNormals/SetNormals/RecalculateTangents/SetTangents/RecalculateBounds`、`SetDirty + SaveAssets + Refresh` 保存；`flip_winding` 仅允许全部子网格为 `Triangles` 且 `baseVertex==0`；`scale` 三分量 >0，先缩放后平移，非均匀缩放对既有法线逆缩放归一化，已有切线且非均匀缩放但未重算切线时拒绝。Node 侧 `EDITOR_ACTIONS` 增至 22、`MIN_BRIDGE_VERSION=0.7.14`，对非网格动作拒绝网格专属字段并格式化摘要/子网格/截断提示/顶点与三角形数据。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增网格动作 payload/负向输入/截断输出格式化、工具 schema、桥关键实现、探针测试与账本守护、10 份桥同步守护）；`npm run check` 通过；版本 `0.7.14`。
- **边界**：只编辑 `Assets/` 下可读 `.asset` Mesh，不改拓扑/子网格划分，不逐顶点/UV/顶点色/法线/切线分量编辑，不支持多子网格非零 `baseVertex` 的绕序反转；`recalculate_normals` 按 Unity 平滑规则整体重算，会丢失原有硬边/自定义法线语义；没有渲染画面、碰撞体联动、骨骼/蒙皮或动画验证；跨调用无事务回滚；该探针为自建样本；V0.7.16 已在 RedRunner 外部副本复验 `get_mesh / set_mesh`（见第 7.15 节；其中“拓扑/子网格编辑”已由 V0.7.15 的 `set_mesh_topology` 补上，见第 7.14 节）。

### 7.14 V0.7.15 网格拓扑编辑与预览截图（自建探针 + 真实 Unity）

- **探针 `examples/probes/mesh-topology-preview`**：由 `templates/rollball-3d` 脚手架生成（`mode free`），在 RollBall 基础 7 项 EditMode 测试之上新增 `Assets/Game/PreviewLab/`：`create_procedural_mesh` 生成的 `TopoMesh.asset`（ramp，`[2,1,1]`，18 顶点/8 三角形，`job-mxzka1fh-a922`）与 `TopoTangent.asset`（ramp，`[1,1,1]`，18/8，`job-mxzkanq1-8826`）；`create_scene` + `add_objects` 搭建的 `PreviewScene.unity`（`HeroCube` / `Ground` / `SmallCube`，`job-mxzkbvav-b8e6` / `job-mxzkc32a-6e9e`）；`create_material` 生成的 `PreviewMat.mat`（Standard，橙色，`job-mxzkdtm6-38c9`）；`MeshTopologyTests` 2 项与 `PreviewTests` 3 项（共 12 项 EditMode）；`Previews/*.png` 随探针提交。无第三方素材，README 记录验证表、真实 Unity 细节与边界。
- **真实 Unity 6000.7.1f1 结果**：
  - 混合拓扑：`set_mesh_topology` `job-mxzkavhw-b6ca` 对 `TopoMesh.asset` 写入 6 子网格（triangles ×2、quads、lines、line_strip、points）共 44 索引，exit=0；`triangle_count` 为 10（triangles 2+6 与 quads 2），属性保持 `normal, uv0`，无切线；各子网格索引数与包围盒符合预期。
  - 全三角形重算切线：`set_mesh_topology` `job-mxzkb7cl-ce01` 对 `TopoTangent.asset` 写 2 个 triangles 子网格（各 12 索引）并 `recalculate_normals:true, recalculate_tangents:true`，exit=0；属性变为 `normal, tangent, uv0`，切线归一化。
  - 负向拒绝：对 `TopoMesh.asset` 传索引 `99`（顶点数 18），`job-mxzkbjb4-b32a` exit=1（`submeshes[0].indices[2] out of range: 99 (vertex count 18)`），网格文件未变；Node 侧拓扑/预览参数负向输入由单测覆盖。
  - 场景预览：`capture_preview` `job-mxzkkaw7-5ab4` 传 `scene_path`，自动选中 `Main Camera`，输出 `Previews/scene.png` 960×540、96833 字节，exit=0；天空/地面/方块可见。
  - 资产预览：网格 `job-mxzkkjge-69dc`（`TopoMesh`，512×512、9721 字节）与 `job-mxzkkrfc-9be4`（`TopoTangent`，512×512、10563 字节）渲染出斜坡；材质 `job-mxzkkzdz-0a63`（512×512、49783 字节）渲染出橙色高光球体；预制体 `job-mxzkhdm5-f433`（512×512、14655 字节，仅调试输出）渲染出立方体。网络/材质/预制体均为真实离屏渲染 PNG，不是占位图。
  - EditMode：`job-mxzklkwd-8392` `passed` / exit=0，**12/12**、`result=Passed`、`platform=EditMode`（RollBall 原有 7 项 + `MeshTopologyTests` 2 项断言两份网格子网格数量/拓扑/索引/包围盒/切线 + `PreviewTests` 3 项读取 `Previews/*.png` 断言 PNG 文件头、尺寸与字节数下限）；用它回填 T1 done 与 G0 passed，G1–G5 pending。
- **实现要点**：`HarnessBridge.cs` 的 `BridgeVersion="0.7.15"`；`SetMeshTopology` 校验可读 `.asset`、子网格非空/≤16、索引合计≤131072、各拓扑取模/下限、索引不越界，`recalculate_tangents` 要求全部 triangles 且有 UV0/法线（或同时重算法线），随后 `subMeshCount=N` + 逐子网格 `SetIndices(indices, topology, i, false, 0)` + 可选 `RecalculateNormals/RecalculateTangents/RecalculateBounds`，`SetDirty + SaveAssets + Refresh`；`CapturePreview` 支持 `scene_path` / `asset_path` 二选一，场景可用 `object_path` 指定相机或 `Camera.main`/任意相机/临时相机+方向光，资产支持 prefab/model、Mesh、Material（球体）、Texture2D（Quad），在当前活动场景创建临时对象并在 `finally` 中 `DestroyImmediate`，ARGB32 RenderTexture → RGB24 Texture2D `EncodeToPNG`；`lib/engines.mjs` 的 `buildEditorBridgeCommand` 在 `graphics` 时省略 `-nographics`（`-batchmode` 在前）。Node 侧 `EDITOR_ACTIONS` 增至 24、`MIN_BRIDGE_VERSION=0.7.15`，`lib/unity.mjs` 增拓扑/预览字段归一化与格式化，`lib/tools.mjs` 同步 schema 与工作流技能。
- **真实 Unity 暴露的细节**：① 多子网格 MeshRenderer 只赋单个 `sharedMaterial` 时，6 子网格 `TopoMesh` 与 2 子网格 `TopoTangent` 的资产预览都输出 4410 字节纯背景空白图；把 `sharedMaterials` 按 `mesh.subMeshCount` 填满后分别恢复为 9721/10563 字节并可见网格。② 新建 `MeshRenderer` 的 `renderer.bounds` 在批处理同帧可能为零，预览取景改为按 `MeshFilter.sharedMesh.bounds` / `SkinnedMeshRenderer.sharedMesh.bounds` / `renderer.localBounds` 的 8 个角点经 `localToWorldMatrix` 变换后累积包围盒。③ 预览动作必须带图形设备，省略 `-nographics`。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增拓扑/预览 payload、负向输入、格式化、工具 schema、桥关键实现、探针测试与账本守护、11 份桥同步守护、预览命令省略 `-nographics` 校验）；`npm run check` 通过；版本 `0.7.15`。
- **边界**：`set_mesh_topology` 只重建子网格/拓扑、不增删顶点，不支持 UV/顶点色编辑、16 个以上子网格或 131072 以上索引；`capture_preview` 仅输出静态 PNG，不支持视频/序列帧/自定义材质预览灯光参数，场景预览依赖场景内相机或临时相机自动化取景，资产预览使用固定回退材质/灯光近似展示、不代表游戏内真实光照；临时对象不保存场景；V0.7.16 已在 RedRunner 外部副本复验拓扑与场景/网格/纹理预览（见第 7.15 节）。

### 7.15 V0.7.16 渲染器材质槽读写、预览边界补齐与 RedRunner 外部复验

- **自建探针 `examples/probes/mesh-topology-preview` 补齐**：
  - 材质槽：`create_material` 新增 `PreviewMatB.mat`（Standard 蓝色，`job-mxzrobj2-9c95`）；`create_scene` 生成 `SlotScene.unity`（`job-mxzrp5og-e8da`）；`add_object` 创建两子网格 `SlotCube`（`TopoTangent.asset`，`job-mxzrpdub-ba7b`）；`assign_material` 传 `material_paths:[PreviewMat.mat, PreviewMatB.mat]`（`job-mxzrple0-de4d`，exit=0，返回 2 槽）后，`get_renderer_materials` 读回两槽与 `mesh_submesh_count=2`（`job-mxzrq0p6-0908`）；只传 1 个路径给 2 子网格对象被桥拒绝（`job-mxzrq8p9-4518`，exit=1，`material_paths count (1) must equal mesh submesh count (2)`），再读槽确认未变（`job-mxzrqgah-f934`）。`set_object` 旋转 `SlotCube` 到 `[0,215,0]`（`job-mxzrsqbt-d353`）后 `capture_preview` 输出 `Previews/material-slots.png` 960×540、111306 字节（`job-mxzrsyhu-801d`），同一物体两个子网格分别呈橙/蓝材质。
  - 纹理预览：自生成 64×64 棋盘 `PreviewTexture.png`（252 bytes，无第三方素材），`capture_preview` 传 `asset_path` 输出 `Previews/texture.png` 512×512、10769 字节（`job-mxzrr0xm-80d8`），可见完整棋盘 Quad。
  - 无相机场景预览：`create_scene` 生成空场景 `PreviewNoCamera.unity`（`job-mxzrtfw6-7273`），`add_object` 放入 `LoneCube`（`job-mxzrto1k-8ea4`），不传 `object_path` 调 `capture_preview`，自动创建临时相机与方向光输出 `Previews/scene-nocamera.png` 960×540、17465 字节（`job-mxzrtvsl-a396`），场景未保存临时对象。
  - EditMode：`PreviewTests` 增至 6 项（新增双材质槽持久化路径断言、无相机场景不保存 Camera 断言、纹理与材质槽 PNG 尺寸断言），`job-mxzruo2p-6610` `passed` / exit=0，**15/15**、`result=Passed`、`platform=EditMode`（RollBall 7 + `MeshTopologyTests` 2 + `PreviewTests` 6）；回填 T1 done / G0 passed，G1–G5 pending。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 将 `UnityProject/Assets/GameHarness/Editor/HarnessBridge.cs` 更新为 0.7.16，`project_info` `job-mxzrvqyo-dd6a` exit=0（Unity 6000.7.1f1 编译通过）；未改 RedRunner 业务源码与上游场景。
  - 新建验证资产：`Assets/Validation/V0716Scene.unity`（`job-mxzrwllo-e6a7`）、`M_V0716A.mat` / `M_V0716B.mat`（`job-mxzrwujn-2665` / `job-mxzrx3aq-3e92`）、`V0716Mesh.asset`（ramp 2×1×1，`job-mxzrxc98-28d1`）。
  - 材质读写：`get_material` `job-mxzrxp9s-2455` 返回 Standard 27 项；`set_material` `job-mxzrxyoc-d9de` 写入 `_Color=[0.92,0.46,0.12,1]`、`_Metallic=0.15` 并读回保持。
  - 网格编辑：`get_mesh` `job-mxzry7o1-1fa6`（`include_geometry:true`，18 顶点/8 三角形/2×1×1）；`set_mesh` `job-mxzryrwh-baa6` 缩放 `[1.25,1,1]` 后包围盒 2.5×1×1；`set_mesh_topology` `job-mxzrz0yz-bd04` 重建 2 个 triangles 子网格（6+3 索引）并重算法线。
  - 材质槽与预览：`add_object` 创建 `V0716Ramp`（`job-mxzrzfc0-13b8`）；`assign_material material_paths`（`job-mxzrzoaw-db65`）与 `get_renderer_materials`（`job-mxzrzx9o-1314`）均返回两槽且 `mesh_submesh_count=2`；`capture_preview` 场景 `job-mxzs0a0k-be63`（960×540、10617 字节）、网格资产 `job-mxzs0jmb-821c`（512×512、7845 字节）、外部贴图 `Assets/Saw.png` `job-mxzs0sls-2449`（512×512、25534 字节）；预览保存在 `redrunner-workspace/docs/validation/v0716-*.png`。T6 以其中 8 个动作 job（`job-mxzrxp9s-2455` / `job-mxzrxyoc-d9de` / `job-mxzry7o1-1fa6` / `job-mxzryrwh-baa6` / `job-mxzrz0yz-bd04` / `job-mxzs0a0k-be63` / `job-mxzrzx9o-1314` / `job-mxzrzoaw-db65`）回填 done，`game_task_update` 回查签名、时效与 exit=0 通过。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.16"`；`BridgeRequest` 增 `material_paths`、`BridgeResponse` 增 `material_paths / material_count / mesh_submesh_count`；`GetRendererMaterials` 读取 `renderer.sharedMaterials`（null 槽输出空串）与 `MeshFilter`/`SkinnedMeshRenderer` 子网格数；`AssignMaterial` 互斥校验 `material_path` 与 `material_paths`，多槽必须对应含网格 Renderer 且数量等于 `mesh.subMeshCount`，整批加载校验后写入 `renderer.sharedMaterials`，单槽保持 `renderer.sharedMaterial` 旧语义；Node 侧 `EDITOR_ACTIONS` 增至 25、`MIN_BRIDGE_VERSION=0.7.16`，校验路径为 `Assets/` 下无 `..` 的 `.mat`、`material_paths` 非空最多 16 项、两参数互斥，并格式化槽位列表（空槽显示 `（空）`）。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增 `get_renderer_materials` / `assign_material` payload 正负向、格式化、工具 schema、桥关键实现断言；探针新增三张 PNG 与 15/15 账本守护；11 份桥同步守护）；`npm run check` 通过；版本 `0.7.16`。
- **边界**：`assign_material` 多槽只支持整组替换（不支持按 `submesh_index` 单槽改），不能赋空槽（路径必须是已有 `.mat`），`material_paths` 上限 16；单槽旧语义写入 `sharedMaterial`，对多子网格对象只改首槽；渲染器材质槽读取基于共享材质 `sharedMaterials`，不涉及 MaterialPropertyBlock 或运行时实例材质；无相机场景预览依赖自动临时相机近似取景，预览仍为离屏静态 PNG、非游戏内相机画面；RedRunner 复验新增资产位于验证副本 `Assets/Validation/V0716*` 与 `M_V0716*.mat`，不改上游场景与业务源码，T6 属于验证副本夹具证据、不代表 RedRunner 原工程自带测试。

### 7.16 V0.7.17 网格属性与顶点编辑（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/mesh-edit` 扩展**：
  - 新资产：`create_procedural_mesh` 生成 `AttrMesh.asset`（ramp 1×1×1，18 顶点/8 三角形，`job-mxzw2sp9-9141`）与 `VertMesh.asset`（ramp 2×1×1，18 顶点/8 三角形，`job-mxzw5vq5-b3da`，重建后 job）。
  - 属性写入与清除：`set_mesh_attributes` 对 `AttrMesh` 写入 UV（18 顶点，u=i/17 保留 4 位、v=i%2）、RGBA 顶点色 `[0.2,0.4,0.6,0.8]` 与切线 `[1,0,0,1]`（`job-mxzw3lp6-4e94`，exit=0，属性变为 `normal, tangent, uv0, color`）；再写入法线 `[0,1,0]` 并 `clear_attributes:["tangent"]`（`job-mxzw3xda-5735`，exit=0，属性变为 `normal, uv0, color`）；`get_mesh include_geometry` 回读 `job-mxzw45jk-60a9` 确认法线全为 `0,1,0`、UV 首项 `0,0` / 第二项 `0.0588,1`、顶点色 `[0.2,0.4,0.6,0.8]` 且无切线采样。负向：`uvs:[0,0]` 长度不匹配被桥拒绝 `job-mxzw4p9q-3a1e` exit=1（`uvs length must equal 2×vertex count (36), got 2`），网格未变。
  - 顶点增删与索引重排：`set_mesh_vertices` 将 `VertMesh` 18→19 顶点（新增顶点 `[0,2,0]`、新增三角形 `[16,17,18]`），`job-mxzw69vg-4143` exit=0，返回 `dropped_attributes: normal, uv0`，属性变为无，包围盒 2×2×1；同数（19）只改最后一个顶点到 `[0,2.5,0]` 且省略 `submeshes`，`job-mxzw6mvw-62f9` exit=0，保留 9 三角形与无属性，包围盒 2×2.5×1；同数传 `submeshes` 重排首三角形 `[0,1,2]`→`[0,2,1]` 并删除末尾三角形（9→8），`job-mxzw6uvd-3d5c` exit=0；负向：19→20 不传 `submeshes` 被桥拒绝 `job-mxzw7853-7fd8` exit=1，Node 侧越界索引 `[0,1,3]`（3 顶点）报 `INVALID_INPUT`，长度非 3 倍数报 `INVALID_INPUT`。真实 Unity 暴露 `mesh.Clear()` 默认保留顶点布局导致旧属性变成全零，已改为 `mesh.Clear(false)` 后重测 `job-mxzw69vg-4143` 属性确实清空。
  - EditMode：`MeshEditTests` 新增 `AttributeEditedMeshHasNormalsUvsAndColorsWithoutTangents` 与 `VertexEditedMeshAddsVertexDropsAttributesAndRebuildsIndices`，`job-mxzw94w9-961c` **11/11 通过**（RollBall 7 + `MeshEditTests` 4），`result=Passed`、`platform=EditMode`；T2 done / G0 passed，G1–G5 pending。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥更新为 0.7.17，`project_info` `job-mxzw9q9u-10ec` exit=0；新增验证资产 `Assets/Validation/V0717AttrMesh.asset`（`job-mxzwa9ed-9a94`）与 `V0717VertMesh.asset`（`job-mxzwaiqi-532d`），未改业务源码/上游场景。
  - 属性：`set_mesh_attributes` 写入 UV、RGB 顶点色（每顶点 3 数字，自动补 alpha=1）与切线 `job-mxzwavpp-62ff` exit=0；随后写入法线并清除切线 `job-mxzwb92m-4ceb` exit=0；`get_mesh include_geometry` 回读 `job-mxzwbiii-3c22` 确认 UV、顶点色 `0.9,0.25,0.1,1`、法线 `0,1,0` 且切线已清除。
  - 顶点：`set_mesh_vertices` 18→19 顶点并加三角形 `job-mxzwbve6-8351` exit=0（`dropped_attributes: normal, uv0`）；同数改末顶点 `job-mxzwc9j7-e738` exit=0；同数重排首三角形并删末尾三角形 `job-mxzwcihn-9dd5` exit=0（9→8 三角形）。T7 引用 `job-mxzwavpp-62ff` / `job-mxzwb92m-4ceb` / `job-mxzwbiii-3c22` / `job-mxzwbve6-8351` / `job-mxzwc9j7-e738` / `job-mxzwcihn-9dd5` 回填 done，证据回查全部 passed exit=0。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.17"`；`BridgeRequest` 增 `normals / tangents / uvs / colors / clear_attributes / vertices`，`BridgeResponse` 增 `mesh_normals / mesh_tangents / mesh_uvs / mesh_colors / dropped_attributes`；`SetMeshAttributes` 整批校验长度、有限值、法线/切线单位长度与 w=±1、颜色 0–1 后归一化写入或清空列表清除，失败不落盘；`SetMeshVertices` 校验平铺 xyz 与 `submeshes`（最多 16 项/131072 索引），顶点数变化时 `mesh.Clear(false)` 丢弃旧布局并记录旧属性，数量不变时保留属性与子网格；Node 侧 `EDITOR_ACTIONS` 增至 27、`MIN_BRIDGE_VERSION=0.7.17`，平铺数组、`clear_attributes` 枚举/去重/互斥与 `set_mesh_vertices` 新顶点数索引越界均在启动 Unity 前校验。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增属性与顶点动作 payload 正负向、格式化、工具 schema、桥关键实现与探针 T2 账本断言；11 份桥同步守护）；`npm run check` 通过；版本 `0.7.17`。
- **边界**：`set_mesh_attributes` 只操作 UV0、4 分量颜色、3 分量法线与 4 分量切线，不处理 UV1+、骨骼权重、BlendShape 或多套顶点流；法线/切线方向会归一化，不保留非单位输入；`set_mesh_vertices` 顶点数上限 65536、索引合计 131072，顶点数变化时旧属性全部丢弃（不保留旧 UV/颜色，需重新写入），不支持跨调用事务回滚；顶点数不变且省略 `submeshes` 时保留原索引；RedRunner 复验资产位于验证副本 `Assets/Validation/V0717*`，T7 属于验证副本夹具证据，不代表原工程自带测试。

### 7.17 V0.7.18 参数化预览（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/mesh-topology-preview` 扩展**：
  - 透明参数化资产预览：`capture_preview` 对 `TopoMesh.asset` 传 `camera_position [1.5,1.2,-2.5]`、`camera_target [0,0.5,0]`、`camera_fov 40`、`camera_up [0,1,0]`、`light_direction [0.2,-1,0.3]`、`light_color [1,0.8,0.6]`、`light_intensity 2.2`、`ambient_color [0.2,0.25,0.3]`、`background_color [0.1,0.2,0.3]`、`transparent_background: true`，`job-mxzxd75u-9dcd` exit=0；输出 `Previews/mesh-params.png` 256×256、4572 字节、PNG colorType 6（RGBA），像素角落 alpha=0、中心 alpha=255、采样最小/最大 alpha 为 0/255。
  - 正交透明资产预览：`capture_preview` 对 `TopoTangent.asset` 传 `camera_orthographic: true`、`camera_orthographic_size: 1.2`、自定义相机/光照与 `transparent_background: true`，`job-mxzxdoh0-944f` exit=0；输出 `Previews/mesh-ortho.png` 256×256、4857 字节、RGBA（colorType 6），像素角落 alpha=0、采样最大 alpha=255。
  - 场景相机与光照覆盖：`capture_preview` 对 `SlotScene.unity` 传 `camera_position / camera_target / camera_fov / camera_up`、主光/环境光/背景覆盖且不透明，`job-mxzxdwul-aad7` exit=0；输出 `Previews/scene-params.png` 320×180、3137 字节、RGB（colorType 2），深色背景上的双色方块可见，采样像素与背景存在明显差异。
  - EditMode：`PreviewTests` 新增 `ParameterizedAssetPreviewsUseTransparentBackground`（校验 `mesh-params.png` / `mesh-ortho.png` 为 256×256 RGBA，解码后角落 alpha≈0 且存在 alpha>0.5 几何像素）与 `ParameterizedScenePreviewContainsRenderedGeometry`（校验 `scene-params.png` 为 320×180 RGB 且采样像素非纯背景），共 8 项；`job-mxzxfgjr-d43c` `passed` / exit=0，**17/17 通过**（RollBall 7 + `MeshTopologyTests` 2 + `PreviewTests` 8）、`result=Passed`、`platform=EditMode`。T2 done、G0 追加该证据并保持 passed，G1–G5 pending；T1 保留旧的 15/15 证据。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥更新为 0.7.18；先创建 T8 再生成预览，仅更新桥、生成验证 PNG 与账本，未改业务源码/上游场景。
  - 透明参数化资产预览：`Assets/Validation/V0716Mesh.asset` → `docs/validation/v0718-mesh.png`，`job-mxzxhtr1-e94d` exit=0，256×256、3436 字节（RGBA），像素角落 alpha=0、采样最小/最大 alpha 为 0/255。
  - 正交透明资产预览：`Assets/Validation/V0717AttrMesh.asset` → `docs/validation/v0718-ortho.png`，`job-mxzxi2yh-6c74` exit=0，256×256、3618 字节（RGBA），角落 alpha=0、采样最大 alpha=255。
  - 场景相机/光照/环境光/背景覆盖：`Assets/Validation/V0716Scene.unity` → `docs/validation/v0718-scene.png`，`job-mxzxic62-dba8` exit=0，320×180、2261 字节，采样与背景色差 `maxDiff=466`。
  - T8 引用上述 3 个 job 回填 done，证据回查全部 passed exit=0；仅证明验证副本中的工具链路，不代表 RedRunner 原工程自带测试。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.18"`；`BridgeRequest` 增 `camera_position / camera_target / camera_up / camera_fov / camera_orthographic / camera_orthographic_size / light_direction / light_color / light_intensity / ambient_color / transparent_background`，`BridgeResponse` 增 `preview_transparent`；`PreviewSettings` 统一解析，显式位置/目标会重算 near/far 裁剪面，`camera_up` 非零且不平行视线，`camera_fov` 1–179 且仅透视可用（默认 35），正交模式按包围盒投影角点自动计算半高或用 `camera_orthographic_size`；场景已有相机被覆盖时渲染后完整恢复位姿/旋转/FOV/正交/near/far；场景预览传任一 `light_*` 时临时禁用场景内已启用灯光并加预览主光（默认方向 `(0.5,-1,0.4)`，场景默认强度 1.4 / 资产默认 1.5，资产仍保留 0.6 固定补光），`ambient_color` 临时设 Flat 环境光，渲染后恢复原灯光与 `RenderSettings`；透明模式背景 alpha=0 并以 RGBA32 输出 PNG（否则 RGB24）。
- **单测**：全部通过（以实际 `npm test` 输出为准）（扩展参数化预览 payload 正负向、格式化、工具 schema、桥关键实现与探针 PNG/T2 账本断言；11 份桥同步守护）；`npm run check` 通过；版本 `0.7.18`。
- **边界**：`capture_preview` 仍是单帧离屏 PNG，不支持序列帧/视频、天空盒或环境反射控制；场景已有相机只在 `camera_orthographic: true` 时切换为正交，显式 `camera_orthographic: false` 不会强制把已有正交相机改为透视；场景灯光 override 仅在传任一 `light_*` 时生效，且临时隐藏所有已启用场景灯光（未传时保留原场景灯光）；`ambient_color` 使用 Flat 环境光，不还原其他环境反射/天空盒参数；不保存被打开或临时修改的场景；RedRunner 复验新增 PNG 位于验证副本 `docs/validation/v0718-*.png`，T8 属于验证副本夹具证据，不代表 RedRunner 原工程自带测试。

### 7.18 V0.7.19 非可读模型网格复制与引用刷新（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/mesh-edit` 扩展**：
  - 非可读模型与复制：新增自建 `ProbeModel.obj`（5 顶点/6 三角形金字塔，Unity 导入默认 `isReadable: 0`）；`copy_mesh_to_asset` 从 `Assets/Game/MeshLab/ProbeModel.obj` 复制到 `Assets/Game/MeshLab/ModelCopy.asset`，`job-my01ddpl-3587` exit=0，输出 16 顶点/6 三角形、包围盒 1×1×1、属性 `normal, tangent`、`source_was_readable=false`、`importer_restored=true`；复核 `ProbeModel.obj.meta` 仍为 `isReadable: 0`。再次复制到同路径未传 `overwrite` 被拒 `job-my01dw09-907a` exit=1（`destination already exists`）。
  - 复制后可编辑：`set_mesh` 对 `ModelCopy.asset` 传均匀 `scale: [2,2,2]`（`job-my01ejy6-ed5a` exit=0，包围盒 2×2×2、中心 `0,1,0`）；OBJ 导入自带切线且无 UV0，非均匀缩放会被桥的切线约束拒绝，改用均匀缩放验证。
  - 碰撞体场景与引用刷新：`create_scene` 创建 `ColliderScene.unity`（`job-my01erwz-f32d`），`add_object` 用 `mesh_path: ModelCopy.asset` + `add_collider: true` 创建 `ColliderBody`（`job-my01ezgo-9679`）；再 `set_mesh translate: [0,0.5,0]`（`job-my01fbmj-5566`，中心变为 `0,1.5,0`），随后 `sync_mesh_references` 传 `object_path: ColliderBody`、`mesh_path: ModelCopy.asset`（`job-my01fjsk-c555` exit=0）：刷新 1 个对象 / 1 MeshFilter / 1 MeshCollider / 0 SkinnedMeshRenderer，已保存场景，`unresolved_count=0`。
  - EditMode：`MeshEditTests` 新增 `CopiedModelMeshIsReadableAndSourceImporterRestored`（源导入器与源网格均为非可读、复制资产可读、独立实例、16 顶点/6 三角形/法线切线存在、包围盒 2×2×2 且中心 `0,1.5,0`）与 `SyncedColliderSceneUsesEditedMesh`（重新打开场景，断言 MeshFilter/MeshCollider 都引用 `ModelCopy.asset`，碰撞体包围盒 2×2×2、中心 `0,1.5,0`）；共 6 项，真实 EditMode `job-my01gr1w-3da9` **13/13 通过**（RollBall 7 + 网格编辑 6），`result=Passed`、`platform=EditMode`；T3 done、G0 追加该证据并保持 passed（3 条证据），G1–G5 pending。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥更新为 0.7.19；先创建 T9 再执行动作，仅新增 `Assets/Validation/V0719Model.obj` / `V0719ModelCopy.asset` / `V0719Scene.unity` 与 `docs/validation/v0719-mesh.png`，未改业务源码/上游场景。
  - 非可读模型复制：`copy_mesh_to_asset` 从 `V0719Model.obj` 到 `V0719ModelCopy.asset`，`job-my01hwdk-e5e4` exit=0（16 顶点/6 三角形，`source_was_readable=false`、`importer_restored=true`）。
  - 复制网格编辑：`set_mesh` 缩放 2×2×2（`job-my01i5sa-2069` exit=0）与平移 `[0,0.5,0]`（`job-my01iwjb-ac23` exit=0，中心 `0,1.5,0`）。
  - 引用刷新：`create_scene` 建 `V0719Scene.unity`（`job-my01ierq-d971`）、`add_object V0719ColliderBody` 带 `MeshCollider`（`job-my01inqn-9c1c`），`sync_mesh_references` 限定该对象与 `V0719ModelCopy.asset`（`job-my01j5ba-a849` exit=0，1 个对象 / 1 MeshFilter / 1 MeshCollider / 0 SkinnedMeshRenderer，已保存场景）。
  - 透明预览：`capture_preview` 对 `V0719ModelCopy.asset` 输出 `docs/validation/v0719-mesh.png`（`job-my01je40-2b23` exit=0，256×256、7944 字节、PNG colorType 6 RGBA）。
  - T9 引用上述 4 个 job 回填 done，证据回查全部 passed exit=0；仅证明验证副本中的工具链路，不代表 RedRunner 原工程自带测试。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.19"`；`BridgeRequest` 增 `source_path / mesh_name / mesh_index / overwrite`，`BridgeResponse` 增 `source_path / mesh_name / mesh_count / source_was_readable / importer_restored / refreshed_paths / mesh_filter_count / mesh_collider_count / skinned_mesh_renderer_count / unresolved_count / saved`；不可读网格统一 `MESH_NOT_READABLE` 错误并提示先 `copy_mesh_to_asset`；`CopyMeshToAsset` 用 `LoadAllAssetsAtPath(...).OfType<Mesh>()` 按名称/序号选网格，临时置 `ModelImporter.isReadable=true` 并 `SaveAndReimport` 后在 `finally` 恢复，`Object.Instantiate` 复制为独立可读 `.asset`，目标已存在默认拒绝、`overwrite: true` 才 `CopySerialized` 替换；`SyncMeshReferences` 遍历当前场景对象（可按 `object_path` 子树与 `mesh_path` 过滤），重载网格并刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用，MeshCollider 先置空再赋值以触发重新烘焙，输出刷新对象/分类计数/无资产路径跳过数/保存结果，非 `save` 时只改内存不保存。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增两动作 payload 正负向、格式化、工具 schema、桥关键实现与探针 T3/13 项守护；11 份桥同步守护）；`npm run check` 通过；版本 `0.7.19`。
- **边界**：`copy_mesh_to_asset` 只复制单个 Mesh，不处理骨骼/BlendShape/动画片段；不改源模型内容，但复制期间会触发模型重导入，若 Unity 导入其他资源可能连带刷新；不可读 `.asset` 源（无 ModelImporter）无法复制，明确报错；`sync_mesh_references` 只刷新当前打开场景内的对象引用，不遍历未打开场景或预制体资产内部，且未跟踪的无资产路径引用会跳过并计入 `unresolved_count`；不提供跨调用事务回滚或 Undo；RedRunner 复验新增文件位于验证副本 `Assets/Validation/V0719*` 与 `docs/validation/v0719-mesh.png`，T9 属于验证副本夹具证据，不代表 RedRunner 原工程自带测试。

### 7.19 V0.7.20 预制体资产读写与批处理编辑（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/prefab-edit`（CLI `init` + `scaffold rollball`，自建无第三方素材）**：
  - 夹具：在 `Assets/PrefabLab/` 用真实动作生成 `Accent.mat`（`job-my05jx1m-4b0a` exit=0）、`Dark.mat`（`job-my05kkt8-7e42` exit=0）、`Lab.unity`（`job-my05ktth-9135` exit=0），`add_objects` 创建 `Gate` / `Gate/Body`（cube，材质 `Accent.mat`） / `Gate/Trim`（sphere，材质 `Dark.mat`）（`job-my05l21i-1f36` exit=0），`create_prefab` 生成 `Gate.prefab`（`job-my05lf4p-7e1d` exit=0），`delete_object` 从场景移除 `Gate`（`job-my05lna4-2313` exit=0）。
  - 只读读取：`get_prefab` 初始 `job-my05luu0-d2f3` exit=0，返回 3 个对象、2 个材质槽对象、包围盒中心 `(0,1.275,0)`、尺寸 `1.2×2.55×0.5`；未修改预制体，编辑前 `Gate.prefab` SHA256 为 `56A5EF3E4DA4307E89B743876949B2DDE21DD521EECE7F223B22BDFF1B43C79C`。
  - 批处理编辑：`edit_prefab` 一次提交 13 步（`job-my05mb5q-9ed1` exit=0）：add `Mount`（empty，y=2.8）→ add `Banner`（cube，材质 `Dark`）→ add `Temp` → delete `Temp` → rename `Trim`→`Finial` → `set_transform` `Body`（pos `0,1.2,0`，scale `1.5,2,0.5`）→ `set_parent` `Banner` 到 `Mount` → `set_transform` `Banner`（pos `0,0.3,0`）→ `add_component` `Finial` `Rigidbody`（`m_Mass=2.5`、`m_UseGravity=false`）→ `set_component` `m_Mass=3.25` → `remove_component` `SphereCollider` → `assign_material` `Banner` 整组 `material_paths:[Accent.mat]` → `assign_material` `Finial` `material_path:Dark.mat`。结果 5 个对象 / 3 个材质槽对象，包围盒中心 `(0,1.7,0)`、尺寸 `1.5×3×0.5`，`modified_paths` 按步骤列出 13 项；编辑后 `Gate.prefab` SHA256 为 `0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F`。
  - 失败不落盘：负向批处理先 rename `Body`→`BodyMutated`、delete `Mount/Banner`，第 3 步 `set_transform Gate/Missing` 失败，`job-my05mou3-0b36` exit=1，错误 `steps[2] object not found: Gate/Missing (use the full prefab path including the root object name, as returned by get_prefab)`；随后 `delete_object Gate` 删根被拒，`job-my05mws3-f2ac` exit=1，错误 `steps[0] cannot delete the prefab root object`；两次失败前后 `Gate.prefab` SHA256 均保持 `0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F`，之后 `get_prefab` `job-my05n4bl-d88d` exit=0 仍读回 5 个对象与未改名结构。
  - EditMode：新增 `Assets/PrefabLab/Tests/Editor/PrefabEditTests.cs` 2 项——`GatePrefabStructureMatchesBatchEdits`（5 Transform、Trim/Temp/Banner/BodyMutated/Missing 均不存在、Body/Finial/Mount/Banner 的局部变换/组件/材质槽与 Rigidbody 最终 mass 3.25、useGravity=false、SphereCollider 已移除）与 `EditedPrefabInstantiatesWithExpectedComponents`（空场景实例化后再次核对层级/组件/材质，Banner 世界位置 `(0,3.1,0)`）；真实 EditMode `job-my05nvz2-c127` **9/9 通过**（RollBall 7 + PrefabEditTests 2），`result=Passed`、`platform=EditMode`；T1 done / G0 passed。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥更新为 0.7.20；先创建 T10 再执行动作，仅新增 `Assets/Validation/V0720Scene.unity`、`V0720Gate.prefab` 与 `docs/validation/v0720-prefab.png`，未改业务源码/上游场景。
  - 夹具：`create_scene` 建 `V0720Scene.unity`（`job-my05oqy7-ac90`）、`add_objects` 创建 `V0720Gate`/`V0720Body`/`V0720Cap`（`job-my05p36d-f647`）、`create_prefab` 生成 `V0720Gate.prefab`（`job-my05pc17-3c6c`）、`delete_object` 移出场景（`job-my05pku5-2bad`）；`get_prefab` 初始 `job-my05ptly-3316` exit=0（3 对象/2 材质槽对象/包围盒 `1.2×2.55×0.5`），初始 SHA256 `5AFFB938AF1710D351DB8D67D2A68E94CCDDF9304EAFF24961FF260EC260A4F5`。
  - 13 步 `edit_prefab` `job-my05qdl7-1342` exit=0：结果 5 对象（`V0720Gate`、`Body`、`Finial`、`Arm`、`Arm/Plate`）、3 个材质槽对象、包围盒中心 `(0,1.7,0)`、尺寸 `1.5×3×0.5`，编辑后 SHA256 `3890FEB7C4D4B11AD9B41FD36ED82406FC0F212DE32289280174C4994C7DD320`。
  - 失败不落盘：负向批处理 `job-my05qrnq-20cc` exit=1（`steps[2] object not found: V0720Gate/V0720Missing ...`），删根 `job-my05r11p-d710` exit=1（`steps[0] cannot delete the prefab root object`）；两次失败后 SHA256 仍为 `3890FEB7C4D4B11AD9B41FD36ED82406FC0F212DE32289280174C4994C7DD320`；随后 `get_prefab` `job-my05r9tv-4530` exit=0 读回 5 对象/3 材质槽对象且结构未污染。
  - 透明预览：`capture_preview` 对 `V0720Gate.prefab` 使用自定义相机/透明背景输出 `docs/validation/v0720-prefab.png`（`job-my05s9ir-6bbe` exit=0，320×320、10582 字节、RGBA colorType 6）。
  - T10 引用 `job-my05ptly-3316` / `job-my05qdl7-1342` / `job-my05r9tv-4530` / `job-my05s9ir-6bbe` 回填 done，证据回查全部 passed exit=0；仅证明验证副本中的工具链路，不代表 RedRunner 原工程自带测试。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.20"`；`BridgeRequest` 增 `steps`（`BridgePrefabStep[]`），`BridgeResponse` 增 `prefab_path / prefab_hierarchy / prefab_material_slots / prefab_object_count / prefab_bounds_center / prefab_bounds_size / applied_count / modified_paths`，新增 `BridgePrefabObjectInfo` / `BridgePrefabMaterialSlot`；`GetPrefab` 用 `PrefabUtility.LoadPrefabContents` 读取完整路径层级（含 `depth/active/components/local_position/local_euler/local_scale/prefab`）、材质槽与 `TryGetObjectRendererBounds` contents 空间包围盒，`finally` 调用 `UnloadPrefabContents` 不保存；`EditPrefab` 在同一临时 contents 上顺序执行 `ApplyPrefabStep`，`AddPrefabObject` 仅支持 empty/cube/sphere/capsule/cylinder/plane/quad（可带材质与碰撞体），`ResolveComponentOnObject` 复用组件解析，`ApplyComponentProperties` / `ApplyPropertyValue` / `ResolveObjectReferenceValue` 增加可空 `objectRoot` 以解析预制体内对象完整路径引用，材质赋值抽出 `ApplyRendererMaterialAssignment` 供场景与预制体共用；任一步抛错即退出并在 `finally` 卸载临时内容、不调用 `SaveAsPrefabAsset`，全部成功后只调用一次 `SaveAsPrefabAsset(root, prefabPath)` + `AssetDatabase.SaveAssets()`/`Refresh()` 并填回修改后摘要。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增 `get_prefab` / `edit_prefab` payload 正负向、9 种 step 规范化与错误路径、格式化、工具 schema/skill、两份模板桥关键实现、探针 T1/9 项与 `Gate.prefab` SHA256 守护；12 份桥同步守护）；`npm run check` 通过；版本 `0.7.20`，`package.json`、`MIN_BRIDGE_VERSION` 与仓库内 12 份 `HarnessBridge.cs`（SHA256 前缀 `55460F59327F`）一致。
- **边界**：`get_prefab` 只读、不保存；`edit_prefab` 对象路径统一要求含根对象名，禁止删除或重挂根对象、禁止挂到自身/后代；`add_object` 只能建空对象或基础几何体，不能新增嵌套 prefab 实例或自定义 mesh；组件属性仅支持顶层字段与既有 `properties` 形状（不支持数组/嵌套 struct），不执行脚本组件内部逻辑；`edit_prefab` 不处理预制体 override 合并或预制体阶段 UI；`create_prefab_variant` 按路线图可选项未实现、留后续；批处理失败不落盘，但不提供跨调用事务回滚或 Undo；RedRunner 复验新增文件位于验证副本 `Assets/Validation/V0720*` 与 `docs/validation/v0720-prefab.png`，T10 属于验证副本夹具证据，不代表 RedRunner 原工程自带测试。

### 7.20 V0.7.21 动画片段读写与预览采样（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/animation-clip`（CLI `init` + `scaffold rollball`，自建无第三方素材）**：
  - 夹具：用真实动作生成 `Accent.mat`（`job-my06ewud-7186`）、`Dark.mat`（`job-my06f4sr-6d0a`）、`Lab.unity`（`job-my06fcdp-5c07`），`add_objects` 创建 `Actor`（empty）、`Actor/Cube`（cube，y=0.5，scale 0.8，Accent）与 `Actor/Arm`（cube，pos 0.8/0.5/0，scale 1.6/0.2/0.2，Dark）（`job-my06fo8i-e504`）。
  - 动画片段：`set_animation_clip` 创建 `Assets/AnimLab/Lift.anim`（初次 `job-my06fzvd-fde9`），修正为相对采样根对象的路径（根 `""`、子对象 `"Arm"`）后覆盖 `job-my06hf6x-18f3`：3 组曲线 / 10 条标量曲线 / 6 关键帧 / 1 秒 / 30fps / Loop，SHA256 `8D5F1D0DF3ED42EBCFD5ADEB75DFAAD7E966BB499BFFA22325082E616853F511`；`get_animation_clip` `job-my06hn52-e137` 读回 10 条标量曲线与关键帧，只读未保存。
  - 真实 Unity 适配：批量编辑态调用 `AnimationClip.SampleAnimation(target, time)` 未改变姿态（初版两次预览字节完全相同），改为桥内 `SampleTransformAnimation` 按 `AnimationUtility.GetCurveBindings` 直接评估 `m_LocalPosition/m_LocalRotation/m_LocalScale` 标量曲线并写回 Transform（四元数归一化），在渲染后恢复全部后代 Transform 姿态与 activeSelf；场景 t=0 `job-my06v0ch-77d0`（5084 字节、`Previews/scene-t0.png`）与 t=1 `job-my06us09-c0ae`（6201 字节、`Previews/scene-t1.png`）内容不同，且 t=0 保持静止姿态证明 t=1 采样后已恢复；透明资产预览 `actor-t0.png` 5410 字节、`actor-t1.png` 8095 字节（RGBA colorType 6，`job-my06v8hn-ba36`）同样内容不同。
  - 负向：`animation_time=2` 超过片段 1 秒被桥拒绝（`job-my06nsin-e23b` exit=1，`animation_time 2 exceeds clip length 1`）；缺失目标对象 `MissingTarget` 被拒（`job-my06o0vk-a494` exit=1，`animation target object not found`）；缺失场景 `animation_object_path`、非法曲线时间/非递增关键帧等由 Node 侧 `INVALID_INPUT` 拒绝且不产生 `.anim`，未落盘。
  - EditMode：新增 `Assets/AnimLab/Tests/Editor/AnimationClipTests.cs` 2 项——`LiftClipHasExpectedTransformCurves`（10 条标量曲线、位置/缩放/旋转端点值与缩放 smooth 中点 1.2）与 `ActorPrefabMatchesAnimationRig`（Actor/Cube/Arm 局部变换与 Accent/Dark 材质槽）；真实 EditMode `job-my06ufv5-3666` **9/9 通过**（RollBall 7 + AnimationClipTests 2），`result=Passed`、`platform=EditMode`；T1 done / G0 passed。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥更新为 0.7.21；先创建 T11 再执行验收 job；仅新增 `Assets/Validation/V0721Scene.unity`、`V0721Lift.anim`、`V0721Actor.prefab` 与 `docs/validation/v0721-{scene-t0,scene-t1,actor}.png`，未改业务源码/上游场景。
  - 夹具：`create_material` 生成 `M_V0721A.mat`（`job-my06pgsb-bc02`）/`M_V0721B.mat`（`job-my06pt2z-f798`），`create_scene` 建 `V0721Scene.unity`（`job-my06q2hu-3680`），`add_objects` 创建 `Actor`/`Cube`/`Arm`（`job-my06qbhg-d996`），`set_animation_clip` 写 `V0721Lift.anim`（0.8 秒 / 3 组 / 10 标量 / 6 关键帧，`job-my06qpxs-d0e7`），`get_animation_clip` 读回 `job-my06qzpz-0dcd`，`create_prefab` 生成 `V0721Actor.prefab`（`job-my06r8i8-63d7`）。
  - 复验：T11 创建后执行 `get_animation_clip` `job-my06t9ts-7e02`、场景动画采样 `job-my06tirq-1bf1`（t=0.8，`v0721-scene-t1.png` 5757 字节）与透明资产动画预览 `job-my06tsd7-411b`（t=0.8，320×320、6495 字节、RGBA colorType 6）均 exit=0；场景 t=0 预览 `v0721-scene-t0.png` 4391 字节与 t=1 内容不同；T11 done，证据回查全部 passed exit=0；仅证明验证副本中的工具链路，不代表 RedRunner 原工程自带测试。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.21"`；新增 `get_animation_clip` / `set_animation_clip` 两个动作（动作数 33）；`GetAnimationClip` 用 `AnimationUtility.GetCurveBindings` / `GetEditorCurve` 读取并排序标量曲线，`SetAnimationClip` 在内存中整批校验 24 组 / 256 帧每组 / 4096 帧 / 64 条绑定后创建或替换 `.anim`（四元数归一化、`WrapMode.Loop` 或 `ClampForever`、只保存一次）；`capture_preview` 新增 `animation_clip_path / animation_object_path / animation_time` 与 `has_animation_time`，场景目标用 `FindByPath` 解析，资产目标用 `ResolveAssetAnimationTarget` 按相对根/含根名路径解析且只允许 prefab/model（`.prefab/.fbx/.obj/.glb/.gltf/.dae/.3ds/.dxf/.blend`），检查 `animation_time <= clip.length + 0.0001`；`SampleTransformAnimation` 按绑定 path 相对目标对象解析并评估 Transform 曲线，场景用 `AnimationPoseBackup` 恢复目标及后代，资产预览渲染后销毁临时实例；Node 侧 `ANIMATION_PROPERTY_TYPES` / `ANIMATION_INTERPOLATIONS`、动画路径/时间/资产白名单校验与格式化输出同步更新。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增动画两动作 payload 正负向、上限/重复曲线/零四元数/时间递增/插值/字段白名单、预览采样参数与负向依赖、格式化、工具 schema/skill、桥关键实现、13 份桥同步、探针 T1/9 项与 `Lift.anim` SHA256/PNG 差异守护）；`npm run check` 通过；版本 `0.7.21`，`package.json`、`MIN_BRIDGE_VERSION` 与仓库内 13 份 `HarnessBridge.cs`（SHA256 前缀 `C4AD1F98529F`）一致。
- **边界**：只写入/采样 Transform 的 `localPosition/localRotation/localScale` 标量曲线，不评估 Animator Controller 状态机、脚本属性绑定、骨骼/BlendShape/事件轨道；`smooth`（ClampedAuto）两关键帧在真实 Unity 回读切线为 0，采样按曲线求值提供平滑中点，不承诺复杂曲线自动切线重建；场景与资产动画预览只在内存中临时修改姿态，不保存场景/资产，资产预览仅支持 prefab/model；RedRunner 复验新增文件位于验证副本 `Assets/Validation/V0721*` 与 `docs/validation/v0721-*.png`，T11 属于验证副本夹具证据，不代表 RedRunner 原工程自带测试。

### 7.21 V0.7.22 Play Mode 运行态预览（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/runtime-preview`（CLI `init` + `scaffold rollball`，自建无第三方素材）**：
  - 夹具：自写 `Assets/RuntimeLab/Runtime/{Mover.cs,RuntimeErrorProbe.cs,RuntimeLab.Runtime.asmdef}` 与 `Tests/Editor/{GameHarness.RuntimeLab.Tests.EditMode.asmdef,RuntimePreviewTests.cs}`；`Mover` 每帧按 `PositionAtFrame` 从 `BaseX=-2.4f` 以 `0.14f/帧` 右移并绕 Y 旋转 `14°/帧`，`Start` 时生成运行时专用 `RuntimeMarker` 球体；`RuntimeErrorProbe` 在 `Start` 调用 `Debug.LogError("RuntimeErrorProbe expected error", this)`。用真实编辑器动作创建 `Accent.mat`（0.9,0.42,0.16,1）、`Floor.mat`（0.16,0.2,0.27,1）、`RuntimeLab.unity`（默认 Main Camera + Directional Light，`add_objects` 加 Floor 平面与挂 `RuntimeLab.Mover` 的 Mover 立方体，Floor 赋 `Floor.mat`，`RuntimeLab.unity` SHA256 `FF2D5C3A47A7B1EC44C1FF499304EEDE114F8D2060BE38A5AAE13524C53068EC`）与 `ErrorLab.unity`（默认对象 + 挂 `RuntimeLab.RuntimeErrorProbe` 的 ErrorCube）。
  - 真实 Unity 细节：RollBall 模板的 `RollBallBootstrap`（`[RuntimeInitializeOnLoadMethod]`）会在任意场景进入 Play Mode 时自动启动 RollBallGame，因此 `RuntimeLab.unity` 编辑态为 4 个对象、运行态 18 个对象（含 RollBall 运行时对象与 `RuntimeMarker`），`ErrorLab.unity` 运行态 16 个对象；运行态截图同时包含 RollBall 场景与探针的橙色移动方块/白色标记，不影响运行态快照与等待帧差异验证。
  - 复验结果：EditMode `job-my07zl8w-66a9` **9/9 通过**（RollBall 7 + `RuntimePreviewTests` 2）；`capture_runtime_preview` 在 `RuntimeLab.unity` 第 3 帧 `job-my07zykg-a7d3`（480×270、57822 字节、游戏时间 0.025 秒、真实耗时 0.252 秒、对象 18、Console 0、`Previews/runtime-f3.png`）与第 35 帧 `job-my0807ch-64ba`（480×270、56355 字节、游戏时间 0.035 秒、真实耗时 0.265 秒、对象 18、Console 0、`Previews/runtime-f35.png`）均 exit=0，两图内容不同且可见方块位置/朝向变化；`ErrorLab.unity` 第 4 帧 `job-my080fqv-403b`（320×180、26670 字节、对象 16、Console 错误 1 条 `[Error] RuntimeErrorProbe expected error`、`Previews/error-runtime.png`）；负向 `camera_path: "NoSuchCamera"` `job-my080o4a-16c9` exit=1（`camera object not found: NoSuchCamera`），未生成 PNG；`RuntimeLab.unity` 哈希运行前后一致。T1 done / G0 passed。
  - 探针账本 T1 保留两轮已验证证据（早期桥 `job-my07v3l9-2df1` / `job-my07vh4l-72bf` / `job-my07vpor-75df` / `job-my07vy94-9526` 与最终桥 `job-my07zl8w-66a9` / `job-my07zykg-a7d3` / `job-my0807ch-64ba` / `job-my080fqv-403b`），最终证据对应上列结果。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥更新为 0.7.22；创建 T12 后直接对真实 `Assets/Scenes/Play.unity` 执行运行态预览，未改 RedRunner 业务源码/上游场景。
  - 复验：`job-my0813z4-1e6e` 等待 5 帧（480×270、9877 字节、对象 388、游戏时间 0.000 秒、真实耗时 0.301 秒、Console 0）输出 `docs/validation/v0722-play-f5.png`（SHA256 `6FEAFFB67FF077E2A15A8FCB55194B97C8C907AE16D06C0E1E01092400D1CB99`）；`job-my081h1h-6a22` 等待 60 帧并显式 `camera_path: "Main Camera"`（480×270、9829 字节、对象 284、真实耗时 0.318 秒、Console 0）输出 `docs/validation/v0722-play-f60.png`（SHA256 `49DFD0973874B718C48BA151648D96FC3401F8D0FC9749B1FAAB83006F159F25`）；两图均可见 RedRunner 实际 2D 场景且角色/镜头位置不同。RedRunner 自身 `Time.time` 为 0，故 `runtime_time_seconds` 为 0 属正常；对象数随其无限跑酷运行变化（388→284）。`Play.unity` 前后 SHA256 均为 `98FDB4900EB2845A8A4AA4B931BFA92240718B094CD6F55B3110FB5C888A395E`；T12 done，证据回查全部 passed exit=0；仅证明验证副本中的工具链路，不代表 RedRunner 原工程自带测试。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.22"`；`buildEditorBridgeCommand` 支持 `keepAlive`（省略 `-quit`，注入 `GAME_HARNESS_BRIDGE_KEEP_ALIVE=1` 与 `GAME_HARNESS_BRIDGE_STATE=<statePath>`）；Node 侧新增 `capture_runtime_preview`（动作数 34）及 `RUNTIME_PREVIEW_ACTION`，校验 `scene_path` 必填 `Assets/*.unity`、`wait_frames` 0–600 默认 30、`width/height` 64–2048 默认 960×540、`camera_path` 路径格式、`output_path` workspace 内 `.png` 默认 `.game-harness/previews/runtime-*.png`、`background_color`，并拒绝静态/动画预览专属字段；运行态预览以图形设备 + keepAlive + `<bridge dir>/runtime-state.json` 执行，超时默认 120000ms。桥通过 `[InitializeOnLoad]` 与状态文件跨域重载恢复，`StartRuntimePreview` 打开场景、写状态、订阅 `EditorApplication.update` 与 `Application.logMessageReceived` 后 `EditorApplication.EnterPlaymode()`；记录 `start_frame/start_time/start_realtime`，等够帧数后按显式 `camera_path` → `Camera.main` → 启用的场景相机 → 按 Renderer 包围盒临时自动相机选相机并 `RenderCameraToPng`，统计活动场景根对象后代 Transform 数，读取 Console 错误摘要（最多 20 条、日志文件 ≤256KB，过滤 `UnityEditor.Search.SearchDatabase/SearchInit` 批处理噪声），写响应后清理状态/错误临时文件并 `EditorApplication.Exit(0)`；失败写 `ok=false` 响应并 `Exit(1)`；90 秒看门狗；响应字段 `runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created`。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增第 67 项运行态预览 payload 默认/显式/负向校验、keepAlive 命令参数与环境变量、格式化、工具 schema/skill、桥关键实现、探针文件/场景哈希/PNG 尺寸与差异/T1 证据与 G0 状态守护；并修正历史转义版本正则与通用字段错误文案断言）；`npm run check` 通过；版本 `0.7.22`，`package.json`、`MIN_BRIDGE_VERSION` 与仓库内 14 份 `HarnessBridge.cs`（2 模板 + 12 探针，SHA256 前缀 `A3AD9D65082D`）一致。
- **边界**：批处理模式不模拟键盘/鼠标/UI 点击、不验证联网或音频输出，不录制视频，不替代真人试玩；Play Mode 退出日志仍有 Unity 自身 UDS/MemoryLeaks/线程噪声，工具只按 job 状态、exit code、响应 JSON 与场景快照判断，不把日志噪声计入 Console 错误摘要；无相机临时自动相机、`background_color` 仅在 Node 单测/代码路径覆盖，`wait_frames=0` 仅单测覆盖，未单独在真实 Unity 截图验证（自建探针与 RedRunner 场景均有 Main Camera）；RedRunner 复验输出位于验证副本 `docs/validation/v0722-play-*.png`，T12 属于验证副本夹具证据。

### 7.22 V0.7.23 UI 画布与布局构建（自建探针 + RedRunner 外部复验）

- **自建探针 `examples/probes/ui-canvas`（CLI `init` + `scaffold rollball`，自建无第三方素材）**：
  - 夹具与场景：复用模板默认 `Main Camera` + `Directional Light`，用真实动作创建 `UiLab.unity` 的 UI 层级：`create_scene`（`job-my092l1u-0653`）→ `create_ui_canvas Canvas`（常量模式 scaleFactor=1、sort=3、pixelPerfect=false，创建唯一 EventSystem，`job-my092t7f-ab35`）→ `create_ui_canvas ScaleCanvas`（`scale_with_screen_size`、ref 1280×720、match 0.5、sort=7、pixelPerfect=true，复用 EventSystem，`job-my09315l-ba1d`）→ `add_ui_element` 主 Canvas 7 项（`HudPanel` stretch、`TitleBar` 顶部 64、`SettingsButton` 右上 140×48、`TitleText` 文本 `"RUNNER HUD"`、`ListPanel` vertical 布局组、`RowA`/`RowB` image，`job-my0938x2-2b86`）→ `add_ui_element` ScaleCanvas 3 项（`GridPanel` bottom_right pivot [1,0] anchoredPosition [-20,20] 220×140 + grid 布局组 2 列 cell 80×40、`CellA`/`CellB`，`job-my093gnu-a483`）→ `get_ui_layout`（`job-my093om4-30b6` 历史验证；最终账本复验 `job-my09768i-c816`）。
  - 最终流程校验：`get_ui_layout job-my09768i-c816` exit=0，返回 1 个 EventSystem、2 Canvas、12 RectTransform：640×480 屏幕下 `HudPanel` world `0,0 640×480`、`TitleBar` `0,416 640×64`、`SettingsButton` `488,424 140×48`、`TitleText` `16,428 320×40`、`ListPanel` `24,24 320×220`、`RowA` `40,196 280×36`、`RowB` `40,154 280×36`；ScaleCanvas scaleFactor≈0.57735（本地 1108.513×831.384），`GridPanel` `501.436,11.547 127.017×80.829`、`CellA` `506.055,64.663 46.188×23.094`、`CellB` `554.552,64.663 46.188×23.094`；Overlay 下 screen_rect 与 world_rect 一致。场景 `UiLab.unity` SHA256 `97C7F046181C714EFCA3C3D54FFE936A284F35301AABEDAA1051868479119158`。
  - 真实 Unity 暴露细节：`JsonUtility` 会把缺失 `layout` 反序列化为非 null 空对象，桥归一化为 `null` 后才按无布局组处理；新建 CanvasScaler 后显式补默认 `referenceResolution=(1920,1080)`、`screenMatchMode=MatchWidthOrHeight`、`matchWidthOrHeight=0.5`；GridPanel 锚点 bottom_right 的 `anchored_position` 须为 `[-20,20]` 才落在画布内（`[-20,-20]` 使底边超出画布，曾导致 EditMode 失败并已重建）。
  - EditMode：新增 `Assets/UiLab/Tests/Editor/GameHarness.UiLab.Tests.EditMode.asmdef`（引用 `UnityEngine.UI`、`UnityEngine.TestRunner`、`UnityEditor.TestRunner`、`nunit.framework.dll`，`includePlatforms:["Editor"]`、`UNITY_INCLUDE_TESTS`）与 `UiCanvasTests.cs` 2 项——`UiCanvasHierarchyPersistsAcrossReopen` 重开场景断言 2 Canvas/唯一 EventSystem/10 个元素的组件/锚点/颜色/Text/Button/LayoutGroup 配置；`UiLayoutMatchesExpectedRects` 断言主 Canvas 世界/屏幕矩形、VerticalLayoutGroup 行位置、ScaleCanvas 缩放与 GridLayoutGroup 两个单元格位置。真实 EditMode `job-my097es9-4caa` **9/9 通过**（RollBall 7 + `UiCanvasTests` 2），T1 done / G0 passed。
  - 负向：真实桥整批第二项已存在路径 `job-my09510e-935f`、批内引用靠后 parent `job-my0959cf-44be`、缺失 Canvas `job-my095h2m-1bf2`、重复 Canvas `job-my095p1m-2c40` 均 exit=1 且场景哈希不变；最终账本负向复验 `job-my097mrw-f697` exit=1（`add_ui_element.elements[1] target already exists: Canvas/HudPanel`）；Node 侧常量模式传 ref、元素未知字段、`get_ui_layout save` 均返回 `INVALID_INPUT`。
- **RedRunner 外部验证副本复验（仓库外 `game-harness-validation/redrunner-workspace`，仅改验证副本）**：
  - 桥与 asmdef 更新到 0.7.23（SHA256 `048006...`，`BridgeVersion=0.7.23`），manifest 已有 `com.unity.ugui 2.7.0`；仅新增 `Assets/Validation/V0723UiScene.unity`（场景 SHA256 `20988291704C20D9B1F985EFEE8CEFA395C48767FC41C253B1EF1301405E1A81`），未改 RedRunner 业务源码/上游场景。
  - 夹具：`create_scene`（`job-my099ah7-2862`）→ `create_ui_canvas V0723Canvas`（scale 1920×1080 match 0.5 sort 10，创建 EventSystem，`job-my099o53-365c`）→ `add_ui_element` 7 项（`Hud` stretch、`TopBar` 顶部 72、`ScoreText` 文本 `"012345"` fontSize 34、`PauseButton` 右上 button 160×56、`ItemList` vertical 布局组、`Slot1`/`Slot2` 320×40，`job-my099xdc-71d0`）。
  - T13 创建后复验：`get_ui_layout job-my09b0n6-ab72` exit=0，1 Canvas / 8 RectTransform / 唯一 EventSystem，V0723Canvas scaleFactor≈0.3849、640×480 屏幕下 TopBar `0,452.287 640×27.713`、ItemList `7.698,7.698 138.564×100.074`、Slot1 `12.317,87.757 123.168×15.396`、Slot2 `12.317,70.822 123.168×15.396`（间距 4 单位）；EditMode `job-my09ba19-9036` **2/2 通过**；T13 done；`Play.unity` 与 `Creation.unity` 哈希未变；仅证明验证副本中的工具链路，不代表 RedRunner 原工程自带测试。
- **实现要点**：`HarnessBridge.cs` `BridgeVersion="0.7.23"`；`#if GAME_HARNESS_UGUI` 隔离 UGUI 实现，未安装包时 stub 返回明确错误；`create_ui_canvas` 创建 Screen Space Overlay Canvas + CanvasScaler + GraphicRaycaster + 唯一 EventSystem（已存在则复用），校验缩放模式互斥字段；`add_ui_element` 整批校验目标路径/父级（画布或本批靠前元素）、类型专属字段、锚点/布局组/颜色/文本/按钮配置后一次保存；`get_ui_layout` 强制重建 Canvas 布局并读取 RectTransform 锚点/偏移/rect、世界角点、世界/屏幕矩形与组件摘要，不保存场景；Node 侧新增 UI 常量/校验 helper、格式化输出、工具与技能 schema；脚手架自动写入 `com.unity.ugui: 2.7.0`。
- **单测**：全部通过（以实际 `npm test` 输出为准）（新增第 68 项 UI 三动作 payload 正负向/跨动作字段拒绝、类型与布局组校验、格式化、工具 schema/skill、15 份桥与 asmdef UGUI 条件编译同步、探针文件/场景哈希/T1 最新证据/G0 passed/G1 pending 守护）；`npm run check` 通过；版本 `0.7.23`，`package.json`、`MIN_BRIDGE_VERSION` 与仓库内 15 份 `HarnessBridge.cs`（2 模板 + 13 探针，统一 SHA256 `048006824CC04EA89EC9791D225500A85C69EEE1682DBC2A57EE2E9B7CEBFDB0`）一致。
- **边界**：只支持 UGUI 基础元素（empty/panel/image/text/button）与 horizontal/vertical/grid 布局组，不生成美术贴图/字体资产，不做 TextMeshPro 高级排版、动画/交互事件绑定或运行时点击测试；依赖工程已安装 `com.unity.ugui`；布局组与锚点计算依赖 Unity 实际重建结果，不提供跨调用事务回滚；RedRunner 复验输出仅位于验证副本 `Assets/Validation/V0723UiScene.unity`，T13 属于验证副本夹具证据。

## 8. 从验证得到的整合原则

1. **能力先独立探针验证，再回写核心**：只有真实跑通并留下日志/测试 XML/job 记录的能力才写进工具与模板；未运行的层不写成已通过。
2. **同源样本不冒充跨项目证据**：RollBall 的基础与变体共享规则/模板，合并后的测试数不是独立项目数；跨项目结论必须写明参考对象来源、许可证、版本/commit、命令、job id 与失败边界。
3. **模板按项目单选**：`grid` 与 `rollball` 二选一，已有工程不覆盖；单工程混用两套启动逻辑会互相遮挡。
4. **验证分四层**：EditMode 规则测试 + PlayMode 运行时测试（批处理 `-nographics`，不验证画面/输入）→ 真实构建与确定性 smoke → 窗口/输入/试玩记录 → REA 行为规格与自有验收用例。没有运行的层不写成已通过。
5. **证据必须可回查且防误改**：`evidence` 必须带真实 `job_id`，由工具回查 job 的 HMAC 签名、`status`/`exit_code`、日志与 XML 摘要、XML 平台、时间顺序和复用；EditMode/PlayMode 测试 XML 按 job 隔离（`test-results/editmode-<jobId>.xml` / `playmode-<jobId>.xml`），`tests === null`、缺 XML 或平台不符一律判未验证/失败；没有有效测试用例的 `0/0`（即使 `result=Passed`、exit=0）也判未验证/失败。验收点名 `EditMode`/`PlayMode` 时，标 `done` 必须分别有 `unity_editmode_tests` / `unity_playmode_tests` 通过证据；只写“测试”则任一平台通过即可。签名是防误改/防直接手写（密钥在本机 `~/.game-harness/ledger.key`），不是 OS 权限隔离，不能宣称挡住了有本机文件权限且能读密钥的攻击者。
6. **模式切换靠流程约束**：`guided` / `free` 的切换入口只在用户终端 CLI（`game-harness mode guided|free`）；工具不提供代理改模式的入口，但 `project.json` 位于工作区，有文件/shell 权限者仍可手改，`mode_policy` 是校验与流程约定而非权限隔离。`free` 只放宽 WIP/P0 与阶段门硬约束，任务 `done` 仍要求可回查的 job 证据。
7. **后台任务受监管**：每个 job 有独立监管进程记录 `pid`、执行超时、支持取消（终止进程树）并释放启动锁；启动锁只覆盖 harness 自己发起的引擎预设/桥任务，`game_custom_run` 直接调用 Unity 不经过该锁。
8. **工具不锁强 AI，但不伪装能力**：`game_custom_run` 与编辑器脚本保留自由度；当前只支持 Unity，Unreal 探测与预设已移除，不再作任何 Unreal 支持宣称。
9. **示例游戏是夹具，不是主线**：GridRun/RollBall 只用于验证执行闭环、体验与工具能力；能力进步通过独立能力探针衡量。
10. **REA 只做证据索引，不替 AI 下结论**：摘要只给文件、模块依赖、函数源位置、类型/方法/调用边与未知项；行为规则必须由源位置核对并用自有验收用例验证；程序集过滤与数量上限要写明，禁止复制源码/素材或用于绕过付费、会员、广告、DRM、访问控制。
11. **外部项目先隔离再运行**：陌生 Unity 工程用更高版本编辑器打开可能自动升级包并改写 ProjectSettings/资源，必须在仓库外干净副本上执行，记录版本漂移与 diff，不直接把第三方工程提交进本仓库。
12. **外部依赖适配必须如实标注**：远程 git 包依赖可能因网络无法拉取而阻断 Package Manager；在验证副本中用同版本本地包替换依赖、且不改业务/测试源码时，可以作为环境绕过手段，但结论必须标注“依赖本地化”，不得说成原 manifest 原样通过。工具本身不自动 vendoring 第三方包。
13. **辅助脚本可自举，但要显式报冲突**：`unity_build_windows` 在缺少 `BuildGame.cs` 时会自动补装通用构建脚本；若工程已有同名 `GameHarness.EditorTools.BuildGame` 但缺少 `BuildWindows`，必须报 `BUILD_HELPER_CONFLICT`，不能静默覆盖或继续执行。
14. **静态检查遇到二进制资源必须承认“未解析”**：非 `%YAML` 的 Unity 二进制场景/预制体/Build Settings 不能被当成空文本，否则“0 对象/0 场景”会被误读为真实空工程；`inspect` 应显式标记二进制、计入数量并提示用编辑器桥 `get_hierarchy` / `project_info` 读取。
15. **MCP 接入用真实客户端留证**：除 stdio 协议单测外，用临时 `--mcp-config` + `--strict-mcp-config` 让真实 Claude Code 调用只读工具和错误路径；不修改用户全局配置，未测客户端/写动作不宣称已通过。

## 9. 尚未完成 / 明确风险

- **外部 git 包依赖未自动处理**：UnitySystemsShowcase 原样运行在拉取 `https://github.com/hadashiA/VContainer.git` 时 `Connection was reset` 失败（`job-mxy3nzoh-fe3b`）；需网络可访问或像本次验证一样手工准备同版本本地包并改 `manifest.json`。工具不会自动下载/替换第三方包依赖。
- **Unity 版本漂移**：UnityPlayground 声明 `6000.0.66f2`，用 `6000.7.1f1` 打开后自动升级包并改写 9 个受控文件；UnitySystemsShowcase 声明 `6000.3.10f1`，用 `6000.7.1f1` 打开后自动把 test-framework 1.6.0 升到 1.9.0、ugui 2.0.0 升到 2.7.0 等；RedRunner 声明 `6000.2.6f2`，用 `6000.7.1f1` 打开后包 43 → 50、Test Framework 1.6.0 → 1.9.0。外部工程验证必须在干净副本或 VCS 上进行并检查改动。
- **`BuildGame.cs` 自动补装与场景选择的边界**：只在 `Assets/GameHarness/Editor/BuildGame.cs` 缺失且 `Assets` 下没有同名 `GameHarness.EditorTools.BuildGame` 时补装模板脚本；已有同名类但缺 `BuildWindows` 抛 `BUILD_HELPER_CONFLICT`。`BuildGame.cs` 只构建 `EditorBuildSettings` 中 enabled 且磁盘存在的场景；启用的场景缺失或没有任何启用场景时直接抛异常并提示先调用 `set_build_scenes`，不再自动发现 `Assets` 下全部场景，也不再创建占位场景。默认输出 `Builds/Windows/GameHarness.exe`（可用 `GAME_HARNESS_BUILD_DIR` 覆盖输出目录，但 exe 名固定）；未实现自定义 Build Profile、按名称筛选场景或 exe 重命名。RedRunner 原 Build Settings 指向不存在的 `Gooose.unity`，本次在验证副本先用 `set_build_scenes` 改为 `Assets/Scenes/Play.unity` 后才构建；静态 `inspect` 无法解析二进制 Build Settings，必须用编辑器桥 `project_info` 查看。
- **`inspect` 的 Test Framework 判定边界**：优先级为 `manifest.json` 直接依赖 > `packages-lock.json` 的 `com.unity.test-framework`；两处都找不到才警告。工程尚未首次解析生成 lock 文件时仍可能提示未找到；`inspect` 只做元数据检查，不保证测试运行器实际可执行（仍以真实 `unity_editmode_tests` / `unity_playmode_tests` 与 XML 为准）。
- **外部 EditMode 测试证据分两层**：外部工程**自带测试**通过目前仍只有 UnitySystemsShowcase 一例（依赖本地化后 85/85，1 个 EditMode 测试程序集）；另外 RoboDash（1/1）与 RedRunner（2/2）是在仓库外验证副本**新增夹具**通过，只证明工具链路与场景可打开，不代表原工程业务测试覆盖。PlayMode 预设已在自建 `examples/probes/playmode-tests` 验证（2/2），但**外部工程 PlayMode、测试过滤与覆盖率未验证**。
- **Unity 编辑器桥**有 37 个固定动作（`project_info / list_assets / get_hierarchy / create_scene / add_object / add_objects / set_object / delete_object / instantiate_prefab / get_component / add_component / set_component / remove_component / create_material / get_material / set_material / get_mesh / set_mesh / set_mesh_attributes / set_mesh_vertices / set_mesh_topology / copy_mesh_to_asset / sync_mesh_references / get_prefab / edit_prefab / get_animation_clip / set_animation_clip / capture_preview / capture_runtime_preview / create_prefab / get_renderer_materials / assign_material / set_build_scenes / create_procedural_mesh / create_ui_canvas / add_ui_element / get_ui_layout`）；V0.7.11 时的 18 个动作已在 RedRunner 验证副本逐项通过（T4），V0.7.13–V0.7.23 的材质读写、网格几何/拓扑编辑、网格属性与顶点编辑、场景/资产预览、渲染器材质槽、非可读模型网格复制与引用刷新、预制体资产读取与批处理编辑、动画片段读写与预览采样、Play Mode 运行态预览与 UI 画布/布局动作也已在 RedRunner 验证副本复验通过（T6 / T7 / T8 / T9 / T10 / T11 / T12 / T13，见第 7.15–7.22 节）；对应自建探针为 `material-edit`（9/9）、`mesh-edit`（13/13）、`mesh-topology-preview`（17/17）、`prefab-edit`（9/9）、`animation-clip`（9/9）、`runtime-preview`（9/9）与 `ui-canvas`（9/9）。RedRunner 的测试场景/材质/网格/预制体/模型均为验证副本新增，未改其业务源码和上游场景。`add_objects` 支持一次批量创建 1–200 个对象（每项 `primitive` / `mesh_path` / `prefab_path` 之一；按数组顺序解析父对象，整批预校验、失败不保存、成功只保存一次）；`set_object` 可改既有场景对象的名称、局部变换、父级与激活状态；`delete_object` 删除场景对象；`instantiate_prefab` 实例化已有 `.prefab`；组件动作可读取/写入 `float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object` 顶层序列化字段并增删组件（禁止 `Transform`/`RectTransform`）；材质动作可读写 `float / range / int / color / vector / texture` 属性（texture 含 scale/offset）与 `keywords`，但只针对独立 `.mat`、不改 shader、不验证渲染，详见第 7.12 节；运行态预览动作 `capture_runtime_preview` 以图形模式 + keepAlive 进入真实 Play Mode，等待 `wait_frames` 后截图并返回对象数/时间/Console 错误摘要，写响应后直接退出进程结束 Play Mode、不保存场景（批处理不模拟输入、不录视频，无相机自动相机/背景色/wait_frames=0 未单独真实截图验证），详见第 7.21 节；网格动作按 `mesh_path` 读取摘要与最多 128 顶点/三角形几何及属性采样，`set_mesh` 只做整体缩放/平移、绕序反转与法线/切线重算，`set_mesh_attributes` 整组写入或清除法线/切线/UV0/顶点色，`set_mesh_vertices` 替换顶点并可重建子网格/索引（顶点数变化丢弃旧属性），`set_mesh_topology` 只重建子网格/拓扑并可选重算法线/切线，`get_renderer_materials` 读取共享材质槽、`assign_material` 支持单槽或整组 `material_paths`（数量必须等于子网格数），`copy_mesh_to_asset` 从模型/`.asset` 复制单个网格到可读 `.asset`（默认拒绝覆盖，临时开启导入器可读并在复制后恢复，不修改源模型内容），`sync_mesh_references` 按场景重载并刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用（可限定对象/网格，跳过无资产路径引用并计数），`get_prefab` 只读返回预制体层级/组件/材质槽/contents 空间包围盒（`LoadPrefabContents` 后 `finally` 卸载不保存），`edit_prefab` 在同一临时 Prefab Contents 上顺序执行最多 100 步 `add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material` 批处理（对象路径含根对象名，禁删根，任一步失败不落盘，全部成功只保存一次），`get_animation_clip` 只读返回 `.anim` 的 Transform 标量曲线/关键帧，`set_animation_clip` 整体创建或替换 Transform `localPosition/localRotation/localScale` 标量曲线（1–24 组、每组 1–256 帧、总 4096 帧、总 64 条标量绑定，整批校验一次保存、失败不落盘），`capture_preview` 输出场景/资产静态 PNG 预览，支持自定义相机/正交取景、预览主光/环境光覆盖与透明背景 RGBA，并可传 `animation_clip_path / animation_object_path / animation_time` 按 Transform 曲线采样姿态后恢复（不保存场景/资产），`capture_runtime_preview` 进入真实 Play Mode 等待指定帧后截图并采集运行态快照（退出后结束 Play Mode、不保存场景；详见第 7.13–7.21 节）。UI 动作用 `create_ui_canvas` 在已有场景创建 Screen Space Overlay Canvas + CanvasScaler + GraphicRaycaster 并按需创建唯一 EventSystem（常量/缩放两种缩放模式与跨模式字段互斥），`add_ui_element` 批量添加 empty/panel/image/text/button（1–100 项，支持锚点与 stretch、颜色、文本/字号/对齐、按钮 interactable、horizontal/vertical/grid 布局组，整批失败不保存、成功保存一次），`get_ui_layout` 只读重建布局并返回 Canvas 配置、元素层级、RectTransform 数值与计算后的世界/屏幕矩形（要求工程已安装 `com.unity.ugui`，桥以 `GAME_HARNESS_UGUI` 条件编译并在缺包时降级报错），详见第 7.22 节。仍未支持数组/列表、嵌套 struct、Quaternion/LayerMask、UV1+、骨骼权重/BlendShape、按子网格索引单独改材质槽、Animator Controller/事件轨道、预制体变体/override 合并与预制体阶段 UI、TextMeshPro 高级排版、UI 动画/交互事件绑定与运行时点击测试、未打开场景/预制体内部引用刷新、跨调用事务回滚或交互式 Play Mode 输入控制；复杂逻辑仍需写 C#/Editor 脚本或 `game_custom_run`。
- **桥版本与升级边界**：`HarnessBridge.cs` 顶部有显式 `BridgeVersion` 常量；调用前按 `MIN_BRIDGE_VERSION` 比对，不再靠 `case "x"` 字符串探测版本；旧工作区已有旧版桥不会被自动覆盖，需先从模板更新。`add_objects` 的 `primitive` / `mesh_path` / `prefab_path` 三选一在 Node 与 C# 两侧都做了互斥校验。
- **批处理每次都是新 Unity 进程**：`add_object/add_objects/set_object/delete_object/instantiate_prefab/get_component/add_component/set_component/remove_component/get_renderer_materials/assign_material/create_prefab/get_hierarchy` 等必须显式传 `scene_path`，否则使用未保存空场景并报错；`get_prefab` / `edit_prefab` 则使用 `prefab_path`（也不需要 `scene_path`），`edit_prefab` 的 `steps` 只作用于该预制体资产，不需要也不接受场景对象路径；`capture_preview` 用 `scene_path` 或 `asset_path` 二选一，动画采样在场景预览时必传 `animation_object_path`、资产预览仅允许 prefab/model 且目标路径相对资源根；`capture_runtime_preview` 必须传 `scene_path`（`Assets/` 下 `.unity`），不接受 `asset_path/object_path/animation_*` 等静态/动画字段，等待帧后在 Play Mode 内截图并以响应 JSON 写回 job，进程退出即结束 Play Mode、不保存场景；`create_ui_canvas` / `add_ui_element` / `get_ui_layout` 均必须显式传 `scene_path`（`get_ui_layout` 只读、不接受 `save`），依赖工程已安装 `com.unity.ugui`；`add_objects` 单批上限 200 项，不做跨调用事务，不能回滚同一次批量之外已发生的资产变更。桥安装只在目标文件缺失时复制，已有旧版 `HarnessBridge.cs` 的工作区不会被自动升级，调用新动作会被 `BRIDGE_OUTDATED` 在启动 Unity 前拒绝，需先从模板更新该文件。
- **证据机制边界**：HMAC 签名与日志/XML 摘要能挡住直接手写 job、改日志、改 XML、旧任务复用与验收不匹配；密钥默认放在 `~/.game-harness/ledger.key`，仍属于本机文件，拥有本机权限且读取密钥者可重签，不能当作强隔离或远程证明。V0.7.10 之前生成的 job 无签名，不被新规则接受。
- **旧版 Unity 场景/资源兼容性（RoboDash 验证暴露）**：RoboDash 的 `Assets/Scenes/main.unity` 是 2019.3 格式，含 `TilemapCollider2D` v1（Unity 6000.7.1 日志提示最低支持 v2）。仓库外验证副本的 EditMode 夹具一旦 `EditorSceneManager.OpenScene` 该场景，Unity 以 `3221225477`（0xC0000005）崩溃（`job-mxy52tfq-fa42`、`job-mxy53k8b-8488`、`job-mxy54eu1-fd75`）；同一副本 `unity_build_windows` 构建成功（`job-mxy56sli-b125`）。因此不要假设老工程在新 Unity 下能在 EditMode 中直接打开/编辑旧场景；升级到合适 Unity 版本后人工重存或重建场景的路径未验证。RoboDash 升级后还存在 1 个旧脚本 GUID + 11 个旧资源引用 GUID 不在 `.meta` 索引中（`inspect` 报提醒 2、错误 0），compile/build 均通过，人工需核对旧 UGUI/内置包映射。
- **`inspect` 静态诊断覆盖边界**：只解析 `Assets` 下 `.unity/.prefab/.asset/.mat/.controller` 的 YAML 结构与 GUID；对二进制序列化资源（前 256 字节非 `%YAML` 且前 64 字节含 NUL）只做字节级识别与计数，输出 `binary_serialized:true, parsed:false` 与 `BINARY_SERIALIZED_ASSET` 提醒，**不解码二进制层级/组件/引用**，需要层级时用编辑器桥 `get_hierarchy`、需要构建场景时用 `project_info`。缺失脚本只识别 `m_Script` 为 `fileID: 0` 或全 0 GUID；GUID 索引来自 `Assets`、`Packages`、`Library/PackageCache` 的 `.meta`（上限 80,000 个），跳过 `0{16}` 开头的内置 GUID；只读单文件 8 MB/总量 96 MB，超出会显示截断提醒。不解析 ScriptableObject 自定义字段、ShaderGraph、子资源 fileID 是否有效，也不做“未使用资源”检查；`inspect` 报出未解析 GUID 是待核对提醒（可能是未导入包/旧内置 GUID/已删资源），不等于 Unity 一定报错。
- **真实 MCP 客户端边界**：已在 Claude Code `2.1.337` 用临时 `--mcp-config` + `--strict-mcp-config` 实测 `game_project_get`、`game_unity_inspect` 与非法 job id 的 `INVALID_ID` 错误返回，未修改用户全局配置；真实客户端中的写动作、`game_job_wait` 长任务与 `resources/prompts` 读取未逐一实测，Claude Desktop / Cursor / Codex 等其他客户端未测。
- **诊断覆盖范围**：已支持按 job 隔离的 EditMode/PlayMode NUnit XML（含 `platform` 属性比对）、日志编译错误与 Windows 构建成功标记；尚未解析构建报告 JSON 与更细的编辑器异常栈。本机 Unity 6000.7.1 日志在项目加载阶段可能打印 `Failed to initialise UDS client ...` 与 `Aborting batchmode due to fatal error`，PlayMode 批处理退出时还会输出 UDS/MemoryLeaks 噪声，但 job exit=0、测试 XML/构建标记正常；判定应结合 job 状态、exit、XML 与成功标记，不能只看单行日志。
- **GridRun 体验**：真人试玩记录仍为 2/5（G3 未通过）；无音效与动画；`MetaProgress` 只记录历史最佳，不提供解锁奖励。旗舰示例 `.game-harness` 账本在 V0.7.10 只回填有真实签名 job 支撑的任务与阶段门，G3/G5 保留 pending，不以旧的无签名 job 充当证据。
- **RollBall 只是能力探针**：计时收集 6 光球，不是完整产品；尚未与更深玩法结合。
- **REA 覆盖范围与规模**：已验证 JavaScript 应用、Unity 源码工程与 Unity Mono 托管构建（`rea-dotnet-static`）；Windows Unity IL2CPP 构建仅清点、不脱壳；Android `.apk` 在 V0.7.2 支持只读静态清点（容器/AndroidManifest/引擎指纹/Unity 版本与 metadata 版本/脚本程序集名称/资源体积），已用用户提供的 3 个 APK 样本验证（输出在仓库外），不反编译、不脱壳、不提取资源或代码；原生二进制/IL2CPP 方法体还原/资源包解密未验证且不在范围内。外部 Mono 构建只分析前 6 个用户程序集，且过滤会把 `mcs.dll` 等系统/第三方程序集计入用户类型；大构建原始证据近 200 MB（本次约 196.96 MB）。任何第三方参考程序都必须先确认授权；本仓库只包含自建样本。
- **3D 美术**：程序化低模与检查工具已实测；Blender 未安装（脚本建模路线未实测）；`ArtIncoming/` 尚未放入真实 FBX/GLB 走完导入；角色/绑定/动画/复杂着色器仍依赖外部工具与用户素材。V0.7.5 的仓库外集成探针 `game-harness-validation/sculta-integration-workspace` 也仍有效（`Crate` 24 顶点/44 三角、水密；`job-mxyt35q0-1058` / `job-mxyt42gt-1d00`）。V0.7.6 新增 Sculta 道具模板与 3D 组装自建探针（`examples/probes/sculta-props`）：8 个内置 recipe 真实生成（全部水密）并通过工具导入 Unity，`ScultaShowcase.unity` 组装 14 个网格对象（全部带 MeshCollider，含叠放木箱与横放管道），EditMode **9/9 通过**（job `job-mxytwjgq-b4b8`）与 `get_hierarchy` job `job-mxytxz7v-54b3`；首轮暴露的 `wall_module` n 边形重三角化差异已通过改为全盒体框架修正。这些均为自建样本验证，不是外部工程验证，也不代表 Sculta 输出可替代 Blender 美术。V0.7.7 在该探针新增 `ScultaArena.unity`：用 `add_objects` 一次批量搭建 18 个道具，EditMode **10/10 通过**（job `job-mxyuhssn-28c4`）、Windows 构建 passed（job `job-mxyuij8p-e62b`）且 `-rb-smoke` 退出 0；仍是自建同源验证，未做外部完整游戏验证。

## 10. 复现外部验证摘要

```powershell
# 外部工程 A：UnityPlayground（仓库外干净副本）
node bin\game-harness.mjs init --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --name "UnityPlayground 外部开源工程验证" --genre "2D 物理教学示例" --core-loop "验证工具层在陌生开源 Unity 工程上的检查、拆解、编译与诊断" --slice-minutes 5
node bin\game-harness.mjs inspect --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\UnityProject --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace\reference-study
node bin\game-harness.mjs preset unity_compile --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --timeout-ms 900000
node bin\game-harness.mjs editor project_info --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace
node bin\game-harness.mjs editor get_hierarchy --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --json '{"scene_path":"Assets/UnityTechnologies/Playground/Examples/Maze/MazeLevel1.unity"}'
node bin\game-harness.mjs preset unity_editmode_tests --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --timeout-ms 300000
node bin\game-harness.mjs preset unity_build_windows --workspace C:\Users\admin\Documents\game-harness-validation\unityplayground-workspace --timeout-ms 900000

# 外部工程 B：UnitySystemsShowcase（仓库外副本；原样运行会被 VContainer git 拉取阻断）
# 若网络无法 git clone github.com：下载 VContainer 1.20.0 zip 到本地，仅改副本 manifest 的依赖值后重跑
node bin\game-harness.mjs init --workspace C:\Users\admin\Documents\game-harness-validation\unitysystems-workspace --name "UnitySystemsShowcase 外部测试验证" --genre "Unity 6 系统示例" --core-loop "验证陌生开源工程的真实 EditMode 测试通过路径与证据回查" --slice-minutes 5
node bin\game-harness.mjs inspect --workspace C:\Users\admin\Documents\game-harness-validation\unitysystems-workspace
node bin\game-harness.mjs preset unity_editmode_tests --workspace C:\Users\admin\Documents\game-harness-validation\unitysystems-workspace --timeout-ms 900000
node bin\game-harness.mjs tool game_gate_set --json '{"workspace":"C:\\Users\\admin\\Documents\\game-harness-validation\\unitysystems-workspace","id":"G0","status":"passed","evidence":"job-mxy3pzqd-cca0 passed；EditMode 85/85 通过"}'

# 外部 Mono 构建 C：Daggerfall Unity
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\external-mono-build\daggerfall-unity-v1.1.1 --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\external-mono-build\reference-study

# 外部工程 D：RoboDash（awesome-unity 样本，MIT；仓库外副本）
# 需先把 master zip 解压为 C:\Users\admin\Documents\game-harness-validation\robodash-workspace\UnityProject
node bin\game-harness.mjs init --workspace C:\Users\admin\Documents\game-harness-validation\robodash-workspace --name "RoboDash 外部开源工程验证" --genre "2D 平台跳跃示例" --core-loop "验证工具层在 MIT 开源 Unity 2D 示例上的检查、拆解、编译、EditMode 与构建" --slice-minutes 5
node bin\game-harness.mjs inspect --workspace C:\Users\admin\Documents\game-harness-validation\robodash-workspace
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\robodash-workspace\UnityProject --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\robodash-workspace\reference-study
node bin\game-harness.mjs preset unity_compile --workspace C:\Users\admin\Documents\game-harness-validation\robodash-workspace --timeout-ms 900000
# 原工程无测试：先在仓库外验证副本添加 Assets/Validation/EditMode 下的最小 asmdef + 测试夹具（勿打开旧场景），再运行：
node bin\game-harness.mjs preset unity_editmode_tests --workspace C:\Users\admin\Documents\game-harness-validation\robodash-workspace --timeout-ms 600000
node bin\game-harness.mjs preset unity_build_windows --workspace C:\Users\admin\Documents\game-harness-validation\robodash-workspace --timeout-ms 900000

# 外部工程 E：RedRunner（MIT，Unity 6；先把 master zip 解压为 redrunner-workspace\UnityProject）
# 原工程无测试，验证副本新增 Assets/Validation/EditMode 夹具后再跑 EditMode；构建前须显式设置 Play.unity
node bin\game-harness.mjs init --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace --name "RedRunner 外部开源工程验证" --genre "2D 平台跳跃" --core-loop "验证工具层在陌生 Unity 6 开源游戏工程上的检查、拆解、桥编辑、构建与诊断" --slice-minutes 5
node bin\game-harness.mjs inspect --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace
node bin\game-harness.mjs reference-study C:\Users\admin\Documents\game-harness-validation\redrunner-workspace\UnityProject --authorized --output-dir C:\Users\admin\Documents\game-harness-validation\redrunner-workspace\reference-study
node bin\game-harness.mjs preset unity_compile --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace --timeout-ms 900000
node bin\game-harness.mjs editor project_info --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace
node bin\game-harness.mjs editor set_build_scenes --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace --json '{"scene_paths":["Assets/Scenes/Play.unity"]}'
node bin\game-harness.mjs preset unity_editmode_tests --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace --timeout-ms 600000
node bin\game-harness.mjs preset unity_build_windows --workspace C:\Users\admin\Documents\game-harness-validation\redrunner-workspace --timeout-ms 900000

# 真实 Claude Code MCP 客户端（临时配置，不改全局配置）
claude --mcp-config C:\Users\admin\Documents\game-harness-validation\redrunner-workspace\mcp-test-config.json --strict-mcp-config --allowedTools 'mcp__game-harness__game_project_get,mcp__game-harness__game_unity_inspect' -p "调用 game_project_get 与 game_unity_inspect 并汇报关键结果"
```