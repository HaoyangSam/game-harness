# 第二底板：塔防切片（template key: `tower`）

`templates/tower-slice/` 是 Game Harness 的第二套 Unity 底板：俯视角 2D 网格塔防最小可玩切片。默认模板仍是 `survivor`；需要塔防时显式传 `--template tower`。

## 玩法

- 12×8 格子地图，敌人从固定 6 个 waypoint 的路径（19 个路径格）走向终点基地；路径外格子可以建塔。
- 初始 120 金币、基地 10 点生命；3 种塔：
  - 箭塔：50 金币，伤害 12，射程 3.2，冷却 0.6 秒；
  - 炮台：75 金币，伤害 30，射程 2.6，冷却 1.2 秒；
  - 冰塔：60 金币，伤害 8，射程 3.0，冷却 0.8 秒，命中减速到 55% 持续 1.5 秒。
- 3 种敌人：哥布林（30 血 / 1.8 速 / 12 金 / 漏 1 血）、狼骑（22 血 / 3.0 速 / 14 金 / 漏 1 血）、石巨人（90 血 / 1.1 速 / 30 金 / 漏 2 血）。
- 5 波共 37 个敌人；清完所有波次且场上无敌人胜利，基地生命归零失败。
- 操作：空格/回车开始；点空格子选中位置，按 `1 / 2 / 3` 建对应塔；终局按空格/R 重开。
- 规则层 `Assets/Game/Runtime/TowerRun.cs` 与内容解析 `TowerContent.cs` 不依赖 UnityEngine（`Tower.Runtime.asmdef` 的 `noEngineReferences: true`），固定步长可无头跑。

## 内容文件字段（`UnityProject/Assets/Game/Resources/tower-content.json`）

同目录 `tower-content.schema.json`；Node 校验器 `lib/tower-content.mjs` 与 C# `TowerContent.Parse` 规则一致。

| 字段 | 说明 |
| --- | --- |
| `schemaVersion` | 固定 `1` |
| `id` / `title` | 内容 id 与游戏名 |
| `map` | `{ width, height, waypoints:[{x,y}...] }`；相邻 waypoint 必须水平或垂直、不重合、在网格内；路径格由 waypoint 逐格展开 |
| `run` | `{ startGold(50–1000), baseHp(1–50) }` |
| `towers[]` | `id/name/cost(10–500)/damage(1–999)/range(1–12)/cooldown(0.1–5)/slowFactor(0.1–1)/slowSeconds(0–5)/color(#rrggbb)`；至少 3 种 |
| `enemies[]` | `id/name/hp(1–9999)/speed(0.2–8)/reward(1–999)/leakDamage(1–5)/radius(0.1–1.5)/color`；至少 3 种 |
| `waves[]` | 至少 5 波，序号从 1 连续递增；`{ index, delay(0–30), hpScale(0.1–20), groups:[{enemyId,count(1–50),interval(0.05–10),delay(0–120)}] }`；`enemyId` 必须存在 |

`-gh-smoke` 输出以 `[GameHarness] tower-smoke-ok` 开头并带塔/敌人/波次/地图摘要；`-gh-shot <png> [-gh-shot-mode title|battle|build]` 可截标题/战斗/建塔画面。

## 工具链

- `game-harness scaffold --template tower` / 工具 `game_unity_scaffold({ template: "tower" })`：复制模板、合并 Test Framework 与 UGUI 清单、写入 `com.unity.modules.screencapture`，并在无 `ProjectSettings/EditorBuildSettings.asset` 时写入启用 `Assets/Game/Scenes/Main.unity` 的构建场景配置。默认模板仍为 `survivor`。
- `game-harness content-validate` / `game_content_validate` 自动识别 `tower-content.json`（也支持 `--file` 指定）。
- Studio / round brief：`buildStudioState` 对塔防读取 `tower-content.json`；`template: "tower"`。阶段规则：能玩了仍要求编译/测试/打包通过；“有内容了”对塔防 = 能玩了 且（当前 `tower-content.json` 的 SHA256 ≠ 模板默认文件 或 已启用模组 ≥1 或 G4 passed）。`round brief` 的机器人试跑一行有结果时显示塔防 `tower-sim` 摘要，没有结果时写「还没有机器人试跑结果。」，不报错。
- `inbox`、`version add`、试玩、导出 zip、回退按通用逻辑工作（1.4 实测覆盖 version、state、export；回退与 inbox 在 Node 单测覆盖）。

## 验证记录（`examples/tower-slice`，2026-12-24）

| 步骤 | 命令 / 结果 | 证据 |
| --- | --- | --- |
| 初始化 + scaffold | `node bin/game-harness.mjs init --workspace examples\tower-slice --name "暮色哨塔" ...` → `node bin/game-harness.mjs scaffold --workspace examples\tower-slice --template tower` | 新增 17 个文件；`UnityProject/Assets/Game/Runtime/TowerRun.cs` 等就位；`EditorBuildSettings.asset` 启用 `Assets/Game/Scenes/Main.unity` |
| 内容校验 | `node bin/game-harness.mjs content-validate --workspace examples\tower-slice` | 通过：12×8、6 个路径点、19 个路径格、3 种塔、3 种敌人、5 波、共 37 个敌人 |
| EditMode 测试 | `unity_editmode_tests` | `job-my11gt8c-63de` passed，**13/13 通过**（`TowerContentTests` 3 条 + `TowerRunTests` 10 条）；此前 `job-my11ff86-4b3a` / `job-my11g7fe-8e86` 暴露缺少 `using System.Text` / `using UnityEngine` 与 manifest 缺 screencapture，已修正 |
| Windows 构建 | `unity_build_windows` | `job-my11kiev-582a` passed，生成 `UnityProject/Builds/Windows/GameHarness.exe` |
| `-gh-smoke` | `GameHarness.exe -batchmode -nographics -logFile ... -gh-smoke` 退出 0 | `[GameHarness] tower-smoke-ok content=tower-default contentSource=resources towers=3 enemies=3 waves=5 map=12x8 pathCells=19 simTime=3.00 built=2 gold=34 spawned=3 alive=1 kills=2 baseHp=10` |
| 3 张截图 | `examples/tower-slice/docs/screenshots/` | `tower-title.png`（真窗口标题画面，桌面截屏）、`tower-battle.png`（`-gh-shot-mode battle`，第 1 波 2 塔 1 敌人 1 击杀）、`tower-build.png`（`-gh-shot-mode build`，选中格 + 建塔栏）；`previews/index.json` 三条均绑定 `version_seq:1, snapshot_seq:1` |
| 第 1 版 | `node bin/game-harness.mjs version add --workspace examples\tower-slice --title "第 1 版：暮色哨塔能玩了" --summary ...` | 第 1 版，自动快照第 1 版 |
| Studio `/api/state` | 启动 `studio --workspace examples\tower-slice --port 52600 --no-open` | `template:"tower"`、`version.seq:1`、`stage.index:1`、`stage.label:"能玩了"`、`shots.latest` 非 null、`shots.from_index:true`、`shots.count:3`、`confidence[shot].ok:true`、`sim:null`、`facts.tests:13/13`、`facts.build_ok:true`、`export.ready:true`、`inbox_count:0` |
| 导出 zip + 解压 | `POST /api/export` 生成 `exports/暮色哨塔-第1版.zip`（38,003,466 字节、171 个文件）；`Expand-Archive` 到 `%TEMP%\gh-tower-export-check` 后运行 `-gh-smoke` | 退出 0；日志 `[GameHarness] tower-smoke-ok content=tower-default ... towers=3 enemies=3 waves=5 ...`；`怎么运行.txt` 第一行为「怎么运行 · 暮色哨塔（第 1 版）」 |

## Node 单测

`tests/harness.test.mjs` 新增塔防相关用例：

- `tower template: runtime is engine-free, content/schema valid with 3 towers/3 enemies/5 waves/path map`
- `tower content: validator catches duplicate ids, unknown enemy refs, diagonal path and bad ranges`
- `scaffoldUnityProject supports tower template with build scene and keeps survivor as default`
- `tower studio + round brief: state fields complete, stage uses tower content hash, brief sim line, inbox/version/playtest/export all work`

## 机器人试跑（`tower-sim`，第 10 轮）

无头、不开窗口，只跑纯规则层 `TowerRun`（`[Category("TowerBotSim")]`）。实现在 `templates/tower-slice/Assets/Game/Tests/EditMode/TowerBotSimTests.cs` 与 `examples/tower-slice/UnityProject/Assets/Game/Tests/EditMode/TowerBotSimTests.cs`（两处同一份），Node 侧读取/校验/格式化在 `lib/tower-sim.mjs`。

```powershell
node bin/game-harness.mjs tower-sim --workspace examples\tower-slice [--timeout-ms 600000]
# MCP / DSH 工具：game_tower_sim({ workspace, timeout_ms })
```

- 3 个确定性机器人（无随机数）× 10 个固定种子（`1..10`）× 最长 300 秒游戏时间，`dt = 1/60`，最多 18000 步；`run.IsOver` 立即结束，300 秒还没结束记「未胜（超时）」，按 300 秒时的 `BaseHp` / `Time` 计入平均。
- 结果写 `.game-harness/sim/latest.json`（schema 1，字段：`schema/template/created_at/content_hash/source_hash/results_hash/seeds/max_seconds/bots/verdict`，`avg_base_hp` 与 `avg_seconds` 保留 1 位小数；`results_hash` 覆盖每局 bot×seed 的胜/负/超时、结束秒、剩余基地血量，不含 `created_at`）。Node 跑完把本次真实 `job_id` 写回文件。
- `source_hash` 与割草采用同一套算法（见 `docs/sim.md`）；`fresh` 要求 `content_hash` 与 `source_hash` 都匹配当前工作区。
- 策略（最终版）：
  - `idle`：一座塔都不建。
  - `normal`：每帧 `Tick` 前最多建 1 座；塔选买得起的里 `cost` 最低（同价取 `towers` 列表靠前），格子按行优先（`y` 小优先、`x` 小优先）取第一个 `CanBuildTower` 为 true 的格子。**调过的策略**：起始方案没有建塔数量上限，在默认内容下 normal 与 smart 都拿 10/10，三条门槛无法区分新手和强策略；按提示词只准调策略、不动默认数值与门槛，把 normal 调成「最多只摆 2 座塔就停手」的新手打法。
  - `smart`：保持起始方案——每帧最多建 1 座；塔选买得起的里 `damage / cooldown / cost` 最大（同分取列表靠前）；格子选覆盖路径格数最多的可建空格（覆盖数 = 路径格中心 `(px+0.5, py+0.5)` 到塔位中心 `(x+0.5, y+0.5)` 的欧氏距离 ≤ 该塔 `range` 的路径格个数，只考虑覆盖数 ≥1；同分先 `y` 小再 `x` 小）。
- 门槛（写死，C# 与 Node 一致，未因策略调整改动）：
  1. `idle.wins === 0`（失败文案示例：`idle 胜率 0.10 应为 0`）；
  2. `smart.win_rate >= 0.8`（失败文案示例：`smart 胜率 0.70 低于 0.8`）；
  3. `normal.win_rate < smart.win_rate`（失败文案示例：`normal 胜率 0.60 不低于 smart 的 0.70`）。

### 实跑记录（`examples/tower-slice`，2026-12-24）

| 轮次 | job id | 结果 | 说明 |
| --- | --- | --- | --- |
| 起始策略试跑 | `job-my1f0vmt-5133` | 不达标，退出 1 | idle 0/10；normal 10/10（平均 33.1 秒）；smart 10/10（平均 39.6 秒）；`failed_rules: ["normal 胜率 1.00 不低于 smart 的 1.00"]`。只改了 normal 策略（上限 2 座），未改默认内容与门槛 |
| 改策略后第 1 次 | `job-my1f1n5e-4c5d` | 达标，退出 0 | idle 胜 0/10（0%）平均剩血 0.0、平均 28.2 秒；normal 胜 0/10（0%）平均剩血 0.0、平均 54.1 秒；smart 胜 10/10（100%）平均剩血 10.0、平均 39.6 秒；`pass=true`、`fresh=true` |
| 改策略后第 2 次 | `job-my1f27y7-a23e` | 达标，退出 0 | 同上；`content_hash` 前 12 `ff8683469ddc`、`source_hash` 前 12 `b33b2d167008`、`results_hash` 前 12 `eedb56e421fa`，两次 `results_hash` 完全一致；Node `simSourceHash` 结果前 12 `b33b2d167008`，与 `latest.json` 一致 |

`tower-sim` CLI 输出首行形如 `机器人试跑：达标 · 对应当前内容 · 30 局（3 个机器人 × 10 个种子 × 最长 300 秒）`，每个 bot 一行，门槛行写「全部通过」或未过项，末行带内容/结果哈希前 12 位和结果文件路径；过期文案统一为「已过期（内容或代码改过了，需要重跑）」。

## 意图动词（塔防 `tune_wave` / `add_tower`，第 10 轮）

`lib/intents.mjs` 按工作区内容文件自动分派：有 `tower-content.json` 走塔防动词表（`tune_wave`、`add_tower`），有 `survivor-content.json` 走割草动词表（`tune_wave`、`add_enemy`、`add_upgrade`）。跨底板会说人话，例如塔防工程跑 `add_enemy` 报「塔防底板不能跑 add_enemy；可用：tune_wave / add_tower」，割草工程跑 `add_tower` 报「割草幸存者底板不能跑 add_tower；可用：tune_wave / add_enemy / add_upgrade」。`intent list` 分「割草幸存者（survivor）」与「塔防（tower）」两组列出。CLI 入口同时放行两套动词，再由 `runIntent` 按底板分派。

| 动词（MCP 工具） | 参数 | 规则与默认值 |
| --- | --- | --- |
| `tune_wave`（`game_tune_wave`） | 必填 `wave_index`（整数 1..当前波数）；可选 `enemy`（敌人 id 或中文名，只改这一波该敌人的组，这一波没有该敌人则报错并列出这一波的组）、`count`（整数 1–50，把选中的组——没给 enemy 就是这一波所有组——数量都改成该数）、`hp_scale`（数字 0.1–20，改整波血量倍率） | 至少给 `count` 或 `hp_scale` 之一，否则「至少要改一样东西：count 或 hp_scale」；给 `at_second` 或 `speed` 报「塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale」；所有值都和现在一样报「这些值现在就是这样，没有需要改的：第 N 波…」；changes 示例：「第 5 波（狼骑 ×5、石巨人 ×3）：石巨人数量 3 → 1」「第 5 波：血量倍率 1.5 → 1.3」 |
| `add_tower`（`game_add_tower`） | 必填 `name`（1–8 字，不能与现有塔重名，重名列出已有塔名）；可选 `id`（不给自动 `tower-N`，给了需匹配 `^[a-z0-9][a-z0-9-]{0,39}$` 且不重复）、`cost` 默认 60（整数 10–500）、`damage` 默认 14（整数 1–999）、`range` 默认 3.0（数字 1–12）、`cooldown` 默认 0.7（数字 0.1–5）、`slow_factor` 默认 1（数字 0.1–1）、`slow_seconds` 默认 0（数字 0–5）、`color` 默认 `#f59e0b`（`#rrggbb`） | `slow_factor < 1` 且没给 `slow_seconds`（或给 0）报「减速塔要同时给 slow_seconds（0.5–5）」；已有 8 座塔再加报「塔已经到上限 8 座（tower-content.json 的 towers 最多 8 种）」；changes 示例：「新塔「激光塔」（tower-4）：伤害 14 · 射程 3 · 冷却 0.7 秒 · 造价 60 金币」 |

流水线与割草同构：读内容并校验 → 改前自动快照 → 改 `tower-content.json`（`stringifyTowerContent`：2 空格缩进 + 结尾换行）→ `validateTowerContentFile` 校验 → EditMode 测试 → Windows 打包 → 尽力截图（`captureTowerShot` 跑 `GameHarness.exe -gh-shot <absOut> -gh-shot-mode battle -screen-fullscreen 0 -screen-width 1280 -screen-height 720 -logFile <log>`，成功记 `.game-harness/previews/tower-<动词>-<时间戳>.png`，失败只记「跳过」不算失败）→ 任一步失败回滚到改前快照。支持 `--no-unity`、`--no-shot`；意图动词不写版本号，版本由回合收尾 `version add` 写。

### 手动真跑 `add_tower`（全流水线，2026-12-24）

1. 修好 CLI 入口放行塔防动词后，第一次完整运行在 EditMode 暴露旧夹具问题：`job-my1ff409-4aee` 13/14 失败（`TowerContentTests` 写死 `Towers.Count == 3`，加第 4 座塔后不再成立），自动回滚快照 5 → 6。此前 AI 回合还暴露同一测试文件用紧凑单行 JSON 做坏路径替换、经 2 空格重排后不再命中（`job-my1falyz-2ff3`）。两处都是测试夹具对默认内容/格式过紧，不是验收门槛：改为格式无关正则替换坏路径、塔数断言改为 `>= 3`（基础 3 座仍必须保留），模板与 `examples/tower-slice` 同步改，未改任何门槛数字。
2. 再跑 `node bin/game-harness.mjs intent add_tower --json '{"name":"激光塔"}' --workspace examples\tower-slice` 成功，退出 0：
   - 改前快照第 7 版（84 个文件）；新塔「激光塔」（`tower-4`，伤害 14 · 射程 3 · 冷却 0.7 秒 · 造价 60 金币）。
   - EditMode：`job-my1ffr2h-8a04` passed，14/14 通过；Windows 打包：`job-my1ffzj0-231a` passed。
   - 截图：`.game-harness/previews/tower-add_tower-2026-12-24T10-37-08-599Z.png`（53 KB）。
3. `node bin/game-harness.mjs tower-sim --workspace examples\tower-slice`：`job-my1fgixv-1627`，退出 0；`pass=true`、`fresh=true`；idle 0/10（0.0 剩血、28.2 秒）、normal 0/10（0.0 剩血、54.1 秒）、smart 10/10（10.0 剩血、38.3 秒）；`content_hash` 前 12 `f3202b98eb06`、`source_hash` 前 12 `b33b2d167008`（与 Node `simSourceHash` 一致）、`results_hash` 前 12 `ef04947df7cb`。
4. `version add --workspace examples\tower-slice --title "第 3 版：加了激光塔" --summary "新增 4 号塔激光塔（伤害 14 · 射程 3 · 冷却 0.7 秒 · 造价 60 金币），其余内容不变，机器人试跑仍全部通过"`：写入第 3 版，自动快照第 8 版；预览索引把 `tower-add_tower-…png` 绑定为 `version_seq:3, snapshot_seq:7`（截图生成于 version add 之前的改前快照，按现有规则只改版本号不改快照号）。
5. `GET /api/state` 核对（Studio `http://127.0.0.1:54231`）：`version.seq=3`、`sim.fresh=true`、`sim.pass=true`、`shots.latest` 非空（`shots.count=5`）、`inbox_count=0`、`stage.label="有内容了"`（`index=2`，已越过「能玩了」；当前塔防内容与默认模板哈希不同，按第 9 轮塔防「有内容了」规则显示）。随后杀掉 Studio 进程。

## 按我说的改一轮（塔防真 AI 回合，2026-12-24）

在 `examples/tower-slice` 上通过 Studio HTTP API 真跑一轮（真实 Claude Code CLI，默认模型配置，未改超时）：

1. 启动 `studio --workspace examples\tower-slice --no-open --port 54231`（pid 15788）。
2. `POST /api/inbox` 写入 `{"text":"第 5 波太难了，石巨人太多，改少一点","kind":"say"}` → `ib-1`，未处理 1 条。
3. `POST /api/round/run` → 回合 id `round-20261224103234-a981`，提示词 `.game-harness/studio/rounds/round-20261224103234-a981/prompt.md`（首部「底板：塔防切片（tower）」，含 `game_add_tower / game_tune_wave`、`game_tower_sim`、`tower-sim`、三条门槛原句与只允许改工作区原句；不含 `game_add_enemy / game_add_upgrade / game_survivor_sim / survivor-content.json`），日志同目录 `run.log`。
4. 轮询 `GET /api/state`：约 124,297 ms 后 `round.running=false`；`round.last.ok=true`、`exit_code=0`、`timed_out=false`、`ok_steps` 为「版本号 +1（第 1 版 → 第 2 版）」「收件箱已清零（1 条 → 0 条）」、`missing_steps=[]`。
5. AI 实际过程（run.log + jobs + snapshots 可回查）：
   - 先调用 `game_tune_wave` 改第 5 波石巨人 3 → 2，走完改前快照（第 2 版）、内容校验后，在 EditMode 触发旧测试问题：`job-my1falyz-2ff3` 13/14 失败（`TowerContentTests.BadContentRejectsDuplicateIdsMissingReferencesAndInvalidPath`，2 空格重排后紧凑单行替换失效），流水线自动回滚（第 3 版快照为回滚前备份），内容逐字节还原。
   - 随后 AI 直接改 `tower-content.json`（保持原格式）完成同一目标改动，用 `game_preset_run` 跑 EditMode `job-my1fbfgp-11e4` 通过 14/14、Windows 打包 `job-my1fbnkm-3938` 通过，再调 `game_tower_sim`：`job-my1fbxek-a737`，`pass=true`、`fresh=true`；`content_hash` 前 12 `d1d38066b2dc`、`source_hash` 前 12 `b33b2d167008`、`results_hash` 前 12 `a1638c82d45c`；idle 0/10（28.2 秒）、normal 0/10（54.1 秒）、smart 10/10（平均 38.3 秒）。
   - 最后调用 `game_version_add` 与 `game_inbox_done`；另生成/登记截图 `.game-harness/previews/tower-tune-wave5-2026-12-24T10-34-16-655Z.png`（绑定 `version_seq:2, snapshot_seq:4`），AI 在工作区 `docs/design/DECISIONS.md`、`SCOPE.md` 记录了该轮决策与发现的测试格式问题。
6. 回合结果：`round.last.ok=true`、`version_number=2`、未处理收件箱 0；第 2 版标题「第 2 版：第 5 波石巨人少一只」，`snapshot_id=4`，摘要「第 5 波的石巨人从 3 只减到 2 只…其余 4 波、3 种塔和 3 种敌人保持原样；机器人试跑门槛仍全部通过」；`sim.pass=true`、`sim.fresh=true`、`shots.latest` 非空；`stage.label="有内容了"`（`index=2`）。当前第 5 波为狼骑 ×5、石巨人 ×2、血量倍率 1.5。
7. 回合中暴露的两处 `TowerContentTests` 格式/数量过紧问题已在本轮修复（见上节与「改了哪些旧测试期望」），修复后手动 `add_tower` 全流水线已重跑通过。

## 三态表（第 10 轮塔防相关，如实）

| 项 | 状态 | 证据 |
| --- | --- | --- |
| `tower-sim` 机器人试跑（两次一致） | 已实测通过 | `job-my1f1n5e-4c5d` / `job-my1f27y7-a23e`，退出 0，`results_hash` 前 12 均为 `eedb56e421fa` |
| 塔防意图动词 `tune_wave` / `add_tower`（单测 + 手动全流水线） | 已实测通过 | 单测覆盖默认值/校验/回滚/跨底板；手动 `add_tower`：快照 7，`job-my1ffr2h-8a04` 14/14，`job-my1ffzj0-231a`，截图 `tower-add_tower-2026-12-24T10-37-08-599Z.png`，`version add` 第 3 版，`tower-sim` `job-my1fgixv-1627` |
| 真实 AI 回合（塔防闭环） | 已实测通过 | `round-20261224103234-a981`，124,297 ms，`round.last.ok=true`，第 2 版，inbox 0，sim pass/fresh true，`shots.latest` 非空；`job-my1fbfgp-11e4` / `job-my1fbnkm-3938` / `job-my1fbxek-a737`；过程含一次 `game_tune_wave` 旧测试误报自动回滚，已如实记录 |
| `write_file` 真实示例模组 | 未做 | 第 2 部分（第 9 轮）只交付了 `patch_text` 示例 `modules/survivor-kill-heal/`；`write_file` 只有单测覆盖，没有真实示例模组 |
| 塔防代码型示例模组 | 未做 | 塔防底板尚无 `kind: code` 示例模组（跨底板拒绝已有单测） |
| 真人试玩 | 未做 | 未记录真人试玩 4 问；只有自动试跑与 AI 回合 |
| 干净 Windows 验证 | 未做 | 见 `docs/e2e-run.md`：本机无干净环境，未在无 Node/Unity 的全新系统验证 |

## 局限

- 塔防已有机器人试跑（`tower-sim`）与两个意图动词（`tune_wave` / `add_tower`）；仍没有塔防代码型示例模组，也没有真人长时间试玩。
- 机器人 `normal` 的「最多 2 座塔」是为了让新手与强策略可区分而调整的策略，不代表真人新手习惯；门槛本身未改。
- 画面是 IMGUI 占位色块，没有美术资源、音效、存档或关卡选择；建塔操作目前是“点格子 + 数字键 1/2/3”，没有鼠标点按钮建造。
- `-gh-shot` 截出来的战斗/建塔图偏暗（与现有 survivor `-gh-shot` 表现一致），标题图用真实窗口桌面截屏补足；没有真人长时间试玩验证。
- 只验证了一张固定路径地图与 5 波内容；路径不支持斜线、分叉或多张地图。