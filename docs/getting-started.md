# 快速上手

本指南按三步完成第一次使用：**1) 组件引导（setup）→ 2) 项目初始化 → 3) 接入 AI 工具**。

## 1. 组件引导（setup）

在仓库根目录执行：

```powershell
node bin/game-harness.mjs setup
```

也可以双击 `launcher/GameHarnessLauncher.cmd`，按 6 步向导准备环境；启动器与 `setup` 共用 `lib/setup.mjs` 的同一套检测与配置实现。

`setup` 只负责**机器级组件**；当前项目/工作区检查由 `doctor` 负责。

| 组件 | 检测与处理 |
| --- | --- |
| Node ≥ 22 | 检查当前进程版本；缺失或低于 22 时按 `runtime/manifest.json` 的官方 MSI 地址下载，校验 SHA-256 后调用 `msiexec /i ... /qb /norestart` |
| Unity Hub | 检查常见安装路径、PATH 与 Windows 注册表；缺失时有 `winget` 则执行 `winget install --id Unity.UnityHub --exact --accept-package-agreements --accept-source-agreements`，否则给出官方下载链接与手动步骤 |
| Unity Editor 6000.7.1f1 | 复用 `lib/engines.mjs` 的检测结果；缺失且已找到 Unity Hub 时执行 `"<Unity Hub.exe>" -- --headless install --version 6000.7.1f1 --changeset <changeset>`（changeset 取 `runtime/manifest.json`，为空则查询 Unity 官方 Release API；查不到就转手动步骤） |
| Unity 许可 | 只检测许可证文件并提示手动激活，不自动处理 |
| AI 客户端接入 | 检测 Claude Code CLI、Claude Desktop、Cursor、DeepSeek Harness；复用现有 MCP 配置写入（改前备份、幂等），不自动安装客户端本体；DeepSeek Harness 只给官方插件接入提示 |
| 模板 | 检查 `templates/` 下 4 个模板目录是否存在；缺失只报告，不自动下载 |

常用参数：

```powershell
node bin/game-harness.mjs setup --check        # 只检测，不改机器
node bin/game-harness.mjs setup --dry-run      # 只打印计划（actions 带 planned: true），不执行、不询问
node bin/game-harness.mjs setup --json         # stdout 只输出 JSON（交互提示走 stderr）
node bin/game-harness.mjs setup --yes          # 非交互执行：跳过确认（脚本、CI 与非 TTY 环境必填）
node bin/game-harness.mjs setup --workspace "D:\Games\MyGame"   # 写入 MCP 配置时带上 --workspace
```

默认等于 `--fix`，确认语义如下：

- **交互终端（stdin 是 TTY）**：先检测并逐项打印将执行的变更清单（每项一行，命令或 MCP 配置路径），然后只问一次 `确认执行以上 N 项变更？[y/N]`（默认 `N`）。输入 `y` / `yes` 才执行；直接回车或 `N` 不做任何变更、退出码 `2`，并提示「加 --yes 可跳过确认」。没有变更时直接报告就绪，不询问。
- **非 TTY 且未加 `--yes`**：不做任何变更，退出码 `2`，输出「非交互环境需要 --yes」；`--json` 时仍输出可解析 JSON（含 `confirmation_required: true` 与 `message`）。
- **加 `--yes`**：不询问、不打印变更清单，直接执行（可用于脚本与自动化）。
- **`--check` / `--dry-run`**：只检测或只打印计划，不询问、不执行、不修改机器或配置；`--dry-run` 的 actions 带 `planned: true`。

`--fix` 先检测，能自动的自动处理，不能的列在「还需你手动」里。退出码：`0` 表示必需项全部就绪（`ok` / `installed` / `fixed`）；`2` 表示有 `manual` 项、必需项被跳过，或确认被取消 / 非 TTY 缺 `--yes`（需人工，不算失败）；`1` 表示有失败项或参数错误。已就绪时重复执行不会重装、也不会改写已有配置。

手动步骤通常包括：

- **安装 Unity Hub**：打开 `https://unity.com/download` 下载官方安装包。
- **登录并激活许可**：打开 Unity Hub 登录 Unity 账号，在 许可/Licenses 页激活免费的 Personal 许可。
- **安装编辑器**：在 Unity Hub 的 Installs → Install Editor 中选择 6000.7.1f1。
- **接入 DeepSeek Harness**：在终端运行 `setup` 输出中给出的官方插件命令。

完成后重新检查：

```powershell
node bin/game-harness.mjs setup --check
```

## 2. 项目初始化

先检查机器组件，再检查/初始化项目工作区：

```powershell
node bin/game-harness.mjs doctor
node bin/game-harness.mjs init --name "我的游戏" --genre survivor --core-loop "自动攻击与升级" --slice-minutes 12
node bin/game-harness.mjs scaffold --template survivor
```

`doctor` 只检查当前工作区与 Unity 项目环境，不安装机器级组件。需要自动修复工作区可修复项时使用：

```powershell
node bin/game-harness.mjs doctor --fix
```

初始化后可用后台任务执行编译、测试、构建：

```powershell
node bin/game-harness.mjs preset unity_compile
node bin/game-harness.mjs preset unity_editmode_tests
node bin/game-harness.mjs preset unity_build_windows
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

Studio 新建项目时可从 4 个模板（survivor / tower / grid / rollball）中选一个，项目名默认「我的游戏」，存放目录必须位于项目根目录内；打开已有项目时目录必须包含 `.game-harness/project.json`。进入项目后左侧导航提供 总览 / 预览 / 版本 / 试玩与反馈 / AI 任务 / 构建与导出 / 环境与设置 7 页，页面说明见 [studio.md](studio.md)。

## 3. 接入 AI 工具

`setup` 会为检测到的 Claude Code、Claude Desktop、Cursor 写入 MCP 配置并保留改前备份；已有一致配置不会重复写入。DeepSeek Harness 按输出的官方插件命令手动接入，`setup` 不会自动执行。MCP 配置也可手动添加：

```text
node <仓库绝对路径>\bin\game-harness.mjs mcp --workspace <项目目录>
```

配置细节、各客户端 JSON 示例与 40 个 `game_*` 工具的说明见 [mcp-reference.md](mcp-reference.md)。

接入后在 AI 客户端里让代理先读取项目上下文、再改工程；推荐流程与检查点见 [workflow.md](workflow.md)。常见问题见 [troubleshooting.md](troubleshooting.md)。