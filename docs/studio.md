# Studio：本机网页控制台（给编程小白的一屏面板）

`game-harness studio --workspace <工作区>` 会在 `127.0.0.1` 上起一个本地 HTTP 服务并自动打开浏览器（`--no-open` 不开、`--port <n>` 指定端口）。零第三方依赖：Node 原生 `http` + `lib/studio-page.mjs` 里的一张静态页。

## 页面结构与可复用素材（2026-12-24 改版）

- `lib/studio-assets.mjs` 是前端素材库：设计变量（颜色 / 圆角 / 模糊 / 阴影）、毛玻璃与按钮等基础样式、线性图标（`studioIcon(name)`）、品牌标记、占位插画，以及两个实时渲染小部件（`STUDIO_AMBIENT_JS` 极光背景、`STUDIO_GAUGE_JS` 环形进度与迷你折线）。新功能直接复用这些，不用再写一遍样式。
- `lib/studio-page.mjs` 只放这一页专用的布局与交互：顶栏（名字 / 阶段轨 / 上次试玩环形分）、画面区、这一轮改了什么、许愿池、右栏（动手 / 已确认 / 机器人试跑 / 版本时间线）、吸底输入条。
- 画面区有四种显示方式：最新画面、上一版、滑动对比（拖动中间那条线）、左右分屏；参考线可在九宫格 / 安全区 / 中心十字之间切换。
- 版本时间线读 `GET /api/snapshots`（只读，不提供任意回退）；环境自检弹窗读 `GET /api/doctor`。
- 快捷键：`/` 聚焦输入框、`P` 试玩、`R` 回到上一版、`C` 滑动对比、`L` 参考线、`D` 环境自检、`?` 快捷键表、`Esc` 关弹窗。
- 仍然零外部资源；页面文案继续只写人话。

## 一屏几块（对应 `GET /api/state`）

| 屏幕位置 | 显示什么 | 数据来源（state 字段） |
| --- | --- | --- |
| 顶部 | 游戏名 + 「第 N 版」+ 五个阶段点（**刚起步 → 能玩了 → 有内容了 → 好玩了 → 可以分享了**，只显示人话，内部编号绝不出现在页面上）+ 上次试玩分数（与再上一次的差值） | `game` / `version_number` / `stage` / `last_playtest` / `playtest_delta` |
| 中间 | 最新游戏画面大图，右上角按钮切换「看上一版 / 看最新画面」；没有属于这一版的图时显示占位，不拿旧版图冒充 | `shots.latest` / `shots.previous`（`GET /api/shot?which=latest\|previous`） |
| 右上 | 「这一轮改了什么」≤3 条 | `changes`（最新版本的 `summary`） |
| 右侧按钮 | `▶ 试玩`（启动打包好的 `Builds/Windows/GameHarness.exe` 并自动计时；这一版还没重新打包时按钮禁用，接口返回 409）、`↩ 回到上一版`、`发给朋友`（把 `Builds/Windows` 打成 zip 到 `exports/<游戏名>-第N版.zip`，下方显示路径和「打开文件夹」按钮；没有包时返回 409 人话） | `launch` / `restore` / `stale` / `rebuild` / `export`；`POST /api/launch`、`POST /api/snapshots/restore`、`POST /api/export`、`POST /api/export/open` |
| 动手区主按钮 | 「按我说的改一轮」：有未处理收件箱时金色高亮；点后确认并后台启动 AI 回合，运行中禁用并显示「AI 正在改，大约 1–3 分钟…」且每 2 秒轮询；成功后 toast「第 N 版改好了！」并刷新；失败显示人话 + 没完成的步骤，复用错误卡和「让 AI 修」；找不到可用 AI CLI 时禁用并提示先装好并登录 Claude Code 或配置自己的 AI 命令 | `round{running,id,started_ms,elapsed_ms,last,error,available,unavailable_message}`；`POST /api/round/run`（见下） |
| 机器人试跑卡片 | 最近一次无头机器人矩阵试跑：**达标 / 不达标**徽标、是否对应当前内容（`fresh`）、未过门槛逐条列、`idle / normal / skilled` 各自的胜场与死亡中位、种子数与每局秒数；结果过期时显示「已经过期」提示 | `sim.summary` / `sim.result` / `sim.pass` / `sim.fresh`（schema 2，见 `docs/sim.md`） |
| 底部 | 一句话输入框 + 4 个快捷词「太难了 / 太简单了 / 加个新东西 / 挺好」，写进 `.game-harness/studio/inbox.jsonl`；显示**未处理条数**，并生成可复制的 AI 指令（含工作区绝对路径与「按 round brief 改一轮」）；处理完 inbox 刷新后计数归零 | `POST /api/inbox` → `{ count, entry, instruction }`；state 的 `inbox_count` / `ai_instruction` |

其它两块：

- **试玩回来弹 4 问**：好玩吗（1–5）/ 哪里卡住了 / 哪里无聊或太难 / 最想改的一件事（+ 自动带上的分钟数，可改）。提交写 `playtests.json`，返回与上一条试玩记录的分数对比并在页面上提示。
- **可信度**：只显示「已确认：能编译 ✓ · 测试 N/N ✓ · 能打包 ✓ · 截图已看 ✓」，没确认的显示 `… 还没确认`。四项都用**回退后的严格口径**计算（见下）。
- **出错**：一句人话 + `让 AI 修` 按钮 + 折叠的「给懂技术的人看」（任务号、状态、日志尾部）。自动重新打包失败时有专门人话「这一版重新打包没成功。可能是代码里有个小错——点“让 AI 修”就行。」
- **回退后提示**：顶部有「这一版还没重新打包 / 还没跑测试 / 还没截图 / 正在重新打包…」标签，按钮区下方有重新打包进度或原因行；试玩按钮在重新打包或未打包时禁用。

## 「按我说的改一轮」（v5）

页面动手区顶部主按钮。用户不用再自己复制指令去找 AI 对话：点一下，Studio 在后台启动一轮 AI，读完收件箱和试玩记录后自动改文件、跑检查、写版本摘要并收尾。

- **页面行为**：有未处理收件箱（`inbox_count > 0`）时按钮高亮；点击先 `window.confirm` 说明「AI 会直接修改工作区里的文件并运行命令，可能需要 1–3 分钟；改完会自动写一版摘要，并把处理过的话标成已完成」。运行中按钮禁用、文案变「AI 正在改，大约 1–3 分钟…」，`schedulePoll()` 每 2 秒刷新 `/api/state`；结束时若 `round.last.ok` 为真，toast「第 N 版改好了！」并刷新时间线；失败时 toast 人话，并把 `round.last.missing_steps` / `log_path` 合并进现有 `#error-box`，复用既有「让 AI 修」按钮（不重复造轮子）。AI CLI 不可用时按钮禁用，显示「先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令」。
- **AI 命令配置优先级**：环境变量 `GH_AI_CMD` > 工作区 `.game-harness/studio/ai.json` 的 `command` 字段（字符串或字符串数组）> 默认 `claude -p --output-format text --dangerously-skip-permissions`。命令在 `PATH` 中查找（Windows 按 `PATHEXT` 补 `.exe/.cmd` 等）；找不到可执行文件时 `/api/round/run` 返回 409 人话并给出 `available:false`。
- **执行细节**（`lib/round-run.mjs`）：
  - 每次生成 `.game-harness/studio/rounds/<id>/prompt.md` 与 `run.log`；`<id>` 形如 `round-YYYYMMDDhhmmss-xxxx`。`prompt.md` 写工作区绝对路径，并固定写明「只允许修改本工作区内的文件；禁止修改工作区之外的任何文件（包括 Game Harness 工具仓库的 docs、lib、templates 等）。」，要求先执行 `node bin/game-harness.mjs round brief --workspace <ws>`（有 MCP 时优先 MCP 工具 `game_round_brief`），按 brief 改一轮（优先 intent/module，也允许直接改文件），改了内容要重跑机器人 sim 让 `fresh=true`，禁止改验收门槛或改测试断言，收尾必须 `version add` 并把处理过的 inbox 标 `round done`（不删原始记录），最后用一句话总结并注明调用的工具。
  - prompt 走 **stdin** 传入（避免命令行引号问题）；子进程 `cwd=工作区`，环境带 `GAME_HARNESS_WORKSPACE=<工作区>`；stdout/stderr 分别加 `[stdout]` / `[stderr]` 前缀流式写 `run.log`。
  - **按底板分支（`buildRoundPrompt`，第 10 轮）**：割草幸存者文案保持原样；塔防分支首部写死「底板：塔防切片（tower）」，优先入口列出 MCP 工具 `game_add_tower` / `game_tune_wave`（塔防）与 CLI `node <repoBin> intent add_tower --json '<参数JSON>' --workspace "<ws>"`（`tune_wave` 同理，`<repoBin>` 是仓库 `bin/game-harness.mjs` 绝对路径），并要求改了 `tower-content.json` 必须重跑 `game_tower_sim` / `tower-sim` 让 sim 重新对应当前内容（`fresh=true`）；禁止改验收门槛（idle 必须 0 胜、smart 胜率 ≥0.8、normal 胜率 < smart 胜率）、禁止改测试断言或绕过检查，保留 `version_add`、`inbox_done` 与「只允许修改本工作区内文件」原句。塔防 prompt 不出现 `game_add_enemy` / `game_add_upgrade` / `game_survivor_sim` / `survivor-content.json`。
  - 超时默认 `900000` ms（15 分钟），`studio --timeout-ms <毫秒>` 可在启动时调整；超时会终止整个进程树（Windows 用 `taskkill /pid <pid> /T /F`），日志写 `timed_out: true`。
  - 结束时必须检查两件事：版本号是否 `beforeSeq + 1`、未处理收件箱是否清零；返回 `last = { ok, ok_steps, missing_steps, finished_at, log_path, prompt_path, id, started_ms, elapsed_ms, exit_code, timed_out }`，落盘 `.game-harness/studio/rounds/last.json`。只改了一半时 `missing_steps` 非空、`ok:false`，`error` 固定为人话「这一轮 AI 没改完，可能是没做完或中途出错了。」，不假装成功。
- **HTTP API**：
  - `POST /api/round/run`：成功 200 返回 `{ ok:true, job_id, prompt_path, log_path, round }`；已在运行返回 409 `{ ok:false, message:"上一轮 AI 还在改，等它改完再点。", round }`；找不到 AI CLI 返回 409 `{ ok:false, message, round }`。
  - `GET /api/state` 的 `round` 字段：`{ running, id, started_ms, elapsed_ms, last: {ok, ok_steps, missing_steps, finished_at, log_path, prompt_path, id, started_ms, elapsed_ms, exit_code, timed_out} | null, error, available, unavailable_message }`；没有 manager 时从 `rounds/last.json` 读盘并探测 CLI 是否可用。

## 固定阶段规则（`computeStage`，不靠猜）

阶段不是“有什么就算什么”，必须从第 1 阶段逐级满足，且事实全部来自真实记录：

| 阶段 | 显示文案 | 规则 |
| --- | --- | --- |
| 0 | 刚起步 | 未满足下一阶段 |
| 1 | 能玩了 | 有最近一次正式运行记录 `passed`（编译/测试/构建预设中最新一条），且存在 `GameHarness.exe`；同时 `unity_editmode_tests`/`unity_playmode_tests` 有 `passed` 且 `tests.total > 0 && failed === 0 && passed === total > 0`，`unity_build_windows` 有 `passed`，且这些记录的时间都晚于最近一次回退 |
| 2 | 有内容了 | 在阶段 1 基础上：内容数量 ≥ **30**（武器+敌人+波次+升级总数），或启用模组 ≥ 1，或 G4 已通过；**塔防底板**改为：当前 `tower-content.json` 的 SHA256 ≠ 模板默认文件，或启用模组 ≥ 1，或 G4 已通过 |
| 3 | 好玩了 | 在阶段 2 基础上：当前版本 `seq` 且 `fun ≥ 3` 的试玩 ≥ **3** 条，或 G3 已通过 |
| 4 | 可以分享了 | G5 已通过 |

G2/G3 等快照不能顶替真实达标（例如没有编译/测试/打包记录时，G2/G3 通过仍停在 0）；不可跳过阶段 1 去凑内容或试玩。

## 回退后过期（stale）、自动重新打包与试玩拦截

- 每次回退（Studio 按钮、CLI `snapshot restore`、意图/模组失败自动回滚）都会进 `restoreSnapshot`，并在 `.game-harness/snapshots.json` 的 `restores` 里追加 `{ seq, at, at_ms, before_seq }`；`lastRestoreAt(ws)` 取最大 `at_ms`（旧数据退回解析 `at`）。
- 快照排除目录新增 `sim`（`.game-harness/sim/` 不进快照）。
- **stale 三项**：
  - `stale.build`：exe 存在，但最近一次通过且晚于回退的 `unity_build_windows` 没有，或最新正式运行记录不是 `passed`；
  - `stale.tests`：没有晚于回退、XML 全通过的 EditMode/PlayMode 记录；
  - `stale.shots`：`.game-harness/previews` 与 `docs/screenshots` 里没有修改时间晚于回退的截图。
- **自动重新打包**：`POST /api/snapshots/restore` 成功后立刻调 `startRebuildAfterRestore`：
  - 工程目录不完整 → 写入 `.game-harness/studio/rebuild.json` `{ job_id: null, status: 'unavailable', done: true, reason: '工程目录不完整，暂时没法自动重新打包；让 AI 重新搭一次工程再打包。' }`；
  - 找不到 Unity → `reason: '没找到 Unity 编辑器，暂时没法自动重新打包；装好 Unity 后让 AI 重新打包。'`；
  - 找到 Unity → 启动 `unity_build_windows` 后台任务并写 `{ job_id, started_ms, status: 'running', done: false, error: null, shot: null }`。
  - `GET /api/state` 先 `serviceRebuild(ws)` 刷新：任务 `queued/running` 继续轮询；`passed` → 记 `passed/done`，调用 `-gh-shot` 生成 `.game-harness/previews/survivor-rebuild-<时间戳>.png` 并写进截图归属索引（成功记 `shot`，失败记 `shot_detail` 不影响打包成功）；`failed` / `timed_out` → 记 `failed/done` 与「打包任务没成功 / 打包任务超时了」。
  - 页面在 `stale.build` 或正在重新打包时每 2 秒自动刷新。
- **试玩拦截**：`POST /api/launch` 先计算状态，若 `stale.build` 直接返回 409，文案为「这一版还没重新打包，打包好才能试玩。请先重新打包。」或正在打包时「这一版正在重新打包，打包好才能试玩。请先重新打包。」。
- **回退响应**：仍返回 `restored_seq / before_seq / file_count`，新增 `rebuild_job_id` 与 `rebuild_reason`；`message` 固定为「已经回到第 N 版。回退前的内容自动存成了第 M 份存档，不会丢；刚才的试玩记录也随这一版收进了那份存档里。」
- **回到上一版按钮**：仅当有 ≥2 个版本摘要且上一个版本记录的 `snapshot_id` 确实存在时出现（label `第 X 版`）；没有第二个版本就禁用（不再拿随便第二份快照兜底）。回退会把当前内容连同最新 `playtests.json` 先自动存成一份存档。

## 截图归属（`.game-harness/previews/index.json`）

- 每条 `{ file, version_seq, snapshot_seq, created_at }`，由 `lib/previews.mjs` 的 `recordPreview` 写入；意图动词、模组流水线、自动重新打包截图成功后都会记录（同文件去重后追加）。
- `selectStudioShots(ws, 当前版本号)`：
  - 有 index：只认文件确实存在的条目；`latest` 只取 `version_seq === 当前版本号` 的最新一条（没有就 `null`）；`previous` 取 `version_seq < 当前版本号` 中最大版本号那一组里最新的一条；`all` 并入未入索引的旧 png 按 mtime 降序（给 `stale.shots` 判定用）。
  - 没有 index 的老项目退回按文件修改时间从新到旧取前两张，`shots.from_index=false`。
- `GET /api/shot?which=latest|previous` 按 index 选出文件后，还要求该文件 `mtime_ms > lastRestoreAt`，否则 404「还没有这一张截图」；旧图文件保留但不冒充这一版。
- 老项目 `.game-harness/previews/*.png` 与 `docs/screenshots/*.png` 仍会扫描，仅作为无索引时的兜底。

## HTTP API（全部绑定 127.0.0.1）

| 方法 路径 | 说明 |
| --- | --- |
| `GET /` | 单页 HTML（`lib/studio-page.mjs`） |
| `GET /api/state` | 页面需要的全部状态（含 `stage / stale / rebuild / sim{summary,result,pass,fresh} / last_restore_at / facts / shots.from_index / inbox_count / ai_instruction / round / export{ready,dir,last}`）；先刷新自动重建任务 |
| `GET /api/snapshots` | `{ snapshots, versions }` 列表 |
| `POST /api/snapshots/restore` `{ seq }` | 回退前自动存一份当前状态，文件逐字节回到快照，返回 `restored_seq / before_seq / file_count / rebuild_job_id / rebuild_reason / message` |
| `POST /api/playtests` `{ fun, minutes, stuck, bored, wish, note, build_label }` | 追加试玩记录，返回 `playtest` 与 `compare { fun_before, fun_after, delta }` |
| `POST /api/launch` | 启动构建好的 exe（单实例；没有包或 `stale.build` 时 409 + 一句人话），进程退出时记录结束时间与分钟数 |
| `GET /api/doctor` | 4 项人话自检：Node 环境 / Unity 编辑器 / 游戏工程 / 能运行的包 |
| `POST /api/inbox` `{ text, kind }` | 底部输入框与「让 AI 修」追加进 `.game-harness/studio/inbox.jsonl`，返回 `{ ok, count, entry, instruction, message }`；未处理计数只算没有 done 标记的条目 |
| `POST /api/round/run` | 后台启动一轮 AI（见上节）；成功 200，运行中或找不到 AI CLI 返回 409 人话 |
| `POST /api/export` | 把当前 `Builds/Windows` 全部文件 + 根目录 `怎么运行.txt` 零依赖打成 zip，写到 `exports/<游戏名>-第N版.zip`，写 `.game-harness/studio/export.json`；没有 `GameHarness.exe` 返回 409 人话 |
| `POST /api/export/open` | 用系统文件管理器打开 `exports` 文件夹，返回目录路径 |
| `GET /api/shot?which=latest\|previous` | 截图原图（`image/png`）；按归属与回退时间过滤，不满足返回 404 |

## 状态怎么算（都在 `lib/studio.mjs`）

- **阶段**：见上「固定阶段规则」。
- **已确认**：只看正式预设 `unity_compile / unity_editmode_tests / unity_playmode_tests / unity_build_windows` 的记录（编辑器桥的临时动作不算），按时间取最新；测试要求 `total > 0 / failed = 0 / passed = total`，四项都要求晚于最近一次回退。最新一次失败/超时才显示「出错」卡片（自动重新打包失败用专门文案）。
- **截图**：见上「截图归属」。
- **回到上一版**：见上「回退后过期」。
- **机器人试跑**：读 `.game-harness/sim/latest.json`，`readSimResult` / `formatSimResult` 按 `template` 分派（割草 schema 2 / 塔防 schema 1），并给出 `pass`（`verdict.pass`）与 `fresh`（`content_hash` 与当前内容文件一致 **且** `source_hash` 与当前规则层源码哈希一致）；文件缺失或格式不认识时 `sim=null`，页面显示「还没跑过机器人试跑」。
  - 页面 `renderBot` 不再写死 bot 名单，遍历 `Object.keys(result.bots)`；有 `death_second_median` 的割草 bot 显示「胜 x/y · 中位 z 秒」，塔防 bot 显示「胜 x/y（p%）· 平均剩血 h」。
  - fresh 行：割草「对应当前内容 · 10 个种子 × 300 秒」，塔防「对应当前内容 · 10 个种子 × 最长 300 秒」；过期文案「这份结果是在旧内容上跑的，已经过期。」保持不变，`formatSimResult` / `formatTowerSimResult` 的过期文案统一为「已过期（内容或代码改过了，需要重跑）」。
- **收件箱与 AI 指令**：`inbox_count` 只算未标 done 的条目；`ai_instruction` 是含工作区绝对路径与「按 round brief 改一轮」的固定指令；AI 收尾用 `game_inbox_done` 或 `round done <id>` 追加 done 标记（不删原记录），刷新页面后 `inbox_count` 归零并显示新版本。
- **导出**：`export.ready` 看当前有没有 `Builds/Windows/GameHarness.exe`；`export.last` 读 `.game-harness/studio/export.json`（文件不存在时为 `null`）。
- **AI 回合**：`round` 由 `createRoundManager` 维护，字段与检查规则见上节；`GET /api/state` 每次实时计算 `running` 与 `elapsed_ms`，`last` 持久化在 `rounds/last.json`。真实 Claude 回合的 `run.log` 由 stdout/stderr 加在 `prompt.md` 之后，可直接排查 AI 到底做了什么。

## 真实检查（`examples/survivor-slice`，2026-12-24）

```text
$ node bin/game-harness.mjs studio --workspace examples\survivor-slice --port 52558 --no-open
studio 已启动：http://127.0.0.1:52558/
```

v5 真实浏览器 + 真实 Claude Code 闭环（完整记录与截图见 `docs/e2e-run.md`）：

- 页面底部输入「史莱姆跑得太快了，把史莱姆的跑速从 1.8 调到 1.6 左右；改完重新跑一次机器人试跑确认还达标，再记一版。」→ `ib-2`、未处理 1 条、指令框与复制成功 toast；点击「按我说的改一轮」并确认后，AI 回合 `round-20261224031213-230e` 启动。
- 约 347 秒后完成：第 3 版 → 第 4 版「第 4 版：史莱姆慢下来一点」，`ib-2` 标 done、未处理 0 条，`round.last.ok:true`、`missing_steps:[]`；`run.log` 在 `.game-harness/studio/rounds/round-20261224031213-230e/run.log`。
- Claude 通过 MCP 工具改内容（史莱姆跑速 1.8→1.6、撞击伤害 6→5）、重跑 sim（`job-my109aoz-6f46`，达标 fresh，与 `job-my0zqijc-875a` 同 `results_hash 73cd74b04421…`）、EditMode 14/14（`job-my0zq9c0-df0a`）、Windows 打包（`job-my0zqpw6-33cb`）、`game_version_add` 与 `game_inbox_done`。
- 页面刷新后显示第 4 版、上一轮改好了、机器人达标、没有未处理的话；点「▶ 试玩」启动真窗口玩到 HUD 00:52，关窗后在弹窗提交 4 问（4 分，比上次 +1）；点「发给朋友」导出 `exports/割草幸存者·第一切片-第4版.zip`（38,010,385 字节、171 个文件），点「打开文件夹」在资源管理器看到 exports 目录。解压第 4 版 zip 跑 `-gh-smoke` 退出 0。
- `/api/state` 复核：`version.seq:4`、`inbox_count:0`、`sim.pass:true`、`sim.fresh:true`、`shots.from_index:true`、`round.available:true`、`round.running:false`、`round.last.ok:true`、`export.last.relative:exports/割草幸存者·第一切片-第4版.zip`。

- 塔防真 AI 回合实测（2026-12-24，`examples/tower-slice`，详细证据见 `docs/tower.md`）：`studio --workspace examples\tower-slice --no-open --port 54231`，收件箱 `ib-1`「第 5 波太难了，石巨人太多，改少一点」→ `POST /api/round/run` 回合 `round-20261224103234-a981`，124,297 ms 后 `round.last.ok=true`、exit 0，版本 1 → 2「第 2 版：第 5 波石巨人少一只」、inbox 0、`sim.pass=true`、`sim.fresh=true`、`shots.latest` 非空；`prompt.md` 含塔防动词与 `game_tower_sim`，不含四个割草专属禁词；过程含一次 `game_tune_wave` 触发旧 `TowerContentTests` 格式误报自动回滚，已记录并随后修复夹具。
- 塔防 `/api/state` 复核（手动 `add_tower` + 第 3 版后）：`version.seq=3`、`sim.fresh=true`、`sim.pass=true`、`shots.latest` 非空、`inbox_count=0`、`stage.label="有内容了"`（index 2，塔防内容哈希与模板默认不同）。

v4 端到端实测（沿用 `docs/e2e-run.md` 的逐条记录）：

```text
GET /api/state（节选，v4 演练后）
version: 3「装上模组：开始/结算菜单文案包」
stage: 2「有内容了」（enabled_modules: 1）
facts: { exe_exists: true, content_ready: true, content_count: 27, enabled_modules: 1, tests: 14/14, compile_ok: true, build_ok: true, shot_count: 6, last_restore_at: 0 }
stale: { build: false, tests: false, shots: false }
inbox_count: 0
sim: { pass: true, fresh: true, summary: '机器人试跑：达标 · 对应当前内容 · 30 局（3 个机器人 × 10 个种子 × 300 秒）…' }
shots: { count: 6, from_index: true, latest: '/api/shot?which=latest&v=…', previous: '/api/shot?which=previous&v=…' }
export: { ready: true, last: { relative: 'exports/割草幸存者·第一切片-第3版.zip', seq: 3, bytes: 38010385 } }
```

- `.game-harness/previews/index.json` 现有 3 条版本绑定：v1（第 3 波史莱姆血量 1.2→1.1 的意图截图）、v2（第 5 波蝙蝠血量 1.25→1.2 的意图截图）、v3（装 `menu-pack` 的模组截图，`snapshot_seq: 7`）。`selectStudioShots(ws, 3)` 的 `latest` 是 `version_seq: 3` 的模组截图，`previous` 是 `version_seq: 2` 的意图截图，`from_index: true`；`GET /api/shot?which=latest|previous` 均返回 200 `image/png`（33675 / 32755 字节）。
- v4 闭环实测：`POST /api/inbox` 写入 `ib-1` → `round brief` 读到未处理 1 条与旧版摘要 → 真跑 `intent tune_wave`（`job-my0xlom4-ee96` 14/14、`job-my0xlxof-d038` 打包）→ `version add` 第 2 版 → `round done ib-1`（原始两条记录保留，追加 done 标记）→ `/api/state` 刷新为第 2 版、`inbox_count: 0`、`sim.pass/fresh: true` → `POST /api/playtests` 记录 4 问 → `POST /api/export` 导出第 2 版 zip（38010106 字节、171 个文件），解压到临时目录后跑 `GameHarness.exe -gh-smoke` 退出 0 且日志有 `survivor-smoke-ok`；随后导出第 3 版 zip（38010385 字节）并同样解压 smoke 通过。逐条三态见 `docs/e2e-run.md`。
- 已用临时副本跑过：回退后 `stale.build/tests/shots` 全为 true、四项可信度全 false、`/api/launch` 返回 409、旧截图 `/api/shot` 返回 404；补齐回退后的新测试/打包/截图记录后三项 stale 清除、阶段回到「能玩了」。
- 阶段阈值单测覆盖：内容 27 且 0 模组时停在阶段 1；内容加到 30 或装 1 个模组到阶段 2；当前版本 3 条 `fun ≥ 3` 试玩到阶段 3（`fun < 3` 与旧版本试玩不算）；G2/G3 快照不能顶替真实记录；G4/G5 规则按表生效。
- 截图归属单测覆盖：即使旧版文件 mtime 更新，index 仍把 `latest` 绑定当前版本、`previous` 绑定上一版本；当前版本无归属截图时 `latest=null`；无 index 时退回 mtime；意图动词与模组的成功截图会写入 index 并带 `version_seq/snapshot_seq`。
- 自动重新打包单测用 mock job 与注入截图：passed 任务生成 `survivor-rebuild-*.png` 并写 index，重复调用不重复截图；failed 任务写入 `打包任务没成功`，页面错误卡片出现「这一版重新打包没成功」；没有工程版本文件/没有 Unity 时返回对应 `rebuild_reason`（真实 Unity 自动重建整条链路因测试不启动 Unity，仅代码路径与 mock 服务验证，另见文末未验证）。
- 页面文案测试用正则 `\b(job|gate|guided|free|bridge|evidence|p0)\b|阶段门|垂直切片`（忽略大小写）和 `\bG[0-5]\b` 断言页面 HTML 不出现内部术语。

## 验证

```powershell
npm run check   # 含 lib/studio.mjs、lib/studio-page.mjs、lib/round-run.mjs、lib/previews.mjs、lib/sim.mjs、lib/inbox.mjs、lib/round.mjs、lib/export.mjs
npm test        # 以实际输出为准（含 v5 假 CLI 单测：成功一轮 / 只改一半 / 超时 / 并发 409 / 找不到 CLI 409）
```

新增/受影响的 Studio 单测名：

- `studio: restore marks build/tests/shots stale, records restores entry, blocks launch and reports rebuild reason`
- `studio: fresh build, tests and screenshot after restore clear all stale flags`
- `studio: restore target never falls back to an arbitrary snapshot`
- `studio: rebuild service turns passed build job into screenshot bound to current version, failed job into plain error`
- `studio: /api/shot hides screenshots older than restore and serves fresh ones`
- `studio: stage rules use fixed thresholds and never skip the playable baseline`
- `studio: content 30 or one module reaches stage 2; 27 without modules stays at stage 1`
- `studio: three good playtests for current version reach stage 3; stale version playtests do not count`
- `previews: index binds latest to current version and previous to the version before, regardless of file mtime`
- `previews: successful intent and module screenshots are recorded in previews/index.json with version/snapshot ownership`
- `studio: tower + round brief`（既有）与第 10 轮新增 `tower-sim` / 塔防意图动词 / 塔防 `buildRoundPrompt` 单测覆盖塔防状态与页面文案；全量结果以实际 `npm test` 输出为准。
- 旧测试 `studio: restore API puts every file back to the snapshot state` 按新规则更新期望：不再要求 `restore` 指向随便第二份快照，改为断言回退记录、`last_restore_at`、`restore=null` 与陈旧状态。

### 改了哪条旧测试及原因

- `studio: restore API puts every file back to the snapshot state`：旧断言要求只有 1 个版本时「回到上一版」仍指回退前自动存的第二份快照（`state.restore.seq === snap.seq`、label `存档 1`）。第 8 步明确去掉该兜底（A8），改为 `restore=null` 并检查回退前自动存档、`restores` 记录、文案与 `stale`。

## 边界（仍未做/未验证）

- 自动重新打包在真实 Unity 工程上完整从回退到新截图入索引的端到端流程未在测试中运行（单测用注入的 job 与截图函数；真实 Unity 重建链路需要本机 Unity 且耗时长）。
- 试玩固定启动 `UnityProject/Builds/Windows/GameHarness.exe`，不支持自定义路径/多平台；同一时间只跑一局。真实浏览器已走通「▶ 试玩 → 真窗口玩到 HUD 00:52 → 关窗 4 问 → 提交 → 导出 → 打开文件夹」并留截图（`docs/e2e-run.md`）；真人完整 10 分钟长试玩仍未做（上一轮 `pt-1` 是演练记录，本轮页面提交的是 4 分反馈）。
- 服务只监听 127.0.0.1、无登录；回退/试玩/导出/AI 回合只应单人在本机使用。`/api/export/open` 只调用系统文件管理器打开固定的 `exports` 目录。
- 真人多轮试玩（≥3 人 × 10 分钟）仍未验证；机器人试跑只能说明规则层能达标，不代表真人体验。
- v5 真实 AI CLI 只在本机 Claude Code（启动器写入的 MCP 配置）上实跑过一轮；Claude Desktop / Cursor / DSH 作为 AI 命令入口未实测；干净 Windows（无 Node/Unity、无 Windows Sandbox 组件）的引导安装未验证。
- v5 假 CLI 单测用注入脚本覆盖成功/只改一半/超时/并发/缺 CLI；真实 AI 超时路径未在真实 Claude 上故意触发（仅单测验证）。