# Game Harness

让 AI 在 Unity 里做**可验证的游戏开发**：项目账本、任务板、阶段门、Unity 工程模板、后台编译/测试/构建、日志证据与试玩记录。目标不是“一键生成大型游戏”，而是让 AI 跑通“改代码 → 编译 → 测试 → 看日志 → 修正”的闭环，用有限资源做出美术轻、玩法重的垂直切片。

同一套核心有三种入口：

1. **软件版（独立 CLI + MCP 服务器）**：`bin/game-harness.mjs`，不依赖 DSH，任何能跑命令或支持 MCP 的 AI 都能用；
2. **DeepSeek Harness 插件**：`index.mjs` + `cordis.patch.yml`，把同一批工具和 `game-harness` 技能注册进 DSH；
3. **项目模板**：`templates/unity-slice/`，真实可编译、可测试、可构建的 Unity 第一切片。

项目源码位于 `C:\Users\admin\Documents\game-harness`。

## 当前状态：V0.3 可玩垂直切片已构建，待真实试玩

环境：Windows 10 IoT 企业版 LTSC 21H2 · Unity Hub 4.0.3 · **Unity 6000.7.1f1** · Node 22.23.2 · i5-10400 / 16GB / GT 730 2GB。

| 项目 | 状态 |
| --- | --- |
| 单元测试 | **15/15 通过**（`npm test`） |
| 软件版 CLI | 已完成：`doctor / init / status / scaffold / tool / preset / wait / jobs / mcp` |
| MCP stdio 服务器 | 已完成并测试：`initialize` / `tools/list` / `tools/call` |
| DSH 插件 | 已完成；临时 DSH 0.3.0-rc.4 profile 启动 Web 无插件加载错误 |
| Unity 真实工程 | `examples/first-slice/UnityProject` 由 Unity 6000.7.1f1 创建 |
| 真实 EditMode 测试 | **11/11 通过**（新版 `GridRun` 规则 + 升级/胜负/确定性） |
| 真实 Windows x64 构建 | 已产出可玩版 `UnityProject/Builds/Windows/GameHarness.exe` |
| 构建冒烟测试 | `GameHarness.exe -batchmode -nographics -gh-smoke` 退出码 0，日志 `[GameHarness] smoke-ok` |
| 从零脚手架闭环 | CLI `init → scaffold → unity_editmode_tests` 在新目录跑通，11/11 通过 |
| 真实试玩记录 | 待用户试玩并填写 `docs/qa/PLAYTESTS.md`（G3 目标 ≥5 次） |
| 强代理模式 | `mode: "free"` 关闭证据/WIP/阶段门硬限制；`game_custom_run` 可跑任意命令 |
| 全局 pnpm / 正式 DSH profile | 尚未安装；DSH 验证用的是临时 pnpm 与临时 profile |

## V0.3 可玩切片：格子肉鸽 · 第一切片

`examples/first-slice/UnityProject`（以及同步后的 `templates/unity-slice`）现在是一套可直接玩的占位 UI 回合制格子肉鸽：

- **规则**：6×6 网格、5 层；初始 HP 20 / 攻击 3；史莱姆（低血低攻）与重甲兽（高血高攻）按层数增强；
- **回合**：移动或等待后敌人行动；相邻敌人攻击，否则朝玩家靠近；撞向敌人即攻击并消耗回合，未击杀时敌人会占住格子；
- **出口**：清空本层敌人后出口解锁；到达出口三选一升级（锋利边缘 / 重击 / 铁皮身躯 / 深呼吸 / 战斗节奏 / 吞噬），随后进入下一层并回复 3 HP；通过第 5 层出口获胜，HP 归零失败；
- **操作**：方向键 / WASD 或点击相邻格移动，`Space` 等待，数字键 `1–3` 选升级，`R` 重开；
- **入口**：直接运行 `examples/first-slice/UnityProject/Builds/Windows/GameHarness.exe`（1280×720 窗口），场景由 `GameBootstrap` 自动启动，无需手动挂脚本。

规则核心在 `Assets/Game/Runtime/GridRun.cs`（纯 C#、`noEngineReferences`），占位 UI 在 `Assets/Game/Presentation/GridGameApp.cs`，分层清楚：以后换成正式场景/美术时不需要改规则核心。

## 软件版（CLI + MCP）

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"

node bin/game-harness.mjs doctor
node bin/game-harness.mjs init --workspace "D:\MyGame" --name "我的游戏" --genre "格子肉鸽" --core-loop "走格子、选升级" --mode free
node bin/game-harness.mjs scaffold --workspace "D:\MyGame"
node bin/game-harness.mjs preset unity_editmode_tests --workspace "D:\MyGame"
node bin/game-harness.mjs wait <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs status --workspace "D:\MyGame"
```

常用命令：

| 命令 | 作用 |
| --- | --- |
| `doctor` | 探测 Unity Hub / Unity Editor / Unreal 与项目路径 |
| `init --name ... [--mode guided\|free]` | 初始化 `.game-harness`、GDD、范围卡、AGENTS.md |
| `scaffold` | 套用 `templates/unity-slice`（不覆盖已有文件） |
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

启动后会话中有 16 个 `game_*` 工具与 `game-harness` 技能。DSH 插件只是 `lib/tools.mjs` 的薄适配器，与软件版共用完全相同的实现。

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

## 工具（16 个，DSH / MCP / CLI 共用）

| 工具 | 作用 |
| --- | --- |
| `game_project_init` | 初始化项目账本、GDD、范围卡、AGENTS.md（可选 `mode`） |
| `game_project_get` | 读取模式、范围卡、阶段门、任务摘要 |
| `game_project_update` | 切换 `guided/free`、`editor_path`、Unity 工程路径、核心循环 |
| `game_engine_status` | 探测 Unity Hub / Unity Editor / Unreal |
| `game_unity_scaffold` | 把已验证的 Unity 第一切片模板复制进工程（不覆盖已有文件） |
| `game_task_create` / `game_task_update` / `game_task_list` | 任务板 |
| `game_gate_set` | G0–G5 阶段门 |
| `game_preset_run` | `unity_compile` / `unity_editmode_tests` / `unity_build_windows` / `unity_open` |
| `game_custom_run` | 任意命令后台任务（强代理逃生口） |
| `game_job_status` / `game_job_wait` / `game_job_log` / `game_jobs_list` | 后台任务查询 |
| `game_playtest_add` | 追加试玩记录到 `docs/qa/PLAYTESTS.md` |

## 开发者命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
npm test                 # 15 个单元测试
npm run check            # 语法检查
node scripts/doctor.mjs  # 探测 Unity / Unreal
```

## 目录结构

```text
game-harness/
├─ index.mjs                 ← DSH 插件薄适配器
├─ bin/game-harness.mjs      ← 软件版 CLI + MCP 入口
├─ lib/
│  ├─ tools.mjs              ← 16 个工具的唯一定义（DSH/MCP/CLI 共用）
│  ├─ mcp.mjs                ← 零依赖 MCP stdio 服务器
│  ├─ harness.mjs            ← 项目/任务/阶段门/模式/试玩账本
│  ├─ engines.mjs            ← Unity/Unreal 探测与预设命令
│  ├─ jobs.mjs               ← 后台任务
│  └─ scaffold.mjs           ← Unity 模板复制与 manifest 合并
├─ templates/unity-slice/    ← 真实通过 Unity EditMode 测试的模板
├─ examples/first-slice/     ← 示例项目 + 已构建的 UnityProject
├─ docs/PLAN.md              ← 路线与验收
├─ docs/ENGINE_SETUP.md      ← LTSC 安装记录与 Unity 指引
├─ docs/MCP_SETUP.md         ← MCP 接入示例
├─ docs/WORKFLOW.md          ← guided/free 工作流
└─ tests/harness.test.mjs    ← 15 个单元测试
```

## 许可与边界

- 本项目 MIT；DSH 为 MIT；Unity/Unreal 为各自权利人商标，本包不分发引擎或游戏素材。
- 只分析/使用你拥有或明确获授权的参考游戏；REA 只用于行为规格与验收用例，不复制源码或素材。
- 不做绕过付费墙、会员、广告、授权校验、DRM 或模型越狱的组件；个人免费版引擎的收益门槛与商用条款以官网当前条款为准。