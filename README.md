# Game Harness

让 AI 在 Unity 里做**可验证的游戏开发**：Unity 工具层（工程检查、结构化编辑器操作、编译/测试诊断）、项目账本、任务板、阶段门、Unity 工程模板、后台编译/测试/构建、日志证据、试玩记录，以及可选的 REA 参考程序证据摘要。目标不是“一键生成大型游戏”，也不是只打磨某一款示例游戏，而是提供一套可被不同模型调用、能做出各类游戏原型的工具与验证闭环。

同一套核心有三种入口：

1. **软件版（独立 CLI + MCP 服务器）**：`bin/game-harness.mjs`，不依赖 DSH，任何能跑命令或支持 MCP 的 AI 都能用；
2. **DeepSeek Harness 插件**：`index.mjs` + `cordis.patch.yml`，把同一批工具和 `game-harness` 技能注册进 DSH；
3. **项目模板**：`templates/unity-slice/`（2D 格子肉鸽）与 `templates/rollball-3d/`（3D 物理探针），都是真实可编译、可测试、可构建的 Unity 工程骨架。

项目源码位于 `C:\Users\admin\Documents\game-harness`。

## 当前状态：V0.6 Unity 工具层（2026-12-22）

环境：Windows 10 IoT 企业版 LTSC 21H2 · Unity Hub 4.0.3 · **Unity 6000.7.1f1** · Node 22.23.2 · i5-10400 / 16GB / GT 730 2GB。

| 项目 | 状态 |
| --- | --- |
| 单元测试 | **26/26 通过**（`npm test`）；`npm run check` 通过 |
| 软件版 CLI | 已完成：`doctor / init / status / scaffold / inspect / editor / diagnose / rea-analyze / tool / preset / wait / jobs / mcp / tools` |
| MCP stdio 服务器 | 已完成：`initialize / tools/list / tools/call` + `resources/list|read`（工作流 skill）+ `prompts/list|get`（`game-harness-workflow`） |
| DSH 插件 | 已完成；临时 DSH 0.3.0-rc.4 profile 启动 Web 无插件加载错误；注册 **20** 个 `game_*` 工具 |
| Unity 工具层探针 | `examples/probes/tool-layer`：`inspect` 通过；Editor 桥 9 类动作共 12 次成功调用（另有 1 次漏传 `scene_path` 的错误路径验证），创建场景/对象/材质/预制体并读回 5 个对象层级；EditMode **7/7**；Windows 构建 + `-rb-smoke` 通过；临时破坏 `Broken.cs` 后诊断精确返回 `CS0103` 文件/行号 |
| GridRun 真实工程 | `examples/first-slice/UnityProject`：EditMode **19/19**、Windows 构建、`-gh-smoke` 通过 |
| GridRun 真实试玩 | 2 条记录：V0.3 种子 `#515902` fun **2/5**；**V0.5 种子 `#17518` 10 层通关**（HP 13/35、35 击杀、100 步、约 10–12 分钟）fun **3.5/5**；见 `PLAYTESTS.md` |
| RollBall 3D 探针 | `examples/probes/roll-ball`：EditMode **7/7**、Windows 构建、`-rb-smoke`、窗口渲染/移动/超时失败遮罩均验证；已同步为 `templates/rollball-3d` |
| 3D 模板从零复验 | 新目录 `init → scaffold --template rollball → unity_editmode_tests` **7/7**、构建通过、`-rb-smoke` 退出 0（`moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`） |
| Meta Save 探针 | `examples/probes/meta-save`：EditMode **10/10**（含自身 3 个存档测试）、Windows 构建、`-meta-smoke` 磁盘落盘冒烟退出 0；已整合进 `templates/unity-slice` 与 GridRun 结算界面 |
| REA 参考分析闭环 | `rea-agents@6.0.0` 分析自建 `examples/probes/reference-js` 成功；据此写行为规格与验收用例，**11/11** 通过 |
| 强代理模式 | `mode: "free"` 关闭证据/WIP/阶段门硬限制；`game_custom_run` 可跑任意命令 |
| 跨项目验证矩阵 | 见 `docs/CAPABILITY_MATRIX.md` |

## Unity 工具层（V0.6 重点）

不是只靠提示词告诉模型“怎么写 Unity”，而是把模型最需要的三类操作做成可执行工具，由 DSH / MCP / CLI 共用：

| 工具 | 作用 | 实现边界 |
| --- | --- | --- |
| `game_unity_inspect` | 只读扫描 Unity 版本、包/Test Framework、场景/预制体/材质/脚本数量、asmdef 程序集引用、构建场景与桥安装状态 | 直接读 `ProjectSettings`、`manifest.json`、`Assets` 与 `.asmdef`，不需要启动 Unity |
| `game_unity_editor` | 受控的编辑器桥：`project_info`、`list_assets`、`get_hierarchy`、`create_scene`、`add_object`、`create_material`、`create_prefab`、`assign_material`、`set_build_scenes` | 每次动作启动一次 Unity 批处理，通过 `GAME_HARNESS_BRIDGE_REQUEST/RESPONSE` 传 JSON；首次调用自动把 `HarnessBridge.cs` 补进工程；不驱动 GUI、不手改场景 YAML |
| `game_unity_diagnose` | 解析任务日志和本次 `editmode.xml`：编译错误文件/行号/错误码、失败测试消息与堆栈、通过/失败统计、构建失败信号 | 直接读 job 日志与测试 XML，把长日志压缩成模型可直接修的条目 |

说明与边界：

- 目前是“窄而硬”的原语，不是通用 Unity C# 执行沙盒：桥支持固定动作集合，复杂逻辑仍走 `game_custom_run` 或直接写 C#/Editor 脚本；强模型上限不被限制。
- 批处理每次都是新进程，`add_object` / `assign_material` / `create_prefab` / `get_hierarchy` 等应显式传 `scene_path`。
- 非 DSH 客户端除了 20 个工具，还能通过 MCP `resources/read`（`game-harness://skill/game-harness`）和 `prompts/get`（`game-harness-workflow`）拿到同一份操作规范。

## 示例切片：GridRun（格子肉鸽）

`examples/first-slice/UnityProject`（以及同步后的 `templates/unity-slice`）是一套可直接玩的占位 UI 回合制格子肉鸽：

- **规则**：6×6 网格、10 层（共 35 个敌人）；初始 HP 20 / 攻击 3、层间回复 4 HP；史莱姆与重甲兽按层数成长，最终层 5 个敌人；
- **回合**：移动或等待后敌人行动；相邻敌人攻击，否则朝玩家靠近；撞向敌人即攻击并消耗回合；
- **出口**：清空本层敌人后出口解锁；到达出口三选一升级（6 种中随机 3 种：锋利边缘 +2 攻、重击 +3 攻 -3 生命上限、铁皮身躯 +5 生命上限并回复 5、深呼吸回复 12、战斗节奏 +1 攻 +3 生命上限、吞噬击杀回复 2），随后进入下一层；通过第 10 层出口获胜，HP 归零失败；
- **V0.5 反馈修复**：右栏敌人摘要预留固定多行区域（5 个敌人也不再压住“行动日志”标题）；加入伤害飘字、受击/击杀描边闪烁、轻微震屏、低血警示与清场提示；结算界面显示历史最佳与本地新纪录（`Application.persistentDataPath/gridrun-meta.txt`）；
- **操作**：方向键 / WASD 或点击相邻格移动，`Space` 等待，数字键 `1–3` 选升级，`R` 重开；
- **入口**：`examples/first-slice/UnityProject/Builds/Windows/GameHarness.exe`（1280×720，`GameBootstrap` 自动启动）。

规则核心在 `Assets/Game/Runtime/GridRun.cs`（纯 C#、`noEngineReferences`），本地记录在 `Assets/Game/Runtime/MetaProgress.cs`，占位 UI 在 `Assets/Game/Presentation/GridGameApp.cs`。V0.5 已按试玩反馈修复 UI 重叠、拉长到 10 层并重做升级取舍；当前仍有美术/音效占位、真人试玩记录 2/5 等未完成项。

## 3D 物理模板：RollBall（能力探针）

`examples/probes/roll-ball` 验证 Unity 3D 物理路线，并抽象为 `templates/rollball-3d`：

- **玩法**：45 秒内控制蓝色球收集 6 个光球，红色追猎者会追击并造成伤害；3 HP 归零或超时失败，收集全部光球获胜，`R` 重开；
- **结构**：`RollBallRules` 纯规则（EditMode 7/7），`RollBallGame` 运行时用 primitive 搭建 3D 场景、Rigidbody 移动、触发器拾取、失败/胜利遮罩；
- **坑点修复**：构建后 Standard shader 被剔除导致洋红，改为 `Resources/RuntimeColor.mat` 克隆材质；相机偏移/FOV 调整；追猎者碰撞体禁用，使用 trigger + 距离兜底拾取；
- **模板选择**：`game-harness scaffold --template grid|rollball` 或工具 `game_unity_scaffold({ template })`，已有工程不覆盖；不要在同一 UnityProject 混用两套启动逻辑。

## 软件版（CLI + MCP）

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"

node bin/game-harness.mjs doctor
node bin/game-harness.mjs init --workspace "D:\MyGame" --name "我的游戏" --genre "3D 物理" --core-loop "滚球收集" --mode free
node bin/game-harness.mjs scaffold --workspace "D:\MyGame" --template rollball
node bin/game-harness.mjs inspect --workspace "D:\MyGame"
node bin/game-harness.mjs editor create_scene --workspace "D:\MyGame" --json '{"scene_path":"Assets/Demo/Demo.unity","include_default_objects":true}'
node bin/game-harness.mjs editor get_hierarchy --workspace "D:\MyGame" --json '{"scene_path":"Assets/Demo/Demo.unity"}'
node bin/game-harness.mjs preset unity_editmode_tests --workspace "D:\MyGame"
node bin/game-harness.mjs wait <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs diagnose <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs status --workspace "D:\MyGame"
```

工具层常用命令：

| 命令 | 作用 |
| --- | --- |
| `inspect` | 只读检查 Unity 工程结构（版本/包/资源/程序集/构建场景） |
| `editor <action> --json '<args>'` | 运行 Unity Editor 桥动作并返回结构化结果 |
| `diagnose [jobId]` | 结构化诊断最近或指定 job 的编译/测试/构建错误 |

REA 参考分析（只对你有权分析的本地 JS 应用使用）：

```powershell
node bin/game-harness.mjs rea-analyze examples/probes/reference-js --authorized --output-dir examples/probes/reference-js-analysis/generated
node examples/probes/reference-js-analysis/acceptance-cases.mjs
```

常用命令：

| 命令 | 作用 |
| --- | --- |
| `doctor` | 探测 Unity Hub / Unity Editor / Unreal 与项目路径 |
| `init --name ... [--mode guided\|free]` | 初始化 `.game-harness`、GDD、范围卡、AGENTS.md |
| `scaffold [--template grid\|rollball]` | 套用已验证的 Unity 模板（含 `HarnessBridge.cs`，不覆盖已有文件） |
| `inspect` | 只读检查 Unity 工程结构 |
| `editor <action> --json '<args>'` | 调用受控 Unity Editor 桥（列资源/读层级/建场景对象/材质/预制体等） |
| `diagnose [jobId]` | 解析日志与 EditMode XML 为结构化诊断 |
| `rea-analyze <dir> --authorized` | 用 REA 6.0.0 生成参考 JS 应用的证据与摘要（输出在参考目录之外） |
| `preset <name>` | 后台运行 `unity_compile / unity_editmode_tests / unity_build_windows / unity_open` |
| `wait <jobId>` / `jobs` | 等待任务并看日志尾部 / 列出历史任务 |
| `tool <name> --json '<json>'` | 调用任意工具（含 `game_custom_run` 任意命令） |
| `mcp --workspace <dir>` | 启动 MCP stdio 服务器，给任意 MCP 客户端接入 |

MCP 客户端配置示例见 `docs/MCP_SETUP.md`。核心原则是**适配器很薄、核心不锁死**：任何 AI 都可以只把 Game Harness 当“Unity 执行器 + 证据账本”，也可以完全不用它的流程。

## DeepSeek Harness 插件

项目本身是 DSH bundle（`package.json` 的 `dsh.bundle.patch` → `cordis.patch.yml`）。安装前确保 PATH 中有 `pnpm`（`npm install -g pnpm`）：

```powershell
npx -y @deepseek-ai/dsh plugin --profile web add "C:\Users\admin\Documents\game-harness"
npx -y @deepseek-ai/dsh web
```

启动后会话中有 20 个 `game_*` 工具与 `game-harness` 技能。DSH 插件只是 `lib/tools.mjs` 的薄适配器，与软件版共用完全相同的实现。

## 两种运行模式：不限制强 AI 的上限

| 模式 | 适合谁 | 规则 |
| --- | --- | --- |
| `guided`（默认） | 弱/中型代理、需要防跑偏 | 阶段门推进；一次只做一个 P0；`done` 需 evidence；`passed` 需 evidence |
| `free` | 强代理、想自由发挥 | 阶段门/P0 上限/证据要求都是可选账本，不再抛错；可并行、可扩展、可跳过流程 |

- 切换方式：`game_project_update({ "mode": "free" })` 或 `game-harness init --mode free`；
- `AGENTS.md` 受管块会随模式更新，`free` 模式明确写着“不限制代理的架构、功能范围与任务并行”；
- 逃生口 `game_custom_run` 不设命令白名单（command + args 直接启动，不经 shell；需要 shell 时可用 `cmd /c` 或 `powershell`），仍保留后台 job 与日志；
- `game_job_wait` 让 MCP/CLI 一次拿到最终状态与日志尾部；
- 核心逻辑不依赖 DSH，MCP 让更多 AI 客户端可接入；后续可再加 GUI 安装包或桌面壳，而不动核心。

## 工具（20 个，DSH / MCP / CLI 共用）

| 工具 | 作用 |
| --- | --- |
| `game_project_init` | 初始化项目账本、GDD、范围卡、AGENTS.md（可选 `mode`） |
| `game_project_get` | 读取模式、范围卡、阶段门、任务摘要 |
| `game_project_update` | 切换 `guided/free`、`editor_path`、Unity 工程路径、核心循环 |
| `game_engine_status` | 探测 Unity Hub / Unity Editor / Unreal |
| `game_unity_scaffold` | 套用已验证的 Unity 模板：`grid` 或 `rollball`（含编辑器桥，不覆盖已有文件） |
| `game_unity_inspect` | 只读检查 Unity 版本、包、场景/预制体/材质/脚本、asmdef 与构建场景 |
| `game_unity_editor` | 受控 Editor 桥：列资源、读层级、创建场景/对象/材质/预制体、赋材质、设置构建场景 |
| `game_unity_diagnose` | 把 job 日志与 EditMode XML 解析为编译错误/失败测试/统计 |
| `game_rea_analyze_reference` | 对有权分析的本地 JS 应用生成 REA 证据摘要（`evidence.json` / `rea-summary.md`） |
| `game_task_create` / `game_task_update` / `game_task_list` | 任务板 |
| `game_gate_set` | G0–G5 阶段门 |
| `game_preset_run` | `unity_compile` / `unity_editmode_tests` / `unity_build_windows` / `unity_open` |
| `game_custom_run` | 任意命令后台任务（强代理逃生口） |
| `game_job_status` / `game_job_wait` / `game_job_log` / `game_jobs_list` | 后台任务查询 |
| `game_playtest_add` | 追加试玩记录到 `docs/qa/PLAYTESTS.md` |

## 开发者命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
npm test                 # 26 个单元测试
npm run check            # 语法检查
node examples/probes/reference-js-analysis/acceptance-cases.mjs  # REA 行为规格 11 条验收用例
node scripts/doctor.mjs  # 探测 Unity / Unreal
```

## 目录结构

```text
game-harness/
├─ index.mjs                 ← DSH 插件薄适配器
├─ bin/game-harness.mjs      ← 软件版 CLI + MCP 入口
├─ lib/
│  ├─ tools.mjs              ← 20 个工具的唯一定义（DSH/MCP/CLI 共用）
│  ├─ mcp.mjs                ← 零依赖 MCP stdio 服务器（tools + resources + prompts）
│  ├─ harness.mjs            ← 项目/任务/阶段门/模式/试玩账本
│  ├─ engines.mjs            ← Unity/Unreal 探测、预设命令与编辑器桥命令
│  ├─ jobs.mjs               ← 后台任务
│  ├─ scaffold.mjs           ← 双模板复制与 manifest 合并
│  ├─ unity.mjs              ← Unity 工程检查、编辑器桥调用与桥安装
│  ├─ unity-diagnostics.mjs  ← Unity 日志 / NUnit XML 结构化诊断
│  └─ rea.mjs                ← REA 6.0.0 调用 + 证据摘要 + 授权/路径边界
├─ templates/unity-slice/    ← GridRun 2D 模板（EditMode 19/19，含 MetaProgress + HarnessBridge）
├─ templates/rollball-3d/    ← RollBall 3D 物理模板（EditMode 7/7，含 HarnessBridge）
├─ examples/first-slice/     ← GridRun V0.5 示例项目 + 已构建工程 + 试玩记录
├─ examples/probes/roll-ball/           ← RollBall 3D 物理探针
├─ examples/probes/meta-save/           ← 本地最佳记录/存档探针（EditMode 10/10 + `-meta-smoke`）
├─ examples/probes/tool-layer/          ← Unity 工具层探针（inspect/editor/diagnose，7/7 + 构建 + smoke）
├─ examples/probes/reference-js/        ← 自建授权 JS 参考样本
├─ examples/probes/reference-js-analysis/ ← REA 摘要 → 行为规格 → 11 条验收用例
├─ docs/PLAN.md              ← 路线与验收
├─ docs/CAPABILITY_MATRIX.md ← 跨项目能力验证与整合结论
├─ docs/ENGINE_SETUP.md      ← LTSC 安装记录与 Unity 指引
├─ docs/MCP_SETUP.md         ← MCP 接入示例
├─ docs/WORKFLOW.md          ← guided/free 工作流
└─ tests/harness.test.mjs    ← 26 个单元测试
```

## 许可与边界

- 本项目 MIT；DSH 为 MIT；Unity/Unreal 为各自权利人商标，本包不分发引擎或游戏素材。
- 只分析/使用你拥有或明确获授权的参考程序；REA 只用于静态证据、行为规格与验收用例，不复制源码或素材。
- 不做绕过付费墙、会员、广告、授权校验、DRM 或模型越狱的组件；个人免费版引擎的收益门槛与商用条款以官网当前条款为准。
- 本机 REA 默认锁定 `rea-agents@6.0.0`：实测 6.5.0/6.7.0 的 Windows 原生自检（私有对象 DACL）失败，7.x 要求更高 Node 22 小版本；升级 Node 或修复自检后可用 `GAME_HARNESS_REA_PACKAGE` 覆盖并重跑探针。