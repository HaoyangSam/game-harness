# 机器人试跑（schema 2 · 割草幸存者；schema 1 · 塔防）

无头机器人矩阵模拟：不开游戏窗口、不依赖桌面，只跑规则层的 EditMode 测试，验证「割草幸存者」或「塔防」这一版是否达到难度门槛。两个底板共用 `.game-harness/sim/latest.json` 路径，由 `data.template`（`survivor` 缺省 / `tower`）分派读取与格式化。

## 跑法

```powershell
# 割草：只跑机器人分类（SurvivorBotSim），不是全量回归
node bin/game-harness.mjs survivor-sim --workspace examples\survivor-slice [--timeout-ms 600000]

# 塔防：只跑机器人分类（TowerBotSim）
node bin/game-harness.mjs tower-sim --workspace examples\tower-slice [--timeout-ms 600000]

# MCP / DSH 工具（同一个实现）
game_survivor_sim({ "workspace": "examples/survivor-slice" })
game_tower_sim({ "workspace": "examples/tower-slice", "timeout_ms": 600000 })
```

- 底层：Unity `-batchmode -nographics -runTests -testPlatform EditMode -testCategory SurvivorBotSim`（割草）或 `-testCategory TowerBotSim`（塔防）
- 输出文件：`<工作区>/.game-harness/sim/latest.json`（由对应的 BotSim EditMode 测试写出；Node 读完会把本次真实 `job_id` 附回文件，方便回查）
- CLI 退出码：读到结果且 `verdict.pass === true` 退出 0；不达标或任务失败退出 1（仍会打印逐条 `failed_rules`）
- 同一份内容 + 同一份规则层源码跑两次，`results_hash` 必须一致；`created_at` 每次不同
- 默认回归（全量 EditMode）也会执行对应的机器人分类；它只验证规则层，不替代真人试玩
- 在塔防工程跑 `survivor-sim` 会提示改用 `tower-sim`；在没有 `tower-content.json` 的工程跑 `tower-sim` 抛 `SIM_UNSUPPORTED_TEMPLATE`：「这个工程里没有 tower-content.json：塔防机器人试跑只支持塔防底板（tower）。」

## 矩阵与固定机器人（割草幸存者）

- 3 个机器人：`idle`、`normal`、`skilled`
- 10 个固定种子：`1..10`（每局 dt = 1/60，300 秒；正好 18000 步）
- 30 局全部确定性：固定种子、固定升级选择顺序与固定走位规则；**没有任何随机走位**。

| 机器人 | 走位规则（确定性） |
| --- | --- |
| `idle` | 不走位，站在原地自动攻击、自动选升级。 |
| `normal` | 简单走位：只找 4.2 米内最近的一只敌人，直接朝远离它的方向走；没有被近身时，朝最近的经验球走，没有经验球就回场地中心。 |
| `skilled` | 绕圈走位：以场地中心为圆心、目标半径 `min(宽, 高) × 0.36`，逆时针切线方向移动，并叠加半径修正、经验球轻吸引和近身敌人排斥。 |

三种机器人都使用同一套自动攻击、自动选升级和碰撞/受伤规则。

## latest.json schema 2

必须包含：

| 字段 | 说明 |
| --- | --- |
| `schema` | 固定为 `2`。 |
| `created_at` | 本轮结果写出时间（UTC ISO）。 |
| `content_id` | 内容 id（`survivor-default`）。 |
| `content_hash` | 内容文件字节的 SHA256；Node 用它判断 `fresh`。 |
| `source_hash` | 规则层源码哈希（定义见下「source_hash 与 fresh」）；第 10 轮 0.1 起必写。 |
| `duration_seconds` / `dt` | 每局时长 300 秒、步长 1/60。 |
| `seeds` | `[1,2,3,4,5,6,7,8,9,10]`。 |
| `bots` | `{ idle, normal, skilled }`，每个含 `runs`、`wins`、`win_rate`、`death_second_median`、`death_second_min`、`death_second_max`。胜利局在死亡时间统计里按 **300 秒**计。 |
| `wave_survival[]` | 每波 `{ index, start_second, end_second, enemy_id, idle, normal, skilled }`：各机器人存活到该波结束的比例。 |
| `verdict` | `{ pass, failed_rules[] }`：不满足的门槛逐条写入 `failed_rules`。 |
| `results_hash` | SHA256（不含 `created_at` / `job_id` 的规范化内容：内容 hash + 每个机器人每个种子的胜负、死亡秒、血量、击杀、等级、受伤、步数）；同一内容与策略重跑必须一致。 |
| `job_id` | Node 跑完后附上的本次真实后台任务编号（不参与 `results_hash`）。 |

Node 侧（`lib/sim.mjs`）读取时会重新做结构校验，并用 `evaluateSimVerdict()` 按 `bots` 重算门槛；`verdict` 与重算结果不一致会按 `SIM_RESULT_INVALID` 拒绝。

## 门槛（未改动）

| 机器人 | 门槛 |
| --- | --- |
| `idle` | 死亡秒中位数在 **20–90 秒**（含边界）。 |
| `normal` | 胜率在 **0.2–0.8**（含边界），且死亡秒中位 **≥ 120 秒**。 |
| `skilled` | 胜率 **≥ 0.6**。 |

三项的每一项都有独立规则；任意一条不满足都会以人话写入 `verdict.failed_rules`，并让 `verdict.pass = false`。

## 塔防机器人试跑（`tower-sim` · schema 1）

塔防的矩阵、策略、门槛和实跑数字见 `docs/tower.md`「机器人试跑」一节；这里只列与 Node/Studio 对接的契约。

- 底层分类 `TowerBotSim`，结果文件 `.game-harness/sim/latest.json`：
  - `schema: 1`、`template: "tower"`、`created_at`（UTC ISO）、`content_hash`（`tower-content.json` 字节 SHA256）、`source_hash`（同一套规则层源码哈希）、`results_hash`（64 位小写 hex，覆盖每局 bot×seed 的胜/负/超时、结束秒、剩余基地血量，不含 `created_at`）、`seeds: [1..10]`、`max_seconds: 300`。
  - `bots: { idle, normal, smart }`，每个含 `runs`、`wins`、`win_rate`、`avg_base_hp`、`avg_seconds`（两个平均值保留 1 位小数）。
  - `verdict: { pass, failed_rules }`。
- 门槛（C# 与 Node 一致，写死）：`idle.wins === 0`；`smart.win_rate >= 0.8`；`normal.win_rate < smart.win_rate`。
- Node `lib/tower-sim.mjs` 导出 `TOWER_SIM_CATEGORY`、`TOWER_SIM_BOTS`、`TOWER_SIM_SEEDS`、`TOWER_SIM_MAX_SECONDS`、`TOWER_SIM_RULES`、`evaluateTowerVerdict`、`validateTowerSimResult`、`formatTowerSimResult`、`runTowerSimulation`；`readSimResult` / `formatSimResult` 按 `data.template === 'tower'` 自动分派。`formatTowerSimResult` 首行以「机器人试跑：」开头，每个 bot 一行「胜 x/y（p%）· 平均剩血 h · 平均 s 秒」，并带门槛行、内容哈希/结果哈希前 12 位与结果文件路径；过期文案与割草统一为「已过期（内容或代码改过了，需要重跑）」。
- Studio 卡片：bot 列表按 `Object.keys(bots)` 遍历；有 `death_second_median` 的割草 bot 显示「胜 x/y · 中位 z 秒」，塔防（无该字段）显示「胜 x/y（p%）· 平均剩血 h」；塔防 fresh 行写「对应当前内容 · 10 个种子 × 最长 300 秒」，割草维持「对应当前内容 · 10 个种子 × 300 秒」。
- `round brief`：`brief.sim` 透传 `template` 与塔防 `max_seconds`；过期提示按底板写 `需要重跑 survivor-sim` 或 `需要重跑 tower-sim`；没有结果时统一「还没有机器人试跑结果。」。

## 内容调参记录（最多 3 轮，改前 → 改后）

调参时 `examples/survivor-slice` 与模板 `templates/survivor-slice` 的默认基线数值保持同步（第 1–3 轮同步修改）。v4 闭环演练后，示例工作区会按收件箱请求继续用 `tune_wave` / 模组改内容，所以示例的 `survivor-content.json` 会与模板默认基线不同；模板始终保留未装模组的默认基线内容，并由 Node 校验与模板内容单测守护。

### 基线（调参前，原内容）

- 内容 hash：`d1adb6801ebc8fdd337bd6a3c94ec73704476fbcb6cc8369295f063e92ce82a1`
- job：`job-my0wyok3-704a`；`created_at` 2026-12-24T01:59:47Z
- `verdict.pass = false`；`failed_rules`：`idle 死亡中位 135.6 秒不在 20–90 秒`；`normal 胜率 1.00 不在 0.2–0.8`
- `results_hash`：`1369976e61384c15c8d6b9f00893eeec45ba66284889b692ff89608d0b53473f`

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 1/10 | 0.1 | 135.578 | 33.400–300.000 |
| normal | 10/10 | 1.0 | 300.000 | 300.000–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

### 第 1 轮（整体加压：改敌人与全部波次）

改前 → 改后：

- 敌人：史莱姆 `speed 1.7→1.9`、`damage 6→7`；蝙蝠 `hp 10→12`、`speed 3.0→3.3`、`damage 4→5`；重甲兽 `speed 1.15→1.35`、`damage 12→14`；史莱姆王 `speed 1.05→1.15`、`damage 18→20`
- 波次 1–8（`spawnInterval / count / hpScale`）：
  - 1：`1.5/1/1.0 → 0.85/2/1.0`
  - 2：`2.4/1/1.0 → 1.6/2/1.0`
  - 3：`1.3/1/1.15 → 0.9/1/1.2`
  - 4：`9.0/1/1.0 → 5.5/1/1.1`
  - 5：`1.7/2/1.1 → 1.1/2/1.2`
  - 6：`0.95/1/1.3 → 0.65/1/1.4`
  - 7：`6.5/1/1.25 → 4.0/1/1.35`
  - 8：`2.0/2/1.25 → 1.1/2/1.35`
- 内容 hash：`53c2e8b72a9dd2bbf34d0fb3acce4bbd03315b54b3aa7ee755680457fb67f314`
- job：`job-my0wzxbi-4e7b`；`created_at` 2026-12-24T02:00:43Z
- `verdict.pass = false`；`failed_rules`：`idle 死亡中位 9.8 秒不在 20–90 秒`；`normal 死亡中位 17.2 秒低于 120 秒`；`skilled 胜率 0.20 低于 0.6`
- `results_hash`：`bef62abf2aa2827ad21b4a9e05025059f3b650ece011742975f4242a34ddd601`

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 9.800 | 9.233–10.567 |
| normal | 2/10 | 0.2 | 17.192 | 14.917–300.000 |
| skilled | 2/10 | 0.2 | 41.366 | 30.900–300.000 |

结论：前期刷怪过密，全员在 10–40 秒内暴死，难度过头。

### 第 2 轮（回调前期，保留后期压力）

改前 → 改后：

- 敌人：史莱姆 `speed 1.9→1.8`、`damage 7→6`；蝙蝠 `hp 12→11`、`speed 3.3→3.1`、`damage 5→4`；重甲兽 `speed 1.35→1.25`、`damage 14→13`；史莱姆王 `speed 1.15→1.1`、`damage 20→19`
- 波次 1–8：
  - 1：`0.85/2/1.0 → 1.0/1/1.0`
  - 2：`1.6/2/1.0 → 2.2/1/1.0`
  - 3：`0.9/1/1.2 → 1.2/1/1.2`
  - 4：`5.5/1/1.1 → 8.0/1/1.05`
  - 5：`1.1/2/1.2 → 1.3/2/1.15`
  - 6：`0.65/1/1.4 → 0.8/1/1.35`
  - 7：`4.0/1/1.35 → 5.0/1/1.3`
  - 8：`1.1/2/1.35 → 1.4/2/1.3`
- 内容 hash：`3bfd773cf0b300bc272c4f8f8cc3470446e421892eee73d9d273b70ec22f8435`
- job：`job-my0x0lap-2e79`；`created_at` 2026-12-24T02:01:14Z
- `verdict.pass = false`；`failed_rules`：`normal 胜率 0.90 不在 0.2–0.8`
- `results_hash`：`90beef29d5ea5680cebc72e20347ed97442586f054514f9becef273cc8945da2`

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 48.309 | 13.450–253.049 |
| normal | 9/10 | 0.9 | 300.000 | 32.500–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

结论：`idle` 中位进入 20–90 秒，但 `normal` 太强（9/10 胜），需要只加压后期。

### 第 3 轮（只加压后期波次）

改前 → 改后：

- 敌人：蝙蝠 `speed 3.1→3.2`；重甲兽 `speed 1.25→1.35`
- 波次 5–8：
  - 5：`1.3/2/1.15 → 0.95/2/1.25`
  - 6：`0.8/1/1.35 → 0.6/1/1.5`
  - 7：`5.0/1/1.3 → 3.5/1/1.4`
  - 8：`1.4/2/1.3 → 0.9/2/1.45`
- 内容 hash：`5bebe230e71798484ee977fbc44fac7be32af143cf38779629f7dc99e4e223ae`
- job：`job-my0x17lb-b936`；`created_at` 2026-12-24T02:01:44Z（为补全精确数字，用同一内容与旧 `normal` 规则复跑过一次，结果一致）
- `verdict.pass = false`；`failed_rules`：`normal 胜率 0.90 不在 0.2–0.8`
- `results_hash`：`72711004fcfd4343d6afecd10b34568e1c548087ee8bfb4d3bb2c2dbd0b13ead`

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 48.243 | 13.450–142.243 |
| normal | 9/10 | 0.9 | 300.000 | 32.500–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

结论：3 轮内容调参后 `idle` 与 `skilled` 已达标，但 `normal` 仍 9/10 胜。检查发现当时 `normal` 的「简单走位」叠加了全体敌人加权排斥 + 回中心修正，实际接近 `skilled` 的强度；把 `normal` 明确收回到「只躲最近一只近身敌人」的简单规则（不改门槛、不再调内容），同内容重跑：

### 最终达标结果（内容同第 3 轮，`normal` 走位规则简化后）

- 内容 hash：`5bebe230e71798484ee977fbc44fac7be32af143cf38779629f7dc99e4e223ae`
- 首次通过 job：`job-my0x25ix-57fa`；`created_at` 2026-12-24T02:02:28Z
- 最近一次真实 CLI 运行 job：`job-my0xgbru-fd9c`；`created_at` 2026-12-24T02:13:29Z
- `verdict.pass = true`；`failed_rules = []`
- 两次运行 `results_hash` 完全一致：`06446058d83709b21f532cace232e05cbbff20ceaf5a31d436b6899d89832ec1`
- 结果文件：`examples/survivor-slice/.game-harness/sim/latest.json`（含 `job_id`）

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 48.243 | 13.450–142.243 |
| normal | 6/10 | 0.6 | 300.000 | 18.117–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

`wave_survival`（9 波，各机器人存活到波结束比例）以 `latest.json` 原文为准。

### 示例后续闭环演练后的当前 latest.json（2026-12-24）

完成 v4 端到端演练（第 2 版把第 3 波史莱姆血量倍率 1.2→1.1；第 3 版装 `menu-pack` 写入菜单文案）后，示例内容 hash 变为 `ac1005d3b25b464dac1a2ce0d03192890f54c59d9ef201de1a2018c023d53ecf`；全量 EditMode 自动跑过矩阵后，又真实执行了两次 `survivor-sim`，当前 `latest.json`：

- 最近一次运行：`job_id` `job-my0xxnqj-c940`；`created_at` 2026-12-24T02:26:58Z
- 上一次运行：`job_id` `job-my0xqod5-d9e9`；`created_at` 2026-12-24T02:21:32Z
- `verdict`：`{ pass: true, failed_rules: [] }`
- 两次 `results_hash` 完全一致：`4f565fc60957a39d24473762373aed584f7dd382eaf6bf3b6e91f627fdaffffc`

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 55.636 | 13.450–188.998 |
| normal | 6/10 | 0.6 | 300.000 | 18.117–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

`wave_survival`（9 波，各机器人存活到波结束比例）以 `latest.json` 原文为准。

### 收件箱 ib-2 调整后的 latest.json（第 4 版，2026-12-24）

按 Studio 收件箱 ib-2 把史莱姆跑速 `1.8→1.6`。只改跑速时 `idle` 死亡中位 19.5 秒（差 0.5 秒不达标），于是同时把史莱姆撞击伤害 `6→5`，其余内容不变，重跑矩阵：

- 内容 hash：`689aefb15ca92c76a00ebf5854c3015e428fadf155160d81684dfb886be745cb`
- 同内容两次运行：`job-my0zqijc-875a`（`created_at` 2026-12-24T03:17:21Z，真实 Claude 回合内）与 `job-my109aoz-6f46`（`created_at` 2026-12-24T03:32:00Z，v5 e2e 复验）
- `verdict`：`{ pass: true, failed_rules: [] }`
- `results_hash`：`73cd74b04421815017204ef3bd3b311f01692f496645aed2548ef06b8dc8e801`（两次运行完全一致）

| 机器人 | 胜 | 胜率 | 死亡中位（秒） | 死亡最短–最长（秒） |
| --- | --- | --- | --- | --- |
| idle | 0/10 | 0.0 | 21.400 | 16.200–154.300 |
| normal | 7/10 | 0.7 | 300.000 | 21.200–300.000 |
| skilled | 10/10 | 1.0 | 300.000 | 300.000–300.000 |

`wave_survival`（9 波，各机器人存活到波结束比例）以 `latest.json` 原文为准。

## source_hash 与 fresh（第 10 轮 0.1）

- `source_hash` 算法（C# 与 Node 逐字节一致，`SurvivorBotSimTests.cs`、`TowerBotSimTests.cs` 与 `lib/sim.mjs` 的 `simSourceHash(workspace)` 各实现一份）：
  1. 递归扫描 `UnityProject/Assets/Game/Runtime/` 下所有 `.cs` 文件；
  2. 相对该目录的路径用 `/` 分隔，按序数升序排序（C# `StringComparer.Ordinal`，JS 默认 `<`）；
  3. 逐文件拼接 `"<相对路径>\n<该文件字节 SHA256 小写 hex>\n"`（UTF-8 编码）；
  4. 整串再做一次 SHA256，取小写 hex 64 位。
- `simIsFresh(sim, workspace)`：只有 `content_hash` 与当前内容文件 SHA256 匹配 **且** `source_hash` 与当前 `simSourceHash(workspace)` 匹配才为 `true`。缺 `source_hash` 的旧结果仍可正常读取（不抛格式错），但 `fresh` 必为 `false`。
- `simContentHash(workspace)` 兼容两种内容文件：有 `survivor-content.json` 用割草，否则有 `tower-content.json` 用塔防。
- 过期文案统一为「已过期（内容或代码改过了，需要重跑）」（`formatSimResult` 与 `formatTowerSimResult` 一致）。
- 验证：`examples/survivor-slice` 重跑 `survivor-sim` 后 `latest.json` 的 `source_hash` 与 Node `simSourceHash` 一致、`fresh=true`（`job-my1f0ch9-b240`，`content_hash` 前 12 `689aefb15ca9`、`source_hash` 前 12 `2a0fb03fd99e`、`results_hash` 前 12 `73cd74b04421`）；`examples/tower-slice` 两次 `tower-sim` 的 `source_hash` 前 12 均为 `b33b2d167008`（`job-my1f1n5e-4c5d` / `job-my1f27y7-a23e`）。单测覆盖：Runtime 下任一 `.cs` 改 1 个字节 → `fresh=false`，改回 → `true`；缺 `source_hash` → `false`。
- 规则层代码改动（含代码型模组安装/卸载）后不重跑 sim 就会过期，必须重跑才能回到 `fresh=true`。

## fresh 与 Studio

- Studio `/api/state` 的 `sim` 字段：`{ summary, result, pass, fresh }`，读取 `.game-harness/sim/latest.json` 后按 `template` 分派格式与校验；文件缺失或格式不认识时 `sim=null`，页面显示「还没跑过机器人试跑」。
- 割草页面机器人卡片显示 **达标 / 不达标**、三个机器人各自的胜场与死亡中位、未过门槛项，以及是否对应当前内容；塔防显示 `idle/normal/smart` 的胜场、平均剩血与平均秒数，以及是否对应当前内容（不再只显示「胜利」）。
- `lib/sim.mjs` 的纯函数 `evaluateSimVerdict(bots)`、`validateSimResult(data)`、`simContentHash(workspace)`、`simSourceHash(workspace)`、`simIsFresh(sim, workspace)` 都有纯 Node 单测。