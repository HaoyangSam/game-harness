# 无头机器人试跑（第 8 步）

让机器人**不开窗口**把一局割草幸存者从头打到尾，用固定策略和固定随机种子验证“这一版的数值/内容还能不能通关”。不依赖 Unity 编辑器窗口、鼠标或桌面状态；只在 EditMode 测试进程里跑规则层，结果写进 `.game-harness/sim/latest.json`。

## 怎么跑

```powershell
# CLI（真实跑一局；约 1–2 分钟，会走 Unity 批处理并占 harness 启动锁）
node bin/game-harness.mjs survivor-sim --workspace examples\survivor-slice [--timeout-ms 600000]

# MCP / DSH 工具（同一个实现）
game_survivor_sim({ "workspace": "examples/survivor-slice" })

# Studio 页面：启动后右侧「机器人试跑」卡片直接显示最近一次结果
node bin/game-harness.mjs studio --workspace examples\survivor-slice
```

要求工作区是割草幸存者底板（有 `UnityProject/Assets/Game/Resources/survivor-content.json`）且本机找到 Unity；不满足会分别报 `SIM_UNSUPPORTED_TEMPLATE` / `EDITOR_NOT_FOUND`，不会碰工程文件。

## 实现

| 文件 | 作用 |
| --- | --- |
| `templates/survivor-slice/Assets/Game/Tests/EditMode/SurvivorBotSimTests.cs`（与 `examples/survivor-slice` 同名文件同步） | `[Category("SurvivorBotSim")]` 的 EditMode 测试：构造 `SurvivorRun(seed, content)`，按 `1/60` 秒步长逐帧推进；遇到升级三选一按固定评分选（血 < 55% 优先回血 110 分；武器 100；伤害 96；冷却 92；生命上限 86；多发 82；移速 70；拾取 40）；移动策略是 4.8 范围内敌人排斥 + 中心轻微拉力，附近没威胁时吸最近的经验球，否则回中心。一局跑完（胜利/失败/超时）后写 `latest.json`。 |
| `lib/sim.mjs` | 读结果（缺失返回 `null`，损坏抛 `SIM_RESULT_CORRUPT`，`schema !== 1` 抛 `SIM_RESULT_INVALID`）、格式化成四行人话、`runSimulation` 触发流程：复用 `unity_editmode_tests` 预设参数并只追加 `-testCategory SurvivorBotSim`（不写 `test_results_path`，避免把分类子集当成全量 EditMode 汇总）；跑前删旧 `latest.json`，job 非 `passed` 或没写出结果都返回 `ok:false`。 |
| `lib/tools.mjs` | `game_survivor_sim`（第 38 个工具）；失败时抛 `SIM_FAILED`。 |
| `bin/game-harness.mjs` | `survivor-sim [--workspace] [--timeout-ms]`。 |
| `lib/studio.mjs` | `GET /api/state` 附带 `sim: { summary, result }`（文件缺失时为 `null`），页面「机器人试跑」卡片显示 `summary`。 |

可调环境变量（主要给测试/复现用）：

- `GH_SIM_SEED`：覆盖固定种子（默认 `20261224`）。
- `GH_SIM_WORKSPACE` / `GH_SIM_CONTENT`：覆盖结果目录或内容文件路径；默认从 `Application.dataPath` 往上两级找工作区、读 `UnityProject/Assets/Game/Resources/survivor-content.json`。

## `latest.json` 字段（schema 1）

```json
{
  "schema": 1,
  "seed": 20261224,
  "dt": 0.016667,
  "content_id": "survivor-default",
  "duration_seconds": 300.000,
  "time_seconds": 300.000,
  "victory": true,
  "defeat": false,
  "timed_out": false,
  "hp": 200.000,
  "max_hp": 200.000,
  "kills": 536,
  "level": 23,
  "spawned": 543,
  "damage_taken": 0.000,
  "ticks": 18002,
  "weapons": ["bolt", "lance", "spread", "boom"],
  "upgrades": ["rapid", "new-lance", "sharp", "..."]
}
```

文件用 UTF-8 无 BOM 写出，**不含时间戳**，因此同一份内容重复跑应得到完全相同的字节。

## 实测记录（2026-12-24，本机 Windows · Unity 6000.7.1f1）

```text
$ node bin/game-harness.mjs survivor-sim --workspace examples\survivor-slice
机器人试跑：胜利 · 用时 300.0 秒（一局 300 秒）
击杀 536 · 等级 23 · 血量 200/200 · 受伤 0 · 刷出 543 只
武器 4 把（bolt, lance, spread, boom） · 升级 22 次（rapid, new-lance, sharp, new-spread, sharp, rapid, new-boom, sharp, vitality, rapid, vitality, vitality, sharp, multi-bolt, sharp, vitality, sharp, rapid, sharp, sharp, sharp, sharp）
随机种子 20261224 · 每步 0.0167 秒（共 18002 步） · 结果文件 .game-harness/sim/latest.json
```

- 连续跑两次，`latest.json` 的 SHA256 都是 `4097F3B69DD24D50DF0CD7EA481DC242D35CACE41AB698E810FC7D636B7F72D2`（改动 `dt` 输出为 6 位小数 `0.016667` 后重跑并比对）。
- 机器人默认内容下 0 受伤、满血通关，说明当前默认数值偏容易；本轮只要求“能稳定通关并可复现”，**没有为了难度去改数值**。
- 机器人行为是固定策略，不代表真人体验；页面上的“能不能打完”只说明这一版规则层可完成一局。
- 单元测试覆盖：结果读取/格式化/损坏与版本校验、模板与示例 C# 文件一致、注入 `deps.run` 的成功路径、非幸存者底板报错、CLI 缺内容报错与工具注册；`npm run check` 包含 `lib/sim.mjs` 与 `lib/previews.mjs`。

## 边界与未验证

- 只支持割草幸存者底板，只跑规则层，不截游戏画面、不测 UI/手感/难度曲线。
- 只覆盖固定策略和默认种子；换种子（`GH_SIM_SEED`）虽可通过代码路径跑，但没有批量扫种子或多策略对比。
- 真实 Unity 完整 EditMode 回归（含机器人分类与其余 13 项）也在本轮真跑过：`node bin/game-harness.mjs preset unity_editmode_tests --workspace examples\survivor-slice` → `job-my0fqjgi-39bf · passed · 14/14 通过`（约 11 秒）。`docs/sim.md` 不写死当前 `npm test` 数量，以实际 `npm test` 输出为准。