# 更新日志

## 1.2.0（2026-12-26）

定位收紧：Game Harness 是通用工具层，不是 Agent 调度器（本地提交，不打 release 包）：

- **删除 Studio 内置 AI 执行**：移除 `POST /api/round/run`、`GET /api/rounds`、`POST /api/settings/ai`、`POST /api/settings/ai/test`、`POST /api/ai/bind`（均返回 404）；删除 `.game-harness/studio/ai.json` 读写与回合管理器；`lib/round-run.mjs` 只保留开工指令文本生成（`buildRoundPrompt` / `buildProjectRoundPrompt` / `quoteArg`），不再保存或调用任何 AI 命令；删除会 spawn `claude` 的历史脚本 `scripts/baseline-trial.mjs`；`GET /api/settings` 收敛为只读信息（`workspace` / `project` / `doctor` / `mode`），新增 `GET /api/connect?ws=...`（沿用 `ws` 白名单校验，越界 403）。
- **Studio 瘦身**：导航「AI 任务」改名「交接指令」（收件箱输入与快捷句仍写 inbox、一键复制开工指令、最近 3 版摘要，去掉运行回合按钮、回合历史、run.log 轮询与 AI 可用性提示）；「环境与设置」改为只读展示 doctor、项目路径复制、通用 MCP 片段/开场提示/CLI 启动话术/CLI 命令序列（各带复制按钮）与 guided/free 模式切换；删除 `AI_UNAVAILABLE_TEXT` 与“必须先装 Claude Code”文案，改为“Claude Code、Cursor、Codex 等支持 MCP 的客户端，以及只会跑命令的 Agent 都能接”。总览/预览/版本/试玩与反馈/构建与导出 5 页不重做，只把引用 AI 回合的入口改为复制开工指令。
- **通用接入 `game-harness connect`**：新增 `connect [--workspace <dir>] [--json]`，同时输出给支持 MCP 的 Agent 的通用 `mcpServers.game-harness` 片段与开场提示，以及给只会跑命令的 Agent 的 `cli_prompt` / `cli_steps`；`--json` 结构 `{mcp:{server_name,entry},prompt,cli_prompt,cli_steps,workspace}`，无 `--workspace` 时取当前目录项目，不写死示例路径；`--help` 原「AI 协作」分组改名「Agent 接入」（studio / mcp / connect / round brief / round done）。
- **接入文档与 AGENTS**：新增 `docs/connect-agent.md`（唯一接入入口，按支持 MCP / 只会跑命令两类 Agent 分叉，末尾如实写明仅 Claude Code 2.1.337 走过真实闭环，其它未逐一实测）与 `docs/agent-quickstart.md`（纯命令行 0→首次验证命令序列、命令速查表含 `--json`、环境边界）；`AGENTS.md` 开头增加 CLI 兜底段（5 个最常用子命令）；`init` 只在缺失时创建单行 `CLAUDE.md`（`@AGENTS.md`），重复 `init` 幂等且不覆盖已有项目/AGENTS/用户 `CLAUDE.md`。
- **分发与非强制环境引导**：README 开头新增「获取」（`git clone` 或解压分享 zip；无需 `npm install`）；「安装」改三层：硬前提（Windows 10/11 + Node ≥22；真实 Unity 操作另需 Unity 6000.7.1f1 + 许可）→ 可选快捷安装（`setup` 或 Launcher 向导，先列清单、交互确认）→ 手动配置（`connect` 输出）；除真需要 Unity 的命令外 CLI 不因未运行 setup 而拒绝执行；`setup` 与 `runtime/manifest.json` 的既有 3 个客户端写入逻辑与 DSH 提示不变。
- **公开仓库整理**：`docs/archive/` 从跟踪树移除（历史保留在 git 中），文档与测试同步；新增 GitHub 公开仓库 `HaoyangSam/game-harness` 并推送主分支；推送前扫描跟踪文件无凭据/密钥文件。CI 首次远端运行见 `docs/verification.md` 的 1.2.0 节。
- **测试与文档**：168 条测试全部通过（157 条行为 + 11 条文档守护；上一轮 165 = 155 + 10）。`tests/studio-round.test.mjs` 7 → 3（删 5 条 AI 回合用例，新增 1 条已删路由 404 / 页面禁词 / API 表一致）；`tests/studio-app.test.mjs` 保持 10 条（AI bind 与 settings AI 用例改为 `/api/connect` 与只读 settings，新建项目测试用临时 `UNITY_EDITOR` 去掉对宿主机 Unity 的依赖）；新增 `tests/connect.test.mjs` 6 条；`tests/docs.test.mjs` 10 → 11 条。重写 `docs/studio.md`、`docs/getting-started.md`、`docs/README.md`、`README.md`、`QUICKSTART.md`；同步 `docs/cli-reference.md`、`docs/architecture.md`、`docs/workflow.md`、`docs/troubleshooting.md`、`docs/templates.md`、`docs/unity-bridge.md`、`docs/verification.md`；`docs/studio.md` API 表由 `tests/docs.test.mjs` 自动守护覆盖 `lib/studio.mjs` 全部 `/api/` 路由（19 个）。
- **版本与桥**：`package.json`、`runtime/manifest.json`（`harness.version`）、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 与 19 份活工程 `HarnessBridge.cs` 同步到 1.2.0（只改 `BridgeVersion` 字符串，活桥唯一 SHA-256 `E3ADBB5FA8614BD95928408E4B4CE3C574656B1F7816A5AFEA68521C166A58C7`）；历史快照保持 `0.7.23` 不变；工具数保持 40，编辑器桥 37 个动作、模板玩法代码、内容操作、REA、Sculta、导出逻辑未改；不新增 npm 依赖。
- **CI 首跑与修复**：首次推送（`2e24beb`）的 GitHub Actions 首跑失败，暴露三处测试环境依赖：无 Unity 环境下 `scaffoldUnityProject` 不写 `ProjectVersion.txt`（连带 `doctor --fix` 与 Studio 新建项目用例失败）以及 Windows 检出把 `.prefab` 的 LF 转成 CRLF 导致 SHA-256 断言失败。已修：`lib/scaffold.mjs` 在未检测到本机 Unity 时按 `runtime/manifest.json` 的 `unity.recommended` 写入 `ProjectVersion.txt`（无 Unity 环境也能完成 `init + scaffold`，`doctor --fix` 正常进入补桥分支）；`.gitattributes` 对 Unity 资产与 `.cs` 加 `-text` 保持原始字节；相关测试传入临时 `UNITY_EDITOR`；CI 工作流失败时输出 `::error` 测试块注解。复跑最终 `51950272950`（`faf2ba7`）全部步骤成功，详见 `docs/verification.md` 的「CI 首跑记录」。
- **已知边界**：真人浏览器点击 E2E 未做；干净 Windows（无 Node / 无 Unity）实测未做；Cursor / Claude Desktop / DeepSeek Harness / Codex 等其它客户端的真实 MCP 接入未逐一实测；未重跑真实 Unity 闭环（沿用 1.0.0 保留的 0.9.1 实跑证据）；不打 release 包、不新增 tag。

## 1.1.0（2026-12-26）

Studio 重做为多项目本地工作台（本地基线，不打 release 包）：

- **多项目工作台**：`game-harness studio` 不带 `--workspace` 进入项目首页（不再默认绑定当前目录），默认项目根目录 `%USERPROFILE%\Documents\GameHarnessGames`，新增 `--root <dir>` 覆盖；可新建项目（默认名「我的游戏」，survivor / tower / grid / rollball 4 个模板卡片，存放目录必须位于根目录内，复用 `initProject` + `scaffoldUnityProject`，已存在目录不覆盖）或打开已有项目（必须含 `.game-harness/project.json`）；最近打开存 `~/.game-harness/studio-recent.json`（最多 20 条，移除只删记录不删盘）。带 `--workspace <dir>` 仍直接绑定项目并兼容旧 API（不带 `ws` 的请求落到绑定项目）。
- **项目内 7 页工作台**：左侧固定导航 + 主区，hash 路由 `#/p/<absPath>/overview|preview|versions|playtest|ai|builds|settings`，顶部显示项目名 · 第 N 版 · 模板；页面为 总览（事实下一步提示条、关键事实卡、版本变更、最新截图与主操作）、预览（大图、与上一版对比滑杆/参考线、截图元数据）、版本（时间线、关联截图与反馈、每版回退到此快照）、试玩与反馈（启动计时、无评分的文字反馈、历史列表）、AI 任务（快捷句只写收件箱、复制指令、运行 AI 回合、回合历史与运行中轮询）、构建与导出（运行 EditMode 测试 / Windows 构建、最近 20 条任务、导出 zip 与导出历史）、环境与设置（doctor、接入 AI 面板、当前项目路径复制、AI 命令读写与测试、guided/free 模式仅用户确认切换）。
- **服务端与安全边界**：仅监听 `127.0.0.1`；项目内 API 统一 `?ws=<绝对路径>`，后端只接受绑定项目、最近列表或 root 下有效项目，其它路径 403 `WS_FORBIDDEN`，首页模式缺少 `ws` 返回 400 `WS_REQUIRED`；不提供删除项目目录接口。新增/调整端点全部写入 `docs/studio.md` 的 HTTP API 表并由 `tests/docs.test.mjs` 守护覆盖。AI 客户端 MCP 配置写入只在用户点击按钮后调用 `applyMcpConfigs`（改前备份、幂等）；`ai.json` 非法 JSON 时 409 拒绝保存且不覆盖；工作模式切换仅用户触发。
- **前端零依赖**：单页 inline HTML/CSS/JS，不引入 npm 依赖、CDN 或外部字体，去掉背景 canvas 动画；1024 宽可用，按钮/输入键盘可达，错误统一在顶部提示条；所有页面有空状态；文案通过禁用词守护（无评分、无旧阶段/模拟术语）。
- **测试与文档**：165 条测试全部通过（155 条行为测试 + 10 条文档守护测试）：原 154 条保持通过（仅同步桥版本断言字符串），新增 `tests/studio-app.test.mjs` 10 条（无 ws / 越界 ws 拒绝、`--workspace` 旧 `/api/state` 兼容、临时 root 项目发现与真实新建 tower 项目、打开非项目 4xx、recent 读写/移除不删盘/上限、jobs/rounds/exports 只读结构、AI bind 临时 HOME 备份与幂等、settings 往返与非法 JSON 拒绝、`GET /` 首页与 7 项导航），`tests/docs.test.mjs` 新增 1 条 Studio API 表覆盖守护（10 条）。重写 `docs/studio.md`（项目模型、7 页说明、完整 API 表、安全边界与未验证项），同步 README / getting-started / workflow / cli-reference / templates / unity-bridge / architecture / verification，`--help` 的 studio 行说明「不带 --workspace 进项目首页」。
- **版本与桥**：`package.json`、`runtime/manifest.json`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 与 19 份活工程 `HarnessBridge.cs` 同步到 1.1.0（只改版本字符串，活桥唯一 SHA-256 `9116AC77400949C13E695D921D67D79B2088B17620DBBEE11FF04E96FCF8E4CB`）；历史快照保持不变，编辑器桥 37 个动作与模板玩法代码未改。
- **已知边界**：真人浏览器点击 E2E 本轮未做（接口与页面骨架由自动测试与临时 HOME/root 实跑覆盖）；干净 Windows（无 Node / 无 Unity）实测本轮未做；真实 winget / Unity Hub 无头安装、Cursor / Claude Desktop 真实接入未实测；GitHub 远端暂未建立，CI 首次远端运行待建库后自动执行；未重跑真实 Unity 闭环（沿用 1.0.0 保留的 0.9.1 实跑证据，1.1.0 仅同步版本字符串并由同步测试核对）；不打 release 包。

## 1.0.0（2026-12-26）

剥离玩具化后的工具层基线（本地基线，不打 release 包）：

- 工具层基线：40 个 MCP 工具、37 个受控编辑器动作、`game-harness setup` 组件引导（含 `--fix` 交互确认与 `--yes` 语义），CLI / MCP / 编辑器桥共用同一核心实现。
- 真实 Claude Code → MCP → 真实 Unity 完整闭环实测通过：临时 HOME + `examples/tower-slice` 完整副本，`game_tune_wave` 第 2 波 `hpScale` 1.1 → 1.3（不跳 Unity），EditMode 13/13、Windows 构建成功、截图落盘、`game_version_add` 记录第 4 版；证据见 `docs/e2e-mcp.md`。真实 `~/.claude.json` 哈希前后一致，临时目录已清理。
- 文档 / 测试 / CI 基线：154 条测试全部通过（145 条行为 + 9 条文档守护）；10 个高频 MCP 工具契约、4 个模板 README、89 个源码错误码表；`.github/workflows/ci.yml` 本地最小 YAML 解析与结构校验通过（Windows + Node 22，`npm run check` / `npm test`）。
- 收尾修正：`--help` 的 `setup` 行补充确认语义并控制在 110 列内；`grid` 模板及现行文档统一为「2D 格子肉鸽模板」，清理「回归模板 / 回归工程」旧称（archive 保持原样）。
- 版本与 19 份活工程 `HarnessBridge.cs`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 同步到 1.0.0（活桥唯一 SHA-256 `DED663DB8927B04D586EED3339AC9ADC6A62935A2C305E42D7EA64250CE5AE98`）；历史快照不变，编辑器桥 37 个动作不变；打本地 annotated tag `v1.0.0`。
- 已知边界：干净 Windows（无 Node / 无 Unity）实测本轮未做（不阻塞 1.0.0）；GitHub 远端暂未建立，CI 首次远端运行待建库后自动执行；真实 winget / Unity Hub 无头安装、Cursor / Claude Desktop 真实接入未实测；不打 release 包。

## 0.9.1（2026-12-24）

MCP 端到端验证与工具契约版本（本地基线，未打 release 包）：

- 修复 `setup` 确认语义：`--fix`（默认）在交互终端先逐项打印变更清单并询问一次 `确认执行以上 N 项变更？[y/N]`（默认 `N`），只有 `y` / `yes` 才执行；取消则不做变更并退出 2。非 TTY 且未加 `--yes` 时不做任何变更、退出 2 并输出「非交互环境需要 --yes」（`--json` 仍输出可解析 JSON）。`--yes` 跳过确认直接执行；`--check` / `--dry-run` 不询问、不执行，`--dry-run` 的计划动作带 `planned: true`。启动器向导保持逐步交互，调用执行时传 `yes: true`，不会卡在确认问句。
- 在临时 HOME 下完成真实 Claude Code（2.1.337）MCP 端到端实跑：`setup` 写入配置并幂等；headless 会话成功调用 `game_project_get`、`game_content_validate`、`game_unity_inspect`，并确认 40 个 MCP 工具加载；在 `examples/tower-slice` 临时副本上经 `game_tune_wave` 改动第 1 波出怪数量（5 → 4）且校验通过；真实 `~/.claude.json` 前后哈希一致。过程与边界记录在 `docs/e2e-mcp.md`。
- 新增 `tests/mcp.test.mjs` 协议级测试：直接 spawn `mcp` 服务，stdio 走 `initialize` → `tools/list`（40 个工具与 `tools.mjs` 对拍）→ `tools/call` 状态/初始化/内容改动；内容工具 `game_tune_wave`、`game_add_enemy`、`game_add_upgrade`、`game_add_tower` 增加可选 `skip_unity` / `skip_screenshot` 参数（默认 false，等价 CLI `--no-unity` / `--no-shot`，工具数保持 40）。
- 文档：`docs/mcp-reference.md` 增加 10 个高频工具完整契约（用途、必填/可选参数、返回关键字段、相关错误码与最小调用示例），其余 30 个保留一行摘要；4 个模板目录各加 `README.md`；`docs/troubleshooting.md` 顶部增加错误码表；`docs/cli-reference.md` 与 `docs/getting-started.md` 写明确认语义。
- 版本与 19 份活工程 `HarnessBridge.cs`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 同步到 0.9.1（活桥唯一 SHA-256 `91778B3A121BAC626A8305FC10F40F3295668A4D3BA4071E62870B4E7E5D0AA1`），历史快照不变，编辑器桥 37 个动作不变；`docs/verification.md` 与 README 验证状态补充真实 MCP E2E 与未验证边界。

## 0.9.0（2026-12-24）

组件引导版本（本地基线，未打 release 包）：

- 新增 `game-harness setup [--check] [--fix] [--dry-run] [--json] [--yes] [--workspace <dir>]`，检测并准备机器级组件（Node、Unity Hub、Unity Editor 6000.7.1f1、Unity 许可提示、AI 客户端接入与模板），默认 `--fix`；退出码 0 / 2 / 1 对应就绪 / 需人工 / 失败或参数错误。
- 新建 `lib/setup.mjs` 统一检测、计划与执行；`launcher/launcher-core.mjs` 的向导、状态与 Node 引导改为复用该实现，`GameHarnessLauncher.cmd` 的无 Node 自举逻辑保持不变。
- Node ≥ 22：复用 `runtime/manifest.json` 官方 MSI 下载与 SHA-256 校验，哈希不符立即终止且不调用安装器；Unity Hub：优先 `winget` 官方安装，否则给出官方下载链接与手动步骤；Unity Editor：有 Hub 时执行官方无头安装，changeset 取清单或 Unity 官方 Release API，查询失败转手动步骤且不拼接下载地址。
- Unity 许可只检测提示，不自动登录或绕过；AI 客户端复用现有 MCP 配置写入（改前备份、幂等），不安装客户端本体，DeepSeek Harness 只给官方插件提示；模板检查只报告缺失，不自动下载。
- 修复 P0 遗留：`playtest add/list` 移入帮助的「快照与版本」组，`round brief/done` 移入「AI 协作」组，`intent list` 描述改为按模板列出内容操作；README 与 `docs/mcp-reference.md` 的 MCP 启动命令改用仓库绝对路径占位写法。
- 文档新增组件引导流程与故障排查；`docs/getting-started.md` 重写为组件引导 → 项目初始化 → 接入 AI 工具；版本与 19 份活工程 `HarnessBridge.cs` 同步到 0.9.0，编辑器桥 37 个动作不变。

## 0.8.0（2026-12-24）

破坏性清理版本（本地基线，未打 release 包）：

- 移除机器人试跑、试玩评分与阶段徽章：删除 `lib/sim.mjs`、`lib/tower-sim.mjs`、`lib/modules.mjs`、`modules/`、模板与示例中的 BotSim 测试、`examples/*/.game-harness/sim` 与 `modules.json` 以及旧文档 `docs/modules.md`、`docs/sim.md`。
- 移除模组 CLI / 工具 / Studio 展示；模板探测迁移到 `lib/templates.mjs`。
- Studio 改为版本变更与工程事实视图（最近测试、最近构建、最新预览、可导出、当前版本）；试玩只收集文字反馈与可选的游玩分钟数。
- 版本差异、round brief 与 AI 回合提示词去除评分、机器人试跑与口语化旧词；CLI 帮助与 MCP 工具描述统一为专业表述。
- 工具数 42 → 40；编辑器桥动作保持 37 个，活工程 `HarnessBridge.cs` 统一为 0.8.0。
- 测试拆分为 9 个领域测试文件与共享 helper，并新增文档守护测试（共 127 条测试）。
- 文档重写为 `README.md`、`QUICKSTART.md`、`docs/*`；历史文档归档到 `docs/archive/`。
- 新增 GitHub Actions（Windows + Node 22）与 `CONTRIBUTING.md`。

## 0.7.x（摘要）

- **0.7.23**：UI 画布与布局动作（37 动作）；Studio 固定阶段与截图归属；机器人试跑；一键启动器与文档清理。
- **0.7.22**：Play Mode 运行态预览 `capture_runtime_preview`。
- **0.7.21**：动画片段读写与预览采样参数。
- **0.7.20**：预制体读取与批处理编辑。
- **0.7.19**：网格编辑闭环（不可读网格复制与引用刷新）。
- **0.7.18**：参数化预览（自定义相机、光照、透明背景）。
- **0.7.17**：网格属性与顶点编辑。
- **0.7.16**：渲染器材质槽读写与预览边界补齐。
- **0.7.15**：网格拓扑编辑与场景/资产预览。
- **0.7.14**：网格资产读取与几何编辑。
- **0.7.13**：材质属性读写。
- **0.7.12**：PlayMode 测试预设与按任务隔离 XML。
- **0.7.11**：外部工程验证与二进制 inspect 边界。
- **0.7.10**：证据链与任务监管；grid-content 严格校验；Sculta 与 APK 加固。
- **0.7.9**：组件字段与批量预制体。
- **0.7.8**：场景对象编辑。
- **0.7.7–0.7.5**：批量搭建、3D 程序化网格与 Sculta 道具探针。
- **0.7.4**：内容数据化与项目上下文导出。
- **0.7.3**：只读 inspect 诊断与外部工程验证。
- **0.7.2**：APK 只读清点与开源调研。