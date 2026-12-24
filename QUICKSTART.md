# 快速开始

Game Harness 把 Unity 工程检查、后台编译/测试/构建、版本快照与本地网页控制台放在一起。按下面步骤准备环境并创建第一个游戏项目。

## 第一次：双击启动器

打开仓库目录下的 `launcher` 文件夹，双击 **`GameHarnessLauncher.cmd`**，按窗口提示完成 6 步（约 15 分钟）：

1. **检查 Node**：没有 Node 22 时，启动器会询问是否下载官方安装包并校验 SHA-256 后安装。
2. **检查 Unity**：需要 **Unity 6000.7.1f1**；未安装时按窗口提示打开官方下载页，安装后回到窗口重试。
3. **激活许可**：在 Unity Hub 登录账号并激活免费的 Personal 许可（只需一次）。
4. **接入 AI 工具**：启动器会为检测到的 Claude Code / Claude Desktop / Cursor 写入 MCP 配置（修改前自动备份）；DeepSeek Harness 按提示单独接入。
5. **选择起手模板**：直接回车使用默认的割草幸存者模板；也可选择塔防模板或格子肉鸽模板。项目默认建在 `文档\GameHarnessGames\my-survivor-game`。
6. **打开控制台**：向导结束后自动打开本地 Studio 页面。

命令行等价入口：`game-harness setup`（检测并准备机器组件；交互终端会先列出变更清单并确认，脚本/非交互环境加 `--yes`，已就绪时不会重装或改写配置）。

## 日常使用

1. 在 Studio 点击 **▶ 试玩**；关闭游戏窗口后填写简短反馈（哪里卡住、哪里无聊或太难、最想改的一件事）。
2. 在页面底部输入想改的内容，或点击快捷词（太难了 / 太简单了 / 加个新东西 / 挺好），生成可复制的 AI 指令。
3. 点击 **交给 AI 修改**（或把指令复制给已有 AI 工具）；完成后页面刷新版本号与工程状态。
4. 觉得改坏了点击 **回到上一版**：当前文件与反馈会先保存为快照再回退。
5. 需要分发时点击 **导出构建**：生成 `exports/<游戏名>-第N版.zip`，解压后双击 `GameHarness.exe` 运行。

## 命令行入口

```powershell
node bin/game-harness.mjs doctor
node bin/game-harness.mjs studio --workspace "D:\MyGame"
node bin/game-harness.mjs --help
```

`doctor` 预期输出包含 `Unity：已找到 6000.7.1f1` 与编辑器路径；`--help` 输出按“环境 / 工程 / Unity 与构建 / 任务 / 快照与版本 / 内容操作 / AI 协作 / 其它”分组，每条一行；`studio` 启动后输出本机 `http://127.0.0.1:<端口>/` 地址。

更多说明见 [README.md](README.md) 与 [docs/README.md](docs/README.md)。