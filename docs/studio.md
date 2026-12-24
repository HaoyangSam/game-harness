# Studio 本地控制台

`game-harness studio` 启动仅监听 `127.0.0.1` 的单页本地服务，默认自动打开浏览器。

```powershell
node bin/game-harness.mjs studio --workspace "D:\MyGame" --port 0 --timeout-ms 900000
```

参数：`--port <端口>`（0 表示自动分配）、`--no-open` 不自动打开浏览器、`--timeout-ms <毫秒>` AI 回合超时（默认 15 分钟）、`--workspace <目录>`。

## 页面内容

- **顶部**：游戏名、当前版本号与副标题。
- **版本变更**：当前版本 1–3 条变更摘要；没有版本时显示尚无。
- **工程状态（事实）**：最近测试（job id、通过数/总数、时间）、最近构建（job id、状态、时间）、最新预览（版本号、文件、时间与图片）、是否可导出、当前版本号；缺项显示“尚无”。
- **已确认**：编译、测试、构建、截图等核对项。
- **操作**：`▶ 试玩`、`交给 AI 修改`、`回到上一版`、`导出构建`；底部输入框与快捷词（太难了 / 太简单了 / 加个新东西 / 挺好）。
- **版本时间线**：各版本标题、摘要、快照号与关联试玩文字反馈。

## 试玩与反馈

点击 `▶ 试玩` 启动已打包的 `Builds/Windows/GameHarness.exe` 并计时；关闭游戏窗口后弹出反馈表单，收集：

- 可选：游玩分钟数；
- 哪里卡住了；
- 哪里无聊或太难；
- 最想改的一件事；
- 可选备注。

记录写入 `.game-harness/playtests.json` 与 `docs/qa/PLAYTESTS.md`，不包含评分字段。若当前构建早于最近一次回退或内容修改（`stale.build`），启动接口返回 409 并提示先重新构建。

## 回到上一版与导出

- `回到上一版` 调用 `POST /api/snapshots/restore`：恢复前自动把当前文件与试玩记录保存为“回退前”快照；回退后根据恢复时间标记构建/测试/截图过期，旧截图不再作为当前预览。若工程可用，会自动启动重新构建并在完成后更新截图索引。
- `导出构建` 调用 `POST /api/export`：把 `Builds/Windows` 与 `怎么运行.txt` 打包为 `exports/<游戏名>-第N版.zip`，返回路径并可通过 `POST /api/export/open` 打开所在文件夹。没有可用构建时返回 409 与明确提示。
- 截图按版本与快照归属记录在 `.game-harness/previews/index.json`；`GET /api/shot?which=latest|previous` 只返回当前版本有效截图。

## AI 回合

`交给 AI 修改` 调用 `POST /api/round/run`：

1. 生成开工输入包：未处理收件箱、当前版本摘要、最新试玩文字反馈、过期状态；
2. 把提示词写入 `.game-harness/studio/rounds/<id>/prompt.md`，经 stdin 传给 AI 命令，日志写入 `run.log`；
3. 命令优先级：环境变量 `GH_AI_CMD` > `.game-harness/studio/ai.json` 的 `command` > 默认 `claude -p --output-format text --dangerously-skip-permissions`；
4. 同一时间只允许一个回合，并发调用返回 409；超时由 `--timeout-ms` 控制；
5. 完成后检查版本号是否递增、未处理收件箱是否清零，缺项记录在 `missing_steps` 并显示在状态中。

提示词要求 AI 先读取 `game_round_brief`，通过内容操作或直接修改工程完成任务，运行测试，最后调用 `game_version_add` 与 `game_inbox_done`。未安装或未登录 Claude Code 且未配置其他命令时，可用指令区复制文本给已有 AI 工具。

## HTTP API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 单页 HTML |
| GET | `/api/state` | 页面所需状态：版本、变更、`facts`、已确认项、截图、导出、收件箱计数、AI 指令与回合状态 |
| GET | `/api/snapshots` | 快照与版本列表 |
| POST | `/api/snapshots/restore` | `{ seq }` 回退到指定快照 |
| POST | `/api/playtests` | `{ minutes, stuck, bored, wish, note, build_label }` 记录试玩；`minutes` 超出 0–600 返回 400 |
| POST | `/api/launch` | 启动游戏并计时；构建过期返回 409 |
| GET | `/api/doctor` | 环境自检文本摘要 |
| POST | `/api/inbox` | `{ text, kind }` 写入收件箱并返回可复制指令 |
| POST | `/api/round/run` | 启动 AI 回合；运行中或找不到 CLI 返回 409 |
| POST | `/api/export` | 导出当前构建 zip |
| POST | `/api/export/open` | 打开 `exports` 文件夹 |
| GET | `/api/shot?which=latest|previous` | 读取当前版本截图，失效返回 404 |

`/api/state` 不包含旧版的阶段、机器人试跑或评分字段；`facts` 提供 `latest_test`、`latest_build`、`latest_preview`、`exportable`、`version_number` 等中性事实。

## 边界

- Studio 只监听本机回环地址，不提供远程访问认证；不要在不可信网络暴露端口。
- AI 回合以本地用户权限运行配置的任意命令，使用前确认命令来源可信。
- 截图与导出依赖真实 Windows 构建产物；未构建或未运行时相关事实显示为“尚无”。
- 真实 AI 命令与浏览器交互的实测记录见 `docs/verification.md` 与归档文档；0.8.0 清理后未重新进行真人浏览器 E2E。