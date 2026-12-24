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

- 在会话开始时调用 `game_project_get` 看模式。模式切换由用户运行 `game-harness mode guided|free --workspace <项目目录>`，或由用户用 `game-harness init --mode free` 初始化；工具不提供代理改模式的入口：`game_project_update` 不暴露 `mode`，`game_project_init` 传 `mode: "free"` 在非用户上下文会报 `MODE_USER_ONLY`。`project.json` 仍在工作区，`mode_policy: "user_only"` 是流程约束与工具侧校验，不是 OS 权限隔离。
- 把 Game Harness 当成“Unity 工具层 + 执行器 + 证据账本”：`game_unity_inspect` 先看工程结构，`game_unity_editor` 做受控的场景/对象/组件/材质创建与属性读写/网格读取、几何与拓扑编辑、属性与顶点编辑、非可读网格复制与场景引用刷新/场景与资产预览截图（支持自定义相机、正交取景、光照/环境光、透明背景与动画片段采样）/Play Mode 运行态预览（`capture_runtime_preview`：真实 Play Mode 等待指定帧后截图并返回对象数/时间/Console 错误摘要，不保存场景、不模拟输入）/渲染器材质槽读写/预制体实例化与预制体资产读取、批处理编辑/动画片段读取与写入/UI 画布创建、元素批量添加与布局查询（`create_ui_canvas / add_ui_element / get_ui_layout`：Screen Space Overlay Canvas + CanvasScaler/GraphicRaycaster/按需 EventSystem，empty/panel/image/text/button 与锚点/文本/按钮/布局组，只读布局/世界与屏幕矩形；要求工程安装 `com.unity.ugui`，不生成美术/字体资产、不做 TextMeshPro 高级排版或运行时点击测试）（37 动作），`game_preset_run` / `game_custom_run` 负责后台跑命令并留下 job 日志、pid、超时；启动锁只锁 harness 自己发起的引擎预设/桥任务，`game_custom_run` 直接调 Unity 不受锁约束；`game_unity_diagnose` 把日志与**本任务隔离的**测试 XML 变成结构化错误（缺 XML 或 `tests === null` 判未验证/失败），`game_job_wait` 拿最终结果，`game_job_cancel` 取消运行中任务。
- 证据纪律：任务标 `done` 的 `evidence` 必须带真实 `job_id`，工具会回查 `jobs/*.json` 的 HMAC 签名（密钥默认 `~/.game-harness/ledger.key`）、status/exit_code、日志与测试 XML 摘要、XML 平台、时间顺序与复用，并核对数字声明；这是防误改/防直接手写 job 的校验，不是 OS 权限隔离。验收点名 `EditMode` 时还必须提供 `unity_editmode_tests` 且 XML 全部通过的证据，点名 `PlayMode` 时提供 `unity_playmode_tests`，只写“测试”则任一平台通过即可。`free` 模式也不能免 `done` 证据。
- `game_content_validate` 对 `grid-content.json` 做 token 级严格校验（拒绝重复键、小数/指数数字字面量，如 `20.0`），与 C# 运行时行为对齐；运行时加载或回退内置默认都会写 `[GameHarness] grid-content-loaded|fallback` 日志，诊断会把回退判为不通过。
- 也可以完全不用阶段门与任务板，只把它当 Unity 检查/编辑/诊断/构建 MCP。
- 它不会限制文件编辑、功能数量、架构选择或并行任务；`free` 只是放宽 WIP/P0 与阶段门硬约束，不代表可以跳过真实性验证。

## 已实测客户端（2026-12-23，V0.7.11）

- 本机 **Claude Code 2.1.337**（Windows）用临时配置实测通过，配置示例：

```json
{
  "mcpServers": {
    "game-harness": {
      "command": "node",
      "args": [
        "C:\\Users\\admin\\Documents\\game-harness\\bin\\game-harness.mjs",
        "mcp",
        "--workspace",
        "C:\\Users\\admin\\Documents\\game-harness-validation\\redrunner-workspace"
      ]
    }
  }
}
```

```powershell
claude --mcp-config <临时配置文件.json> --strict-mcp-config --allowedTools 'mcp__game-harness__game_project_get,mcp__game-harness__game_unity_inspect' -p "调用 game_project_get 与 game_unity_inspect 并汇报关键结果"
```

- 客户端把工具暴露为 `mcp__game-harness__game_project_get`、`mcp__game-harness__game_unity_inspect` 等；实测返回 guided 模式、G0 已通过 / G1–G5 待完成、5 个任务 done，以及 Unity 6000.7.1f1 / 场景 10 / 预制体 106 / 脚本 93 / 二进制资源 155 / Build Settings 为二进制序列化。仅允许 `game_job_status` 并传非法 id 时，客户端收到 `Game Harness error [INVALID_ID]: 无效的 job id`。
- 边界：本次用临时 `--mcp-config` 与 `--strict-mcp-config`，未改用户全局 MCP 配置；只实测只读工具与错误路径，写动作、长任务等待和 `resources/prompts` 读取未在真实 Claude Code 会话中逐项验证；Claude Desktop / Cursor / Codex 等其他客户端未逐一实测。

## 故障排查

- 客户端连不上：先在终端手动运行上面的 `node ... mcp --workspace ...`，它应该保持静默等待 JSON-RPC 行输入；手动输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 回车应得到一行 JSON。
- 中文路径/空格路径：在 JSON 里用双反斜杠或正斜杠（`C:/Users/...`）。
- 不确定工具名：运行 `node bin/game-harness.mjs tools` 查看全部 27 个工具。
- 若客户端只支持 SSE 旧协议，可先用 CLI（`node bin/game-harness.mjs tool <name> --json ...`）作为过渡。