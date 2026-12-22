# MCP 接入（让更多 AI 用上 Game Harness）

Game Harness 的软件版自带一个零依赖 MCP stdio 服务器：

```powershell
node "C:\Users\admin\Documents\game-harness\bin\game-harness.mjs" mcp --workspace "D:\MyGame"
```

它暴露与 DSH 插件完全相同的 **27 个** `game_*` 工具（`initialize` / `tools/list` / `tools/call`），另外还提供：

- `resources/list` / `resources/read`：`game-harness://skill/game-harness`（完整工作流 skill 文本）；
- `prompts/list` / `prompts/get`：`game-harness-workflow`（可传 `goal` 参数生成带目标的引导提示）。

`--workspace` 是默认工作目录，客户端调用工具时也可以每次传 `workspace` 覆盖。

## 通用 MCP 配置（Claude Desktop / Claude Code / Cursor / Codex 等）

不同客户端的配置文件位置不同，但 `mcpServers` 结构通常一致：

```json
{
  "mcpServers": {
    "game-harness": {
      "command": "node",
      "args": [
        "C:\\Users\\admin\\Documents\\game-harness\\bin\\game-harness.mjs",
        "mcp",
        "--workspace",
        "C:\\Users\\admin\\Documents\\game-harness\\examples\\first-slice"
      ]
    }
  }
}
```

如果之后用 `npm install -g` 安装本包，也可以写成：

```json
{
  "mcpServers": {
    "game-harness": {
      "command": "game-harness",
      "args": ["mcp", "--workspace", "D:\\MyGame"]
    }
  }
}
```

Claude Code 也可以用命令行添加：

```powershell
claude mcp add game-harness -- node "C:\Users\admin\Documents\game-harness\bin\game-harness.mjs" mcp --workspace "D:\MyGame"
```

（具体子命令以客户端版本为准；核心是 `command=node`，`args` 指向 `bin/game-harness.mjs mcp --workspace <项目目录>`。）

## 强 AI 怎么用

- 在会话开始时调用 `game_project_get` 看模式。模式只能由用户在终端用 `game-harness mode guided|free --workspace <项目目录>` 切换，或由用户在终端用 `game-harness init --mode free` 初始化；`game_project_update` 不提供 `mode`，代理尝试切换（包括 `game_project_init` 传 `mode: "free"`）都会被 `MODE_USER_ONLY` 拒绝。
- 把 Game Harness 当成“Unity 工具层 + 执行器 + 证据账本”：`game_unity_inspect` 先看工程结构，`game_unity_editor` 做受控的场景/对象/材质/预制体操作，`game_preset_run` / `game_custom_run` 负责后台跑命令并留下 job 日志、pid、超时与启动锁（同一 Unity 工程同时只允许一个引擎任务），`game_unity_diagnose` 把日志与**本任务隔离的**测试 XML 变成结构化错误（缺 XML 或 `tests === null` 判未验证/失败），`game_job_wait` 拿最终结果，`game_job_cancel` 取消运行中任务。
- 证据纪律：任务标 `done` 的 `evidence` 必须带真实 `job_id`，工具会回查 `jobs/*.json` 的 status/exit_code、日志非空与测试数；数字声明（如 `7/7 通过`、`passed=7`、`failed=1`）与 job 对不上就拒。`free` 模式也不能免 `done` 证据。
- 也可以完全不用阶段门与任务板，只把它当 Unity 检查/编辑/诊断/构建 MCP。
- 它不会限制文件编辑、功能数量、架构选择或并行任务；`free` 只是放宽 WIP/P0 与阶段门硬约束，不代表可以跳过真实性验证。

## 故障排查

- 客户端连不上：先在终端手动运行上面的 `node ... mcp --workspace ...`，它应该保持静默等待 JSON-RPC 行输入；手动输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 回车应得到一行 JSON。
- 中文路径/空格路径：在 JSON 里用双反斜杠或正斜杠（`C:/Users/...`）。
- 不确定工具名：运行 `node bin/game-harness.mjs tools` 查看全部 27 个工具。
- 若客户端只支持 SSE 旧协议，可先用 CLI（`node bin/game-harness.mjs tool <name> --json ...`）作为过渡。