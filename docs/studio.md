# Studio 多项目本地工作台

`game-harness studio` 启动仅监听 `127.0.0.1` 的单页本地工作台（零第三方依赖，内联 HTML/CSS/JS，不引用 CDN 或外部字体）。

```powershell
# 不带 --workspace：进入项目首页，项目根目录默认 %USERPROFILE%\Documents\GameHarnessGames
node bin/game-harness.mjs studio

# 指定项目根目录（新建项目的默认存放位置与项目发现目录）
node bin/game-harness.mjs studio --root "D:\GameHarnessGames"

# 带 --workspace：直接打开该项目，并兼容旧 API（不带 ws 的请求落到它）
node bin/game-harness.mjs studio --workspace "D:\MyGame" --port 0 --no-open
```

参数：`--port <端口>`（0 表示自动分配）、`--no-open` 不自动打开浏览器、`--root <dir>` 覆盖项目根目录、`--timeout-ms <毫秒>` AI 回合超时（默认 15 分钟）、`--workspace <目录>` 直接绑定一个项目。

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
- 写入 AI 客户端 MCP 配置只发生在用户点击「把当前项目写入 MCP 配置」并确认后：复用 `applyMcpConfigs`，修改前自动备份，已一致时幂等不重复写入；未安装的客户端跳过。
- 设置接口修改 `.game-harness/studio/ai.json` 前先校验现有文件；现有文件不是合法 JSON 时拒绝保存（409 `AI_CONFIG_INVALID`），不覆盖原文件。
- 项目内页面脚本对所有来自项目文件/接口的文本做 HTML 转义；`/api/shot` 只读取项目目录内存在的 png。

## 项目内信息架构

左侧固定导航（约 220px）显示项目名、模板与当前版本号，顶部显示「项目名 · 第 N 版 · 模板」；导航 7 项：总览 / 预览 / 版本 / 试玩与反馈 / AI 任务 / 构建与导出 / 环境与设置，底部为「← 所有项目」。错误统一显示在顶部提示条（可关闭，项目内可一键「提交修复请求」写入收件箱）。所有页面都有空状态；无装饰性动画或背景画布，1024 宽可用，按钮与表单键盘可达。

### 1. 总览（overview）

- **下一步提示条**：按事实推导的纯事实句：无构建 → 去构建；构建早于最近回退 → 重新构建；测试未通过或早于回退 → 重新运行测试；当前版本没有有效截图 → 重新截图；无版本 → 还没有版本记录；收件箱非空 → 有 N 条待处理意见；全部清空时显示没有待处理提示。每项可跳到对应页面。
- **关键事实卡**：测试（通过数/总数与时间）、构建（是否可试玩）、最新预览（版本与时间）、可导出、版本号。
- **工程状态 / 已确认**：编译、测试、构建、截图 4 个核对项；回退后自动重新打包的进度或原因。
- **当前版本变更**：最新版本的 1–3 条摘要；无版本显示空状态。
- **最新截图**：缩略图，点击进入预览；无截图显示空状态。
- **主操作**：`▶ 试玩`（启动游戏并进入试玩页）、`让 AI 修改`（进入 AI 任务）、`构建`（进入构建与导出）、`导出构建`（调用导出接口）。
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

### 5. AI 任务（ai）

- **修改意见**：多行文本框 + 快捷句「太难了 / 太简单了 / 加个新东西 / 挺好」；快捷句与输入框提交都只写入收件箱（`POST /api/inbox`），并显示未处理条数与列表。
- **复制指令给外部 AI**：只读展示 `ai_instruction`，一键复制。
- **运行 AI 回合**：`交给 AI 修改` 调用 `POST /api/round/run`；命令优先级：环境变量 `GH_AI_CMD` > `.game-harness/studio/ai.json` 的 `command` > 默认 `claude -p --output-format text --dangerously-skip-permissions`。同一时间只允许一个回合，并发或未找到可用命令返回 409；未安装或未登录 Claude Code 时显示提示原文「先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令」。
- **回合历史**：读取 `.game-harness/studio/rounds/`：回合 ID、开始时间、耗时、状态、是否有缺步骤、版本是否递增；可展开查看 prompt 摘要与 `run.log` 尾部。回合运行中页面轮询日志并禁用按钮；回合结束自动刷新状态与历史。

### 6. 构建与导出（builds）

- 运行测试（预设 `unity_editmode_tests`）与运行构建（预设 `unity_build_windows`）调用 `POST /api/jobs/run` 启动后台任务；页面在任务运行期间轮询状态并刷新任务记录表。其它预设返回 400；已有同工程任务占用时返回 409。
- 任务记录表（最近 20 条 `jobs/*.json`）：时间、预设、状态、耗时、退出码、任务 ID。
- 导出构建调用 `POST /api/export` 生成 `exports/<游戏名>-第N版.zip`；`打开文件夹` 调用 `POST /api/export/open`；导出历史列出 `exports/*.zip` 的文件名、大小与时间。没有可用构建时导出返回 409。

### 7. 环境与设置（settings）

- **环境检查**：`doctor` 结果（Node 环境、Unity 编辑器、游戏工程、能运行的包 4 项）。
- **接入 AI 面板**：复用 `setup` 的客户端目标检测与 MCP 配置读取逻辑，列出 Claude Code / Claude Desktop / Cursor / DeepSeek Harness 的安装状态、当前 MCP 配置路径与指向的 workspace、是否已指向当前项目；按钮「把当前项目写入 MCP 配置」调用 `POST /api/ai/bind`，复用 `applyMcpConfigs`（改前备份、幂等、仅在用户点击确认时执行），并展示每个客户端的写入结果与备份路径。
- **当前项目路径**：一键复制。
- **AI 命令设置**：读写 `.game-harness/studio/ai.json` 的 `command`（字符串或字符串数组）；显示 `GH_AI_CMD` 环境变量提示（优先级更高）与默认命令；「测试命令可用」调用 `POST /api/settings/ai/test` 运行 `--version` 并显示退出码与输出；现有 `ai.json` 为非法 JSON 时页面提示并拒绝保存。
- **工作模式**：显示引导模式（guided）/自由模式（free）及说明，只有用户点击按钮并确认才会调用 `POST /api/settings/mode` 切换，AI 不会自动切换。

## HTTP API

所有响应为 JSON（`GET /` 与 `GET /api/shot` 除外）。项目内 API（下表从 `/api/state` 起）均需 `?ws=<绝对路径>`；绑定模式下可省略。失败响应结构为 `{ ok: false, code?, message }`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 单页 HTML（项目首页 + 项目内 7 页工作台） |
| GET | `/api/projects` | 全局：返回 `{ root, root_exists, recent, projects, templates, bound_workspace }`；`projects` 含 `path/name/exists/valid/broken/recent/template/template_label/version_number/mtime` |
| POST | `/api/projects` | 全局：`{ name?, template, dir? }` 新建项目（复用 `initProject` + `scaffoldUnityProject`）；成功 201 并写最近列表；目录越界/名称非法 400，目录已存在 409 `DIR_EXISTS` |
| POST | `/api/projects/open` | 全局：`{ path }` 打开已有项目并加入最近列表；非项目目录 400 `NOT_A_PROJECT` |
| POST | `/api/projects/recent/remove` | 全局：`{ path }` 只从最近列表移除，不删除磁盘目录；返回最新 `recent/projects` |
| GET | `/api/state` | 页面状态：版本、变更、`project`、`facts`、`confidence`、`stale`、`next_steps`、`inbox_pending`、`shots`（含 `latest_meta/previous_meta`）、`restore`、`export`、`round`、`ai_instruction`、`playtests` 等；不含旧阶段或机器人试跑字段 |
| GET | `/api/snapshots` | 快照与版本列表；每版附带关联 `screenshots`（含 `/api/shot` 地址）与 `playtests` |
| POST | `/api/snapshots/restore` | `{ seq }` 回退到指定快照，返回回退前快照号与自动重新打包任务信息；非正整数 400 |
| POST | `/api/playtests` | `{ minutes, stuck, bored, wish, note, build_label }` 记录试玩；`minutes` 超出 0–600 返回 400 |
| POST | `/api/launch` | 启动已打包游戏并计时；构建过期返回 409 与提示 |
| GET | `/api/doctor` | 环境检查 4 项（node/editor/project/build） |
| POST | `/api/inbox` | `{ text, kind }` 写入收件箱并返回未处理计数与可复制指令；空文本 400 |
| GET | `/api/rounds` | 回合历史：`{ ok, running, current_id, rounds }`；每轮含 ID、开始/结束时间、耗时、状态、缺步骤、版本是否递增、prompt 摘要与 `run.log` 尾部 |
| POST | `/api/round/run` | 启动 AI 回合；运行中或找不到可用 AI 命令返回 409 |
| POST | `/api/export` | 导出当前 Windows 构建 zip；没有可用构建返回 409 |
| POST | `/api/export/open` | 打开项目 `exports` 文件夹 |
| GET | `/api/exports` | 导出目录状态与 `exports/*.zip` 历史（文件名、字节数、时间） |
| GET | `/api/jobs` | 最近 20 条后台任务 `{ ok, jobs, running }`；含时间、预设、状态、耗时、退出码、测试数与任务 ID |
| POST | `/api/jobs/run` | `{ preset }` 只允许 `unity_editmode_tests` 或 `unity_build_windows`；启动后台任务并返回 `{ job_id, job }`；其它预设 400，任务锁冲突 409 |
| GET | `/api/shot` | 读取 png 截图。查询 `which=latest` 或 `which=previous` 返回当前版本有效截图（早于回退时间的失效截图 404）；`which=version&version=<seq>` 返回指定版本历史截图 |
| GET | `/api/settings` | 设置页数据：doctor、`ai_clients`、`ai_command`、`mode`（当前模式与选项）、项目路径 |
| POST | `/api/settings/ai` | `{ command }` 写入 `.game-harness/studio/ai.json`（字符串或字符串数组，空串清空自定义命令恢复默认）；现有文件非法 JSON 时 409 `AI_CONFIG_INVALID` |
| POST | `/api/settings/ai/test` | `{ command? }` 用 `--version` 测试命令是否可运行；返回 `{ ok, exit_code, output, message, ... }`（HTTP 200，`ok` 表示命令是否可用） |
| POST | `/api/settings/mode` | `{ mode }` 切换 `guided` / `free`；仅用户操作触发；非法值 400 |
| POST | `/api/ai/bind` | 把当前项目写入检测到的 AI 客户端 MCP 配置（`applyMcpConfigs`，改前备份、幂等）；返回各客户端结果与最新客户端列表 |

`/api/state` 的 `next_steps` 采用事实键：`no_build`、`stale_build`、`stale_tests`、`stale_shots`、`no_version`、`inbox_pending`，无待办时为 `clear`。`facts` 提供 `latest_test`、`latest_build`、`latest_preview`、`exportable`、`version_number` 等中性事实。

## 数据来源

优先读已有账本文件与字段：`.game-harness/project.json`、`versions.json`、`snapshots/`、`playtests.json`、`presets` 之外的 `jobs/*.json`、`studio/rounds/`、`studio/ai.json`、`previews/index.json`、`exports/*.zip`，以及 `setup` 的客户端检测与 `doctor`。

## 边界与未验证项

- Studio 只监听本机回环地址，不提供远程访问认证；AI 回合以本地用户权限运行配置的任意命令，使用前确认命令来源可信。
- 截图与导出依赖真实 Windows 构建产物；未构建或未运行时相关事实显示为尚无。
- 真实 AI 命令与 MCP / Unity 完整闭环的实测记录见 `docs/verification.md` 与 `docs/e2e-mcp.md`；本页渲染与 API 由 Node 测试覆盖，**真人浏览器逐页点击 E2E 本轮未做**。
- 干净 Windows（无 Node / 无 Unity）实测本轮未做，属于已知边界；Cursor / Claude Desktop 的真实配置写入与连接未实测（仅临时 HOME 下验证 Claude Code 配置的备份、修正与幂等）。
- 仓库暂无 GitHub 远端；CI 首次远端运行待建库后自动执行；不打 release 包。