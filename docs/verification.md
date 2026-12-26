# 验证说明

## 1.2.0 验证范围

1.2.0 把 Game Harness 定位收紧为通用工具层（不是 Agent 调度器）：Studio 不再内嵌或调用任何 AI，不保存 AI 命令、不执行 AI 回合、不绑定某个 Agent；新增通用 `connect` CLI 与两类 Agent 接入文档（支持 MCP 的客户端、只会跑命令的 Agent）；`AGENTS.md` 增加 CLI 兜底段并生成 `CLAUDE.md` 别名；README 按「获取 / 安装三层」重写；早期内部过程记录目录已从公开树移除；GitHub 公开仓库已创建并推送。本轮不碰编辑器桥 37 个动作、模板玩法、内容操作、REA、Sculta、导出逻辑，桥只同步 `BridgeVersion` 字符串。

- **自动检查**：`npm run check` 退出码 0；`npm test` 实测 **168 条全部通过**（157 条行为测试 + 11 条文档守护测试；上一轮 1.1.0 为 165 条 = 155 行为 + 10 文档）。变化：`tests/studio-round.test.mjs` 7 → 3 条（删 5 条 AI 回合用例，新增 1 条 v6：5 个已删路由 404、页面不含 `claude -p` / `AI 命令` / `运行回合`、`handoff_instruction` 结构、`docs/studio.md` API 表与 `studio.mjs` 路由一致）；`tests/studio-app.test.mjs` 保持 10 条（删除 AI bind 与 settings AI 往返，改为 `GET /api/connect` 结构/越界与只读 settings 用例，并把新建项目的 `UNITY_EDITOR` 固定到临时假可执行文件，避免 CI 因未装 Unity 缺 `ProjectVersion.txt` 而误报）；新增 `tests/connect.test.mjs` 6 条（`buildConnectInfo` / `formatConnectInfo` / CLI `--json` 与 Windows 转义 / 无 `--workspace` 用 cwd / 非法 workspace 与未知 flag / `AGENTS.md` CLI 兜底与 `CLAUDE.md` 缺失才建、已有不覆盖、重复 init 幂等）；`tests/docs.test.mjs` 10 → 11 条（原归档目录守护改为公开树无内部过程记录目录且当前文档不引用；新增 `connect-agent.md` / `agent-quickstart.md` 存在且 README 链接；Studio API 表覆盖守护要求 ≥19 个路由且 5 个已删路由不在源码）；`tests/core.test.mjs`、`tests/snapshots-studio.test.mjs`、`tests/setup.test.mjs` 同步 init 幂等、`state` 字段与「Agent 接入」帮助分组断言；桥版本断言同步到 1.2.0。
- **版本与桥**：`package.json`、`runtime/manifest.json`（`harness.version`）、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 与 19 份模板/探针/活工程 `HarnessBridge.cs` 全部为 `1.2.0`（桥只改 `BridgeVersion` 字符串）；19 份活桥唯一 SHA-256 为 `E3ADBB5FA8614BD95928408E4B4CE3C574656B1F7816A5AFEA68521C166A58C7`；21 份历史快照保持 `0.7.23`；工具数保持 40，编辑器桥 37 个动作未改。
- **纯 CLI 流程实跑（已实测通过，临时目录 `%TEMP%\gh-v12-cli-b1af59b4`，无 MCP、不启动 Studio）**：`init --workspace <tmp> --name 验收项目 --genre survivor --core-loop 自动攻击与升级 --slice-minutes 12` 退出码 0（生成 `.game-harness/project.json`、`AGENTS.md`、`CLAUDE.md`（`@AGENTS.md` 单行）等）；`round brief --workspace <tmp> --json` 退出码 0（输出 `schema` / `version_number: 0` / `inbox.pending_count: 0` / `instruction`）；`tool game_project_get --workspace <tmp>` 退出码 0（输出项目、模式、检查点、任务统计）；`version add --workspace <tmp> --title 第 1 版 --summary 完成纯 CLI 初始化与首版记录` 退出码 0（记录第 1 版并自动存为第 1 版快照）。
- **`connect --json` 实跑（已实测通过，同一临时项目）**：退出码 0；顶层键 `mcp,prompt,cli_prompt,cli_steps,workspace`；`mcp.server_name=game-harness`、`mcp.entry={"command":"node","args":["C:\\Users\\admin\\Documents\\game-harness\\bin\\game-harness.mjs","mcp","--workspace","<tmp>"]}`（stdout 为合法 JSON，Windows 反斜杠已转义）；`prompt` 含 `game_project_get` / `game_round_brief` / `AGENTS.md` / `job 证据` / `不评价游戏`；`cli_prompt` 指向仓库 `docs/agent-quickstart.md` 与项目内 `AGENTS.md`；`cli_steps` 7 条、首条为 `node "<repo>\\bin\\game-harness.mjs" doctor --workspace "<tmp>"`。非法 workspace（不存在的目录）：`connect --workspace <tmp>\\not-a-project --json` 退出码 1，输出 `Game Harness error [NOT_FOUND]: workspace 目录不存在：<路径>`。
- **Studio 实跑（已实测通过，临时 HOME + 临时 root，结束后已清理 `cleaned: true`）**：`studio --no-open --port 0 --root <tmp>`（无 workspace）：`GET /` 200（69,987 字节），`data-nav` 7 个且「总览 / 预览 / 版本 / 试玩与反馈 / 交接指令 / 构建与导出 / 环境与设置」全部出现；页面不含 `claude -p`、`AI 命令`、`运行回合`、`必须先装 Claude Code`、`AI 任务`、`把当前项目写入 MCP 配置`、`AI_UNAVAILABLE_TEXT`，含允许示例句「Claude Code、Cursor、Codex 等支持 MCP 的客户端，以及只会跑命令的 Agent 都能接」；`GET /api/projects` 200（`root` 为临时 root、`projects: []`、`templates: [survivor,tower,grid,rollball]`）。`POST /api/projects` 新建 tower 项目「验收塔防」返回 201，实际生成 `.game-harness/project.json`、`.game-harness/tasks.json`、`AGENTS.md`、`CLAUDE.md`（内容 `@AGENTS.md\n`）、`docs/`、`UnityProject/Assets/Game/Resources/tower-content.json`、`UnityProject/Assets/GameHarness/Editor/HarnessBridge.cs`（`BridgeVersion = "1.2.0"`）等；本机装有 Unity，`ProjectVersion.txt` 按检测版本生成；无 Unity 时 `scaffoldUnityProject` 按 `runtime/manifest.json` 的 `unity.recommended`（`6000.7.1f1`）写入目标版本（GitHub Actions 无 Unity 环境已验证）；再次 `GET /api/projects` 列出 1 个项目且 `name=验收塔防`、`template=tower`、`template_label=塔防`、`recent=true`、`version_number=0`。`GET /api/state?ws=<新项目>` 200：`handoff_instruction` 含「先调 game_round_brief / game_project_get 再动手」，响应无 `round`、无 `ai_instruction`；`GET /api/connect?ws=<新项目>` 200：`mcp.server_name=game-harness`、`mcp.entry.args` 指向仓库与项目绝对路径、`cli_steps=7`、`cli_prompt` 含 `agent-quickstart.md`；越界 `ws` 的 `/api/connect` 403 `WS_FORBIDDEN`。5 个已删路由 `POST /api/round/run`、`GET /api/rounds`、`POST /api/settings/ai`、`POST /api/settings/ai/test`、`POST /api/ai/bind` 均返回 404 `{ok:false}`；`.game-harness/studio/ai.json` 与 `.game-harness/studio/rounds/` 均未生成。
- **残留扫描（已实测通过）**：对 `lib/`、`bin/`、`launcher/`、`scripts/` 的跟踪源码执行 `Select-String -Pattern 'claude -p|ai\\.json|round/run|/api/rounds|GH_AI_CMD|DEFAULT_AI_COMMAND|/api/ai/bind|settings/ai'` 零命中（并已删除会 spawn `claude` 的历史脚本 `scripts/baseline-trial.mjs` 及 `npm run check` 中对应行）；其余 `spawn` 调用分别属于后台 job runner、preview 截图、REA/Sculta 外部工具、打开 exports/浏览器与 setup 安装，不属于 Studio AI 执行。`docs/` 中描述已删除路由、历史验证与接入说明的 `ai.json` / `round/run` 字样、`tests/` 中断言禁词与 404 的字样属合理保留。
- **公开仓库与 CI**：公开仓库 `https://github.com/HaoyangSam/game-harness`（public，owner `HaoyangSam`，未建 release、未打新 tag，本地保留 `v1.0.0` tag）。早期内部过程记录目录已从跟踪树移除并保留 git 历史；推送前检查见下文。GitHub Actions 首跑结果：见本节末尾「CI 首跑记录」。
- **未验证 / 没做（1.2.0）**：真人浏览器点击 E2E（仅以页面 HTML、脚本 `new Function` 与 API 实跑覆盖）；干净 Windows（无 Node / 无 Unity）实测；Cursor / Claude Desktop / DeepSeek Harness 的真实 MCP 接入（本轮只确保 `connect` 输出与既有配置写入测试，不逐一实测）；其它支持 MCP 的客户端（Codex 等）真实接入未逐一实测——目前只有 Claude Code 2.1.337 走过真实闭环（见 [e2e-mcp.md](e2e-mcp.md)），文档不宣称覆盖全部客户端；未重跑真实 Unity 编译/测试/构建/截图闭环（沿用 1.0.0 保留的 0.9.1 实跑证据，1.2.0 只改版本字符串与文档/Studio/connect）；1.2.0 未打 release 包，未新增 tag。

### CI 首跑记录（GitHub Actions，windows-latest + Node 22）

- **首跑 `51949079367`（`2e24beb`，2026-12-26 12:40:25 UTC）失败**：`Syntax and template checks` 通过，`Unit and docs tests` 失败。GitHub Actions 日志接口需认证，故在 CI Workflow 增加失败摘要注解（`::error`）；注解显示 3 个失败用例，均为测试依赖本机 Unity 或 Windows CRLF 检出，而非 1.2.0 功能回归：
  1. `tests/launcher-intents.test.mjs` 的 `doctor --fix` 用例：无 Unity 时 `scaffoldUnityProject` 不写 `ProjectVersion.txt`，`doctorFix` 因此把已有工程误判为缺少 Unity 工程，未走补桥分支；`doctor --fix` CLI 也因缺 Unity 返回退出码 1 而测试写死 0。
  2. `tests/studio-app.test.mjs` 的 `POST /api/projects` 用例：断言 `UnityProject/ProjectSettings/ProjectVersion.txt`，无 Unity 的 runner 不生成该文件。
  3. `tests/unity-animation-ui.test.mjs` 的 `Gate.prefab` SHA-256 断言：Windows runner 检出时把 LF 转成 CRLF，原始字节哈希变化（`478B4B...` ≠ `0F7EF4...`）。
- **修复**：
  - `lib/scaffold.mjs`：当没有检测到本机 Unity 时，按 `runtime/manifest.json` 的 `unity.recommended`（当前 `6000.7.1f1`）写入 `ProjectVersion.txt`，使无 Unity 环境也能完成 `init + scaffold`，`doctor --fix` 正确进入补桥分支；检测到 Unity 时仍用检测版本。
  - `.gitattributes`：为 `*.prefab` / `*.unity` / `*.anim` / `*.mat` / `*.controller` / `*.asset` / `*.meta` / `*.cs` 添加 `-text`，Unity 资产与 C# 源码按原始字节检出（本地新克隆核对 `Gate.prefab` SHA-256 `0F7EF4F9...`、`RuntimeLab.unity` SHA-256 `FF2D5C3A...`，CRLF 数均为 0；19 份活桥哈希保持 `E3ADBB5F...`）。
  - `tests/studio-app.test.mjs`、`tests/launcher-intents.test.mjs`：`POST /api/projects` 用临时 `UNITY_EDITOR` 假可执行文件；`doctor --fix` 测试为 bare 工程和 CLI 进程传临时 `UNITY_EDITOR`，不再依赖宿主是否安装 Unity。
  - `.github/workflows/ci.yml`：`npm test` 步骤保留原命令并捕获输出，失败时把 `not ok` 块以 `::error` 输出到检查注解；`tests/docs.test.mjs` 的 CI 守护同步允许该写法。
- **复跑结果**：`51949458201`（`f34c4f8`）仍因 `doctor --fix` 用例失败；`51949683824`（`5ae4c1c`）注解定位到上述 3 个失败；修复后 `51950020249`（`87be418`）只剩 `doctor --fix` CLI 退出码断言（缺 Unity 返回 1），补传临时 `UNITY_EDITOR` 后，**`51950272950`（`faf2ba7`，2026-12-26 12:52:20 UTC）成功**：`job test conclusion=success`，5 个执行步骤（Set up job、checkout、setup-node、Syntax and template checks、Unit and docs tests）全部 `success`。`https://github.com/HaoyangSam/game-harness/actions/runs/51950272950`。首次远端运行失败已真实记录并修复复跑通过。

## 1.1.0 验证范围（历史）

1.1.0 把 Studio 重做为多项目本地工作台（项目首页 + 新建/打开/切换项目 + 7 个页面），只改产品流程与 Studio 前后端、文档/测试与版本同步；编辑器桥 37 个动作、模板玩法代码与 `examples/**/.game-harness/snapshots/` 历史快照未改。本轮验证以 Node 测试、静态检查、本机临时 HOME/root 实跑与版本/桥同步检查为主；按负责人要求，本轮未重跑 Claude Code 或 Unity 闭环。

- `npm run check` 退出码 0；`npm test` 实测 **165 条全部通过**（155 条行为测试 + 10 条文档守护测试）。较 1.0.0 的 154 条（145 条行为 + 9 条文档）新增 11 条：`tests/studio-app.test.mjs` 10 条行为测试 + `tests/docs.test.mjs` 1 条 Studio API 表覆盖守护（`tests/docs.test.mjs` 9 → 10 条）；其余既有测试文件断言未改，仅 `tests/unity-animation-ui.test.mjs` 与 `tests/unity-scene-assets.test.mjs` 同步硬编码的桥版本断言字符串。
- **新增 `tests/studio-app.test.mjs`（10 条）覆盖**：`GET /` 项目首页骨架与 7 个导航项且无禁用词；首页模式无 `ws` 访问项目 API 返回 400、非法/越界 `ws` 返回 403；`--workspace` 绑定模式旧 `/api/state` 仍 200 且不含 `stage`/`sim`；CLI `studio --no-open --port 0 --root <tmp>` 无 workspace 进入首页并 `/api/projects` 200；临时 root 项目发现与元数据；`POST /api/projects` 真实走 init + scaffold 建立 tower 项目（校验 `UnityProject/ProjectSettings/ProjectVersion.txt` 与 `UnityProject/Assets/Game/Resources/tower-content.json`）、重名 409 不覆盖、越界/非法名/非法模板 400、默认名「我的游戏」；`POST /api/projects/open` 非项目目录 4xx；recent 读写/移除不删盘/上限 20；jobs/rounds/exports 只读结构；AI bind 临时 HOME 备份/幂等/指向当前 ws 且真实 `~/.claude.json` 前后哈希一致；settings 往返、`--version` 测试、mode 切换与非法 `ai.json` 409 不覆盖。`tests/docs.test.mjs` 新增守护：`lib/studio.mjs` 中全部 `/api/` 路由字符串必须被 `docs/studio.md` 的 HTTP API 表覆盖（当前 23 个路由，表格完整）。
- **本机实跑（已实测通过，临时 HOME + 临时 root，结束后已清理）**：
  - `studio --no-open --port 0 --root <tmp>`（无 workspace，临时 HOME）：`GET /` 200 且含「项目首页 / 新建项目 / 打开已有项目 / 最近打开」与 7 个导航项（`data-nav` 7 个）；`GET /api/projects` 200（`root` 指向临时 root、`projects: []`、`templates` 4 个：survivor / tower / grid / rollball）。
  - `POST /api/projects` 真实新建 tower 项目「验收塔防」返回 201，实际生成目录含 `.game-harness/`、`AGENTS.md`、`UnityProject/`、`docs/`；核对 `.game-harness/project.json` 存在、`UnityProject/ProjectSettings/ProjectVersion.txt` 首行为 `m_EditorVersion: 6000.7.1f1`、`UnityProject/Assets/Game/Resources/tower-content.json` 存在、`UnityProject/Assets/GameHarness/Editor/HarnessBridge.cs` 为 `BridgeVersion = "1.1.0"`；随后 `GET /api/projects` 列出 1 个项目且该项 `name=验收塔防`、`template=tower`、`template_label=塔防`、`recent=true`、`version_number=0`。
  - `POST /api/projects/open` 对非项目目录返回 400 `NOT_A_PROJECT`（缺少 `.game-harness/project.json`），且不写入 recent。
  - `studio --no-open --port 0 --root <tmp> --workspace examples/survivor-slice`（临时 HOME）：旧 `GET /api/state` 返回 200 `ok: true`，`workspace` 为仓库 `examples/survivor-slice` 绝对路径，响应不含 `stage` / `sim` 字段，含 `next_steps`；仅只读访问，未改动示例目录。
  - AI bind（临时 HOME 预置旧 `~/.claude.json` 与 `.claude` 目录，指向旧 workspace）：第一次 `POST /api/ai/bind?ws=<新建项目>` 返回 200，`claude_code` 结果 `status: "updated"`、生成改前备份 `.claude.json.bak-2026-12-26T11-28-55-824Z`、`points_to_current=true`、`config_status=current`，原 `theme: "dark"` 与 `mcpServers.other` 保留；第二次调用 `status: "unchanged"`、`backup: null`，备份文件仍为 1 个；其余未安装客户端（Claude Desktop / Cursor / DeepSeek Harness）均 `skipped`。真实 `C:\Users\admin\.claude.json` 运行前、运行后与清理后 SHA-256 均为 `0dde3b12ecb32a8891b848ccfda2f8df7340525e0b9cdd743483abfab93c2876`，未改动。
  - 清理：临时目录 `gh-p4-accept-PX7VKW`（含临时 HOME、临时 root、临时 plain、新建 tower 项目）已删除（`tempCleaned: true`）；本轮实跑脚本放在会话工作区，不在仓库内。
- **文档 / 决策记录**：README「边界与非目标」与本节均写明——干净 Windows（无 Node / 无 Unity）实测本轮未做（已知边界，不阻塞 1.1.0）；GitHub 远端暂未建立，CI 首次远端运行待建库后自动执行。`--help` 的 studio 行说明「不带 --workspace 进项目首页」；`docs/studio.md` 重写并覆盖完整 HTTP API 表；README / getting-started / workflow / cli-reference / templates / unity-bridge / architecture / docs/README 同步到 1.1.0 与多项目工作台口径。
- **版本与桥**：`package.json`、`runtime/manifest.json`（`harness.version`）、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 与 19 份模板/探针/活工程 `HarnessBridge.cs` 全部为 `1.1.0`（桥只改 `BridgeVersion` 字符串），活桥唯一 SHA-256 为 `9116AC77400949C13E695D921D67D79B2088B17620DBBEE11FF04E96FCF8E4CB`；`examples/**/.game-harness/snapshots/` 的 21 份历史副本保持 `0.7.23` 未改动；工具数保持 40，编辑器桥 37 个动作未改；同步测试通过。
- **历史闭环证据引用**：1.0.0 保留的真实 Claude Code → MCP → Unity 完整闭环记录见 [e2e-mcp.md](e2e-mcp.md) 的「真实 AI → Unity 完整闭环（v1.0.0 前）」章节：`game_tune_wave` 第 2 波 `hpScale` 1.1 → 1.3，EditMode `job-my1mjz9v-6adf` 13/13 通过，Windows 构建 `job-my1ml4h8-5ced` passed，截图 `tower-tune_wave-2026-12-24T13-57-41-845Z.png`，`game_version_add` 记录第 4 版（快照 10），真实 `~/.claude.json` 前后哈希一致。1.1.0 未重跑该闭环。

### 1.1.0 未验证 / 没做

- **真人浏览器点击 E2E 未做**：本轮未用真实浏览器逐页点击验证新 Studio 的 7 个页面与项目首页交互（仅以 Node 测试、CLI 实跑、`GET /` HTML 骨架检查与临时 HOME/root API 实跑覆盖）。
- **干净 Windows（无 Node / 无 Unity）实测本轮未做**：已知边界，不阻塞 1.1.0。
- **真实 `winget` / Unity Hub 无头安装未实测**：本机不为测试真实装卸 Unity，需 VM 或管理员环境补测。
- **Cursor / Claude Desktop 真实配置写入与连接未实测**：本轮仅验证临时 HOME 下的 Claude Code 配置写入（`updated` → `unchanged` 幂等）与未安装客户端跳过逻辑。
- **GitHub 远端暂未建立**：CI 首次远端运行待建库后自动执行；未打 release 包，未推送远端。
- **1.1.0 未重跑真实 Unity 闭环与编辑器桥动作**：接受 1.0.0 保留的真实闭环证据；1.1.0 只同步桥版本字符串，未改桥动作、模板玩法代码与 Studio 之外的逻辑。

## 1.0.0 验证范围（历史）

1.0.0 是工具层基线版本：40 个 MCP 工具、37 个受控编辑器桥动作、`game-harness setup` 组件引导、真实 Claude Code → MCP → Unity 完整闭环，以及文档 / 测试 / CI 基线。本轮验证以 Node 测试、静态检查、工作树内既有真实闭环证据核对与版本 / 桥同步检查为主；按负责人要求，本轮未重跑 Claude Code 或 Unity 闭环。

- `npm run check` 退出码 0；`npm test` 实测 **154 条全部通过**（145 条行为测试 + 9 条文档守护测试）。较 0.9.1 的 153 条（145 条行为 + 8 条文档）新增 1 条 `tests/docs.test.mjs` CI 工作流守护测试（`tests/docs.test.mjs` 8 → 9 条）；`tests/setup.test.mjs` 保持 23 条，补充 setup 帮助行确认语义与 ≤110 列断言；其余测试同步到 1.0.0 桥版本断言。
- **真实 Claude Code → MCP → 真实 Unity 完整闭环（已验证，见 [e2e-mcp.md](e2e-mcp.md) 的「真实 AI → Unity 完整闭环（v1.0.0 前）」章节）**：Claude Code 2.1.337 在临时 HOME 下经 `game_tune_wave` 改动 `examples/tower-slice` 临时副本第 2 波 `hpScale` 1.1 → 1.3（不带 skip 参数）；EditMode `job-my1mjz9v-6adf` **13/13 通过**（exit 0，53,235 ms），Windows 构建 `job-my1ml4h8-5ced` passed（exit 0，48,880 ms，生成 `GameHarness.exe`），截图落盘 `tower-tune_wave-2026-12-24T13-57-41-845Z.png`（53,024 字节），随后 `game_version_add` 记录第 4 版（快照 10，2 条摘要）；Claude 退出码 0，总耗时 112,598 ms；真实 `C:\Users\admin\.claude.json` 运行前后 SHA-256 均为 `0DDE3B12ECB32A8891B848CCFDA2F8DF7340525E0B9CDD743483ABFAB93C2876`，临时沙箱与进程已清理。该闭环实跑时仓库版本为 0.9.1；随后仅将版本字符串同步到 1.0.0，未重跑 Unity 闭环。
- `--help` 的 `setup` 行已补充确认语义并控制为 110 列；`grid` 模板与现行文档中的旧称已清理为「2D 格子肉鸽模板」；4 个模板 README、10 个高频工具契约与 `docs/troubleshooting.md` 89 个错误码表保持通过文档守护。
- 版本与桥：`package.json`、`runtime/manifest.json`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 与 19 份模板/探针/活工程 `HarnessBridge.cs` 全部为 `1.0.0`，活桥唯一 SHA-256 为 `DED663DB8927B04D586EED3339AC9ADC6A62935A2C305E42D7EA64250CE5AE98`；历史快照保持不变；工具数保持 40，编辑器桥 37 个动作未改；同步测试通过。
- CI 与决策记录：`.github/workflows/ci.yml` 经本地最小 YAML 子集解析与结构断言通过（`windows-latest`、Node 22、`npm run check`、`npm test` 共 4 步），并由 `tests/docs.test.mjs` 守护；本地 `npm run check` / `npm test` 全绿。GitHub 远端暂未建立，CI 首次远端运行待建库后自动执行；干净 Windows（无 Node / 无 Unity）实测本轮未做（已知边界，不阻塞 1.0.0）。

### 1.0.0 未验证 / 没做

- **干净 Windows（无 Node / 无 Unity）实测本轮未做**：已知边界，不阻塞 1.0.0。
- **真实 `winget` / Unity Hub 无头安装未实测**：本机不为测试真实装卸 Unity，需 VM 或管理员环境补测。
- **Cursor / Claude Desktop 真实配置写入与连接未实测**：本轮只验证 Claude Code CLI（真实 MCP E2E）与临时配置写入。
- **GitHub 远端暂未建立**：CI 首次远端运行待建库后自动执行；未打 release 包（仅本地 annotated tag），未推送远端。
- 1.0.0 版本未重跑真实 Unity 完整闭环（闭环在 0.9.1 上实测通过，1.0.0 仅同步版本字符串并由同步测试核对）。

## 0.9.1 验证范围（历史）

0.9.1 修复 `setup` 确认语义，补齐真实 Claude Code MCP 端到端验证、MCP 协议级测试、10 个高频工具契约、4 个模板上手 README、错误码表，并同步 0.9.1 版本与编辑器桥。本轮验证以 Node 测试、静态检查、本机只读实跑与真实 Claude Code 临时环境实跑为主：

- `npm run check` 退出码 0；`npm test` 实测 **153 条全部通过**（145 条行为测试 + 8 条文档守护测试）：较 0.9.0 的 145 条新增 8 条 —— `tests/setup.test.mjs` +5（TTY 答 y 执行、TTY 答 N/空串取消、非 TTY 无 `--yes` 阻止、`--yes` 直接执行、`--dry-run` 的 `planned` 标记），`tests/mcp.test.mjs` +1（stdio `initialize` / `tools/list` 40 工具对拍 / `tools/call` 状态与初始化 / 内容工具 `skip_unity`），`tests/docs.test.mjs` +2（高频工具契约必填参数对拍、4 个模板 README 行数与章节及链接检查）。`tests/setup.test.mjs` 合计 23 条，全 mock，不执行真实安装。
- `setup` 确认语义本机实跑（只读检测 / 不真安装）：`setup --dry-run` 退出码 2，不询问、不调用 spawn/安装器，表格中计划项标记为「计划（skipped）」；`cmd /c "echo. | node bin/game-harness.mjs setup"` 非 TTY 场景不做变更、退出码 2、输出「非交互环境需要 --yes」；真实 `C:\Users\admin\.claude.json` 运行前后 SHA-256 一致（见下方实跑记录）。
- **真实 MCP 客户端端到端（已验证）**：Claude Code 2.1.337 在临时 HOME 下由 `setup --fix --yes --json` 写入 MCP 配置（`ai_claude_code: fixed`，再次运行为 `ok` 幂等）；真实 headless 会话的 `system/init` 显示 `game-harness` MCP 为 `connected` 且加载 40 个 MCP 工具；三次真实工具调用 `game_project_get`、`game_content_validate`、`game_unity_inspect` 成功（4132 ms，退出码 0）；在 `examples/tower-slice` 临时副本上经 `game_tune_wave` 把第 1 波数量从 5 改为 4，内容校验通过（4746 ms，退出码 0），按参数跳过 Unity 测试/打包/截图。详细命令、时间、输出摘要与边界见 [e2e-mcp.md](e2e-mcp.md)。
- **真实配置保护**：全程优先使用临时 HOME/临时 `.claude.json`；真实 `C:\Users\admin\.claude.json` 在运行前、运行后与清理后 SHA-256 均为 `0DDE3B12ECB32A8891B848CCFDA2F8DF7340525E0B9CDD743483ABFAB93C2876`，未备份替换亦未改动；临时沙箱、runner 与探针目录已清理，无残留后台会话。
- 版本与桥：`package.json`、`runtime/manifest.json`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 与 19 份模板/探针/活工程 `HarnessBridge.cs` 均为 `0.9.1`，活桥唯一 SHA-256 为 `91778B3A121BAC626A8305FC10F40F3295668A4D3BA4071E62870B4E7E5D0AA1`；`examples/**/.game-harness/snapshots/` 的 21 份历史副本保持 `0.7.23` 未改动；工具数保持 40，编辑器桥 37 个动作未改。
- 文档守护：10 个高频工具契约的「必填参数」与 `tools.mjs` 的 `inputSchema.required` 自动对拍通过；4 个模板 `README.md` 均不超过 25 行并包含「怎么跑 / 关键文件 / 想改玩法先看哪里」，且已纳入 `docs.test.mjs` 扫描；`docs/troubleshooting.md` 顶部错误码表覆盖源码中实际出现的 89 个错误码（脚本比对无遗漏、无多出）。

### 0.9.1 未验证 / 没做

- **已实现未实测**：干净 Windows（无 Node / 无 Unity）实测、真实 `winget` 安装 Unity Hub、Unity Hub 无头安装真实执行、Cursor / Claude Desktop 的真实配置写入与连接；本机不为测试真实装卸 Unity，需负责人提供 VM 或管理员环境后补测。
- **只验证到工具调用成功，未做 Unity 重打包**：真实 Claude Code 的 `game_tune_wave` 步骤按参数跳过 Unity EditMode 测试、Windows 打包与截图（详见 [e2e-mcp.md](e2e-mcp.md)），不能据此宣称 Unity 侧已验证。
- `claude mcp list` 在临时 HOME + 非交互环境因文件夹未信任只显示 `Not checked`；已用 headless `system/init` 的 `game-harness: connected` 与 40 个 MCP 工具作为等价证据记录，未在真实用户交互客户端中手工点击信任复验。
- 未打 release 包、未推送远端（仓库无远端）。

## 0.9.0 验证范围（历史）

0.9.0 新增 `game-harness setup` 机器级组件引导，与启动器向导共用 `lib/setup.mjs`；同时修复 CLI 帮助分组与 `intent list` 描述、同步 0.9.0 版本与编辑器桥。本轮验证以 Node 测试、静态检查与本机只读实跑为主：

- `npm run check` 退出码 0；`npm test` 实测 **145 条全部通过**（139 条行为测试 + 6 条文档守护测试），其中新增 `tests/setup.test.mjs` 18 条，全部使用注入的 env/fs/spawn/fetch/detectEngines 替身，不执行任何真实安装。
- 本机只读实跑 `node bin/game-harness.mjs setup --check` 退出码 2：Node/Hub/Editor/模板为 ok，Unity 许可与 DSH 为 manual（需人工，不算失败）；表格与「还需你手动」「下一步」输出完整。
- `node bin/game-harness.mjs setup --check --json` 退出码 2，stdout 只有合法 JSON，`machine` 6 个键齐全、`actions` 9 条且状态均在固定枚举内。
- `node bin/game-harness.mjs setup --dry-run` 退出码 2，未调用安装/配置写入，`~/.claude.json` 文件哈希前后一致；`node launcher/launcher-core.mjs status --json` 退出码 0，字段结构未回归。
- 版本与桥：`package.json`、`runtime/manifest.json`、`MIN_BRIDGE_VERSION` 与 19 份模板/探针/活工程 `HarnessBridge.cs` 均为 `0.9.0`，活桥唯一 SHA-256 为 `8E960B069C7AA068249943F570498D8891869607E2B1F7FC02D5DEA79C18B6EB`；`examples/**/.game-harness/snapshots/` 的 21 份历史副本保持 `0.7.23` 未改动。
- **已实现未实测**：干净 Windows（无 Node / 无 Unity）实测与 Unity Hub 无头安装的真实执行；本机无可用 VM 或管理员测试环境，需在目标环境补测。本机未运行 `setup --fix`，以免改写本机客户端配置。

## 0.8.0 验证范围（历史）

0.8.0 是代码清理、文档重写与工程卫生版本。本轮验证以 Node 测试与静态检查为主，真实 Unity 工程验证沿用此前记录（见归档文档与 [CROSS_PROJECT_VALIDATION.md](CROSS_PROJECT_VALIDATION.md)），本轮未重新启动 Unity 执行编译/构建/探针。

## 三态口径

所有交付与验证记录使用三种状态，禁止把未验证项写成通过：

- **已实测通过**：本轮实际执行了命令或测试并观察到成功结果，附命令、退出码、条数或路径证据。
- **已实现未实测**：代码或文档已落地，但本轮没有在目标环境（例如真实 Unity、真实 AI 客户端、干净 Windows）中执行验证。
- **未做**：本轮未实现或明确未执行的事项。

## 账本与证据回查

工作区账本位于 `.game-harness/`：`project.json`（配置、模式、项目检查点）、`tasks/`（任务与证据）、`jobs/`（后台任务记录与签名）、`snapshots/`（快照）、`playtests.json`、`versions.json`、`previews/index.json` 与 `studio/`。归档或缺失的记录不会被视为通过证据。

回查一个任务的 job 证据：

1. 从任务 `evidence` 中取 `job_id`，打开 `.game-harness/jobs/<jobId>.json`；检查 `status` 为通过、`exit_code` 为 0、任务类型与时间顺序合理。
2. 核对记录中的 `log_sha256`、`xml_sha256`、测试数快照与平台；测试 XML 必须是对应任务隔离文件 `test-results/editmode-<jobId>.xml` 或 `playmode-<jobId>.xml`。缺 XML、`tests === null` 或平台不匹配均判未验证/失败。
3. 使用工具或 CLI 复核：`game_job_status`、`game_job_log`、`game_jobs_list`、`game_unity_diagnose`、`game_task_list`，对应 CLI 为 `game-harness jobs`、`game-harness diagnose <jobId>`、`game-harness wait <jobId>`。
4. 证据验签使用 `.game-harness/jobs/` 中的 HMAC 签名与密钥 `~/.game-harness/ledger.key`（可用 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖）。签名失效、复用其它任务的 job、数字声明与记录不符或缺少通过标记时，证据校验失败；签名用于防误改与防直接手写，不是操作系统权限隔离。

### 自动检查

```powershell
npm run check
npm test
node bin/game-harness.mjs --help
node bin/game-harness.mjs tools
```

- `npm run check`：对 `lib/`、`bin/`、`launcher/`、`scripts/` 等源码做 `node --check` 语法检查，并运行模板同步检查。
- `npm test`：使用 Node 内置测试运行器执行 `tests/*.test.mjs`；1.2.0 实测 **168 条全部通过**（157 条行为测试 + 11 条文档守护测试），`npm run check` 退出码 0。
- `tests/docs.test.mjs`：检查文档中的 CLI 命令与 `game_*` 工具名都真实存在，检查 README/QUICKSTART/docs/4 个模板 README 与工具描述/Studio 页面不含已清理的旧词与已移除系统标识，检查文档链接目标存在，对 10 个高频工具契约的必填参数与 `tools.mjs` schema 自动对拍，校验 GitHub Actions CI 工作流基线，并校验 `docs/studio.md` 的 HTTP API 表覆盖 `lib/studio.mjs` 全部 `/api/` 路由。

### 测试文件划分

| 文件 | 覆盖领域 |
| --- | --- |
| `tests/core.test.mjs` | 项目初始化、模式约束、任务与证据校验、试玩/版本/项目检查点核心行为、塔防 Studio 数据 |
| `tests/reference-art.test.mjs` | 参考拆解、APK 只读清点、美术管线与 Sculta 适配 |
| `tests/evidence-jobs.test.mjs` | 后台任务、日志/XML 解析、诊断、证据签名与平台校验 |
| `tests/unity-scene-assets.test.mjs` | 场景/对象/组件/材质/网格/预制体/动画/UI 动作校验、桥版本与哈希同步 |
| `tests/unity-animation-ui.test.mjs` | 动画、运行态预览、UI 画布动作与技能文本一致性 |
| `tests/content-context-sculta.test.mjs` | 内容校验、内容操作、上下文导出、模板同步 |
| `tests/snapshots-studio.test.mjs` | 快照回退、版本差异、试玩记录、Studio 页面与 API、预览索引 |
| `tests/launcher-intents.test.mjs` | 启动器清单/配置合并/向导、内容操作、CLI 与工具入口、模板探测 |
| `tests/setup.test.mjs` | setup 组件检测/计划/执行、Node 下载与哈希校验、Hub/Editor 安装分支、JSON 契约、退出码与确认语义（23 条，全 mock） |
| `tests/mcp.test.mjs` | MCP stdio 协议：initialize、tools/list 40 工具对拍、tools/call 状态/初始化与内容工具 `skip_unity`（1 条） |
| `tests/studio-round.test.mjs` | 收件箱、round brief、交接指令、已删 AI 执行路由 404、页面无禁用文案、Studio API 表与路由一致、导出 zip（3 条） |
| `tests/studio-app.test.mjs` | Studio 多项目工作台：首页与 7 导航、`ws` 校验与越界 403、`--workspace` 旧 API 兼容、项目发现/新建/打开/recent、jobs/exports 只读端点、`GET /api/connect` 结构与越界拒绝、settings 只读与 mode 切换、已删 AI 路由 404（10 条） |
| `tests/connect.test.mjs` | `connect` 通用接入信息/文本/CLI `--json` 与 Windows 转义/无 `--workspace` 用 cwd/非法参数报错；`AGENTS.md` CLI 兜底段与 `CLAUDE.md` 缺失才建、已有不覆盖、重复 init 幂等（6 条） |
| `tests/docs.test.mjs` | 文档命令/工具名/禁用词/链接、高频工具契约必填参数对拍、模板 README、CI 工作流基线、Studio API 表覆盖与已删路由守护、公开树无内部过程记录目录、`connect-agent.md` / `agent-quickstart.md` 存在且 README 链接（11 条） |

### 0.8.0 移除的测试用例

清理过程中从旧 `tests/harness.test.mjs` 删除了 15 条仅覆盖已移除系统的用例：9 条模组系统用例（`lib/modules.mjs`、`modules/`、`docs/modules.md` 已按 0.8.0 要求删除）；1 条旧愿望三档回应规则用例；3 条 Studio 阶段规则用例；1 条机器人试跑 schema/runner 用例；1 条塔防机器人试跑用例。其余用例保留并更新到无评分、无阶段、无模组的新接口。

## 已验证的既有能力

以下能力在 0.7.x 版本中已通过真实 Unity 或外部工程验证，0.8.0 未改动其实现（编辑器桥仅同步版本号、删除 BotSim 测试文件）：

- `game_unity_editor` 37 个动作的探针验证（场景/对象/组件/材质/网格/预制体/动画/预览/运行态预览/UI 画布）。
- 模板与探针的 EditMode 测试、Windows 构建与 `-gh-smoke` / `-gh-shot` 冒烟。
- 外部 MIT 工程（RoboDash、RedRunner、UnityPlayground、UnitySystemsShowcase）与 Mono 构建的参考拆解、检查、构建与桥动作复验。
- Studio 的版本、快照回退、试玩、导出 zip 与交接指令逻辑（由 Node 测试与历史 E2E 覆盖）；1.2.0 起 Studio 不再内嵌 AI 执行，交接指令仅写入收件箱并复制给外部 Agent。

早期过程记录已从公开树移除并保留在 git 历史中，不再随仓库分发；当前验证口径以本文件为准。

## 0.8.0 未验证（历史）

- 0.8.0 清理后未重新在真实 Unity 6000.7.1f1 中执行编译、EditMode/PlayMode 测试、Windows 构建与桥动作调用。
- 未在干净 Windows（无 Node / 无 Unity）机器上重新验证启动器引导安装。
- 未进行真人试玩、真实浏览器 E2E 与真实 AI 客户端对话复验。
- 未连接 GitHub 远端推送，未生成 release 包或 npm 发布记录。
- Unreal 支持未实现，未验证。