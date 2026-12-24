# 快速上手（开发者）

## 环境要求

- 操作系统：Windows 10/11（本仓库验证环境为 Windows 10 IoT 企业版 LTSC 21H2）。
- Node.js 22（验证版本 22.23.2）；仓库零第三方运行时依赖。
- Unity **6000.7.1f1**，使用 Unity Hub 安装并激活 Personal 许可即可；Windows Build Support 随 Windows 版编辑器提供。
- 可选：Python/REA 工具链仅在使用参考拆解时需要；Sculta 为可选外部工具，不安装不影响其他功能。

推荐配置见 `runtime/manifest.json`。首次安装可用启动器自动下载并校验 Node 安装包、写入 MCP 配置；Unity 需手动安装并登录。

## 通过启动器初始化

1. 双击 `launcher/GameHarnessLauncher.cmd`。
2. 按向导依次检查 Node、Unity 与许可，接入已安装的 AI 客户端。
3. 选择起手模板并创建游戏目录（默认 `文档\GameHarnessGames\my-survivor-game`）。
4. 向导结束后浏览器打开 `http://127.0.0.1:<端口>/` 的 Studio 页面。

命令行等价入口：

```powershell
node launcher/launcher-core.mjs wizard
node launcher/launcher-core.mjs status
node launcher/launcher-core.mjs fix
node launcher/launcher-core.mjs update
```

## 手动初始化

```powershell
cd C:\Users\admin\Documents\game-harness
node bin/game-harness.mjs doctor
node bin/game-harness.mjs init --name "我的游戏" --genre survivor --core-loop "自动攻击与升级" --slice-minutes 12
node bin/game-harness.mjs scaffold --template survivor
node bin/game-harness.mjs studio
```

`init` 在当前目录或 `--workspace` 指定目录写入项目配置、设计文档与 AGENTS 规则；`scaffold` 把模板复制到 `UnityProject/`，不覆盖已有文件。模板选择与差异见 [templates.md](templates.md)。

## 开发检查

```powershell
npm test
npm run check
node bin/game-harness.mjs --version
node bin/game-harness.mjs tools
```

`npm test` 运行全部 Node 测试（Windows 下使用 glob `tests/*.test.mjs`）；`npm run check` 对全部源码模块做语法检查，并核对模板与示例同步性。

## 接入 AI 工具

- MCP 客户端（Claude Code / Claude Desktop / Cursor 等）配置方式见 [mcp-reference.md](mcp-reference.md)。
- DeepSeek Harness：`index.mjs` 与 `cordis.patch.yml` 注册同一批工具与 `game-harness` 资源技能。
- 在会话开始时让代理调用 `game_project_get` 与 `game_round_brief`，按 [workflow.md](workflow.md) 推进。

## 下一步

- 了解工具与模块：[architecture.md](architecture.md)
- 查看命令与工具：[cli-reference.md](cli-reference.md)、[mcp-reference.md](mcp-reference.md)
- 了解 Studio：[studio.md](studio.md)
- 遇到问题：[troubleshooting.md](troubleshooting.md)