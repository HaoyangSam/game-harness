# 快速上手

按三层完成第一次使用：**1) 准备环境（可选 setup）→ 2) 项目初始化 → 3) 接入 Agent**。除真实 Unity 操作本身外，CLI 不要求先运行 `setup`；`doctor` 只给建议，不会阻止后续命令。

## 1. 准备环境（可选）

硬前提：Windows 10/11 与 Node.js ≥ 22；真实 Unity 编译/测试/构建/截图另需 Unity 6000.7.1f1 与已激活许可。

如果想让工具帮忙检查与准备机器组件，可以在仓库根目录执行（不运行也不影响 CLI / MCP / 接入引导）：

```powershell
node bin/game-harness.mjs setup --check        # 只检测，不改机器
node bin/game-harness.mjs setup               # 交互终端先列变更清单并确认，只有 y 才执行
node bin/game-harness.mjs setup --dry-run     # 只打印计划（actions 带 planned: true）
node bin/game-harness.mjs setup --json        # stdout 只输出 JSON（交互提示走 stderr）
node bin/game-harness.mjs setup --yes         # 非交互执行：跳过确认（脚本/CI/非 TTY 环境）
node bin/game-harness.mjs setup --workspace "D:\Games\MyGame"   # 写 MCP 配置时带项目路径
```

也可以双击 `launcher/GameHarnessLauncher.cmd`，按向导准备环境；启动器与 `setup` 共用 `lib/setup.mjs` 的同一套检测与配置实现。

`setup` 只负责**机器级组件**；当前项目/工作区检查由 `doctor` 负责。

| 组件 | 检测与处理 |
| --- | --- |
| Node ≥ 22 | 检查当前进程版本；不足时可按 `runtime/manifest.json` 的官方 MSI 地址下载，校验 SHA-256 后安装 |
| Unity Hub | 检查常见安装路径、PATH 与 Windows 注册表；缺失时有 `winget` 则执行 `winget install --id Unity.UnityHub`，否则给出官方下载链接与手动步骤 |
| Unity Editor 6000.7.1f1 | 复用 `lib/engines.mjs` 的检测结果；缺失且已找到 Unity Hub 时尝试 `--headless install`，失败则转手动步骤 |
| Unity 许可 | 只检测许可证文件并提示手动激活，不自动处理 |
| MCP 客户端接入 | 检测 Claude Code CLI、Claude Desktop、Cursor、DeepSeek Harness；复用现有 MCP 配置写入（改前备份、幂等），不自动安装客户端本体；DeepSeek Harness 只给官方插件接入提示 |
| 模板 | 检查 `templates/` 下 4 个模板目录是否存在；缺失只报告，不自动下载 |

默认等于 `--fix`，确认语义：交互终端先打印将执行的变更清单，再只问一次 `确认执行以上 N 项变更？[y/N]`（默认 `N`），输入 `y` / `yes` 才执行；直接回车或 `N` 不做变更、退出码 `2`；非 TTY 且未加 `--yes` 同样不改动并返回退出码 `2`；`--yes` 跳过确认；`--check` / `--dry-run` 不询问、不执行。退出码 `0` 表示必需项全部就绪，`2` 表示有需人工处理的项或确认被取消，`1` 表示失败或参数错误。已就绪时重复执行不会重装、也不会改写已有配置。

手动步骤通常包括：打开 `https://unity.com/download` 安装 Unity Hub；登录并激活免费的 Personal 许可；在 Unity Hub 安装 6000.7.1f1；按 `setup` 输出提示接入 DeepSeek Harness。完成后可运行 `node bin/game-harness.mjs setup --check` 复查。

## 2. 项目初始化

在项目目录或通过 `--workspace` 指定项目，检查并初始化工作区（没有运行 `setup` 也可以直接执行）：

```powershell
node bin/game-harness.mjs doctor --workspace "D:\Games\MyGame"
node bin/game-harness.mjs init --workspace "D:\Games\MyGame" --name "我的游戏" --genre survivor --core-loop "自动攻击与升级" --slice-minutes 12
node bin/game-harness.mjs scaffold --workspace "D:\Games\MyGame" --template survivor
```

`doctor` 只检查当前工作区与 Unity 项目环境并给出建议，不安装机器级组件；需要自动修复工作区可修复项时使用 `node bin/game-harness.mjs doctor --fix --workspace "D:\Games\MyGame"`。

`init` 写入 `.game-harness/project.json`、项目文档、`AGENTS.md`（开头含 CLI 兜底段）与 `CLAUDE.md`（只有 `@AGENTS.md` 一行，缺失才创建，不覆盖已有用户文件；重复 `init` 幂等）。`scaffold` 套用 4 个起手模板之一：survivor / tower / grid / rollball。

初始化后可用后台任务执行编译、测试、构建（真实 Unity 环境）：

```powershell
node bin/game-harness.mjs preset unity_compile --workspace "D:\Games\MyGame"
node bin/game-harness.mjs wait <jobId> --workspace "D:\Games\MyGame"
node bin/game-harness.mjs diagnose <jobId> --workspace "D:\Games\MyGame"
node bin/game-harness.mjs preset unity_editmode_tests --workspace "D:\Games\MyGame"
node bin/game-harness.mjs preset unity_build_windows --workspace "D:\Games\MyGame"
```

也可以直接打开本地控制台（多项目工作台）：

```powershell
# 不带 --workspace：进入项目首页，在页面里新建或打开项目
node bin/game-harness.mjs studio

# 指定项目根目录（默认 %USERPROFILE%\Documents\GameHarnessGames）
node bin/game-harness.mjs studio --root "D:\GameHarnessGames"

# 直接打开已有项目（兼容原有用法，项目内 API 不带 ws 时落到它）
node bin/game-harness.mjs studio --workspace "D:\Games\MyGame"
```

Studio 新建项目时可从 4 个模板（survivor / tower / grid / rollball）中选一个，项目名默认「我的游戏」，存放目录必须位于项目根目录内；打开已有项目时目录必须包含 `.game-harness/project.json`。进入项目后左侧导航提供 总览 / 预览 / 版本 / 试玩与反馈 / 交接指令 / 构建与导出 / 环境与设置 7 页，页面说明见 [studio.md](studio.md)。Studio 不调用任何 AI、不保存 AI 命令、不写客户端配置；「交接指令」页只写收件箱并复制开工指令，「环境与设置」只读展示通用接入信息。

## 3. 接入 Agent

统一入口是 [connect-agent.md](connect-agent.md)，先按手里的 Agent 类型分叉：

### 支持 MCP 的客户端

```powershell
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame"
node bin/game-harness.mjs connect --workspace "D:\Games\MyGame" --json
```

`connect` 输出通用 `mcpServers.game-harness` JSON 片段（`command: node`，`args: ["<仓库绝对路径>/bin/game-harness.mjs","mcp","--workspace","<项目绝对路径>"]`，Windows 路径自动转义）与开场提示（先调 `game_project_get` 和 `game_round_brief`、遵循 `AGENTS.md`、通过必须引用 job 证据、不评价游戏）。把片段粘贴进任意支持标准 `mcpServers` 的客户端即可；`setup` 也能为已检测到的 Claude Code / Claude Desktop / Cursor 自动写入（改前备份、幂等），DeepSeek Harness 按其官方插件命令接入。使用 `--json` 时结构为 `{ mcp: { server_name, entry }, prompt, cli_prompt, cli_steps, workspace }`。

### 只会跑命令的 Agent（如豆包工作、WorkBuddy 等）

不需要 MCP 或 Studio：让 Agent 先读 [agent-quickstart.md](agent-quickstart.md) 与项目 `AGENTS.md`，再运行 `node bin/game-harness.mjs connect --workspace "D:\Games\MyGame"` 取 `cli_prompt` 与 `cli_steps`，按其中的绝对路径命令执行。项目 `AGENTS.md` 开头也给出同一套 CLI 兜底命令（`doctor`、`round brief`、`tool game_project_get`、`preset unity_compile`、`version add`）。

配置细节、各客户端 JSON 示例与 40 个 `game_*` 工具的说明见 [mcp-reference.md](mcp-reference.md)；接入后让 Agent 先读项目上下文再改工程，推荐流程与检查点见 [workflow.md](workflow.md)；常见问题见 [troubleshooting.md](troubleshooting.md)。