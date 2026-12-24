# CLI 参考

入口：`node bin/game-harness.mjs <命令> [参数]`。所有命令支持 `--help` 查看帮助；`--version` 输出版本号。除 `--help`、`--version` 与部分只读命令外，项目相关命令支持 `--workspace <目录>`，省略时使用当前目录。

## 顶层命令

| 命令 | 作用 |
| --- | --- |
| `game-harness doctor` | 检查 Unity、Hub、工程与目录；`--fix` 自动修复可修复项 |
| `game-harness mode` | 仅用户可执行：`game-harness mode guided|free` 切换项目运行模式 |
| `game-harness status` | 查看当前项目状态摘要 |
| `game-harness init` | 初始化项目：`--name <游戏名>`、`--genre`、`--core-loop`、`--slice-minutes 5-30`、`--mode` |
| `game-harness scaffold` | 套用模板：`--template survivor|tower|grid|rollball`、`--editor-path <Unity.exe>` |
| `game-harness inspect` | 只读检查 Unity 工程结构与静态诊断 |
| `game-harness content-validate` | 校验内容文件：`--file <path>` 或 `--workspace <dir>`，自动识别 survivor / tower / grid |
| `game-harness context-export` | 导出可选项目上下文包：`--max-items 20`、`--stdout` |
| `game-harness art-inspect` | 检查 3D、贴图、音频资产与导入队列：`--incoming-dir <dir>` |
| `game-harness sculta` | 可选外部 Sculta 建模：`game-harness sculta status` / `recipes` / `<name> --recipe <recipe>` / `<name> --script-file <file>` |
| `game-harness reference-study` | 参考工程拆解：`<参考对象> --authorized [--output-dir <dir>]` |
| `game-harness rea-analyze` | 用 REA 分析本地 JS 应用：`<参考目录> --authorized [--output-dir <dir>]` |
| `game-harness editor` | 调用 Unity 编辑器桥：`<action> [--json '<参数JSON>']` |
| `game-harness preset` | 启动后台任务：`<预设名>`（编译/测试/构建/打开 Unity） |
| `game-harness wait` | 等待后台任务：`<jobId> [--timeout-ms 120000]` |
| `game-harness cancel` | 取消运行中的后台任务：`<jobId>` |
| `game-harness jobs` | 列出最近后台任务：`[--limit 20]` |
| `game-harness diagnose` | 结构化诊断后台任务：`[jobId]` |
| `game-harness playtest` | 试玩记录：`game-harness playtest add` 或 `game-harness playtest list` |
| `game-harness round` | 开工输入包：`game-harness round brief` / `game-harness round done <id...>` |
| `game-harness snapshot` | 快照：`game-harness snapshot create` / `list` / `latest` / `restore <seq> [--rebuild]` |
| `game-harness version` | 版本摘要：`game-harness version add` / `list` / `show [seq]` |
| `game-harness intent` | 内容操作：`game-harness intent list` / `game-harness intent <tune_wave|add_enemy|add_upgrade|add_tower> --json '<参数JSON>'` |
| `game-harness knobs` | 列出 `survivor-content.json` 字段、取值范围与默认值：`[--json]` |
| `game-harness studio` | 打开本地网页控制台：`[--port <端口>] [--no-open] [--timeout-ms <毫秒>]` |
| `game-harness mcp` | 启动 MCP stdio 服务器 |
| `game-harness tool` | 调用任意工具：`<工具名> [--json '<参数JSON>']`（也可从 stdin 读取 JSON） |
| `game-harness tools` | 列出全部工具名 |
| `game-harness help` | 显示帮助 |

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