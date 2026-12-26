# CLI 参考

入口：`node bin/game-harness.mjs <命令> [参数]`。所有命令支持 `--help` 查看帮助；`--version` 输出版本号。除 `--help`、`--version` 与部分只读命令外，项目相关命令支持 `--workspace <目录>`，省略时使用当前目录。

## 顶层命令

按 `--help` 分组排列：

| 分组 | 命令 | 作用 |
| --- | --- | --- |
| 环境 | `game-harness setup` | 检测并准备机器组件：`[--check] [--fix] [--dry-run] [--json] [--yes] [--workspace <dir>]`，默认 `--fix`（交互终端先列变更清单并确认，`--yes` 跳过确认） |
| 环境 | `game-harness doctor` | 检查 Unity、Hub、工程与目录；`--fix` 自动修复可修复项 |
| 环境 | `game-harness mode` | 仅用户可执行：`game-harness mode guided|free` 切换项目运行模式 |
| 环境 | `game-harness status` | 查看当前项目状态摘要 |
| 工程 | `game-harness init` | 初始化项目：`--name <游戏名>`、`--genre`、`--core-loop`、`--slice-minutes 5-30`、`--mode` |
| 工程 | `game-harness scaffold` | 套用模板：`--template survivor|tower|grid|rollball`、`--editor-path <Unity.exe>` |
| 工程 | `game-harness inspect` | 只读检查 Unity 工程结构与静态诊断 |
| 工程 | `game-harness content-validate` | 校验内容文件：`--file <path>` 或 `--workspace <dir>`，自动识别 survivor / tower / grid |
| 工程 | `game-harness context-export` | 导出可选项目上下文包：`--max-items 20`、`--stdout` |
| 工程 | `game-harness art-inspect` | 检查 3D、贴图、音频资产与导入队列：`--incoming-dir <dir>` |
| 工程 | `game-harness sculta` | 可选外部 Sculta 建模：`game-harness sculta status` / `recipes` / `<name> --recipe <recipe>` / `<name> --script-file <file>` |
| 工程 | `game-harness reference-study` | 参考工程拆解：`<参考对象> --authorized [--output-dir <dir>]` |
| 工程 | `game-harness rea-analyze` | 用 REA 分析本地 JS 应用：`<参考目录> --authorized [--output-dir <dir>]` |
| Unity 与构建 | `game-harness editor` | 调用 Unity 编辑器桥：`<action> [--json '<参数JSON>']` |
| Unity 与构建 | `game-harness preset` | 启动后台任务：`<预设名>`（编译/测试/构建/打开 Unity） |
| 任务 | `game-harness wait` | 等待后台任务：`<jobId> [--timeout-ms 120000]` |
| 任务 | `game-harness cancel` | 取消运行中的后台任务：`<jobId>` |
| 任务 | `game-harness jobs` | 列出最近后台任务：`[--limit 20]` |
| 任务 | `game-harness diagnose` | 结构化诊断后台任务：`[jobId]` |
| 快照与版本 | `game-harness snapshot` | 快照：`game-harness snapshot create` / `list` / `latest` / `restore <seq> [--rebuild]` |
| 快照与版本 | `game-harness version` | 版本摘要：`game-harness version add` / `list` / `show [seq]` |
| 快照与版本 | `game-harness playtest` | 试玩记录：`game-harness playtest add` 或 `game-harness playtest list` |
| 内容操作 | `game-harness intent` | 内容操作：`game-harness intent list` / `game-harness intent <tune_wave|add_enemy|add_upgrade|add_tower> --json '<参数JSON>'` |
| 内容操作 | `game-harness knobs` | 列出 `survivor-content.json` 字段、取值范围与默认值：`[--json]` |
| AI 协作 | `game-harness studio` | 打开本地多项目工作台：`[--port <端口>] [--no-open] [--root <dir>] [--timeout-ms <毫秒>] [--workspace <dir>]`；不带 `--workspace` 进入项目首页（默认根目录 `%USERPROFILE%\Documents\GameHarnessGames`），带 `--workspace` 直接打开并绑定该项目；仅监听 `127.0.0.1` |
| AI 协作 | `game-harness mcp` | 启动 MCP stdio 服务器 |
| AI 协作 | `game-harness round` | 开工输入包：`game-harness round brief` / `game-harness round done <id...>` |
| 其它 | `game-harness tool` | 调用任意工具：`<工具名> [--json '<参数JSON>']`（也可从 stdin 读取 JSON） |
| 其它 | `game-harness tools` | 列出全部工具名 |
| 其它 | `game-harness help` | 显示帮助 |

### 组件引导（setup）

```powershell
node bin/game-harness.mjs setup
node bin/game-harness.mjs setup --check
node bin/game-harness.mjs setup --dry-run
node bin/game-harness.mjs setup --check --json
```

`setup` 管理机器级组件；`doctor` 管理当前项目/工作区。默认 `--fix`：检测 Node ≥ 22、Unity Hub、Unity Editor 6000.7.1f1、Unity 许可提示、AI 客户端接入（Claude Code CLI / Claude Desktop / Cursor / DeepSeek Harness）与 `templates/` 下 4 个模板；能自动处理的直接安装或配置，不能的列在「还需你手动」。

确认语义：

- `--fix`（默认）且 stdin 是 TTY：先逐项打印将执行的变更清单（每项一行：命令或 MCP 配置路径），问一次 `确认执行以上 N 项变更？[y/N]`（默认 `N`）；只有 `y` / `yes` 才执行。选 `N` / 直接回车：不做任何变更、退出码 `2`，提示「加 --yes 可跳过确认」。没有待执行变更时不询问。
- `--fix`（默认）且 stdin 非 TTY、未给 `--yes`：不做任何变更、退出码 `2`，输出「非交互环境需要 --yes」；加 `--json` 时 stdout 仍是可解析 JSON（含 `confirmation_required: true`、`message`）。
- `--yes`：非交互跳过确认，直接执行（`--json` 的 stdout 只有 JSON，交互提示若存在则写 stderr）。
- `--check` 只检测；`--dry-run` 只打印将执行的命令（含下载 URL 与 sha256），不询问、不执行；`--dry-run` 的计划动作带 `planned: true`。

`--json` 的 stdout 只输出 JSON：

```json
{
  "ok": true,
  "machine": { "node": {}, "unity_hub": {}, "unity_editor": {}, "unity_license": {}, "ai_clients": [], "templates": {} },
  "actions": [{ "id": "node", "status": "ok", "detail": "..." }]
}
```

`--dry-run` 的计划动作示例：`{ "id": "ai_claude_code", "status": "skipped", "detail": "MCP 配置：...", "planned": true }`。确认被取消或非 TTY 缺 `--yes` 时 `ok: false`，并附 `confirmation_required: true` 与 `message`（取消时还有 `cancelled: true`，`message` 含「加 --yes 可跳过确认」）。

`action.status` 固定枚举：`ok` / `installed` / `fixed` / `manual` / `skipped` / `failed`。退出码：`0` 必需项全部 `ok`/`installed`/`fixed`；`2` 有 `manual` 项、必需项被跳过，或确认被取消 / 非 TTY 缺 `--yes`（需人工，不算失败）；`1` 有 `failed` 或参数错误。已就绪再跑不重装、不改配置。`--workspace <dir>` 会写入 AI 客户端的 MCP 配置（改前备份、幂等）；不自动安装 AI 客户端本体与 git，不处理 Unity 许可，不镜像。

## 常用参数说明

### 试玩记录

```powershell
node bin/game-harness.mjs playtest add --minutes 9 --stuck "不知道往哪走" --bored "后期重复" --wish "加远程怪"
node bin/game-harness.mjs playtest add --build-label "第 2 版" --note "整体顺畅"
node bin/game-harness.mjs playtest list
```

允许参数：`--workspace`、`--minutes`、`--build-label`、`--stuck`、`--bored`、`--wish`、`--note`、`--seq`。不接收 `--fun` 或其他未知参数，未知参数返回 `UNKNOWN_FLAG`。`minutes` 需在 0–600 之间。

### 版本与快照

```powershell
node bin/game-harness.mjs version add --title "第二版" --summary "加入远程敌人" --summary "修复卡住问题"
node bin/game-harness.mjs version list
node bin/game-harness.mjs version show 2
node bin/game-harness.mjs snapshot create --reason "手动存档" --summary "改数值前"
node bin/game-harness.mjs snapshot restore 1 --rebuild
```

`version add` 需要 1–3 条非空 `--summary`，自动创建快照并记录版本号；`snapshot restore` 恢复前会自动保存当前状态。

### 内容操作

```powershell
node bin/game-harness.mjs intent list
node bin/game-harness.mjs intent tune_wave --json '{"enemy":"slime","at_second":10,"count":3}'
node bin/game-harness.mjs intent add_tower --json '{"name":"激光塔","damage":9}' --no-unity --no-shot
node bin/game-harness.mjs knobs --json
```

`--no-unity` 跳过测试/构建/截图，仅写入并校验内容；`--no-shot` 仅跳过截图。参数错误或跨模板操作不会改动文件。

### 任务与诊断

```powershell
node bin/game-harness.mjs preset unity_editmode_tests
node bin/game-harness.mjs wait job-xxxx --timeout-ms 120000
node bin/game-harness.mjs diagnose job-xxxx
node bin/game-harness.mjs jobs --limit 20
node bin/game-harness.mjs cancel job-xxxx
```

预设包括 `unity_compile`、`unity_editmode_tests`、`unity_playmode_tests`、`unity_build_windows`、`unity_open`。后台任务启动后立即返回 `jobId`。

### 编辑器桥与其它

```powershell
node bin/game-harness.mjs editor get_hierarchy --json '{"scene_path":"Assets/Scenes/Main.unity"}'
node bin/game-harness.mjs tool game_project_get --json '{"workspace":"D:\\MyGame"}'
node bin/game-harness.mjs sculta status --workspace "D:\MyGame" --check-version
node bin/game-harness.mjs round brief --json --workspace "D:\MyGame"
```

PowerShell 中 JSON 参数请使用单引号包裹，双引号与反斜杠按 JSON 规则转义；需要直接传 JSON 时可使用 `tool <工具名>` 并从 stdin 读取。

## 错误格式

错误输出到 stderr，文本包含错误码前缀（例如 `INVALID_INPUT`、`UNKNOWN_FLAG`、`VERSION_NOT_FOUND`、`BRIDGE_OUTDATED`、`MODE_USER_ONLY`），退出码非 0。MCP 客户端收到 `Game Harness error [CODE]: 消息`。