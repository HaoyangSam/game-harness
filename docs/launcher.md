# 一键启动器 v1（引导器 + 管理器）

给编程小白用的入口：Windows 上双击 `launcher/GameHarnessLauncher.cmd`，照窗口提示走 6 步，最后打开 studio 面板。之后双击同一个文件会直接沿用上次的游戏目录。面向用户的说明在仓库根目录 `QUICKSTART.md`。

## 文件

| 文件 | 作用 |
| --- | --- |
| `launcher/GameHarnessLauncher.cmd` | Windows 双击入口（纯 batch）。有 Node 就直接跑 `launcher-core.mjs wizard`；**没有 Node** 时问你要不要从 nodejs.org 下载官方 MSI（URL 与 sha256 写死在文件顶部，单测核对和 manifest 一致）→ `curl` 下载 → `Get-FileHash` 核对 → `msiexec /qb` 安装 → 重新进引导；选 N 则打开官网自己装 |
| `launcher/launcher-core.mjs` | 零依赖 Node 实现：环境检测、写 AI 工具配置（改前备份）、建底板、调 `doctor --fix`、`git pull --ff-only` 更新、最后拉起 studio |
| `runtime/manifest.json` | 清单：推荐 Node（v22.23.2 + 官方 MSI 地址 + 真实 sha256 `ce9572ae…` + 31727616 字节）、推荐 Unity（6000.7.1f1，`auto_download:false`，`needs_login:true`，只给官方下载/存档页）、模板版本（survivor 1.0.0 默认 / grid 0.7.10）、模块（当前空）、MCP 接入定义、`rea_agents.preinstall:false` |

## 六步（`node launcher/launcher-core.mjs [wizard]`）

1. **Node**：要求 ≥ 22（当前 `v22.23.2`）。版本太低只提示官网地址（.cmd 才负责缺 Node 时的安装）。
2. **Unity**：调 `lib/engines.mjs` 的 `detectEngines` 找 Hub 与编辑器，推荐 6000.7.1f1。没找到时循环提示：`o` 打开官方下载页 / `h` 打开 Unity Hub / `r` 重新检测 / 回车跳过。**不下载、不静默安装 Unity**（要账号和许可）。
3. **登录激活**：提示去 Unity Hub 登录并激活 Personal 许可；只做粗略提示（看 `C:\ProgramData\Unity\Unity_lic.ulf` 在不在），不会假装知道你有没有登录。
4. **接入 AI 工具**（改前先备份 `*.bak-<时间戳>`，只合并 `mcpServers["game-harness"]`，其它字段原样保留；JSON 不合法就跳过不改）：
   - Claude Code：`~/.claude.json`（检测 `~/.claude` 目录或该文件）
   - Claude Desktop：`%APPDATA%\Claude\claude_desktop_config.json`（检测 `%APPDATA%\Claude`）
   - Cursor：`~/.cursor/mcp.json`（检测 `~/.cursor`）
   - DeepSeek Harness：本仓库本身就是 DSH 插件（`cordis.patch.yml`），走官方命令 `npx -y @deepseek-ai/dsh plugin --profile web add <仓库>`；执行前先备份 `~/.dsh/profiles/{web,desktop}/cordis*.yml`。交互模式下按 `y` 才执行；`--yes` 需再加 `--dsh-plugin`。
   - 写入的条目：`{ "command": "node", "args": ["<仓库>/bin/game-harness.mjs", "mcp", "--workspace", "<计划中的游戏目录>"] }`；已经一致时不重写、不产生新备份。
5. **选底板**：`--workspace` 指定或沿用上次（`~/.game-harness/launcher.json` 的 `last_workspace`）就直接用；否则列出 manifest 里的底板（默认 1 = 割草幸存者），新建目录 = `initProject` + `scaffoldUnityProject({ template })`，默认位置 `文档\GameHarnessGames\my-survivor-game`。项目名「我的割草幸存者」。
6. **打开 studio**：进程内调用 `lib/studio.mjs` 的 `startStudio(ws, { open })`，打印地址并保持运行（Ctrl+C 结束）。

`--yes` 不提问全默认（仍不会静默装 Unity、不会预下载 rea-agents）；`--no-open` 不开浏览器；`--home <dir>` 仅测试用。

## 其它命令

```powershell
node launcher\launcher-core.mjs status [--json] [--home <dir>]    # 只读检查清单（Node/Unity/Hub/许可/游戏目录/模板/rea-agents 不预下载）
node launcher\launcher-core.mjs fix --workspace <dir>              # = game-harness doctor --fix
node launcher\launcher-core.mjs update                             # = git pull --ff-only（非 git 目录明确说没法一键更新）
node bin\game-harness.mjs doctor --fix [--workspace <dir>]         # 修复环境本体（lib/doctor.mjs）
```

`doctor --fix` 只做幂等、不覆盖用户内容的修复：建 `~/.game-harness`；补工程缺失的 `docs/*` 目录；补缺失的 `HarnessBridge.cs` / `BuildGame.cs`（`ensureUnityBridge` / `ensureUnityBuildScript`，只在缺文件时复制）；整个 Unity 工程缺失时套默认底板（survivor）；快照索引读不了 → 列为手动项。Unity 没装 / 没登录 → 只列"需要你手动"，退出码 1。

## sha256 校验

- `sha256File` / `verifySha256`（`launcher-core.mjs`）供任何下载后校验用；Node MSI 的校验在 `.cmd` 里：`Get-FileHash -Algorithm SHA256` 与文件顶部常量比对，不一致直接停（不运行安装包）。
- 单测断言 `.cmd` 里的版本 / URL / sha256 与 `runtime/manifest.json` 完全一致。

## 实测记录（2026-12-23，本机）

- `node launcher\launcher-core.mjs status` → Node ✓ v22.23.2、Unity ✓ 6000.7.1f1、Hub ✓、许可证文件 ·（本机没看到，提示手动登录）、模板 survivor/grid 在、`rea-agents 预下载：否`；退出码 0。
- 临时 home + 临时工作区跑 `wizard --yes --no-open`：Claude Code 已存在配置 → 写出合并结果并留 `*.bak-*`（原 `theme`/`other` 保留）；Cursor 新建 `mcp.json`；Claude Desktop / DSH 没检测到 → 跳过；`ensureBoard` 新建「我的割草幸存者」工作区（survivor 底板）；studio 启动后 `GET /api/state` 返回 `ok=true, version=0, stage=刚起步`（新工程还没跑过测试/构建，四项「已确认」都是 `false`，属实）。
- `doctor --fix`：删掉临时工作区里的 `HarnessBridge.cs` 后运行 → 输出 `[已修复] 补齐了编辑器桥文件`，文件回来，退出码 0。
- `cmd /c launcher\GameHarnessLauncher.cmd status`：进到 `launcher-core.mjs status`，中文输出正常（`chcp 65001` 生效），退出码 0。
- 交互式 `wizard`（不带 `--yes`）：依次回车过许可提示、回车选默认底板、输入一个新目录 → 输出 `✓ 建好了：我的割草幸存者（底板 survivor）` → `studio 已启动：http://127.0.0.1:<端口>/`，全程中文、无内部词。
- `npm test` **86/86 通过**（新增 5 条 `launcher:` 单测：清单与 `.cmd` 常量/sha256 校验、MCP 合并/备份/坏 JSON/未装跳过/DSH、建底板与 `doctor --fix`、`wizard --yes` 全流程、`status/update/help`）；`npm run check` 通过。

## 边界与未验证

- **没有在"完全没装过东西"的 Windows 上实测**（本机已装 Node/Unity/Hub）：（1）`.cmd` 里"缺 Node → 下载 MSI → 校验 → msiexec → 重新进引导"整条路径**未验证**（只核对了官方 sha256 与 URL）；（2）Unity 缺失分支只走了代码路径与提示文本，没有真机验证打开下载页后的流程。
- Claude Desktop、Cursor、DSH 的真实客户端读取这些配置**未验证**（只验证了写文件内容正确、备份存在）；DSH 官方插件命令**本轮没有实际执行**（需联网）。
- `update`（`git pull --ff-only`）只写了实现与非 git 目录的提示，本轮没在真实远端上拉过。
- 按要求 P0 不做：模块市场、多版本切换、非 Windows 平台。