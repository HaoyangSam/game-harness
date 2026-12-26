# Game Harness

Game Harness 是面向会 vibe coding 的开发者与 AI 编程代理的 Unity 游戏开发工具层（CLI + MCP + 编辑器桥）。你写提示词让 AI 改游戏，它负责把改动落到真实 Unity 工程里，提供编译、测试、构建、预览、快照回退、证据与组件引导。低使用成本不等于迁就用户：命令少而清楚、文档只讲怎么用、报错给出下一步；不评价游戏好不好玩，不做玩法内容生态。

定位是**通用工具层**，不是 Agent 调度器：软件不内嵌也不调用任何 AI，不保存 AI 命令、不运行 AI 回合、不绑定任何客户端；支持 MCP 的 Agent 和只会跑命令的 Agent（如豆包工作、WorkBuddy 等）按同一份引导接入，见 [docs/connect-agent.md](docs/connect-agent.md)。

当前版本 **1.2.0**。公开仓库：<https://github.com/HaoyangSam/game-harness>；暂无 npm 发布记录。

## 获取

两种方式任选：

- `git clone https://github.com/HaoyangSam/game-harness.git`
- 或解压分享的 zip 包（分享包不带 `.git`、`Library`、`Builds`、`Temp`、`node_modules`）

拿到后无需 `npm install`，直接运行 `node bin/game-harness.mjs --help`（或 `node bin/game-harness.mjs doctor`）即可；仓库无第三方运行时依赖。

## 安装

按三层理解：硬前提 → 可选快捷安装 → 手动配置。除真实 Unity 操作本身外，CLI 不要求先运行 `setup`。

### 1. 硬前提

- Windows 10/11 与 Node.js ≥ 22（`node --version` 可查）。
- 真实 Unity 编译、测试、构建、截图另需 Unity 6000.7.1f1 与已激活许可（建议装 Unity Hub 管理编辑器）。

### 2. 可选快捷安装

想省事可以让 `setup` 或启动器准备机器级组件；不运行也不影响 CLI、MCP 服务器与接入引导：

```powershell
node bin/game-harness.mjs setup --check     # 只检测
node bin/game-harness.mjs setup             # 交互确认后执行；脚本/非交互环境加 --yes
```

`setup` 会先列出变更清单并询问，只有输入 `y` 才执行；`--dry-run` 只打印计划，`--yes` 跳过确认。它检查/准备 Node、Unity Hub、Unity Editor、许可提示、模板，并为检测到的 Claude Code / Claude Desktop / Cursor 写入 MCP 配置（改前备份、幂等，不装客户端本体）；DeepSeek Harness 只输出官方插件命令提示。已就绪时不会重装或改写已有配置。也可双击 `launcher/GameHarnessLauncher.cmd` 按向导操作，详见 [QUICKSTART.md](QUICKSTART.md)。

### 3. 手动配置

不运行 `setup` 时，用 `connect` 获取当前项目的通用接入信息：

```powershell
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame"
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame" --json
```

输出通用的 `mcpServers.game-harness` JSON 片段（Windows 路径按 JSON 转义）、给 MCP Agent 的开场提示，以及给只会跑命令的 Agent 的 `cli_prompt` 与 `cli_steps`。复制片段到客户端配置，或直接按命令执行；完整说明见 [docs/connect-agent.md](docs/connect-agent.md)，纯命令行流程见 [docs/agent-quickstart.md](docs/agent-quickstart.md)。`doctor` 只给环境建议，不会阻止后续命令。

## 能力概览

- **Unity 工具层**：`game_unity_inspect` 只读检查工程；`game_unity_editor` 提供 37 个受控编辑器动作（场景/对象/组件/材质/网格/预制体/动画/预览/UI/构建场景）；`game_unity_diagnose` 按任务解析日志与 NUnit XML。
- **工程执行与证据**：后台任务由独立进程监管并写入签名记录；任务完成证据必须引用真实 job，回查状态、退出码、日志/XML 摘要、平台与复用情况。
- **模板**：`survivor`（2D 割草幸存者起手模板）、`tower`（2D 塔防起手模板）、`grid`（2D 格子肉鸽模板）、`rollball`（3D RollBall 模板）。
- **内容操作**：割草幸存者支持 `tune_wave` / `add_enemy` / `add_upgrade`，塔防支持 `tune_wave` / `add_tower`；固定流程为快照、改数据、校验、测试、打包、截图，失败自动回滚。
- **本地控制台 Studio（多项目工作台）**：项目首页新建/打开/切换项目；项目内 7 页——总览（事实下一步提示与关键事实卡）、预览（与上一版对比）、版本（时间线与回退）、试玩与反馈、交接指令（收件箱与复制开工指令，不运行 AI）、构建与导出（后台任务、zip 与历史）、环境与设置（doctor、只读通用接入片段与提示词、工作模式）。
- **通用接入**：`game-harness connect` 输出 MCP 片段、开场提示、CLI 提示词与命令；项目内 `AGENTS.md` 开头带 CLI 兜底段，`init` 另外写 `CLAUDE.md`（只有 `@AGENTS.md` 一行，缺失才建）。
- **参考拆解与美术管线**：REA 参考工程分析（Unity 源码/Mono 构建、JS 应用、APK 只读清点）；程序化网格、导入检查、素材台账与可选外部 Sculta 建模工具。

## 5 分钟上手

以下命令均为当前版本真实入口（在仓库根目录执行；项目命令用 `--workspace <项目目录>` 或先切换到项目目录）：

```powershell
node bin/game-harness.mjs --help
node bin/game-harness.mjs doctor --workspace "D:\Games\MyGame"
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame"
node bin/game-harness.mjs init --name "我的游戏" --genre survivor --core-loop "自动攻击与升级" --slice-minutes 12
node bin/game-harness.mjs scaffold --template survivor
node bin/game-harness.mjs round brief --workspace "D:\Games\MyGame"
node bin/game-harness.mjs editor get_hierarchy --json '{"scene_path":"Assets/Scenes/Main.unity"}'
node bin/game-harness.mjs preset unity_compile --workspace "D:\Games\MyGame"
node bin/game-harness.mjs wait <jobId> --workspace "D:\Games\MyGame"
node bin/game-harness.mjs diagnose <jobId> --workspace "D:\Games\MyGame"
node bin/game-harness.mjs preset unity_build_windows --workspace "D:\Games\MyGame"
node bin/game-harness.mjs studio
node bin/game-harness.mjs studio --workspace "D:\Games\MyGame"
```

- `studio` 不带 `--workspace` 进入项目首页（默认项目根目录 `%USERPROFILE%\Documents\GameHarnessGames`，可用 `--root <dir>` 覆盖），在页面内新建或打开项目；带 `--workspace` 直接绑定并打开已有项目。项目内页面与 HTTP API 见 [docs/studio.md](docs/studio.md)。
- 接入 Agent：优先运行 `connect --workspace <项目目录>` 取通用 MCP 片段与提示词；手动写配置时 `mcpServers["game-harness"]` 的命令为 `node <仓库绝对路径>\bin\game-harness.mjs mcp --workspace <项目目录>`，详见 [docs/mcp-reference.md](docs/mcp-reference.md) 与 [docs/connect-agent.md](docs/connect-agent.md)。
- 只会跑命令的 Agent 直接按 [docs/agent-quickstart.md](docs/agent-quickstart.md) 执行 `doctor → init/scaffold → round brief → 修改 → preset unity_compile → wait → diagnose → version add`。
- DeepSeek Harness 插件：仓库根目录的 `index.mjs` 与 `cordis.patch.yml` 注册同一批工具与资源技能。
- 构建完成后在 Studio 的「构建与导出」页或总览点击 **导出构建** 生成可分发 zip；详细步骤见 [docs/getting-started.md](docs/getting-started.md) 与 [docs/studio.md](docs/studio.md)。

## CLI 与 MCP 入口

- CLI：`node bin/game-harness.mjs --help`、`node bin/game-harness.mjs tools`、`node bin/game-harness.mjs tool <工具名> --json '<参数>'`、`node bin/game-harness.mjs connect`。
- MCP：`node <仓库绝对路径>\bin\game-harness.mjs mcp --workspace <项目目录>` 暴露 40 个 `game_*` 工具、资源 `game-harness://skill/game-harness` 与提示词 `game-harness-workflow`。
- 命令参数见 [docs/cli-reference.md](docs/cli-reference.md)；工具与关键参数见 [docs/mcp-reference.md](docs/mcp-reference.md)。

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [docs/README.md](docs/README.md) | 文档总索引 |
| [docs/connect-agent.md](docs/connect-agent.md) | 统一接入入口：MCP 客户端与只会跑命令的 Agent |
| [docs/agent-quickstart.md](docs/agent-quickstart.md) | 纯命令行 Agent 的启动提示词、完整流程与命令速查 |
| [docs/getting-started.md](docs/getting-started.md) | 准备环境、项目初始化与接入 Agent |
| [docs/architecture.md](docs/architecture.md) | 模块划分、数据流、账本与证据边界 |
| [docs/cli-reference.md](docs/cli-reference.md) | 全部 CLI 子命令与参数 |
| [docs/mcp-reference.md](docs/mcp-reference.md) | MCP 接入配置、40 个工具与资源/提示词 |
| [docs/unity-bridge.md](docs/unity-bridge.md) | 编辑器桥 37 个动作、版本校验与限制 |
| [docs/templates.md](docs/templates.md) | survivor / tower / grid / rollball 模板说明 |
| [docs/workflow.md](docs/workflow.md) | 推荐开发流程、任务与项目检查点 |
| [docs/content-operations.md](docs/content-operations.md) | 内容操作、字段表与数据校验 |
| [docs/studio.md](docs/studio.md) | Studio 多项目工作台：项目模型、7 个页面、API、安全边界与只读接入信息 |
| [docs/verification.md](docs/verification.md) | 验证范围、三态口径、账本证据与测试记录 |
| [docs/e2e-mcp.md](docs/e2e-mcp.md) | 真实 Claude Code 接入与 MCP 端到端验证记录 |
| [docs/CROSS_PROJECT_VALIDATION.md](docs/CROSS_PROJECT_VALIDATION.md) | 跨项目与外部工程验证摘要 |
| [docs/troubleshooting.md](docs/troubleshooting.md) | 常见故障与排查 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 本地开发与提交约定 |
| [CHANGELOG.md](CHANGELOG.md) | 版本变更摘要 |

高级主题：[REA 参考拆解](docs/advanced/REFERENCE_STUDY.md)、[开源参考与许可边界](docs/advanced/OPEN_SOURCE_REFERENCES.md)。

## 边界与非目标

- 不评价游戏好不好玩，不做玩法内容生态；不提供模组或插件市场。
- 不内嵌 AI、不保存 AI 命令、不运行 AI 回合、不绑定某个客户端；只提供工具、证据与通用接入引导。
- `setup` 只做官方安装与配置：不镜像、不绕过 Unity 许可、不自动安装 AI 客户端与 git；已就绪再跑不重装、不改配置。
- 本版本 `npm run check` 与 `npm test` 已通过（条数见 [docs/verification.md](docs/verification.md)）；干净 Windows（无 Node / 无 Unity）实测本轮未做（已知边界），Unity Hub 无头安装真实执行尚未实测。
- 公开仓库：<https://github.com/HaoyangSam/game-harness>；CI 工作流 `.github/workflows/ci.yml` 在 Windows + Node 22 执行 `npm run check` 与 `npm test`，首次推送后的 Actions 运行结果记录在 [docs/verification.md](docs/verification.md)。
- Unreal 尚未支持；仓库与工具文案不宣称支持 Unreal。
- `game_unity_editor` 的 37 个动作是固定原语集合，复杂逻辑通过 `game_custom_run` 或直接修改工程代码完成。
- 机器人试跑、试玩评分、模组系统与 Studio 阶段徽章已在 0.8.0 移除；默认不打 release 包，不编造 npm 发布信息。

## 验证状态

1.2.0 的测试记录、`connect --json` / 纯 CLI 流程 / Studio 页面实跑与未验证项见 [docs/verification.md](docs/verification.md)；Studio 页面说明见 [docs/studio.md](docs/studio.md)；1.0.0 保留的真实 Claude Code → MCP → Unity 完整闭环记录见 [docs/e2e-mcp.md](docs/e2e-mcp.md)；外部开源工程与自建探针的历史验证摘要见 [docs/CROSS_PROJECT_VALIDATION.md](docs/CROSS_PROJECT_VALIDATION.md)。

## License

MIT。Unity 为 Unity Technologies 商标，本仓库不分发 Unity 引擎或第三方游戏素材。Sculta 为可选外部工具（GPL-3.0-or-later），不随本仓库分发源码或二进制；REA 参考拆解与 APK 只读清点仅用于拥有或获权的对象。证据签名用于防误改与防直接手写任务记录，不是操作系统权限隔离或远程证明。