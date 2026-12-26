# Studio 多项目本地工作台

`game-harness studio` 启动仅监听 `127.0.0.1` 的单页本地工作台（零第三方依赖，内联 HTML/CSS/JS，不引用 CDN 或外部字体）。Studio 是通用工具层的界面，不是 Agent 调度器：不内嵌也不调用任何 AI，不保存 AI 命令，不运行 AI 回合，不绑定某个客户端。支持 MCP 的 Agent 和只会跑命令的 Agent 都按 [connect-agent.md](connect-agent.md) 接入；Studio 只负责收件箱、复制开工指令、预览/版本/试玩/构建/导出与环境事实展示。

```powershell
# 不带 --workspace：进入项目首页，项目根目录默认 %USERPROFILE%\Documents\GameHarnessGames
node bin/game-harness.mjs studio

# 指定项目根目录（新建项目的默认存放位置与项目发现目录）
node bin/game-harness.mjs studio --root "D:\GameHarnessGames"

# 带 --workspace：直接打开该项目，并兼容旧 API（不带 ws 的请求落到它）
node bin/game-harness.mjs studio --workspace "D:\MyGame" --port 0 --no-open
```

参数：`--port <端口>`（0 表示自动分配）、`--no-open` 不自动打开浏览器、`--root <dir>` 覆盖项目根目录、`--workspace <目录>` 直接绑定一个项目。

## 项目模型与路由

- **两种启动模式**：不带 `--workspace` 时进入项目首页，不默认绑定当前目录；带 `--workspace` 时仍兼容原有行为，项目内 API 不带 `ws` 参数会落到绑定的项目。
- **项目发现**：项目根目录默认 `%USERPROFILE%\Documents\GameHarnessGames`（与一键启动器一致），可由 `--root <dir>` 覆盖。根目录下含 `.game-harness/project.json` 的子目录会被识别为项目；列表显示存在性、项目名、模板、当前版本号与最近修改时间。
- **最近打开**：存于 `~/.game-harness/studio-recent.json`（绝对路径 JSON 数组，最多 20 条，最新在前），不写进项目目录。失效路径在首页置灰并可从最近列表移除；移除只改最近列表，不删除磁盘上的项目目录。
- **新建项目**：项目名必填（默认「我的游戏」，拒绝路径字符、Windows 保留设备名与以点/空格结尾的名称）；模板 4 选 1：`survivor`（2D 割草幸存者）、`tower`（2D 塔防）、`grid`（2D 格子肉鸽）、`rollball`（3D 滚球）；存放目录默认 `<root>/<项目名>`，可改但必须位于根目录内（越界拒绝）。后端复用 `initProject` + `scaffoldUnityProject`，目标目录已存在或非空时返回 409 且不覆盖任何文件；成功后写入最近列表并进入该项目总览。
- **打开已有项目**：接受目录路径（或首页列表选择），目录必须含有效的 `.game-harness/project.json`，否则返回 400；成功后加入最近列表。
- **前端 hash 路由**：`#/` 为项目首页；`#/p/<encodeURIComponent(absPath)>/overview|preview|versions|playtest|ai|builds|settings` 为项目内 7 个页面。刷新与直接访问可用，`document.title` 随项目与页面变化。带 `--workspace` 启动时，打开根地址会直接进入绑定项目的总览；左侧底部「← 所有项目」可回到首页。

## 安全边界

- 服务只监听 `127.0.0.1`，不提供远程访问认证；不要在不可信网络暴露端口。
- 项目内所有 API 统一通过 `?ws=<绝对路径>` 指定项目（未采用 `/api/p/<id>` 方案）。后端只接受以下 `ws`：等于 `--workspace` 绑定的项目、位于最近打开列表、或位于 `--root` 下且是含 `.game-harness/project.json` 的有效项目；其它相对路径、未注册目录或越界路径一律返回 **403 `WS_FORBIDDEN`**。首页模式缺少 `ws` 返回 **400 `WS_REQUIRED`**；绑定模式可省略 `ws`。
- 不提供删除项目目录的接口；移除最近记录只操作 `~/.game-harness/studio-recent.json`。
- Studio 不保存 AI 命令（不读写 `.game-harness/studio/ai.json`）、不启动 AI 进程、不写任何客户端 MCP 配置；旧 `POST /api/round/run`、`GET /api/rounds`、`POST /api/settings/ai`、`POST /api/settings/ai/test`、`POST /api/ai/bind` 已删除并返回 404。需要自动写入 Claude Code / Claude Desktop / Cursor 配置时，由用户在终端运行 `game-harness setup`（交互确认、改前备份、幂等）。
- 项目内页面脚本对所有来自项目文件/接口的文本做 HTML 转义；`/api/shot` 只读取项目目录内存在的 png。

## 项目内信息架构

左侧固定导航（约 220px）显示项目名、模板与当前版本号，顶部显示「项目名 · 第 N 版 · 模板」；导航 7 项：总览 / 预览 / 版本 / 试玩与反馈 / 交接指令 / 构建与导出 / 环境与设置，底部为「← 所有项目」。错误统一显示在顶部提示条（可关闭，项目内可一键「提交修复请求」写入收件箱）。所有页面都有空状态；无装饰性动画或背景画布，1024 宽可用，按钮与表单键盘可达。

### 1. 总览（overview）

- **下一步提示条**：按事实推导的纯事实句：无构建 → 去构建；构建早于最近回退 → 重新构建；测试未通过或早于回退 → 重新运行测试；当前版本没有有效截图 → 重新截图；无版本 → 还没有版本记录；收件箱非空 → 有 N 条待处理意见；全部清空时显示没有待处理提示。每项可跳到对应页面。
- **关键事实卡**：测试（通过数/总数与时间）、构建（是否可试玩）、最新预览（版本与时间）、可导出、版本号。
- **工程状态 / 已确认**：编译、测试、构建、截图 4 个核对项；回退后自动重新打包的进度或原因。
- **当前版本变更**：最新版本的 1–3 条摘要；无版本显示空状态。
- **最新截图**：缩略图，点击进入预览；无截图显示空状态。
- **主操作**：`▶ 试玩`（启动游戏并进入试玩页）、`复制开工指令`（把当前开工指令写入剪贴板，不在本机运行 AI）、`构建`（进入构建与导出）、`导出构建`（调用导出接口）。
- 最近一次正式任务失败时显示「最近一次问题」与可展开的技术详情。

### 2. 预览（preview）

- 大图显示当前版本截图；有上一版截图时可切换「只看当前版 / 与上一版对比」，对比模式提供滑杆（左：上一版，右：当前版）与参考线开关，点击按钮或拖动滑杆即时更新。
- 截图元数据表：版本号、快照号、时间与文件路径；同时列出上一版截图信息。
- 无截图时显示空状态与「去构建与导出」入口。

### 3. 版本（versions）

- 版本时间线（最新在上）：标题、摘要、快照号、时间；每版列出关联截图（缩略图）与当时绑定的试玩反馈文字。
- 每版提供「回退到此快照」按钮（原「回到上一版」功能已收进版本时间线），点击前弹确认框；无可回退快照时按钮禁用。
- 回退调用 `POST /api/snapshots/restore`：恢复前自动把当前文件与试玩记录保存为「回退前」快照；回退后根据恢复时间标记构建/测试/截图过期，旧截图不再作为当前预览；若工程与 Unity 可用，自动启动重新打包并在完成后尝试截图、记入预览索引。

### 4. 试玩与反馈（playtest）

- 「启动游戏」调用 `POST /api/launch` 启动已打包的 `Builds/Windows/GameHarness.exe` 并计时（页面每秒刷新已用时间；游戏窗口关闭后停止）；当前构建早于最近一次回退等过期情况返回 409 并提示先重新构建。页面保留 `/api/launch` 与 409 过期提示原文。
- 反馈表单字段：玩了多久（分钟）、卡在哪里、哪里无聊或太难、最想改什么、备注；只记录分钟与文字，不包含评分字段，不做打分。
- 历史反馈列表：时间、版本号、分钟数、三段文字与备注。数据写入 `.game-harness/playtests.json` 与 `docs/qa/PLAYTESTS.md`。

### 5. 交接指令（ai）

- **修改意见**：多行文本框 + 快捷句「太难了 / 太简单了 / 加个新东西 / 挺好」；快捷句与输入框提交都只写入收件箱（`POST /api/inbox`），并显示未处理条数与列表，等待外部 Agent 读取。
- **复制开工指令**：只读展示 `handoff_instruction`，内容 = `game_round_brief` 文本 + 一句「先调 game_round_brief / game_project_get 再动手」，一键复制；不提供运行按钮、回合历史或日志轮询。
- **最近版本摘要**：读取 `/api/snapshots`，列出最近 3 个版本的标题、时间与摘要；无版本时显示空状态。

### 6. 构建与导出（builds）

- 运行测试（预设 `unity_editmode_tests`）与运行构建（预设 `unity_build_windows`）调用 `POST /api/jobs/run` 启动后台任务；页面在任务运行期间轮询状态并刷新任务记录表。其它预设返回 400；已有同工程任务占用时返回 409。
- 任务记录表（最近 20 条 `jobs/*.json`）：时间、预设、状态、耗时、退出码、任务 ID。
- 导出构建调用 `POST /api/export` 生成 `exports/<游戏名>-第N版.zip`；`打开文件夹` 调用 `POST /api/export/open`；导出历史列出 `exports/*.zip` 的文件名、大小与时间。没有可用构建时导出返回 409。

### 7. 环境与设置（settings）

- **环境检查**：`doctor` 结果（Node 环境、Unity 编辑器、游戏工程、能运行的包 4 项）。
- **当前项目路径**：一键复制。
- **接入 Agent（只读）**：调用 `GET /api/connect` 拉取通用接入信息，只读展示并可一键复制：`mcpServers` JSON 片段（含当前项目绝对路径，Windows 路径按 JSON 转义）、开场提示、CLI 启动提示词、CLI 命令序列。页面注明 Claude Code、Cursor、Codex 等支持 MCP 的客户端，以及只会跑命令的 Agent 都能接；此处不写客户端配置、不保存 AI 命令。
- **工作模式**：显示引导模式（guided）/自由模式（free）及说明，只有用户点击按钮并确认才会调用 `POST /api/settings/mode` 切换，AI 不会自动切换。

## HTTP API

所有响应为 JSON（`GET /` 与 `GET /api/shot` 除外）。项目内 API（下表从 `/api/state` 起）均需 `?ws=<绝对路径>`；绑定模式下可省略。失败响应结构为 `{ ok: false, code?, message }`。已删除的旧 AI 执行/配置路由统一返回 404。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 单页 HTML（项目首页 + 项目内 7 页工作台） |
| GET | `/api/projects` | 全局：返回 `{ root, root_exists, recent, projects, templates, bound_workspace }`；`projects` 含 `path/name/exists/valid/broken/recent/template/template_label/version_number/mtime` |
| POST | `/api/projects` | 全局：`{ name?, template, dir? }` 新建项目（复用 `initProject` + `scaffoldUnityProject`）；成功 201 并写最近列表；目录越界/名称非法 400，目录已存在 409 `DIR_EXISTS` |
| POST | `/api/projects/open` | 全局：`{ path }` 打开已有项目并加入最近列表；非项目目录 400 `NOT_A_PROJECT` |
| POST | `/api/projects/recent/remove` | 全局：`{ path }` 只从最近列表移除，不删除磁盘目录；返回最新 `recent/projects` |
| GET | `/api/state` | 页面状态：版本、变更、`project`、`facts`、`confidence`、`stale`、`next_steps`、`inbox_pending`、`shots`（含 `latest_meta/previous_meta`）、`restore`、`export`、`handoff_instruction`、`playtests` 等；不含旧阶段或机器人试跑字段 |
| GET | `/api/snapshots` | 快照与版本列表；每版附带关联 `screenshots`（含 `/api/shot` 地址）与 `playtests` |
| POST | `/api/snapshots/restore` | `{ seq }` 回退到指定快照，返回回退前快照号与自动重新打包任务信息；非正整数 400 |
| POST | `/api/playtests` | `{ minutes, stuck, bored, wish, note, build_label }` 记录试玩；`minutes` 超出 0–600 返回 400 |
| POST | `/api/launch` | 启动已打包游戏并计时；构建过期返回 409 与提示 |
| GET | `/api/doctor` | 环境检查 4 项（node/editor/project/build） |
| POST | `/api/inbox` | `{ text, kind }` 写入收件箱并返回未处理计数与开工输入说明；空文本 400 |
| POST | `/api/export` | 导出当前 Windows 构建 zip；没有可用构建返回 409 |
| POST | `/api/export/open` | 打开项目 `exports` 文件夹 |
| GET | `/api/exports` | 导出目录状态与 `exports/*.zip` 历史（文件名、字节数、时间） |
| GET | `/api/jobs` | 最近 20 条后台任务 `{ ok, jobs, running }`；含时间、预设、状态、耗时、退出码、测试数与任务 ID |
| POST | `/api/jobs/run` | `{ preset }` 只允许 `unity_editmode_tests` 或 `unity_build_windows`；启动后台任务并返回 `{ job_id, job }`；其它预设 400，任务锁冲突 409 |
| GET | `/api/shot` | 读取 png 截图。查询 `which=latest` 或 `which=previous` 返回当前版本有效截图（早于回退时间的失效截图 404）；`which=version&version=<seq>` 返回指定版本历史截图 |
| GET | `/api/settings` | 设置页只读数据：`workspace`、`project`、`doctor`、`mode`（当前模式与选项）；不返回 AI 命令、AI 客户端写入信息 |
| GET | `/api/connect` | 通用接入信息：`{ ok, workspace, mcp: { server_name, entry }, prompt, cli_prompt, cli_steps }`；沿用 `ws` 白名单校验 |
| POST | `/api/settings/mode` | `{ mode }` 切换 `guided` / `free`；仅用户操作触发；非法值 400 |

`/api/state` 的 `next_steps` 采用事实键：`no_build`、`stale_build`、`stale_tests`、`stale_shots`、`no_version`、`inbox_pending`，无待办时为 `clear`。`facts` 提供 `latest_test`、`latest_build`、`latest_preview`、`exportable`、`version_number` 等中性事实。

## 数据来源

优先读已有账本文件与字段：`.game-harness/project.json`、`versions.json`、`snapshots/`、`playtests.json`、`jobs/*.json`、`previews/index.json`、`exports/*.zip`，以及 `doctor` 与 `runtime/manifest.json` 的 MCP 入口（`/api/connect`）。不读取也不写入 `.game-harness/studio/rounds/` 与 `.game-harness/studio/ai.json`。

## 边界与未验证项

- Studio 只监听本机回环地址，不提供远程访问认证；它不调用任何 AI，不保存任何外部 AI 的命令配置，也不写入客户端配置。
- 截图与导出依赖真实 Windows 构建产物；未构建或未运行时相关事实显示为尚无。
- 真实 Claude Code → MCP → Unity 完整闭环的实测记录见 `docs/e2e-mcp.md` 与 `docs/verification.md`；本页渲染与 API 由 Node 测试覆盖，**真人浏览器逐页点击 E2E 本轮未做**。
- 干净 Windows（无 Node / 无 Unity）实测本轮未做，属于已知边界；Cursor / Claude Desktop 的真实配置写入与连接未逐一实测（由 `setup` 写入并在临时 HOME 做单元测试）。
- 仓库公开地址与 CI 首次远端运行结果见 [README](../README.md) 与 [verification.md](verification.md)；不打 release 包。