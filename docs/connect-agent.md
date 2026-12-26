# 接入 Agent（通用接入入口）

Game Harness 是通用工具层，不是 Agent 调度器：软件本身不内嵌也不调用任何 AI，不保存 AI 命令、不运行 AI 回合、不绑定某个客户端。支持 MCP 的 Agent 和只会跑命令的 Agent 都能按同一份引导接入。

按你手里的 Agent 类型选择下面一条路径即可；两条路径调用的是同一批工具与同一份项目账本。

## 一、支持 MCP 的客户端

### 1. 生成通用接入信息

在仓库根目录运行（`<项目目录>` 换成你的 Game Harness 项目绝对路径）：

```powershell
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame"
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame" --json
```

输出包含 `mcp.server_name`、`mcp.entry`、开场提示 `prompt`，以及给命令行 Agent 的 `cli_prompt` 与 `cli_steps`。纯文本模式会直接打印可粘贴的 `mcpServers` JSON 片段和提示词；`--json` 模式输出同样内容的 JSON。Windows 路径由 JSON 序列化自动转义（例如 `C:\\Games\\MyGame`），直接复制整段 JSON 即可，不要手工去掉反斜杠。

通用片段形态：

```json
{
  "mcpServers": {
    "game-harness": {
      "command": "node",
      "args": [
        "<仓库绝对路径>/bin/game-harness.mjs",
        "mcp",
        "--workspace",
        "<项目绝对路径>"
      ]
    }
  }
}
```

真实路径以 `connect` 输出为准；项目没有初始化或路径不存在时，`connect` 会直接报错并说明原因，不会写死示例路径。

### 2. 开场提示

把 `connect` 输出的 `prompt` 作为第一条消息发给 Agent，例如：

> 请在 `<项目目录>` 开发这个游戏项目。先调用 game_project_get 和 game_round_brief 读取项目状态与开工输入，遵循项目根目录 AGENTS.md；所有通过和完成声明必须引用真实 job 证据，不评价游戏。

### 3. 已自动写入的 3 个客户端

`node bin/game-harness.mjs setup --workspace <项目目录>`（交互终端先列清单并确认；非交互环境加 `--yes`）会为检测到的以下客户端写入 MCP 配置，修改前自动备份，已一致时不重复写入：

| 客户端 | 配置文件 |
| --- | --- |
| Claude Code | `~/.claude.json` |
| Claude Desktop | `%APPDATA%/Claude/claude_desktop_config.json` |
| Cursor | `~/.cursor/mcp.json` |

DeepSeek Harness 由 `setup` 输出官方插件命令提示（不自动执行），按提示手动运行即可。`setup` 只处理机器级组件与客户端配置，不安装客户端本体；不运行 `setup` 也不影响 CLI 和 MCP 服务器本身的使用。

### 4. 其它客户端手动粘贴

把 `connect` 输出里的 `mcpServers.game-harness` 条目合并进目标客户端的 MCP 配置 JSON（保留其它 server），保存后重启客户端，再发送 `prompt`。不同客户端的配置位置与字段名以其官方文档为准；Studio「环境与设置」页也会只读展示同一份片段与提示词，并提供复制按钮。

## 二、只会跑命令的 Agent（如豆包工作、WorkBuddy 等）

不需要 MCP、不需要 Studio、不需要任何客户端配置：

1. 先让 Agent 阅读仓库根目录的 [docs/agent-quickstart.md](agent-quickstart.md)（纯命令行完整流程）与项目根目录的 `AGENTS.md`。
2. 运行 `node bin/game-harness.mjs connect --workspace <项目目录>`（或加 `--json`），把 `cli_prompt` 发给 Agent，把 `cli_steps` 作为命令序列起点。
3. Agent 在项目目录里按 quickstart 用 `node <仓库绝对路径>/bin/game-harness.mjs <子命令> --workspace <项目目录>` 完成读取、修改、编译/测试/诊断与版本记录。

`AGENTS.md` 开头也写了同一条 CLI 兜底路径与 5 个最常用子命令；`init` 会在项目根额外写一个只有 `@AGENTS.md` 一行的 `CLAUDE.md`（只在不存在时创建，不覆盖已有文件，重复 `init` 幂等）。

## 三、共同约定

- 开工先读 `game_round_brief`（或 `game-harness round brief --workspace .`）与 `game_project_get`，并遵循项目 `AGENTS.md`。
- 通过/完成声明必须引用真实 job 证据；工具会回查状态、退出码与测试摘要，不评价游戏好不好玩。
Studio 的「交接指令」页只负责收件箱与复制开工指令；「环境与设置」只读展示通用 MCP 片段、开场提示与 CLI 提示词，不写配置、不保存 AI 命令。
- 项目模式切换只由用户在终端或 Studio 手动触发。

## 实测范围

- 目前只有 **Claude Code 2.1.337** 走过真实 Claude Code → MCP → 真实 Unity 的完整闭环，证据见 [e2e-mcp.md](e2e-mcp.md) 的「真实 AI → Unity 完整闭环（v1.0.0 前）」章节。
- 其它 MCP 客户端（如 Codex、其它支持标准 `mcpServers` 配置的客户端）按标准接入方式提供片段，但未逐一实测；不宣称覆盖全部客户端。
- Claude Desktop / Cursor 自动写入 MCP 配置的流程只在临时 HOME 下做过单元测试，真实客户端连接未逐一实测；详见 [verification.md](verification.md)。
- 只会跑命令的 Agent 使用与 CLI 用户相同的命令序列，已在本机用纯命令行流程实跑；未与每一个具体 Agent 产品逐一联调。