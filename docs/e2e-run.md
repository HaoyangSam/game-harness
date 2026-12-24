# v4 Studio → AI 闭环端到端演练记录

- 日期：2026-12-24（UTC+8）
- 工作区：`C:\Users\admin\Documents\game-harness\examples\survivor-slice`
- 环境：Windows 10 IoT 企业版 LTSC 21H2 · Node 22.23.2 · Unity 6000.7.1f1
- 演练方式：按 `QUICKSTART.md` 的「每一轮怎么玩」链路，在现有开发机上直接启动 Studio HTTP 服务（`http://127.0.0.1:8765`，pid 10296），用真实 HTTP 请求、真实 CLI、真实 Unity EditMode/Windows 打包与真实 `intent` / `module` 流水线走完一轮，再用 `Expand-Archive` 解压导出的 zip 并跑 exe `-gh-smoke`。
- 本记录只使用三种状态：**已实测通过** / **已实现未实测** / **未做**。没有用真实浏览器点页面按钮、没有真人 10 分钟试玩、没有在干净 Windows 上从双击启动器开始走，这些环节单独列为未验证，不冒充实测。

## 总览

| # | 链路环节 | 状态 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 干净 Windows 双击启动器，无 Node/Unity 时引导安装 | 未做 | 没有全新机器环境；启动器下载/安装只做过 mock 单测与 `--simulate-no-node` 演练（见 `docs/launcher.md`） |
| 2 | 现有 Windows 上双击 `GameHarnessLauncher.cmd` 走完向导并自动打开 Studio | 已实现未实测 | 本轮演练直接运行 `node bin/game-harness.mjs studio ...`；启动器代码与单测在仓库内，但本轮未用启动器真启动 |
| 3 | 启动 Studio 并读取初始 `/api/state` | 已实测通过 | pid 10296 监听 `127.0.0.1:8765`；初始 state：第 1 版、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:false` |
| 4 | 页面输入框/快捷词点提交（真实浏览器点击与指令框视觉） | 已实现未实测 | HTTP 取页面 HTML 确认有 `#ai-command`、`#share-btn` 无 `disabled`；未用真实浏览器点按钮/肉眼核对 |
| 5 | 提交「说一句话」写入 inbox，返回未处理数 + 可粘贴指令 | 已实测通过 | `POST /api/inbox`：`ib-1`、`count:1`、`instruction` 含工作区绝对路径与「按 round brief 改一轮」；证据 `%TEMP%\gh-e2e-inbox.json` |
| 6 | `round brief` 汇总未处理 inbox、版本摘要、试玩 4 问、sim（含 fresh）、stale | 已实测通过 | CLI `round brief --workspace examples\survivor-slice` 读到未处理 1 条、第 1 版、旧 sim 达标 fresh；证据 `%TEMP%\gh-e2e-brief.txt`、`%TEMP%\gh-e2e-brief-final.txt` |
| 7 | AI 按 brief 改一轮（真实 intent / module 流水线） | 已实测通过 | 第一轮 `tune_wave`：job `job-my0xlom4-ee96`（14/14）+ `job-my0xlxof-d038`（打包）；后续两次见下 |
| 8 | 外部 AI 客户端通过 MCP / DSH 自主读 brief 并完成整轮 | 已实现未实测 | 工具与 MCP 定义存在且有单测；本轮由开发 Agent 直接调用同一套 CLI/HTTP，没有接真实外部 LLM 客户端 |
| 9 | `version add` 写版本摘要并自动存快照 | 已实测通过 | 第 2 版「第2版：史莱姆前期软一点」快照 3；第 3 版「装上模组：开始/结算菜单文案包」快照 7 |
| 10 | 把已处理 inbox 标 done（只追加标记、不删原始记录） | 已实测通过 | `round done ib-1` → `还剩 0 条未处理；原始记录没有删除。`；`inbox.jsonl` 保留原始 `ib-1` 行 + `{"type":"done","id":"ib-1"}` 行 |
| 11 | 刷新后 `/api/state` 反映新版本、计数清零、sim pass/fresh、截图来自版本绑定 | 已实测通过 | 最终 state：第 3 版、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:true`、`export.ready:true` |
| 12 | 真实浏览器刷新页面并肉眼核对新卡片/计数/指令 | 已实现未实测 | 页面 HTML、页面脚本与状态字段已检查，未用真实浏览器渲染/截图核对 |
| 13 | 页面点「▶ 试玩」启动构建、关窗后弹 4 问并由真人填写 | 未做 | 本轮只通过 `POST /api/playtests` 写入演练记录；没有真人点按钮、没有真实 10 分钟试玩 |
| 14 | `POST /api/playtests` 写入最新试玩 4 问并出现在 brief/state | 已实测通过 | `pt-1`（第 2 版、fun 3、2 分钟，备注明确写「不是真人 10 分钟长试玩」）；证据 `%TEMP%\gh-e2e-playtest.json` |
| 15 | 「发给朋友」导出真 zip 到 `exports/<游戏名>-第N版.zip` | 已实测通过 | `POST /api/export` 导出第 2/3 版 zip，各 38010106 / 38010385 字节、171 个文件；证据 `%TEMP%\gh-e2e-export.json`、`%TEMP%\gh-e2e-export3.json` |
| 16 | zip 解压后能运行 | 已实测通过（无头 smoke） | `Expand-Archive` 后目录有 `GameHarness.exe`、`GameHarness_Data`、`怎么运行.txt`；`GameHarness.exe -batchmode -nographics -logFile ... -gh-smoke` 退出 0，日志有 `survivor-smoke-ok`；真窗口/真人玩未做 |
| 17 | 导出后点「打开文件夹」真正弹出资源管理器窗口 | 已实现未实测 | `POST /api/export/open` 返回 `ok` 与 `exports` 绝对路径；未核对桌面窗口是否出现 |
| 18 | 没有 Build 时导出给人话错误 | 已实测通过（自动单测） | `tests/harness.test.mjs` 的 `v4: studio ... exports runnable zip` 在临时工作区真发 `POST /api/export`，断言 409 与人话提示（不启动 Unity） |
| 19 | 预览 `previews/index.json` 来自版本绑定，`from_index:true` 且 latest/previous 分属当前/上一版 | 已实测通过 | index 3 条 v1/v2/v3；`/api/state` `shots.from_index:true`；`/api/shot?which=latest` 200 `image/png` 33675 字节，`previous` 200 `image/png` 32755 字节 |
| 20 | 机器人 sim schema 2 达标、fresh 与同内容两次 `results_hash` 一致 | 已实测通过 | 当前内容 hash `ac1005d3…`；两次 job `job-my0xqod5-d9e9` / `job-my0xxnqj-c940` 结果 hash 均 `4f565fc6…`；`verdict.pass:true` |

## 逐环节记录

### 1–3. 启动器与 Studio 启动

- **干净 Windows 启动器引导**：**未做**。没有无 Node/Unity 的全新 Windows 机器；`docs/launcher.md` 记录的是启动器拆分、mock 单测与 `--simulate-no-node` 演练。
- **启动器向导真启动 Studio**：**已实现未实测**。本轮没有双击 `launcher/GameHarnessLauncher.cmd`，直接启动 Studio：

```powershell
node bin/game-harness.mjs studio --workspace examples\survivor-slice --no-open --port 8765
```

证据：`Get-CimInstance Win32_Process -Filter "ProcessId=10296"` 显示上述命令行；`Get-NetTCPConnection -LocalPort 8765 -State Listen` 显示 `127.0.0.1:8765`，pid 10296。

- **初始 `/api/state`**：**已实测通过**。读取到第 1 版「第一版：能玩的第一关」、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:false`。

### 4–5. 说一句话写入 inbox

**已实测通过**（HTTP API 层）。`POST /api/inbox` 请求内容为：

```json
{"text":"第 3 波的史莱姆太肉了，把这一波血量倍率从 1.2 降到 1.1 试试"}
```

返回（`%TEMP%\gh-e2e-inbox.json`）：

- `ok: true`、`count: 1`
- 条目：`{"id":"ib-1","at":"2026-12-24T02:16:57.075Z","kind":"say","text":"第 3 波的史莱姆太肉了，把这一波血量倍率从 1.2 降到 1.1 试试"}`
- `instruction` 含工作区绝对路径 `C:\Users\admin\Documents\game-harness\examples\survivor-slice` 与「按 round brief 改一轮」
- 落到 `examples/survivor-slice/.game-harness/studio/inbox.jsonl` 第 1 行

**已实现未实测**：真实浏览器里在页面输入框打字、点提交、看到指令框与复制按钮。页面对应代码在 `lib/studio-page.mjs`，页面 HTML 检查到 `#ai-command` 元素且 `#share-btn` 已不再是 `disabled`。

### 6. round brief

**已实测通过**。AI 侧入口 CLI 为 `node bin/game-harness.mjs round brief --workspace examples\survivor-slice`（工具 `game_round_brief` 同一实现）。第一轮输出（`%TEMP%\gh-e2e-brief.txt`）：

```text
当前版本：第 1 版「第一版：能玩的第一关」（2026-12-23 15:57:08）
未处理的收件箱（1 条）：
  · [ib-1 · 说一句话 · 2026-12-24 02:16:57] 第 3 波的史莱姆太肉了，把这一波血量倍率从 1.2 降到 1.1 试试
最新试玩四问：
  还没有试玩记录。
机器人试跑：
  达标 · 对应当前内容
  ...（idle 0/10 中位 48.2 秒；normal 6/10；skilled 10/10）
过期状态：打包正常 · 测试正常 · 截图正常
```

收尾后再次运行（`%TEMP%\gh-e2e-brief-final.txt`）：第 3 版、未处理 0 条、试玩 `pt-1` 四问、sim 达标 fresh、stale 全部正常，末尾附可直接粘贴给 AI 的指令。

### 7–9. AI 改一轮与 version add

**已实测通过**（真实 Unity 流水线；不是外部 AI 客户端自主驱动）。本轮按 brief 做了：

1. 按收件箱第 1 轮：
   - `intent tune_wave --json '{"enemy":"slime","at_second":70,"hp_scale":1.1}'`
   - 输出（`%TEMP%\gh-e2e-intent1.txt`）：改前快照第 2 版（95 个文件）；EditMode `job-my0xlom4-ee96` 14/14；Windows 打包 `job-my0xlxof-d038`；截图 `survivor-tune_wave-2026-12-24T02-17-57-268Z.png`
   - `version add --title "第2版：史莱姆前期软一点" ...` → 第 2 版，自动快照第 3 版（`%TEMP%\gh-e2e-version2.txt`）
2. 后续预览/版本绑定补充：
   - `intent tune_wave --json '{"wave_index":5,"hp_scale":1.2}'` → `job-my0xoo5x-d631`（14/14）、`job-my0xoxfk-782c`（打包）；截图绑定 `version_seq:2, snapshot_seq:5`
   - `module add menu-pack` → `job-my0xplwc-8d35`（14/14）、`job-my0xpvz9-db6e`（打包）；自动写第 3 版与快照 7；截图绑定 `version_seq:3, snapshot_seq:7`

**已实现未实测**：真实 MCP/DSH 客户端调用 `game_round_brief` → 修改 → `game_version_add` → `game_inbox_done` 的完整自主闭环。

### 10. inbox 标 done（不删原始记录）

**已实测通过**：

```powershell
node bin/game-harness.mjs round done ib-1
```

输出（`%TEMP%\gh-e2e-done.txt`）：`已标为 done：ib-1 · 还剩 0 条未处理；原始记录没有删除。`

`examples/survivor-slice/.game-harness/studio/inbox.jsonl` 仍为两行：原始 `ib-1` 条 + `{"type":"done","id":"ib-1","at":"2026-12-24T02:18:11.531Z"}`。随后 `/api/state` 的 `inbox_count` 为 `0`。

### 11–12. 刷新页面与 `/api/state`

**已实测通过**（API 层）：收尾后读取 `http://127.0.0.1:8765/api/state`：

- `version.seq: 3`、`version.title: 装上模组：开始/结算菜单文案包`、`version.snapshot_id: 7`
- `stage: 2`「有内容了」、`inbox_count: 0`
- `sim.pass: true`、`sim.fresh: true`，摘要为达标且对应当前内容
- `shots.from_index: true`、`shots.count: 6`
- `stale: { build: false, tests: false, shots: false }`
- `export.ready: true`、`export.last.relative: exports/割草幸存者·第一切片-第3版.zip`、`export.last.bytes: 38010385`
- `facts.tests: 14/14`

**已实现未实测**：真实浏览器刷新后的页面渲染、按钮视觉与点击。已用 HTTP 检查首页 HTML（78545 字节）含 `ai-command` 且 `share-btn` 不带 `disabled`。

### 13–14. 试玩与 4 问

- **`POST /api/playtests` 写入 4 问**：**已实测通过**。记录 `pt-1`（`%TEMP%\gh-e2e-playtest.json`）：第 2 版、玩了 2 分钟、fun 3/5、stuck「前 30 秒经验球离得有点远，要绕一圈才升第一级」、bored「第 4 波之后有一小段空档」、wish「下一版加一种会远程打的怪」；备注明确写「端到端演练记录：基于 15 秒自动试跑画面与机器人数据填写，不是真人 10 分钟长试玩」。
- **页面真实点「▶ 试玩」、关窗弹 4 问并填写**：**未做**。
- **真人 10 分钟试玩**：**未做**。

### 15–18. 导出 zip 与解压运行

**已实测通过**（HTTP 导出 + 无头 smoke）：

- `POST /api/export` 第 2 版：`exports/割草幸存者·第一切片-第2版.zip`，`38010106` 字节，`171` 个文件，`created_at: 2026-12-24T02:19:08.286Z`
- `POST /api/export` 第 3 版：`exports/割草幸存者·第一切片-第3版.zip`，`38010385` 字节，`171` 个文件，`created_at: 2026-12-24T02:21:37.968Z`；同时写 `.game-harness/studio/export.json`
- 用 `Expand-Archive` 解压到 `%TEMP%\gh-export-check` / `%TEMP%\gh-export-check-v3`；目录含 `GameHarness.exe`、`GameHarness_Data\`、`MonoBleedingEdge\`、`怎么运行.txt`
- 运行 `GameHarness.exe -batchmode -nographics -logFile %TEMP%\gh-export-smoke-v3.log -gh-smoke`，退出码 0；日志含：
  `[GameHarness] survivor-smoke-ok content=survivor-default contentSource=resources weapons=4 enemies=4 waves=9 upgrades=10 duration=300 ...`

**已实现未实测**：

- 解压后的 `GameHarness.exe` 真窗口双击游玩（只跑了无头 `-gh-smoke`，没有人工玩）。
- 页面「打开文件夹」按钮点击后资源管理器窗口的真实视觉（`POST /api/export/open` 返回 `{ ok: true, path: ...exports }`，未截图核对桌面）。

**已实测通过（自动单测）**：没有 `Builds/Windows` 时的导出错误。`npm test` 中 `v4: studio shows AI instruction + pending count, reflects version/fresh/pass, and exports runnable zip` 在临时工作区通过真实 HTTP 调 `POST /api/export`，断言 `ready:false` 与 409 人话提示。

### 19. 预览索引与版本绑定

**已实测通过**。`examples/survivor-slice/.game-harness/previews/index.json` 有 3 条：

| 索引项 | 文件 | version_seq | snapshot_seq |
| --- | --- | --- | --- |
| 1 | `survivor-tune_wave-2026-12-24T02-17-57-268Z.png` | 1 | 2 |
| 2 | `survivor-tune_wave-2026-12-24T02-20-13-332Z.png` | 2 | 5 |
| 3 | `survivor-module-menu-pack-2026-12-24T02-20-59-235Z.png` | 3 | 7 |

`selectStudioShots(ws, 3)` 返回 `from_index:true`，latest 是第 3 条（v3），previous 是第 2 条（v2）；`GET /api/shot?which=latest|previous` 均 200 `image/png`（33675 / 32755 字节）。

### 20. 机器人 sim 达标与确定性

**已实测通过**：

- 当前内容：`examples/survivor-slice/UnityProject/Assets/Game/Resources/survivor-content.json`，hash `ac1005d3b25b464dac1a2ce0d03192890f54c59d9ef201de1a2018c023d53ecf`
- 两次真实运行 `node bin/game-harness.mjs survivor-sim --workspace examples\survivor-slice`：
  - `job-my0xqod5-d9e9`，`created_at` 2026-12-24T02:21:32Z
  - `job-my0xxnqj-c940`，`created_at` 2026-12-24T02:26:58Z
- 两次 `verdict` 均 `{ pass: true, failed_rules: [] }`
- 两次 `results_hash` 完全一致：`4f565fc60957a39d24473762373aed584f7dd382eaf6bf3b6e91f627fdaffffc`
- 当前 `latest.json` 数字：

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 55.636 | 13.450–188.998 |
| normal | 6/10 | 0.6 | 300.000 | 18.117–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

`latest.json` 带 `schema:2`、`seeds:[1..10]`、`wave_survival` 9 波、`verdict`、`results_hash` 与 `job_id`；Studio `/api/state` 的 `sim.pass` / `sim.fresh` 均为 `true`。

## 未做 / 未验证清单

- 干净 Windows（无 Node/无 Unity）从双击启动器开始走完整引导安装。
- 现有机器上双击 `GameHarnessLauncher.cmd` 向导全流程并自动拉起 Studio。
- 真实浏览器里点击页面按钮、看页面刷新、看指令复制、看「打开文件夹」弹窗。
- 页面点「▶ 试玩」真启动构建、关窗弹 4 问、真人 10 分钟试玩。
- 解压 zip 后双击 exe 真窗口游玩（只验证了 `-gh-smoke` 无头运行）。
- 真实外部 AI 客户端（MCP / DSH）自主完成「round brief → 改一轮 → version_add → inbox done」。