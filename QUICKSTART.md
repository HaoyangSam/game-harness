# 快速开始

Game Harness 把 Unity 工程检查、后台编译/测试/构建、版本快照、本地多项目工作台与通用 Agent 接入放在一起。最快路径只需要 Node ≥ 22：拿到仓库后直接运行 `node bin/game-harness.mjs --help`，无需 `npm install`，也不要求先跑 `setup`。

## 最快路径

```powershell
node bin/game-harness.mjs connect --workspace "D:\MyGame"
node bin/game-harness.mjs doctor --workspace "D:\MyGame"
node bin/game-harness.mjs --help
```

- 接入 Agent 的统一入口见 [docs/connect-agent.md](docs/connect-agent.md)：支持 MCP 的客户端粘贴 `connect` 输出的片段；只会跑命令的 Agent 按 [docs/agent-quickstart.md](docs/agent-quickstart.md) 执行。
- 真实 Unity 编译/测试/构建/截图另需 Windows 上的 Unity 6000.7.1f1 与已激活许可；没有 Unity 仍可做 `init`、任务、内容校验、静态 `inspect`、版本与试玩记录、`connect`、Studio 工作台。

## 可选：启动器或 setup 向导

想自动化准备机器组件时，可以双击 `launcher` 目录下的 **`GameHarnessLauncher.cmd`**，按向导检查 Node、Unity 与许可、MCP 客户端接入、起手模板与打开 Studio；或在终端运行 `game-harness setup`（先列变更清单并交互确认，脚本/非交互加 `--yes`，`--check` 只检测，`--dry-run` 只打印计划，已就绪不重装不改写配置）。

`setup` 与启动器共用同一套检测/写入逻辑：为 Claude Code / Claude Desktop / Cursor 写 MCP 配置（改前备份、幂等），DeepSeek Harness 只给官方插件命令提示；不装客户端本体，不绕过 Unity 许可。

## 日常使用（Studio 多项目工作台）

1. `node bin/game-harness.mjs studio` 打开项目首页（新建/打开/切换项目），或 `studio --workspace "D:\MyGame"` 直接进入项目。
2. 左侧 7 页：总览 / 预览 / 版本 / 试玩与反馈 / 交接指令 / 构建与导出 / 环境与设置。
3. 试玩后填简短反馈（哪里卡住、哪里无聊或太难、最想改的一件事）；在「交接指令」页写修改意见（只进收件箱），点击 **复制开工指令** 发给外部 Agent。
4. 觉得改坏了，在「版本」时间线点 **回退到此快照**：当前文件与反馈会先保存为快照再回退。
5. 需要分发时在「构建与导出」或总览点击 **导出构建**：生成 `exports/<游戏名>-第N版.zip`，解压后双击 `GameHarness.exe` 运行。

命令行等价流程：

```powershell
node bin/game-harness.mjs round brief --workspace "D:\MyGame"
node bin/game-harness.mjs preset unity_compile --workspace "D:\MyGame"
node bin/game-harness.mjs wait <jobId> --workspace "D:\MyGame"
node bin/game-harness.mjs diagnose <jobId> --workspace "D:\MyGame"
node bin/game-harness.mjs version add --workspace "D:\MyGame" --title "第 1 版" --summary "第一版可玩内容"
```

`doctor` 只给建议，不阻止命令执行；`--help` 输出按“环境 / 工程 / Unity 与构建 / 任务 / 快照与版本 / 内容操作 / Agent 接入 / 其它”分组。更多说明见 [README.md](README.md)、[docs/agent-quickstart.md](docs/agent-quickstart.md) 与 [docs/README.md](docs/README.md)。