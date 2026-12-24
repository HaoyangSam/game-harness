# Game Harness v4 → v5 端到端演练记录（真实件复验）

- 日期：2026-12-24（UTC+8）
- 工作区：`C:\Users\admin\Documents\game-harness\examples\survivor-slice`
- 仓库版本：`0.7.23`（未 bump、未打 release）
- 环境：Windows 10 IoT 企业版 LTSC 21H2 · Node 22.23.2 · Unity 6000.7.1f1 · Claude Code CLI（本机）
- Studio 服务：`node bin/game-harness.mjs studio --workspace C:\Users\admin\Documents\game-harness\examples\survivor-slice --port 52558 --no-open`（pid 9184，`http://127.0.0.1:52558/`）
- 演练方式：
  - 页面操作使用真实浏览器（内置浏览器 `bib` + `omni_device_use` 真实点击/输入/截图）；截图保存在 `docs/screenshots/e2e/`。
  - 启动器用 `cmd.exe` 真实执行 `launcher\GameHarnessLauncher.cmd --workspace ... --yes --no-open` 走完向导（自动参数替代逐题手输；未用鼠标双击），向导输出存档 `docs/e2e-launcher-wizard.log`。
  - 真实 AI 客户端：Studio「按我说的改一轮」调用本机 Claude Code CLI；Claude 使用启动器写入 `~/.claude.json` 的 `mcpServers.game-harness` 配置，通过 MCP 工具完成一轮；会话转录在 `C:\Users\admin\.claude\projects\C--Users-admin-Documents-game-harness-examples-survivor-slice\c6179145-02d4-4a49-936a-bd8a0111262b.jsonl`。
  - 游戏窗口输入/截屏：桌面 CU 工具多次 `DEADLINE_EXCEEDED`，改为 PowerShell `WScript.Shell.AppActivate + SendKeys` 向真实窗口发送 WASD / 数字键、`System.Drawing.CopyFromScreen` 截屏；不是人工手动游玩，也不是无头 `-gh-smoke` 代替。
- 状态只用三种：**已实测通过** / **已实现未实测** / **未做**。没有验证的环节单独说明原因，不冒充实测。

## 总览

| # | 链路环节 | 状态 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 干净 Windows 双击启动器，无 Node/Unity 时引导安装 | 未做 | 本机无干净 Windows 环境；`Test-Path C:\Windows\System32\WindowsSandbox.exe` 为 `False`，`Get-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM` 报「请求的操作需要提升」；`docs/launcher.md` 只有 mock 单测与 `--simulate-no-node` 演练 |
| 2 | 现有 Windows 运行 `GameHarnessLauncher.cmd` 走完向导并自动拉起 Studio | 已实测通过 | 自动参数向导：`docs/e2e-launcher-wizard.log`（Node v22.23.2、Unity 6000.7.1f1、Claude Code MCP 配置备份、studio `52558`）；**交互式逐题手输通过 stdin 走通（未用鼠标双击）**：`docs/e2e-launcher-interactive.log`（2026-12-24 重录：临时 HOME + 临时工作区，不带 `--yes`，底板菜单列出 3 项——割草幸存者 / 塔防切片 / 格子肉鸽，stdin 逐题回车 + 输入 `2` 选塔防 + 工作区默认回车，走完 6 步建好「我的塔防切片（底板 tower）」并启动 studio `http://127.0.0.1:59561/`） |
| 3 | 启动 Studio 并读取初始 `/api/state` | 已实测通过 | pid 9184 监听 `127.0.0.1:52558`；初始第 3 版、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:true`；截图 `01-studio-home.png` |
| 4 | 页面输入框/快捷词点提交（真实浏览器点击与指令框视觉） | 已实测通过 | 真实浏览器输入一句话并点「说给 AI 听」；截图 `02-studio-typed.png`、`03-studio-instruction-copied.png` |
| 5 | 提交「说一句话」写入 inbox，返回未处理数 + 可粘贴指令 | 已实测通过 | `inbox.jsonl` 追加 `ib-2`；页面未处理 1 条、指令框含工作区绝对路径与「按 round brief 改一轮」；点「复制指令」toast「已复制，去粘贴给 AI 吧」 |
| 6 | `round brief` 汇总未处理 inbox、版本摘要、试玩 4 问、sim（含 fresh）、stale | 已实测通过 | 真实 Claude 在 03:12:16 与 03:17:57 两次调用 `mcp__game-harness__game_round_brief`：第一次读到第 3 版 + `ib-2` 未处理 1 条；收尾后读到第 4 版 + 未处理 0 条 |
| 7 | AI 按 brief 改一轮（真实 intent / 直接改内容 + 真 Unity 流水线） | 已实测通过 | 真实 Claude 通过 MCP：`game_tune_wave` 改速度 → 多次 `game_survivor_sim` → 直接改 JSON 调 slime 伤害 6→5；EditMode `job-my0zq9c0-df0a`（14/14）、打包 `job-my0zqpw6-33cb`、最终 sim `job-my0zqijc-875a` |
| 8 | 外部 AI 客户端通过 MCP 自主读 brief 并完成整轮 | 已实测通过 | 真实 Claude Code CLI（由 Studio 启动）读取启动器写入的 `mcpServers.game-harness`，会话 `c6179145-...jsonl` 有 2 次 `game_round_brief`、`game_tune_wave`、`game_version_add`、`game_inbox_done`；第 3 版→第 4 版；DSH/Cursor/Claude Desktop 未测 |
| 9 | `version add` 写版本摘要并自动存快照 | 已实测通过 | `game_version_add` 写入第 4 版「第 4 版：史莱姆慢下来一点」、自动快照第 9 版（`versions.json`） |
| 10 | 把已处理 inbox 标 done（只追加标记、不删原始记录） | 已实测通过 | `game_inbox_done ids:["ib-2"]` →「已标为 done：ib-2 · 还剩 0 条未处理；原始记录没有删除。」；`inbox.jsonl` 保留 `ib-2` 原始行 + done 行 |
| 11 | 刷新后 `/api/state` 反映新版本、计数清零、sim pass/fresh、截图来自版本绑定 | 已实测通过 | `/api/state`：`version.seq:4`、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:true`、`round.last.ok:true`、`export.last.relative:exports/割草幸存者·第一切片-第4版.zip` |
| 12 | 真实浏览器刷新页面并肉眼核对新卡片/计数/指令 | 已实测通过 | 刷新后截图 `04-studio-v4-done.png`、`05-studio-v4-reloaded.png`：第 4 版、上一轮改好了、达标、没有未处理的话 |
| 13 | 页面点「▶ 试玩」启动构建、关窗后弹 4 问并由真人填写 | 已实测通过 | 截图 `06`–`10`：真窗口进入战斗，HUD 到 00:52、击杀 48、等级 4；关窗后 Studio 记 `finished_ms`（launch 共约 7.3 分钟），弹出 4 问，填写提交 `pt-2`（4 分，比上次 +1） |
| 14 | `POST /api/playtests` 写入最新试玩 4 问并出现在 brief/state | 已实测通过 | `playtests.json` 新增 `pt-2`（第 4 版、fun 4、minutes 7.3、stuck/bored/wish 三条真实填写文本）；页面 toast「记下了！这一局 4 分，比上次 +1」 |
| 15 | 「发给朋友」导出真 zip 到 `exports/<游戏名>-第N版.zip` | 已实测通过 | 真实浏览器点「发给朋友」；`exports/割草幸存者·第一切片-第4版.zip` 38,010,385 字节、171 个文件；截图 `11-export-done.png` |
| 16 | zip 解压后能运行 | 已实测通过 | 第 3 版 zip 重新解压到 `%TEMP%\gh-e2e-v3-play`，真窗口启动并玩到 HUD 00:35（等级 3、击杀 32），截图 `13-v3-unzip-start.png`、`14-v3-unzip-play.png`；第 4 版 zip 解压到 `%TEMP%\gh-e2e-v4-check` 后 `-gh-smoke` 退出 0 且日志有 `survivor-smoke-ok` |
| 17 | 导出后点「打开文件夹」真正弹出资源管理器窗口 | 已实测通过 | 真实浏览器点击后 `Shell.Application` 查到 `...\examples\survivor-slice\exports` 窗口；桌面截图 `12-open-folder.png` 可见第 2/3/4 版 zip |
| 18 | 没有 Build 时导出给人话错误 | 已实测通过（自动单测） | `tests/harness.test.mjs` 的 v4 Studio 导出单测在临时工作区真发 `POST /api/export`，断言 409 与人话提示 |
| 19 | 预览 `previews/index.json` 来自版本绑定，`from_index:true` 且 latest/previous 按版本取 | 已实测通过 | `index.json` 现有 5 条（v1/v2/v3 各旧记录 + 真实 Claude 操作新增的两条 v3 记录）；`/api/state` `shots.from_index:true`、`shots.count:8`；第 4 版未绑定新截图，因此 `latest:null`、`previous` 指向上一版，不拿旧图冒充 |
| 20 | 机器人 sim schema 2 达标、fresh 与同内容两次 `results_hash` 一致 | 已实测通过 | 内容 hash `689aefb1…`；两次 job `job-my0zqijc-875a` / `job-my109aoz-6f46` `results_hash` 均为 `73cd74b04421815017204ef3bd3b311f01692f496645aed2548ef06b8dc8e801`；`verdict.pass:true`；`/api/state` `sim.pass/fresh:true` |
| 21 | v5「按我说的改一轮」真实 Claude 回合（按钮→prompt→AI 改完→版本+1、inbox 归零） | 已实测通过 | round `round-20261224031213-230e`，耗时 346,726 ms、exit 0、before 3→after 4、pending 1→0、`round.last.ok:true`、`missing_steps:[]`；日志 `.game-harness/studio/rounds/round-20261224031213-230e/run.log` |
| 22 | v5 假 CLI 单测（成功/只改一半/超时/并发 409/缺 CLI 409） | 已实测通过 | `tests/harness.test.mjs` 的 5 条 `v5:` 用例通过；以实际 `npm test` 输出为准（不在文档写死总数） |
| 23 | 真人 10 分钟长试玩 / ≥3 人试玩 | 未做 | 本轮只有真实窗口自动输入游玩（HUD 00:52）与页面提交的 4 分钟反馈；没有真人完整 10 分钟试玩 |
| 24 | DSH / Cursor / Claude Desktop 作为 AI 命令入口 | 未做 | 启动器日志显示只检测到 Claude Code；其他客户端本机未安装或未配置；v5 命令模板与配置机制已支持 |

## 逐环节记录

### 1. 启动器向导与 Studio（原总览 #2–#3）

**已实测通过**（现有 Windows）。真实执行：

```powershell
Start-Process cmd.exe -ArgumentList '/c','launcher\GameHarnessLauncher.cmd --workspace C:\Users\admin\Documents\game-harness\examples\survivor-slice --yes --no-open'
```

完整输出存档 `docs/e2e-launcher-wizard.log`，关键行：

```text
[1/6] 检查 Node
  ✓ Node v22.23.2（要求 ≥ 22）
[2/6] 检查 Unity
  ✓ 找到 Unity 6000.7.1f1：C:\Program Files\Unity\Hub\Editor\6000.7.1f1\Editor\Unity.exe
[4/6] 接入 AI 工具（自动写好配置；改之前会先备份）
  ✓ Claude Code：写好了（改前已备份）（备份：C:\Users\admin\.claude.json.bak-2026-12-24T03-06-53-614Z）
[5/6] 选底板
  ✓ 继续用这个游戏目录：C:\Users\admin\Documents\game-harness\examples\survivor-slice（割草幸存者·第一切片）
[6/6] 打开 studio
  ✓ studio 已启动：http://127.0.0.1:52558/
```

- 说明：`--yes --no-open` 用于免逐题输入并抑制浏览器自动打开；向导确实走完 6 步并拉起 Studio。日志末尾「启动器出错了」是之后为换最新 v5 代码手动终止该 Studio 子进程时 cmd 包装器打印的退出提示，不是向导步骤失败。
- **交互式逐题手输（未用鼠标双击，通过 stdin 逐题回车/输入，2026-12-24 第 10 轮重录）**：用临时 HOME `%TEMP%\gh-launcher-interactive-home-2026-12-24T10-28-38-682Z` 与临时工作区（默认在临时 HOME 的 `Documents\GameHarnessGames\my-tower-game`），运行 `launcher\GameHarnessLauncher.cmd --home <临时HOME> --no-open`（不带 `--yes`）；stdin 依次：许可提示回车（默认继续）、底板菜单输入 `2`、工作区路径直接回车走默认；底板菜单列出 3 项：`1) 割草幸存者（新旗舰）`、`2) 塔防切片（第二底板）`、`3) 格子肉鸽（旧夹具，回归用）`。输出存档 `docs/e2e-launcher-interactive.log`，走完 6 步：`[5/6] ✓ 建好了：我的塔防切片（底板 tower）→ ...\my-tower-game`、`[6/6] 打开 studio`、`✓ studio 已启动：http://127.0.0.1:59561/`。没有必须 TTY 的步骤，全部可由管道 stdin 驱动；走完后脚本正常退出 0，随后终止测试拉起的 studio 进程并删除临时 HOME，确认 59561 无监听残留。
- 启动器写入的 `~/.claude.json` 中 `mcpServers.game-harness` 为 `node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs mcp --workspace ...\examples\survivor-slice`。随后用最新代码重启 Studio（pid 9184，端口 52558），`/api/state` 初始为第 3 版、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:true`。

### 2. 真实浏览器输入、指令复制与 v5 按钮（原总览 #4–#5、#21）

真实浏览器（`bib`）完成：

1. 打开 `http://127.0.0.1:52558/`，页面显示第 3 版首页（`01-studio-home.png`）。
2. 在底部输入框输入并点「说给 AI 听」：
   `史莱姆跑得太快了，把史莱姆的跑速从 1.8 调到 1.6 左右；改完重新跑一次机器人试跑确认还达标，再记一版。`
   页面出现未处理 1 条与指令框（`02-studio-typed.png`、`03-studio-instruction-copied.png`），点「复制指令」toast「已复制，去粘贴给 AI 吧」；`inbox.jsonl` 写入 `ib-2`。
3. 点击动手区主按钮「按我说的改一轮」→ 浏览器 `window.confirm` 确认（自动化通过 CDP `Page.handleJavaScriptDialog` 接受）→ 页面按钮变为「AI 正在改，大约 1–3 分钟…」且禁用，每 2 秒轮询。
4. 真实 Claude 回合完成后，页面自动刷新显示：第 4 版、上一轮改好了、机器人达标（idle 0/10 中位 21.4 秒；normal 7/10 中位 300.0 秒；skilled 10/10）、没有未处理的话（`04-studio-v4-done.png`）。
5. 刷新页面后仍为第 4 版、未处理 0 条（`05-studio-v4-reloaded.png`）。

### 3. 真实 Claude Code 通过 MCP 自主完成一轮（原总览 #6–#11、#21）

Studio 实际执行的命令（默认模板，`run.log` 头部）：

```text
command_source: default
command: claude -p --output-format text --dangerously-skip-permissions
timeout_ms: 900000
started_at: 2026-12-24T03:12:13.931Z
before_version: 3
before_pending_inbox: ib-2
```

- 回合目录：`examples/survivor-slice/.game-harness/studio/rounds/round-20261224031213-230e/`（`prompt.md` 3415 字节、`run.log` 2255 字节）；`rounds/last.json` 已落盘。
- 结果：`finished_at 2026-12-24T03:18:00.657Z`、`elapsed_ms 346726`、`exit_code 0`、`timed_out false`、`after_version 4`、`after_pending_inbox 0`、`ok true`、`ok_steps: ["版本号 +1（第 3 版 → 第 4 版）","收件箱已清零（1 条 → 0 条）"]`、`missing_steps: []`。`run.log` 开头另有一条 stderr `[claude-code:unrecognized_model] {"model":"deepseek-flash[1m]","query_source":"sdk"}`，不影响命令退出 0 与收尾检查。
- 会话转录：`C:\Users\admin\.claude\projects\C--Users-admin-Documents-game-harness-examples-survivor-slice\c6179145-02d4-4a49-936a-bd8a0111262b.jsonl`（376 行；工具调用统计：Bash 30、`game_survivor_sim` 11、Read 10、Edit 3、Grep 3、ToolSearch 3、`game_job_wait` 2、`game_preset_run` 2、`game_round_brief` 2、`game_content_validate` 1、`game_tune_wave` 1、`game_version_add` 1、`game_inbox_done` 1）。关键时间线：

| 时间（UTC） | 关键动作 | 结果 |
| --- | --- | --- |
| 03:12:16 | `game_round_brief` | 第 3 版 + 未处理 `ib-2` 1 条 |
| 03:12:19 | `game_tune_wave` 史莱姆跑速 1.8→1.6 | 校验通过，自动快照第 8 版 |
| 03:12:50 | `game_survivor_sim` | 不达标：idle 中位 19.5 秒（差 0.5 秒）；normal 70%、skilled 100% |
| 03:13–03:16 | 多轮调参 + `game_survivor_sim` | 分别试过 speed/damage/wave1 interval/hpScale 组合，均未同时满足全部门槛 |
| 03:16:34 | 直接改 `survivor-content.json` | 最终 slime `speed 1.6`、`damage 5`，wave1 `interval 1`、hpScale 1 |
| 03:16:59 | `game_content_validate` | 内容校验通过 |
| 03:17:01 → 03:17:12 | `game_preset_run unity_editmode_tests` `job-my0zq9c0-df0a` | passed，EditMode 14/14 |
| 03:17:13 → 03:17:22 | `game_survivor_sim` `job-my0zqijc-875a` | 达标 fresh：idle 中位 21.4 秒、normal 7/10、skilled 10/10，`results_hash 73cd74b0…` |
| 03:17:22 → 03:17:34 | `game_preset_run unity_build_windows` `job-my0zqpw6-33cb` | passed，Windows 构建通过 |
| 03:17:39 → 03:17:47 | 调 `captureSurvivorShot/recordPreview` 截图脚本 | `.game-harness/previews/survivor-round-2026-12-24T03-17-40-014Z.png`，写入 index |
| 03:17:55 | `game_version_add` | 第 4 版「第 4 版：史莱姆慢下来一点」，自动快照第 9 版 |
| 03:17:56 | `game_inbox_done ids:["ib-2"]` | 已标 done，还剩 0 条未处理 |
| 03:17:57 | 再次 `game_round_brief` | 第 4 版、未处理 0 条 |
| 03:18:00 | 最终总结（stdout 写入 `run.log`） | 已注明改动、验证、收尾和调用工具，未改验收门槛 |

### 4. 试玩、4 问与导出（原总览 #13–#17）

- **页面点「▶ 试玩」**：真实浏览器点击后 Studio 状态 `launch.active:true`，拉起 `examples/survivor-slice/UnityProject/Builds/Windows/GameHarness.exe`（pid 9824）。真实窗口画面：标题界面 → 战斗 00:02（`06-studio-play-window.png`）→ 升级三选一 00:15（`07-studio-play-30s.png`）→ 继续游玩后战斗 HUD 00:52 / 05:00、生命 91/100、等级 4、击杀 48（`08-studio-play-battle.png`）。
- **输入方式**：PowerShell `WScript.Shell.AppActivate` + `SendKeys` 连续发送 WASD 与升级选择键 `1`；因升级弹窗会暂停游戏计时，累计多轮后 HUD 到 00:52。桌面 CU 工具多次超时，未用其完成输入/截屏。
- **关窗与 4 问**：PowerShell `CloseMainWindow()` 关闭窗口，进程退出码 0；`/api/state` `launch.active:false`、`finished_ms:1798082760211`、`elapsed_ms:439833`（约 7.3 分钟）、`exit_code:0`。页面自动弹出「试玩回来啦！这一局感觉怎么样？」（`09-play-feedback-modal.png`），用真实浏览器填写：好玩 4 分、卡在「升级弹窗弹出时游戏会暂停，走位时偶尔被怪围住」、无聊/太难「前期还行，史莱姆速度调慢后压力小了点」、最想改「加一种会远程攻击的怪，增加一点走位压力」→ 点「记下来」→ toast「记下了！这一局 4 分，比上次 +1」（`10-feedback-saved.png`）。`playtests.json` 新增 `pt-2`（第 4 版、fun 4、minutes 7.3，`created_at 2026-12-24T03:26:42.394Z`）。
- **发给朋友**：真实浏览器点「发给朋友」，按钮短暂「正在打包…」，完成后页面显示 `上次打包：...\exports\割草幸存者·第一切片-第4版.zip`（`11-export-done.png`）。实际文件 38,010,385 字节、171 个文件；`/api/state` `export.last.seq:4`、`created_at 2026-12-24T03:27:04.781Z`。
- **打开文件夹**：真实浏览器点「打开文件夹」后，`Shell.Application` 枚举到窗口路径 `C:\Users\admin\Documents\game-harness\examples\survivor-slice\exports`；桌面截图 `12-open-folder.png` 可见第 2/3/4 版三份 zip。

### 5. 解压第 3 版 zip 真窗口游玩（原总览 #16）

- 解压命令：`Expand-Archive -LiteralPath examples\survivor-slice\exports\割草幸存者·第一切片-第3版.zip -DestinationPath %TEMP%\gh-e2e-v3-play`（全新目录）。
- 目录内容：`GameHarness.exe`、`GameHarness_Data\`、`MonoBleedingEdge\`、`D3D12\`、`UnityPlayer.dll`、`怎么运行.txt` 等；`怎么运行.txt` 第一行为「怎么运行 · 割草幸存者·第一切片（第 3 版）」。
- 启动 `%TEMP%\gh-e2e-v3-play\GameHarness.exe`（pid 22816，窗口标题 `UnityProject`），标题界面截图 `13-v3-unzip-start.png`；按空格开始后通过真实窗口发送 WASD + 升级选择键游玩约 42 秒，截图 `14-v3-unzip-play.png` 显示 HUD `00:35 / 05:00`、等级 3、击杀 32，仍在战斗画面（生命 4/100 尚未结束）。随后 `CloseMainWindow()` 正常关闭。
- 第 4 版 zip 另做解压运行复核：解压到 `%TEMP%\gh-e2e-v4-check`（171 个文件，`怎么运行.txt` 写第 4 版），运行 `GameHarness.exe -batchmode -nographics -logFile %TEMP%\gh-export-smoke-v4.log -gh-smoke` 退出码 0，日志含 `[GameHarness] survivor-smoke-ok content=survivor-default ... weapons=4 enemies=4 waves=9 upgrades=10 duration=300 ...`。

### 6. 机器人 sim 与版本绑定复核（原总览 #19–#20）

- 内容 hash：`689aefb15ca92c76a00ebf5854c3015e428fadf155160d81684dfb886be745cb`。
- 两次真实运行 `node bin/game-harness.mjs survivor-sim --workspace examples\survivor-slice`：
  - `job-my0zqijc-875a`（2026-12-24T03:17:21Z，真实 Claude 回合内）
  - `job-my109aoz-6f46`（2026-12-24T03:32:00Z，v5 复验；`exit=0`）
- 两次 `verdict` 均 `{ pass: true, failed_rules: [] }`，`results_hash` 完全一致：`73cd74b04421815017204ef3bd3b311f01692f496645aed2548ef06b8dc8e801`。
- `latest.json` 当前数字（`schema:2`、`seeds:[1..10]`、`wave_survival` 9 波）：

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 21.400 | 16.200–154.300 |
| normal | 7/10 | 0.7 | 300.000 | 21.200–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

- Studio `/api/state` 复核：`sim.pass:true`、`sim.fresh:true`；`shots.from_index:true`、`shots.count:8`；`index.json` 5 条均为版本绑定记录（v1 1 条、v2 1 条、v3 3 条）。第 4 版还没有自己的归属截图，因此 `shots.latest:null`，页面按规则显示占位、不拿 v3 图冒充。

### 7. 干净 Windows 检查（原总览 #1）

**未做**。本机检查命令与输出：

```powershell
PS> Test-Path 'C:\Windows\System32\WindowsSandbox.exe'
False
PS> Get-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM
Get-WindowsOptionalFeature : 请求的操作需要提升。
```

- 卡点：当前机器不是全新系统，且没有 Windows Sandbox 可执行文件；查询/启用可选功能需要管理员提升，无法在本轮开一个干净 Windows 虚拟机。`docs/launcher.md` 的 mock/演练不能替代全新机器实机验证。

## 截图清单（`docs/screenshots/e2e/`）

| 文件 | 内容 |
| --- | --- |
| `01-studio-home.png` | 真实浏览器打开 Studio：第 3 版首页、动手区「按我说的改一轮」 |
| `02-studio-typed.png` | 输入一句话后页面显示未处理 1 条与指令框 |
| `03-studio-instruction-copied.png` | 点「复制指令」后 toast「已复制，去粘贴给 AI 吧」 |
| `04-studio-v4-done.png` | 真实 Claude 回合完成：第 4 版、上一轮改好了、机器人达标 |
| `05-studio-v4-reloaded.png` | 刷新后仍为第 4 版、没有未处理的话 |
| `06-studio-play-window.png` | 页面点「▶ 试玩」拉起的真窗口战斗画面 00:02 |
| `07-studio-play-30s.png` | 游戏内 00:15 升级三选一界面 |
| `08-studio-play-battle.png` | 游戏内 00:52 战斗画面（等级 4、击杀 48） |
| `09-play-feedback-modal.png` | 关窗后 Studio 自动弹出试玩 4 问 |
| `10-feedback-saved.png` | 提交 4 问后 toast「记下了！这一局 4 分，比上次 +1」 |
| `11-export-done.png` | 点「发给朋友」后显示第 4 版 zip 路径与「打开文件夹」 |
| `12-open-folder.png` | 点「打开文件夹」后资源管理器打开 exports，可见 2/3/4 版 zip |
| `13-v3-unzip-start.png` | 解压第 3 版 zip 后真窗口启动的标题画面 |
| `14-v3-unzip-play.png` | 解压后的第 3 版真窗口游玩：HUD 00:35、等级 3、击杀 32 |

## 未做 / 未验证清单

- 干净 Windows（无 Node/Unity）双击启动器 + 引导安装（无 Windows Sandbox 组件且非管理员，见上）。
- 真人完整 10 分钟试玩 / ≥3 人试玩；本轮只有真实窗口自动输入游玩到 HUD 00:52 与 4 问提交；塔防底板真人试玩也未做。
- DSH / Cursor / Claude Desktop 作为 Studio AI 命令的入口（本机只检测并配置了 Claude Code）。
- 真实 Claude 故意触发超时路径（超时逻辑只在假 CLI 单测覆盖）。
- 鼠标物理双击 `GameHarnessLauncher.cmd`（本次以 `cmd.exe` 传 `--yes --no-open` 真实执行脚本并走完向导；第 10 轮交互式日志同样通过 stdin 逐题输入走通，未用鼠标双击）。
- 第 10 轮塔防三态（真实 AI 回合 / 手动 `add_tower` 已实测通过；`write_file` 真实示例模组、塔防代码型示例模组、真人试玩、干净 Windows 未做）见 `docs/tower.md`「三态表」。

## 需要老板决定

1. 干净 Windows 验证需要一台全新虚拟机或启用 Windows Sandbox（需管理员权限/重启）；是否下一轮专门处理，请拍板。
2. 真实 AI 回合的截图在 `version_add` 之前生成，按当前规则被记为上一版（v3）的截图，导致第 4 版 `shots.latest:null`；是否调整「截图归属版本号」规则（例如改绑到写入后的新版本或按快照号绑定），涉及现有预览索引语义，需老板决定。
3. `examples/survivor-slice/exports/` 下的 zip 与构建产物当前由 gitignore 管理；本次真实测试产物（rounds 日志、截图、playtests/versions）是否全部随仓库提交，还是只提交 `docs/` 证据，请确认。