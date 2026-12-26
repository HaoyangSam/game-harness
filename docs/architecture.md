# 架构说明

## 总体结构

Game Harness 是零第三方运行时依赖的 Node.js 项目，核心是 `lib/` 下的模块，`bin/game-harness.mjs`、`index.mjs`（DSH 插件）与 `lib/mcp.mjs`（MCP stdio）共用 `lib/tools.mjs` 中的 40 个工具定义。

```text
bin/game-harness.mjs  ── CLI 入口
index.mjs + cordis.patch.yml ── DeepSeek Harness 薄适配器
lib/tools.mjs         ── 工具 schema、描述与技能文本（唯一来源）
lib/mcp.mjs           ── JSON-RPC stdio：tools/resources/prompts
lib/harness.mjs       ── 项目配置、任务、项目检查点、试玩与文档模板
lib/unity*.mjs        ── Unity 检查、桥调用、日志/XML 解析与诊断
lib/jobs.mjs + job-runner.mjs ── 后台任务、超时/取消、启动锁
lib/ledger.mjs + evidence.mjs ── HMAC 签名与证据回查
lib/snapshots.mjs     ── 快照、回退与恢复时间
lib/playtests.mjs     ── 结构化试玩与版本摘要
lib/studio.mjs + studio-page.mjs ── 本地多项目工作台与单页页面
lib/connect.mjs + CLI connect ── 通用接入信息（MCP 片段、开场提示、CLI 提示词与命令）
lib/round.mjs + round-run.mjs + inbox.mjs ── 开工输入包、开工指令文本与收件箱
lib/content.mjs + survivor-content.mjs + tower-content.mjs + intents.mjs ── 数据内容校验与内容操作
lib/export.mjs + previews.mjs ── 构建导出与截图归属
lib/reference.mjs + rea.mjs + apk.mjs ── 参考拆解与只读清点
lib/assets.mjs + sculta.mjs ── 美术管线与可选 Sculta 外部进程
```

`lib/templates.mjs` 负责识别工作区模板；`lib/doctor.mjs`、`lib/context.mjs`、`lib/scaffold.mjs`、`lib/engines.mjs` 提供环境、上下文与工程支撑；`lib/setup.mjs` 负责机器级组件检测、计划与执行，启动器向导、状态与 Node 引导复用同一实现。0.8.0 起不再包含机器人试跑、试玩评分、模组系统与 Studio 阶段逻辑。

## 工作区数据

项目工作区（`--workspace`）通常包含：

```text
.game-harness/
  project.json           项目配置、模式与项目检查点
  tasks/                 任务账本与证据
  jobs/                  后台任务记录（含签名与日志摘要）
  snapshots/<seq>/       项目快照
  playtests.json         结构化试玩记录
  versions.json          版本摘要与快照关联
  previews/index.json    截图归属索引
  studio/inbox.jsonl     Studio 收件箱（只追加）
  context/               可选导出的项目上下文包
docs/                    设计文档、试玩 Markdown 与交付文档
UnityProject/            Unity 工程
Builds/Windows/          构建输出
```

`.game-harness/snapshots/` 中的历史快照按原样保存；快照复制项目源与账本，但排除 `Library/`、`Temp/`、`Logs/`、`Builds/`、`node_modules/` 等大目录。

## 后台任务与证据

- `game_preset_run` / CLI `preset` 启动受控任务：`unity_compile`、`unity_editmode_tests`、`unity_playmode_tests`、`unity_build_windows`、`unity_open`。
- 每个任务由独立监管进程执行，记录 `pid`、`timeout_ms`、退出码、日志 SHA-256、测试 XML SHA-256 与测试数快照；超时标 `timed_out`，取消标 `cancelled`。
- 测试 XML 按任务隔离为 `test-results/editmode-<jobId>.xml` / `playmode-<jobId>.xml`；`tests === null` 或缺 XML 判为未验证/失败，不使用共享文件或修改时间兜底。
- 任务记录写入 HMAC-SHA256 签名，密钥默认 `~/.game-harness/ledger.key`（可用 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖）。
- `game_task_update` 标记 `done` 时，`evidence` 必须带真实 `job_id`；工具回查签名、状态/退出码、日志与 XML 摘要、平台、时间顺序、跨任务复用与数字声明。验收文本点名 `EditMode` 或 `PlayMode` 时必须提供对应平台的通过证据。
- 签名用于防误改与防直接手写任务记录，不是操作系统权限隔离或远程证明；能够读取密钥的人可以重新签名。

## 模式与流程约束

- `guided`（默认）与 `free` 两种模式：`free` 放宽任务并行与流程约束，但任务 `done` 仍需要真实可回查证据。
- 模式只能由用户切换：`game_project_update` 不暴露 `mode`，非用户上下文调用 `game_project_init` 传 `free` 会报 `MODE_USER_ONLY`，报错不会引导代理切换模式。
- 这些约束属于流程与工具侧校验，`project.json` 仍在工作区内，不构成操作系统权限边界。

## 快照、版本与试玩

- 快照保存到 `.game-harness/snapshots/<seq>/`，记录当前来源、摘要与文件数；恢复前自动保存当前状态为“回退前”快照，并在 `restores` 中记录恢复时间。
- 版本摘要有 1–3 条面向玩家的变更，自动生成对应快照；版本差异展示新增/移除的变更摘要与最新试玩文字反馈。
- 试玩记录只保存文字反馈（卡住、无聊或太难、最想改的一件事、备注、可选分钟与版本标签），不保存评分字段；旧记录中存在的 `fun` 字段读取时忽略。
- 回退后 Studio 根据恢复时间计算 `stale.build / stale.tests / stale.shots`，旧截图不再作为当前版本预览；需要重新构建或测试后才能恢复确认状态。

## Studio 与通用接入

- Game Harness 是通用工具层，不是 Agent 调度器：不内嵌也不调用任何 AI，不保存 AI 命令、不运行 AI 回合、不绑定某个客户端。`lib/round-run.mjs` 只保留生成开工指令文本的逻辑；`lib/connect.mjs` 生成通用接入信息，CLI `connect` 与 Studio `GET /api/connect` 共用它。
- `lib/studio.mjs` 启动仅监听 `127.0.0.1` 的本地 HTTP 服务，提供多项目工作台：项目发现/新建/打开/最近列表（项目首页）与项目内状态、快照、试玩、启动、收件箱、构建导出、只读设置与通用接入 API；全局路由不带 `ws`，项目内 API 统一用 `?ws=<绝对路径>` 并在后端校验项目归属（绑定项目、最近列表或根目录下有效项目）。
- 页面由 `lib/studio-page.mjs` 生成单页 HTML，零外部资源；hash 路由 `#/` 为项目首页，`#/p/<absPath>/overview|preview|versions|playtest|ai|builds|settings` 为项目内 7 页（总览 / 预览 / 版本 / 试玩与反馈 / 交接指令 / 构建与导出 / 环境与设置），左侧固定导航 + 主区，无背景画布动画。「交接指令」页只写收件箱并复制开工指令；「环境与设置」只读展示通用 MCP 片段、开场提示、CLI 提示词与命令，不写客户端配置。
- 旧 `POST /api/round/run`、`GET /api/rounds`、`POST /api/settings/ai`、`POST /api/settings/ai/test`、`POST /api/ai/bind` 已删除并返回 404；自动写 Claude Code / Claude Desktop / Cursor MCP 配置仍由终端 `setup` 完成（`lib/setup.mjs` 的 `applyMcpConfigs`、改前备份、幂等），不在 Studio 内执行。

## 内容与模板

- `lib/content.mjs`、`lib/survivor-content.mjs`、`lib/tower-content.mjs` 校验数据文件并与 C# 运行规则保持一致。
- `lib/intents.mjs` 执行内容操作固定流程：操作前快照 → 写入数据 → 校验 → EditMode 测试 → Windows 构建 → 截图；任一步失败自动回滚。
- 模板与示例中的 `HarnessBridge.cs` 版本与哈希由测试守护；当前活工程副本统一为 `1.2.0`。

## 边界

- `game_unity_editor` 是固定动作集合，不是通用 C# 执行沙盒；复杂逻辑使用 `game_custom_run` 或直接修改工程源码。
- `game_custom_run` 无命令白名单，可运行任意命令，但仍保留任务日志、超时与取消；它直接启动 Unity 时不受 harness 启动锁约束。
- 参考拆解只针对有权分析的本地对象；APK 仅只读清点。
- Unreal 尚未支持。