# 意图动词与内容校验（第 6 步 + 第 10 轮塔防）

日期：2026-12-23（塔防两动词更新于 2026-12-24）· 适用底板：「割草幸存者」（`templates/survivor-slice`，`survivor-content.json`）与「塔防切片」（`templates/tower-slice`，`tower-content.json`）
代码：`lib/intents.mjs`（动词 + 流水线 + 按底板分派）、`lib/survivor-content.mjs`（割草 Node 校验 + 人话旋钮表 + 回写排版）、`lib/tower-content.mjs`（塔防 Node 校验 + `stringifyTowerContent`）

## 一眼看懂：割草 3 个动词 + 塔防 2 个动词（同名 `tune_wave` 按底板分派）

| 底板 | 动词（工具名） | 玩法 |
| --- | --- | --- |
| 割草幸存者 | `tune_wave`（`game_tune_wave`）、`add_enemy`（`game_add_enemy`）、`add_upgrade`（`game_add_upgrade`） | 见下表 |
| 塔防切片 | `tune_wave`（`game_tune_wave`）、`add_tower`（`game_add_tower`） | 见下「塔防底板（tower）」 |

`runIntent(workspace, verb, args, options)` 先看工作区内容文件：有 `tower-content.json` 用塔防动词表，有 `survivor-content.json` 用割草动词表；跨底板或未知动词会列出当前底板可用动词。`listIntentVerbsText()`（`intent list`）分「割草幸存者（survivor）」「塔防（tower）」两组列出。

### 割草幸存者动词

| 动词（工具名） | 玩家说法 | 必填 | 可选 | 例子 |
| --- | --- | --- | --- | --- |
| `tune_wave`（`game_tune_wave`） | 改一波怪：每批几只、这一波血量倍率、这种怪的跑速 | 要改的值至少一个（`count` / `hp_scale` / `speed`）；选波用 `wave_index` 或 `enemy`（+`at_second`） | `wave_index` 1..32、`enemy`（id 或中文名）、`at_second` | `{"enemy":"slime","at_second":10,"count":2,"hp_scale":1.5}` |
| `add_enemy`（`game_add_enemy`） | 加一种新敌人，并自动排一波让它出现 | `name`（中文名 1–24 字） | `id`、`hp` `speed` `damage` `radius` `xp` `color`、`start_second` `end_second` `spawn_interval` `count` `hp_scale` | `{"name":"铁甲虫","hp":40,"speed":1.3,"damage":9,"xp":8,"start_second":120,"end_second":240,"spawn_interval":4,"count":2}` |
| `add_upgrade`（`game_add_upgrade`） | 给升级三选一池子加一个新升级 | `name`、`kind`（`value` 除 `kind=weapon` 外必填；`weapon`/`weapon_count` 还要 `weapon_id`） | `description`（不填自动写）、`weapon_id`、`id` | `{"name":"狂怒","kind":"damage_pct","value":0.3}` · `{"name":"双发镖","kind":"weapon_count","value":1,"weapon_id":"bolt"}` |

另有只读工具/命令 `game_content_knobs` / `game-harness knobs [--json]`：**人话旋钮表**（39 个旋钮：玩家说法 → 数据字段 → 范围 → 默认值），AI 与 studio 共用 `lib/survivor-content.mjs` 的 `SURVIVOR_KNOBS`。
grid 夹具（GridRun）没有这套动词，继续用第 0 步的 `scripts/golden-path.mjs`（A 改数值 / B 加敌人 / C 加一关）做回归对照。

## 固定流水线（每个动词都一样）

| 步 | 做什么 | 失败会怎样 |
| --- | --- | --- |
| 1 读内容 | 读 `survivor-content.json` 并用 Node 校验器先查一遍（现有内容本身有错就不动） | 直接报错，什么都不改 |
| 2 改前自动快照 | `createSnapshot` 存到 `.game-harness/snapshots/`（原因 `改前：<动词>`） | 存不下快照就不动内容 |
| 3 改内容 | 只改上面这个 JSON（保持模板原有「顶层一行一个字段、数组一行一条」的排版），不改任何 C# 代码 | 参数不对（选波有歧义、值超范围、重名…）报一句人话，**内容文件没写过** |
| 4 内容校验 | 写盘后再用 Node 校验器按文件校验一遍（与 C# `SurvivorContent.Parse` 同一套范围/引用规则） | 不通过 → 自动回滚 |
| 5 EditMode 测试 | 跑预设 `unity_editmode_tests`，必须全绿且有测试汇总 | 不通过 → 自动回滚 |
| 6 Windows 打包 | 跑预设 `unity_build_windows`，必须成功且生成 `GameHarness.exe` | 不成功 → 自动回滚 |
| 7 截图（尽力而为） | 跑刚打包的 `GameHarness.exe -gh-shot <png>`：固定种子绕场跑 15 秒（升级总选第 1 个）→ 1280×720 截当前画面 → 存 `.game-harness/previews/survivor-<动词>-<时间>.png` | **不算这一版失败**，只标「（跳过）没截到图（不影响这一版）：…」 |

**自动回滚**：3–6 任一步失败 → `restoreSnapshot(workspace, before_seq)`：内容文件回到改之前；同时「回退前」自动留一份快照（改坏的那一版不丢，随时可查/可退回）。

**选波规则（`tune_wave`）**：`wave_index` 直接选第 N 波；否则 `enemy`（id 或中文名）匹配这种敌人的波次——给了 `at_second` 就选那一秒正在进行的那一波（`startSecond <= at_second < endSecond`，重叠取最晚开始的），不给 `at_second` 时只有恰好一波才自动选中，多波会报错并列出所有可选波次（第几波、几秒到几秒、每批几只、血量倍率）。改完和现在一模一样也会报错（不制造无意义快照改动）。
（注：改前快照发生在参数校验之前，所以参数报错时内容不会变，但快照列表会多一条「改前：…」——无害。）

**`add_enemy` 默认值**：`id` 自动 `enemy-N`、`hp 16`、`speed 1.7`、`damage 6`、`radius 0.42`、`xp 3`、`color #f472b6`；波次 `start_second 0`、`end_second = run.durationSeconds`、`spawn_interval 6`、`count 1`、`hp_scale 1.0`。上限：敌人 12 种、波次 32 条；不能和现有敌人同名/id 冲突。

**`add_upgrade` 的 8 种 `kind` 与自动说明**：

| kind | value 范围 | 自动写的说明（不填 description 时） |
| --- | --- | --- |
| `damage_pct` | 0.05..5 | 所有武器伤害 +X% |
| `cooldown_pct` | 0.05..0.9 | 所有武器冷却 -X% |
| `max_hp` | 1..500 | 最大生命 +V，并回复 V |
| `heal` | 1..999 | 立刻回复 V 点生命 |
| `speed_pct` | 0.02..2 | 移动速度 +X% |
| `pickup_pct` | 0.05..5 | 拾取范围 +X% |
| `weapon` | 固定 0，`weapon_id` 必填 | 新武器：<武器名> |
| `weapon_count` | 1..5 整数，`weapon_id` 必填 | <武器名>每次多射 V 枚 |

上限 32 个升级；不能和现有升级同名/id 冲突；`weapon_id` 接受武器 id 或中文名（如 `bolt` / `追踪飞镖`）。

## 塔防底板（tower，第 10 轮）

| 动词（工具名） | 必填 | 可选（默认值 / 范围） | 说明 |
| --- | --- | --- | --- |
| `tune_wave`（`game_tune_wave`） | `wave_index`（整数 1..当前波数） | `enemy`（敌人 id 或中文名；只改这一波该敌人的组，没有该敌人则报错并列出这一波有哪些组）、`count`（整数 1–50，把选中的组——没给 enemy 就是这一波所有组——数量都改成该数）、`hp_scale`（数字 0.1–20，改整波血量倍率） | 至少给 `count` 或 `hp_scale` 之一，否则「至少要改一样东西：count 或 hp_scale」；给 `at_second` 或 `speed` 报「塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale」；所有给定值都和现在一样报「这些值现在就是这样，没有需要改的：第 N 波…」。changes 示例：「第 5 波（狼骑 ×5、石巨人 ×3）：石巨人数量 3 → 1」「第 5 波：血量倍率 1.5 → 1.3」 |
| `add_tower`（`game_add_tower`） | `name`（1–8 字，不能与现有塔重名，重名列出已有塔名） | `id`（不给自动 `tower-N`；给了需匹配 `^[a-z0-9][a-z0-9-]{0,39}$` 且不与现有 id 重复）、`cost` 60（整数 10–500）、`damage` 14（整数 1–999）、`range` 3.0（数字 1–12）、`cooldown` 0.7（数字 0.1–5）、`slow_factor` 1（数字 0.1–1）、`slow_seconds` 0（数字 0–5）、`color` `#f59e0b`（`#rrggbb`） | `slow_factor < 1` 且没给 `slow_seconds`（或给 0）报「减速塔要同时给 slow_seconds（0.5–5）」；已有 8 座塔再加报「塔已经到上限 8 座（tower-content.json 的 towers 最多 8 种）」。changes 示例：「新塔「激光塔」（tower-4）：伤害 14 · 射程 3 · 冷却 0.7 秒 · 造价 60 金币」 |

塔防流水线与割草同构：读内容并校验 → 改前自动快照 → 改 `tower-content.json`（`stringifyTowerContent(data) = JSON.stringify(data, null, 2) + "\n"`）→ `validateTowerContentFile` 校验 → EditMode 测试 → Windows 打包 → 尽力截图（`lib/previews.mjs` 的 `captureTowerShot(workspace, project, relOutput, { mode: 'battle' })` 跑 `GameHarness.exe -gh-shot <absOut> -gh-shot-mode battle -screen-fullscreen 0 -screen-width 1280 -screen-height 720 -logFile <log>`，成功记 `.game-harness/previews/tower-<动词>-<时间戳>.png`，失败只记「跳过」不算失败）→ 3–6 任一步失败回滚到改前快照。支持 `--no-unity`、`--no-shot`；不写版本号（由回合收尾 `version add` 写）。MCP 工具：`game_add_tower`（schema 取 `TOWER_INTENT_VERBS.add_tower.inputSchema`）、`game_tune_wave`（description 补充「塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale」，schema 与 handler 不动）、`game_tower_sim`。

实测记录与手动 `add_tower` 全流水线证据（快照号、job id、截图、tower-sim、version 3、state）见 `docs/tower.md`「意图动词」与「按我说的改一轮」两节。

## 内容校验（`lib/survivor-content.mjs`）

- 规则与模板 C# 的 `SurvivorContent.Parse` 一一对应：根对象 10 个字段都必须有、不认识的字段报错；`schemaVersion=1`；`id` 匹配 `^[a-z0-9][a-z0-9-]{0,39}$`；`title` 1–60 字；`arena 8..60`、`player` 四项范围、`run`（30..1800 秒 / 10..400 / 开局武器必须存在）；武器 1–8 把（id 唯一、颜色 `#rrggbb` 等 12 项范围）；敌人 1–12 种（id 唯一等）；波次 1–32 条（时间 0..每局时长、结束>开始、`enemyId` 必须存在、至少一波从 0 秒开始）；升级 3–32 个（id 唯一、8 种 kind 及其 value 范围、`weapon`/`weapon_count` 必须引用已有武器）；JSON 重复键（`{"schemaVersion":1,"schemaVersion":1}`）与语法错误都拒绝。
- CLI：`game-harness content-validate --workspace <dir>`（自动找 `survivor-content.json` / `grid-content.json`，两种都在就都校验；`--file`/`--file` 可指定）→ 首行 `内容校验：通过/未通过`，失败退出码 1。
- MCP 工具：`game_content_validate`（不再只认 grid；按文件内容自动识别；`workspace` 下自动找）。
- **C# EditMode 测试同步改了**：`ResourcesSurvivorContent_LoadsAndParsesTemplateJson` 原先写死了默认内容数量/数值（4 武器 / 4 敌人 / 9 波 / 10 升级、bolt 伤害 12…），任何合法数据改动都会让它变红（真实踩到，见下）。现在改为校验**结构不变量**与范围（数量上下限、id 唯一、开局武器存在、波次引用敌人、升级引用武器、至少一波从 0 秒开始、结束>开始），默认数值由 Node 单测和 `Json()` 夹具负责。模板与 `examples/survivor-slice` 同步改了这一处。

## 接口一览

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin/game-harness.mjs intent list
node bin/game-harness.mjs intent tune_wave --json '{"enemy":"slime","at_second":10,"count":2,"hp_scale":1.5}'
node bin/game-harness.mjs intent tune_wave --json '{"enemy":"slime","at_second":10,"count":2}' --no-unity   # 只改内容+校验，不跑 Unity
node bin/game-harness.mjs intent add_enemy --json '{"name":"铁甲虫","hp":40,"speed":1.3}' --workspace "D:\MyGame"
node bin/game-harness.mjs intent add_tower --json '{"name":"激光塔"}' --workspace examples\tower-slice   # 塔防底板
node bin/game-harness.mjs intent tune_wave --json '{"wave_index":5,"enemy":"石巨人","count":2}' --workspace examples\tower-slice
node bin/game-harness.mjs knobs            # 人话旋钮表（--json 结构化）
node bin/game-harness.mjs content-validate --workspace "D:\MyGame"
```
- CLI 其它参数：`--no-shot`（跳过截图）、`--test-timeout-ms <毫秒>`、`--build-timeout-ms <毫秒>`；也支持从 stdin 喂参数 JSON（`--json` 省略时）。失败退出码 1，但输出仍是那张人话报告。CLI 入口同时放行割草与塔防动词，具体底板限制由 `runIntent` 报人话（例如塔防工程跑 `add_enemy` →「塔防底板不能跑 add_enemy；可用：tune_wave / add_tower」）。
- MCP / DSH 工具：割草 `game_tune_wave`、`game_add_enemy`、`game_add_upgrade`、`game_content_knobs`；塔防新增 `game_add_tower`、`game_tower_sim`，`game_tune_wave` 的 description 补充塔防限制。工具总数以实际 `tools/list` 与单测为准。
- Node 供测试注入：`runIntent(workspace, verb, args, { deps: { runPreset, captureShot }, skipUnity, skipScreenshot, test_timeout_ms, build_timeout_ms })` 返回 `{ ok, verb, before_seq, changes, steps, rolled_back, rollback_kept_seq, text }`。`TuneWave.inputSchema`、`TOWER_INTENT_VERBS.add_tower.inputSchema` 等元数据从动词表读。

## 实测记录（真实 Unity，2026-12-23）

环境：Windows 10 IoT LTSC / i5-10400 / 16GB / GT730 · Node 22.23.2 · Unity 6000.7.1f1。
工作区：`examples/survivor-slice` 的临时副本 `%TEMP%\gh-intents-ws-1`（不动仓库里的示例），全程真实跑 `unity_editmode_tests`（13 项）→ `unity_build_windows` → 运行打包出的 exe 截图。

1）**第一次真跑 `add_enemy` 失败 → 自动回滚生效（真实数据）**：

```text
没改成 · add_enemy（加一种新敌人）
  [OK] 改前快照：已存为第 3 版快照（93 个文件）
  [OK] 内容校验：内容校验通过（4 武器 / 5 敌人 / 10 波 / 10 升级）
  [失败] EditMode 测试：job-my0c6esa-45bb failed · 12/13 通过，失败 1
  [OK] 自动回退：已回到改之前（第 3 版快照）；改坏的这一版也留了一份（第 4 版），没丢东西
已经自动回到改之前（第 3 版快照），当前内容没有变化。
```
失败的是旧测试 `ResourcesSurvivorContent_LoadsAndParsesTemplateJson`：`Expected: 4  But was: 5`（写死了默认敌人数）。按上面「内容校验」一节把模板 EditMode 测试改成结构不变量后重跑通过。

2）`add_enemy` 成功（改模板测试后）：

```powershell
node bin/game-harness.mjs intent add_enemy --json '{"name":"毒蘑菇","hp":30,"speed":1.2,"damage":8,"xp":6,"start_second":90,"spawn_interval":5,"count":2}'
```
```text
完成 · add_enemy（加一种新敌人）
  · 新敌人「毒蘑菇」（enemy-5）：血量 30、跑速 1.2、撞一下 8 点、6 经验
  · 排进新波次：第 90–300 秒，每 5 秒来 2 只（血量 ×1）
  [OK] 读内容：读到 4 种武器、4 种敌人、9 波、10 个升级
  [OK] 改前快照：已存为第 5 版快照（93 个文件）
  [OK] 改内容：新敌人「毒蘑菇」（enemy-5）：血量 30、跑速 1.2、撞一下 8 点、6 经验；排进新波次：第 90–300 秒，每 5 秒来 2 只（血量 ×1）
  [OK] 内容校验：内容校验通过（4 武器 / 5 敌人 / 10 波 / 10 升级）
  [OK] EditMode 测试：job-my0c9axn-9453 passed · 13/13 通过，失败 0
  [OK] Windows 打包：job-my0c9jxr-ee66 passed · 已生成 GameHarness.exe
  [-] 截图：（跳过）没截到图（不影响这一版）：编辑器动作 capture_runtime_preview 失败（…）：scene has no enabled Camera and no Renderer to frame: Assets/Game/Scenes/Main.unity
这一版已经写进内容文件；重新打包/重开游戏就能看到。
```
（这一版截图还是走旧的编辑器桥动作，割草幸存者是纯 IMGUI 没相机所以失败但不算失败。之后改成跑 exe `-gh-shot <png>`，下面几次截图都成功。）

3）`add_upgrade` 成功：

```powershell
node bin/game-harness.mjs intent add_upgrade --json '{"name":"狂怒","kind":"damage_pct","value":0.3}'
```
```text
完成 · add_upgrade（加一个升级）
  · 新升级「狂怒」（upgrade-11）：所有武器伤害 +30% · 升级三选一里随机出现
  [OK] 读内容：读到 4 种武器、5 种敌人、10 波、10 个升级
  [OK] 改前快照：已存为第 6 版快照（95 个文件）
  [OK] 改内容：新升级「狂怒」（upgrade-11）：所有武器伤害 +30% · 升级三选一里随机出现
  [OK] 内容校验：内容校验通过（4 武器 / 5 敌人 / 10 波 / 11 升级）
  [OK] EditMode 测试：job-my0cc3zb-f013 passed · 13/13 通过，失败 0
  [OK] Windows 打包：job-my0ccddj-78ef passed · 已生成 GameHarness.exe
  [OK] 截图：截图已存到 .game-harness/previews/survivor-add_upgrade-2026-12-23T16-22-37-483Z.png（41 KB，…）
这一版已经写进内容文件；重新打包/重开游戏就能看到。
```
（当时 `-gh-shot` 自动玩 100 秒，这局 27 秒就倒下了，截到的是「你倒下了」画面 → 改成跑 15 秒。）

4）`tune_wave` 成功（改 15 秒后第一版；截图仍截到 00:27 的失败画面——同样 15 秒版本先在 exe 里跑了 30 秒，已看到对局 00:15 活着）；最终 15 秒版结果见 5）：

```powershell
node bin/game-harness.mjs intent tune_wave --json '{"enemy":"slime","at_second":10,"count":3,"hp_scale":1.2,"speed":2.2}'
```
```text
完成 · tune_wave（改一波怪）
  · 史莱姆·第 1 波（0–60 秒）：每批数量 2 → 3；这一波血量倍率 1.5 → 1.2；史莱姆跑速 2 → 2.2（这种怪所有波都生效）
  [OK] 读内容：读到 4 种武器、5 种敌人、10 波、11 个升级
  [OK] 改前快照：已存为第 7 版快照（95 个文件）
  [OK] 改内容：史莱姆·第 1 波（0–60 秒）：每批数量 2 → 3；这一波血量倍率 1.5 → 1.2；史莱姆跑速 2 → 2.2（这种怪所有波都生效）
  [OK] 内容校验：内容校验通过（4 武器 / 5 敌人 / 10 波 / 11 升级）
  [OK] EditMode 测试：job-my0cdhxo-4696 passed · 13/13 通过，失败 0
  [OK] Windows 打包：job-my0cdrbk-9707 passed · 已生成 GameHarness.exe
  [OK] 截图：截图已存到 .game-harness/previews/survivor-tune_wave-2026-12-23T16-23-41-945Z.png（51 KB，…）
这一版已经写进内容文件；重新打包/重开游戏就能看到。
```

5）`add_enemy` 成功（最终 15 秒截图版，新敌人排在第 120–240 秒）：

```powershell
node bin/game-harness.mjs intent add_enemy --json '{"name":"铁甲虫","hp":40,"speed":1.3,"damage":9,"xp":8,"start_second":120,"end_second":240,"spawn_interval":4,"count":2,"hp_scale":1.2,"color":"#22c55e"}'
```
```text
完成 · add_enemy（加一种新敌人）
  · 新敌人「铁甲虫」（enemy-6）：血量 40、跑速 1.3、撞一下 9 点、8 经验
  · 排进新波次：第 120–240 秒，每 4 秒来 2 只（血量 ×1.2）
  [OK] 读内容：读到 4 种武器、5 种敌人、10 波、11 个升级
  [OK] 改前快照：已存为第 8 版快照（95 个文件）
  [OK] 改内容：新敌人「铁甲虫」（enemy-6）：血量 40、跑速 1.3、撞一下 9 点、8 经验；排进新波次：第 120–240 秒，每 4 秒来 2 只（血量 ×1.2）
  [OK] 内容校验：内容校验通过（4 武器 / 6 敌人 / 11 波 / 11 升级）
  [OK] EditMode 测试：job-my0cep3l-8757 passed · 13/13 通过，失败 0
  [OK] Windows 打包：job-my0cexxz-5660 passed · 已生成 GameHarness.exe
  [OK] 截图：截图已存到 .game-harness/previews/survivor-add_enemy-2026-12-23T16-24-37-198Z.png（40 KB，游戏自己绕场跑了 15 秒后截的）
这一版已经写进内容文件；重新打包/重开游戏就能看到。
```
人工看过这张 1280×720 截图：是对局中画面（顶栏 生命 52/100 · 等级 1 经验 3/10 · 00:15/05:00 · 击杀 4 · 武器 追踪飞镖，场上有玩家、史莱姆群和经验球），不是黑图/失败画面。**外观备注**：`ScreenCapture` 出的画面比手动桌面截图偏暗（IMGUI + 线性空间），内容正确但观感偏灰；不影响校验，只是 studio 预览图会偏暗。

6）只改内容（`--no-unity`，单元测试/CLI 测试同款命令）：

```text
完成 · tune_wave（改一波怪）
  · 史莱姆·第 1 波（0–60 秒）：每批数量 1 → 2；这一波血量倍率 1 → 1.5；史莱姆跑速 1.7 → 2（这种怪所有波都生效）
  [OK] 读内容：读到 4 种武器、4 种敌人、9 波、10 个升级
  [OK] 改前快照：已存为第 2 版快照（93 个文件）
  [OK] 改内容：…
  [OK] 内容校验：内容校验通过（4 武器 / 4 敌人 / 9 波 / 10 升级）
  [-] EditMode 测试：（跳过）按参数跳过了 Unity 测试与打包（只改内容并校验通过）
  [-] Windows 打包：（跳过）按参数跳过
  [-] 截图：（跳过）按参数跳过截图
  只改了内容并校验通过（按参数跳过了 Unity 测试/打包）；重新打开游戏前先自己跑一次测试和打包。
```

7）`game-harness content-validate --workspace <临时副本>`：

```text
内容校验：通过
文件：C:\Users\admin\AppData\Local\Temp\gh-intents-ws-1\UnityProject\Assets\Game\Resources\survivor-content.json
Schema：C:\Users\admin\AppData\Local\Temp\gh-intents-ws-1\UnityProject\Assets\Game\Resources\survivor-content.schema.json
摘要：id=survivor-default · schemaVersion=1 · 场地 26x16 · 4 种武器 · 4 种敌人 · 9 波 · 10 个升级 · 每局 300 秒
敌人：slime=史莱姆, bat=蝙蝠, brute=重甲兽, king=史莱姆王
结论：字段、范围、引用与重复键校验全部通过；规则与模板里 SurvivorContent.Parse 一致，运行时从 Resources/survivor-content.json 读取，改 JSON 就能改玩法数值。
```

8）单元测试：第 6 步当时 `npm test` 全部通过（新增 10 条：Node 校验正反例、旋钮表、动词元数据、`tune_wave` 正反例、`add_enemy` 正反例、`add_upgrade` 正反例、注入假 runner 的流水线成功、EditMode/打包失败自动回滚、参数错误不写文件/grid 不支持、CLI+工具端到端）；`npm run check` 通过。当前测试数量会随步骤增加，请以实际 `npm test` 输出为准，不把历史数字当现状。

## 未验证与边界（如实）

- **没有让真实中等模型只看工具描述来调这三个动词**。验收里的「只看工具描述，中等模型能调对」目前是：描述里写清了选波规则/默认值/范围/例子 + 正反例单测；第 0 步基线模型（deepseek-flash[1m]）只跑过 grid 的 A/B/C 三条路径，没跑过 MCP 动词。
- **自动截图是固定种子的脚本玩法**（绕场跑 15 秒、升级总选第 1 个），不是真人操作；若把内容调得很凶导致 15 秒内死亡，会截到「你倒下了」画面——仍算截图成功。截图偏暗（见上）。
- `-gh-shot` 只加了新旗舰模板；GridRun / Rollball 等其他模板没有；只测了 Windows 打包版（P0 只做 Windows），没测无桌面/无显卡环境。
- Node 校验器与 C# 解析器是两套独立实现，靠同一份模板内容 + 主要负例对齐，没做逐字段自动差分。
- `examples/survivor-slice` 里同步了新的模板 C#（`SurvivorContentTests.cs`、`SurvivorGameApp.cs`），但它本机的 `Builds/Windows/GameHarness.exe` 是第 3 步打的旧包（未重打；仓库不跟踪 Builds）；`examples/survivor-slice/.game-harness` 里没跑过意图动词（实测都在临时副本里跑）。
- 动词只改 `survivor-content.json`；想改场地/武器/波次时间等其它旋钮，目前要么用 `tune_wave` 覆盖的三项，要么直接改 JSON 再 `content-validate`；更泛的动词（改武器等）留给后续按真实试玩再加。
- 塔防底板目前只有 `tune_wave`（数量/整波血量倍率）与 `add_tower` 两个动词；没有塔防版的 `add_enemy`、`add_upgrade` 或减速塔参数记忆等更细旋钮，塔防工程调用这些旧动词会被明确拒绝并列出可用动词。塔防 `add_tower` 后默认的 `TowerContentTests` 会接受新增塔（断言至少 3 座基础塔），坏内容负例用格式无关正则构造；详见 `docs/tower.md`。