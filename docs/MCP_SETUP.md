# MCP 接入（让更多 AI 用上 Game Harness）

Game Harness 的软件版自带一个零依赖 MCP stdio 服务器：

```powershell
node "C:\Users\admin\Documents\game-harness\bin\game-harness.mjs" mcp --workspace "D:\MyGame"
```

它暴露与 DSH 插件完全相同的 **22 个** `game_*` 工具（`initialize` / `tools/list` / `tools/call`），另外还提供：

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

- 在会话开始时调用 `game_project_get` 看模式；需要自由发挥就调用 `game_project_update({ "mode": "free" })` 或直接用 `init --mode free` 建项目。
- 把 Game Harness 当成“Unity 工具层 + 执行器 + 证据账本”：`game_unity_inspect` 先看工程结构，`game_unity_editor` 做受控的场景/对象/材质/预制体操作，`game_preset_run` / `game_custom_run` 负责后台跑命令并留下 job 日志，`game_unity_diagnose` 把日志与测试 XML 变成结构化错误，`game_job_wait` 拿最终结果。
- 也可以完全不用阶段门与任务板，只把它当 Unity 检查/编辑/诊断/构建 MCP。
- 它不会限制文件编辑、功能数量、架构选择或并行任务；`guided` 模式下的硬约束只在 `guided` 生效。

## 故障排查

- 客户端连不上：先在终端手动运行上面的 `node ... mcp --workspace ...`，它应该保持静默等待 JSON-RPC 行输入；手动输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 回车应得到一行 JSON。
- 中文路径/空格路径：在 JSON 里用双反斜杠或正斜杠（`C:/Users/...`）。
- 不确定工具名：运行 `node bin/game-harness.mjs tools` 查看全部 22 个工具。
- 若客户端只支持 SSE 旧协议，可先用 CLI（`node bin/game-harness.mjs tool <name> --json ...`）作为过渡。