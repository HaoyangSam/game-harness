# Game Harness（dsh-game-harness）

让 AI 用 DeepSeek Harness（DSH）在 Unity 里进行**可验证的游戏开发**：项目范围卡 → 任务板 → 阶段门 → 后台编译/测试 → 日志证据 → 修复。目标不是“一键生成大型游戏”，而是把 AI 放进“改代码 → 编译 → 测试 → 看日志 → 修正”的闭环里，先做出一款美术轻、玩法重的垂直切片。

本目录是项目源码，位于 `C:\Users\admin\Documents\game-harness`。

## 当前状态：V0.1 已完成，等待 Unity 安装

| 模块 | 状态 |
| --- | --- |
| 项目方案与阶段计划（`docs/PLAN.md`） | 已完成 |
| 项目初始化 / 范围卡 / AGENTS.md 规则 | 已完成 |
| 任务板（P0 WIP 限制、done 必须有证据、blocked 必须写原因） | 已完成 |
| 阶段门 G0–G5（passed 必须有证据） | 已完成 |
| Unity / Unreal 环境探测 | 已完成；本机当前未安装 Unity，`doctor` 正确报告缺失 |
| 后台任务（启动 / 状态 / 日志） | 已完成，并用真实 Node 子进程验证通过/失败/日志 |
| Unity 批处理预设（编译 / EditMode 测试 / 打开） | 命令构造与校验已完成；**需 Unity 安装后做真实运行验证** |
| 运行时技能 `game-harness` | 已完成 |
| 单元测试 | **10/10 通过** |
| DSH 插件安装与启动验证 | 在临时 DSH 0.3.0-rc.4 profile 中安装成功、Web 启动无插件加载错误 |
| 示例工作区 | `examples/first-slice/`（占位肉鸽，3 个初始任务） |

**尚未验证**：Unity 编辑器真实编译、EditMode 测试运行、Unity 工程创建。这些都放在 V0.2，需要先安装 Unity。

## 需要你操作的环境准备

本机没有 Unity 编辑器，且没有全局 `pnpm`（DSH 插件管理器需要它）。请完成：

1. 安装 **Unity Hub** 与一个 **Unity LTS 编辑器**（首选 Unity 6 LTS；如果下载/兼容性有问题，选 2022.3 LTS）。
   - 模块只勾选 **Windows Build Support (Mono)**；不要装 Android/iOS/WebGL/Documentation。
   - 登录 Unity 账号并激活免费 Personal 许可。
2. 安装 pnpm：`npm install -g pnpm`（如果之后要我帮你把插件装进 DSH）。
3. 安装完成后，在本目录运行：

```powershell
node scripts/doctor.mjs
```

看到 `Unity：已找到 <版本>` 即可。若安装了非默认路径，告诉我 `Unity.exe` 的完整路径。

详细安装指引见 `docs/ENGINE_SETUP.md`。

## 开发者命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
npm test                 # 运行 10 个单元测试
npm run check            # 语法检查
node scripts/doctor.mjs  # 探测 Unity / Unreal
```

## 接入 DeepSeek Harness

安装本 bundle（需要 PATH 中有 `pnpm`）：

```powershell
npx -y @deepseek-ai/dsh plugin --profile web add "C:\Users\admin\Documents\game-harness"
npx -y @deepseek-ai/dsh web
```

启动后在会话里看到 `game_project_init` 等 12 个 `game_*` 工具与 `game-harness` 技能。DSH 的 DeepSeek 模型沿用内置 provider；若需要自己配置 API Key，按 DSH 当前文档设置 `DEEPSEEK_API_KEY` 或在 DSH 设置中配置。

## 工具（12 个）

| 工具 | 作用 |
| --- | --- |
| `game_project_init` | 初始化项目：`.game-harness/project.json`、GDD、范围卡、决策记录、素材台账、试玩记录、`AGENTS.md` 受管规则 |
| `game_project_get` | 读取范围卡、阶段门、任务摘要 |
| `game_project_update` | 设置 `editor_path` / Unity 工程路径 / 核心循环 |
| `game_engine_status` | 探测 Unity Hub、Unity Editor、Unreal（不启动引擎） |
| `game_task_create` | 创建带验收标准的任务 |
| `game_task_update` | 更新状态、备注、证据；`done` 前必须有证据；`blocked` 必须写原因 |
| `game_task_list` | 列出任务，可按状态过滤 |
| `game_gate_set` | 更新 G0–G5；`passed` 必须有证据 |
| `game_preset_run` | 启动后台预设：`unity_compile` / `unity_editmode_tests` / `unity_open` |
| `game_job_status` | 读取后台任务状态与退出码 |
| `game_job_log` | 读取后台任务日志尾部 |
| `game_playtest_add` | 向 `docs/qa/PLAYTESTS.md` 追加试玩记录 |

设计要点：

- **不能假装完成**：任务标 `done`、阶段门标 `passed` 都强制要证据；证据通常是 job id 与日志结论。
- **范围冻结**：机制上限 3 个；同时最多一个 doing 的 P0 任务；G3 前只允许占位美术。
- **本地优先**：状态存于项目 `.game-harness/`，任务日志存于 `.game-harness/jobs/`，不依赖云端服务。
- **受控命令**：AI 只能运行预设，不提供任意 shell 参数入口。

## 工作区结构

```text
game-harness/                    ← 你正在读的 Harness 源码
├─ index.mjs / lib/              ← DSH 插件与核心逻辑
├─ tests/harness.test.mjs        ← 10 个单元测试
├─ docs/PLAN.md                  ← 方案与 V0.1–V0.3 路线
├─ docs/ENGINE_SETUP.md          ← Unity 安装指引
├─ docs/WORKFLOW.md              ← AI 开发工作流
├─ scripts/doctor.mjs            ← 环境探测
└─ examples/first-slice/         ← 第一个游戏切片示例工作区
   ├─ AGENTS.md
   ├─ docs/design/GDD.md
   ├─ docs/qa/PLAYTESTS.md
   └─ .game-harness/             ← 项目、任务、阶段门、任务日志
```

## 许可与边界

- 本项目 MIT；DSH 为 MIT；Unity/Unreal 为各自权利人商标，本包不分发引擎或游戏素材。
- 只分析/使用你拥有或明确获授权的参考游戏；REA 只用于行为规格与验收用例，不复制源码或素材。
- 个人免费版引擎的收益门槛、商用条款与素材许可，发布前以引擎官网当前条款为准。