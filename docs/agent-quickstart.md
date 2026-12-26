# 纯命令行 Agent 快速上手

这份文档只依赖命令行：不需要 MCP、不需要 Studio、不需要任何客户端配置。适合只会跑命令的 Agent（如豆包工作、WorkBuddy 等），也适合手动排错。下面用 `<Game Harness 仓库>` 表示仓库绝对路径，`<项目目录>` 表示游戏项目绝对路径；实际执行时请替换成真实路径。

## 启动提示词模板

复制下面这段给 Agent，并把尖括号占位符替换成绝对路径：

```text
请先阅读 <Game Harness 仓库>/docs/agent-quickstart.md 和 <项目目录>/AGENTS.md，然后只在项目目录内用命令行（不依赖 MCP 或 Studio）完成本次任务：
1) 运行 node <Game Harness 仓库>/bin/game-harness.mjs doctor --workspace "<项目目录>" 查看环境；
2) 运行 round brief --workspace "<项目目录>" 读取未处理收件箱、版本摘要与最新试玩反馈；
3) 用 tool game_project_get --workspace "<项目目录>" 读取项目状态；
4) 按 brief 修改项目内文件（只改与本次任务相关的内容）；
5) 运行 preset unity_compile --workspace "<项目目录>"，用返回的 job id 运行 wait <jobId>，失败时用 diagnose <jobId> --workspace "<项目目录>" 查原因；需要测试或构建时同理；
6) 收尾运行 version add --workspace "<项目目录>" --title "<标题>" --summary "<面向玩家的变更>"，处理过的收件箱用 round done <id...> --workspace "<项目目录>" 标记。
所有通过声明必须引用真实 job 证据；不要编造结果，不评价游戏。
```

## 从 0 到第一次验证

以下命令在 PowerShell 中逐条运行；`<Game Harness 仓库>` 与 `<项目目录>` 替换成绝对路径。每步的退出码应当为 0（`doctor` 只给建议，发现问题不阻止继续执行）。

### 1. 检查环境

```powershell
node <Game Harness 仓库>/bin/game-harness.mjs doctor --workspace "<项目目录>"
```

没有运行过 `setup` 也可以直接执行后续命令；只有真实 Unity 编译/测试/构建/截图才需要已安装的 Unity 6000.7.1f1 与许可。

### 2. 新建项目或打开已有项目

已有项目（目录内存在 `.game-harness/project.json`）直接跳到第 3 步。新建项目：

```powershell
node <Game Harness 仓库>/bin/game-harness.mjs init --workspace "<项目目录>" --name "我的游戏" --genre survivor --core-loop "自动攻击与升级" --slice-minutes 12
node <Game Harness 仓库>/bin/game-harness.mjs scaffold --workspace "<项目目录>" --template survivor
```

`init` 写入 `.game-harness/project.json`、项目文档、`AGENTS.md` 与 `CLAUDE.md`（只有 `@AGENTS.md` 一行，缺失才建，已有文件不覆盖）；重复 `init` 幂等。`scaffold` 套用 `survivor` / `tower` / `grid` / `rollball` 起手模板。

### 3. 读取开工输入与项目状态

```powershell
node <Game Harness 仓库>/bin/game-harness.mjs round brief --workspace "<项目目录>"
node <Game Harness 仓库>/bin/game-harness.mjs tool game_project_get --workspace "<项目目录>"
```

`round brief` 返回未处理的 Studio 收件箱、当前版本摘要、最新试玩反馈文字与过期状态。需要机器可读输出时加 `--json`。

### 4. 修改

只用文件工具或命令行修改项目目录内的文件（优先改内容数据并运行 `content-validate`，例如 `node <Game Harness 仓库>/bin/game-harness.mjs content-validate --workspace "<项目目录>"`）。不要修改工作区之外的文件。

### 5. 编译、等待、诊断

```powershell
node <Game Harness 仓库>/bin/game-harness.mjs preset unity_compile --workspace "<项目目录>"
node <Game Harness 仓库>/bin/game-harness.mjs wait <jobId> --workspace "<项目目录>" --timeout-ms 120000
node <Game Harness 仓库>/bin/game-harness.mjs diagnose <jobId> --workspace "<项目目录>"
```

`preset` 会在后台启动任务并返回 `job_id`；用 `wait` 等它结束并读日志尾部，用 `diagnose` 读取文件/行号/错误码与失败测试。需要 EditMode 测试或 Windows 构建时分别运行 `preset unity_editmode_tests` / `preset unity_build_windows`，等待与诊断方式相同。没有 Unity 或未运行 `setup` 时，这些 Unity 预设会如实报错，不会伪造通过。

### 6. 记录版本与收尾

```powershell
node <Game Harness 仓库>/bin/game-harness.mjs version add --workspace "<项目目录>" --title "<版本标题>" --summary "<面向玩家的 1–3 条变更>"
node <Game Harness 仓库>/bin/game-harness.mjs round done <处理过的收件箱 id...> --workspace "<项目目录>"
```

`version add` 会自动保存快照并记录版本摘要；`round done` 只追加 done 标记，不删除原始记录。最后用一句话说明改了什么、引用了哪些 job id。

## 命令速查

| 命令 | 用途 | 是否支持 --json |
| --- | --- | --- |
| `round brief` | 读取收件箱、版本摘要、最新试玩反馈与过期状态 | 是（输出 JSON） |
| `tool game_project_get` | 读取项目状态、任务与检查点 | `--json '<参数JSON>'` 只作工具入参；输出为文本摘要 |
| `status` | 查看项目状态（文本） | 否 |
| `doctor` | 检查 Unity / 项目环境并给建议；`--fix` 修复可修复项 | 否 |
| `preset` | 启动后台编译 / 测试 / 构建 / 打开工程任务 | 否 |
| `wait` | 等待后台任务结束并输出日志尾部 | 否 |
| `jobs` | 列出最近后台任务 | 否 |
| `diagnose` | 结构化诊断后台任务（错误、失败测试、汇总） | 否 |
| `intent` | 内容操作（`tune_wave` / `add_enemy` / `add_upgrade` / `add_tower`） | `--json '<参数JSON>'` 用作操作入参；输出为文本 |
| `snapshot` | 创建 / 列出 / 查看 / 回退项目快照 | 否 |
| `version add` | 记录版本摘要并自动保存快照 | 否 |
| `playtest add` | 追加文字试玩记录（不记评分） | 否 |
| `connect` | 输出通用接入信息（MCP 片段 + CLI 提示词与命令） | 是（`--json` 输出结构化接入信息） |

完整参数见 [cli-reference.md](cli-reference.md)；工具列表见 [mcp-reference.md](mcp-reference.md)。

## 环境边界

- 真实 Unity 编译、测试、构建、截图只在装了 Unity 的 Windows（本项目验证版本 6000.7.1f1 + 已激活许可）上可用。
- 没有 Unity 的环境仍可做：`init`、`scaffold`（模板文件与工程骨架，ProjectVersion 只在检测到本机 Unity 时写入）、任务管理、`content-validate`、静态 `inspect`、`context-export`、快照、版本记录、`playtest add`、`connect` 与 `round brief`。
- 干净 Windows（无 Node / 无 Unity）与真实 winget / Unity Hub 无头安装尚未实测；详见 [verification.md](verification.md)。
- 不开 `setup` 不会阻止上述命令执行；`doctor` 只给建议，不替用户自动安装软件。

## 相关文档

- [connect-agent.md](connect-agent.md)：MCP 客户端与命令行 Agent 的统一接入入口
- [workflow.md](workflow.md)：推荐开发流程、任务与检查点
- [cli-reference.md](cli-reference.md)：全部 CLI 子命令
- [studio.md](studio.md)：本地多项目工作台（可选）