# 一键启动器 v1（引导器 + 管理器）

给编程小白用的入口：Windows 上双击 `launcher/GameHarnessLauncher.cmd`，照窗口提示走 6 步，最后打开 studio 面板。之后双击同一个文件会直接沿用上次的游戏目录。面向用户的说明在仓库根目录 `QUICKSTART.md`。

## 文件

| 文件 | 作用 |
| --- | --- |
| `launcher/GameHarnessLauncher.cmd` | Windows 双击入口（纯 batch）。有 Node 就直接跑 `launcher-core.mjs wizard`；**没有 Node** 时问你要不要从 nodejs.org 下载官方 MSI（URL 与 sha256 写死在文件顶部，单测核对和 manifest 一致）→ `curl` 下载 → `Get-FileHash` 核对 → `msiexec /qb` 安装 → 重新进引导；选 N 则打开官网自己装。加 `--simulate-no-node` 时强制走缺 Node 分支：有 Node 则转给 `launcher-core.mjs bootstrap-node` 走 Node 下载校验安装流程（供实测/演练），确实没 Node 时跳过 Y/N 确认直接走 batch 自动安装；再传 `--dry-run-install` 只下载与校验、不真的运行 `msiexec` |
| `launcher/launcher-core.mjs` | 零依赖 Node 实现：环境检测、写 AI 工具配置（改前备份）、建底板、调 `doctor --fix`、`git pull --ff-only` 更新、最后拉起 studio；另外导出缺 Node 引导的四个可测试函数：`nodeBootstrapPlan`（从 manifest 得出 URL/sha256/大小/临时 msi 路径）、`downloadNodeInstaller`（可注入 `fetchImpl`，写临时文件并处理 HTTP 失败/空文件/超时）、`runNodeInstaller`（可注入 `spawnSyncImpl`/`platform`/`dryRun`，Windows 上执行 `msiexec /i <msi> /qb /norestart`）、`bootstrapNode`（串联：无 sha256 不下载 → 下载失败停 → sha256 不一致删文件且不运行安装包 → 校验通过才调用 msiexec）。CLI `bootstrap-node [--manifest <file>] [--mock-download <file>] [--temp-dir <dir>] [--dry-run-install]` |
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
node launcher\launcher-core.mjs bootstrap-node [--manifest <file>] [--mock-download <file>] [--dry-run-install]   # 缺 Node 下载校验安装（实测/演练入口）
node bin\game-harness.mjs doctor --fix [--workspace <dir>]         # 修复环境本体（lib/doctor.mjs）
```

`doctor --fix` 只做幂等、不覆盖用户内容的修复：建 `~/.game-harness`；补工程缺失的 `docs/*` 目录；补缺失的 `HarnessBridge.cs` / `BuildGame.cs`（`ensureUnityBridge` / `ensureUnityBuildScript`，只在缺文件时复制）；整个 Unity 工程缺失时套默认底板（survivor）；快照索引读不了 → 列为手动项。Unity 没装 / 没登录 → 只列"需要你手动"，退出码 1。

## sha256 校验

- `sha256File` / `verifySha256`（`launcher-core.mjs`）供任何下载后校验用；Node MSI 的校验在 `.cmd` 里：`Get-FileHash -Algorithm SHA256` 与文件顶部常量比对，不一致直接停（不运行安装包）。
- 单测断言 `.cmd` 里的版本 / URL / sha256 与 `runtime/manifest.json` 完全一致（也断言含 `--simulate-no-node`、`bootstrap-node`、`Get-FileHash`、`msiexec`）。

## 无 Node 分支验证记录（第 8 步，2026-12-24）

| 项 | 状态 | 怎么验的 / 结果 |
| --- | --- | --- |
| 可测函数抽离与 mock 单测 | 已验证 | `launcher: bootstrapNode downloads, verifies sha256, refuses tampered file, and only then calls msiexec` 用注入的 `fetchImpl`/`spawnSyncImpl` 覆盖 5 条：下载 HTTP 503 失败 → `download_failed` 且安装器调用 0 次；指纹不匹配 → `hash_failed`、删除临时 msi、安装器 0 次、文案「文件指纹对不上，已停止安装（没有运行安装包）」；校验通过 → 恰好调用一次 `msiexec /i <msi> /qb /norestart`；`dryRun` 只打印不调用；CLI `bootstrap-node --mock-download … --manifest … --dry-run-install` 退出 0 并打印「下载与指纹校验通过」。 |
| `.cmd --simulate-no-node` 真实下载 + 校验 + 不安装 | 已验证 | `cmd /c "launcher\GameHarnessLauncher.cmd --simulate-no-node --dry-run-install"` 输出：`== Game Harness 启动器（演练：模拟电脑上还没有安装 Node）==` → `下载与指纹校验通过（31727616 字节）；演练模式没有真的运行：msiexec /i C:\Users\admin\AppData\Local\Temp\node-22.23.2-x64.msi /qb /norestart`，退出码 0；下载的是 nodejs.org 真实 v22.23.2 MSI（31727616 字节），sha256 与 manifest 一致。 |
| `.cmd --simulate-no-node` 真实运行 msiexec | 部分验证 | 去掉 `--dry-run-install` 后实测进入真实 `msiexec /i … /qb /norestart`，下载与指纹校验仍通过，但本机已装同版本 Node v22.23.2，安装程序弹出「Node.js」窗口后停在交互界面超过 4 分钟未自行结束（`/qb` 是带基本界面模式，不是完全无界面），已手动终止该 msiexec 进程；**未能证明在干净 Windows 上无人值守完成安装**。 |
| MCP 客户端配置写入 | 已验证（文件层面） | 既有 `launcher:` 单测通过临时 home 验证 Claude Code 合并/备份、Cursor 新建、Claude Desktop/DSH 检测与跳过、坏 JSON 不改；本轮未重跑真实客户端加载。 |
| 干净 Windows（无 Node/Unity）完整引导 | 未验证 | 本机已装 Node v22.23.2 与 Unity 6000.7.1f1；无干净机器/虚拟机可测。Unity 缺失分支只验证代码与提示文本。 |
| MCP 客户端真实加载（Claude Desktop / Cursor） | 未验证 | 只验证写入的 JSON 结构、备份与 `mcpServers["game-harness"]` 条目正确；没有启动客户端让它实际拉起 MCP 服务器。 |
| DSH `npx @deepseek-ai/dsh plugin install` | 未验证 | 本轮未联网执行官方插件安装命令，只保留既有实现与单测覆盖的命令拼接/备份。 |
| `update`（真实 `git pull --ff-only`） | 未验证 | 既有单测只覆盖非 git 目录提示与参数/实现；本轮没有配置远端仓库做真实拉取。 |

## 实测记录（2026-12-23，本机，第 5 步当时）

- `node launcher\launcher-core.mjs status` → Node ✓ v22.23.2、Unity ✓ 6000.7.1f1、Hub ✓、许可证文件 ·（本机没看到，提示手动登录）、模板 survivor/grid 在、`rea-agents 预下载：否`；退出码 0。
- 临时 home + 临时工作区跑 `wizard --yes --no-open`：Claude Code 已存在配置 → 写出合并结果并留 `*.bak-*`（原 `theme`/`other` 保留）；Cursor 新建 `mcp.json`；Claude Desktop / DSH 没检测到 → 跳过；`ensureBoard` 新建「我的割草幸存者」工作区（survivor 底板）；studio 启动后 `GET /api/state` 返回 `ok=true, version=0, stage=刚起步`（新工程还没跑过测试/构建，四项「已确认」都是 `false`，属实）。
- `doctor --fix`：删掉临时工作区里的 `HarnessBridge.cs` 后运行 → 输出 `[已修复] 补齐了编辑器桥文件`，文件回来，退出码 0。
- `cmd /c launcher\GameHarnessLauncher.cmd status`：进到 `launcher-core.mjs status`，中文输出正常（`chcp 65001` 生效），退出码 0。
- 交互式 `wizard`（不带 `--yes`）：依次回车过许可提示、回车选默认底板、输入一个新目录 → 输出 `✓ 建好了：我的割草幸存者（底板 survivor）` → `studio 已启动：http://127.0.0.1:<端口>/`，全程中文、无内部词。
- 第 5 步当时 `npm test` 全部通过（以实际输出为准）（5 条 `launcher:` 单测：清单与 `.cmd` 常量/sha256 校验、MCP 合并/备份/坏 JSON/未装跳过/DSH、建底板与 `doctor --fix`、`wizard --yes` 全流程、`status/update/help`）；`npm run check` 通过。当前测试数请以实际 `npm test` 输出为准（第 8 步新增启动器 bootstrap 单测，不再把历史数字当现状）。

## 边界与未验证

- **没有在"完全没装过东西"的 Windows 上实测**（本机已装 Node/Unity/Hub）：（1）`.cmd` 里"缺 Node → 下载 MSI → 校验 → msiexec → 重新进引导"整条路径只做到真实下载+校验+启动 msiexec（`/qb` 带界面停在窗口，未在干净机器完成）；batch 的 `curl.exe` 下载分支也未被 `--simulate-no-node` 覆盖（该参数有 Node 时走 `bootstrap-node` 的 fetch 实现）；（2）Unity 缺失分支只走了代码路径与提示文本，没有真机验证打开下载页后的流程。
- Claude Desktop、Cursor、DSH 的真实客户端读取这些配置**未验证**（只验证了写文件内容正确、备份存在）；DSH 官方插件命令**本轮没有实际执行**（需联网）。
- `update`（`git pull --ff-only`）只写了实现与非 git 目录的提示，本轮没在真实远端上拉过。
- `/qb` 基本界面安装模式在无人值守场景可能等待人工点击；本轮按施工单保持 `msiexec /i <msi> /qb /norestart` 作为校验通过后的调用参数，未改为 `/qn`。若要在干净机器全自动安装，需要后续确认是否允许改参数。
- 按要求 P0 不做：模块市场、多版本切换、非 Windows 平台。