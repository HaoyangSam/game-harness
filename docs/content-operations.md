# 内容操作与数据校验

## 数据文件

| 模板 | 内容文件 | 校验工具 |
| --- | --- | --- |
| `survivor` | `Assets/Game/Resources/survivor-content.json` | `game_content_validate` / CLI `content-validate` |
| `tower` | `Assets/Game/Resources/tower-content.json` | 同上 |
| `grid` | `Assets/Resources/grid-content.json` | 同上（严格 token 校验） |

`game_content_validate` 与 `game-harness content-validate` 自动识别内容文件类型；Node 校验与 C# 运行时解析规则一致。`grid-content.json` 拒绝重复键与小数/指数形式数字字面量（如 `20.0`）；运行时加载或回退内置默认值会写 `[GameHarness] grid-content-loaded|fallback` 日志，诊断会把回退判为不通过。

## 内容操作

| 操作 | 适用模板 | 作用 |
| --- | --- | --- |
| `tune_wave` | survivor / tower | 改某一波怪的数量、血量倍率、速度 |
| `add_enemy` | survivor | 加一种新敌人并自动排进一波 |
| `add_upgrade` | survivor | 给升级三选一池加一个新升级 |
| `add_tower` | tower | 加一座新塔 |

CLI 使用 `game-harness intent <操作> --json '<参数>'`；MCP/DSH 使用 `game_tune_wave`、`game_add_enemy`、`game_add_upgrade`、`game_add_tower`。`game-harness knobs` 或 `game_content_knobs` 列出 survivor-content.json 的字段、取值范围与默认值（39 项）。

### 固定流水线

1. 操作前自动保存快照；
2. 修改对应内容文件（保持可读排版）；
3. Node 内容校验；
4. 运行真实 EditMode 测试；
5. 运行 Windows 构建；
6. 尝试对构建产物截图（15 秒内尽力完成）；
7. 任一步失败自动回滚到操作前快照，并保留“回退前”快照。

传 `--no-unity` 时跳过测试、构建与截图，仅写入并校验内容；传 `--no-shot` 跳过截图。参数错误不写文件。

## 操作参数

### `tune_wave`（survivor）

- 选波：`wave_index`（第几波，从 1 开始）或 `enemy` + `at_second`（按敌人与时间定位）二选一。
- 修改项：`count`（每批 1–20）、`hp_scale`（0.1–20）、`speed`（0.1–12，改敌人种类全局速度）。

### `tune_wave`（tower）

- 必填 `wave_index`（第几波，从 1 开始）。
- 可选 `enemy`（敌人 id 或中文名）只改该波中这一敌人的组；`count`（1–50）把选中的组数量改为该值；`hp_scale`（0.1–20）改整波血量倍率。至少给 `count` 或 `hp_scale` 之一。
- 塔防模板的 `tune_wave` 只接受 `wave_index` / `enemy` / `count` / `hp_scale`；传入 `at_second`、`speed` 等字段会被拒绝。

### `add_enemy`（survivor）

必填 `name`（1–24 字）；可选 `id`、`hp`（1–999，默认 16）、`speed`（0.1–12，默认 1.7）、`damage`（0–999，默认 6）、`radius`（0.1–3，默认 0.42）、`xp`（1–999，默认 3）、`color`、`start_second`、`end_second`、`spawn_interval`（0.05–120，默认 6）、`count`（1–20，默认 1）、`hp_scale`（0.1–20，默认 1）。

### `add_upgrade`（survivor）

必填 `name` 与 `kind`；`kind` 支持 `damage_pct`、`cooldown_pct`、`max_hp`、`heal`、`speed_pct`、`pickup_pct`、`weapon`、`weapon_count`。`value` 按类型范围校验；`weapon` / `weapon_count` 需要 `weapon_id`；不填 `description` 时自动生成玩家说明（≤60 字）。

### `add_tower`（tower）

必填 `name`（1–8 字）；可选 `id`、`cost`（10–500，默认 60）、`damage`（1–999，默认 14）、`range`（1–12，默认 3.0）、`cooldown`（0.1–5，默认 0.7）、`slow_factor`（0.1–1，默认 1；小于 1 时必须给 `slow_seconds`）、`slow_seconds`（0–5）、`color`。

## 示例

```powershell
node bin/game-harness.mjs intent list
node bin/game-harness.mjs intent tune_wave --json '{"enemy":"slime","at_second":10,"count":3}'
node bin/game-harness.mjs intent add_enemy --json '{"name":"毒蘑菇","hp":24,"speed":1.2}'
node bin/game-harness.mjs intent add_upgrade --json '{"name":"疾风步","kind":"speed_pct","value":0.15}'
node bin/game-harness.mjs intent add_tower --json '{"name":"激光塔","damage":18,"slow_factor":0.7,"slow_seconds":1.5}' --no-unity --no-shot
node bin/game-harness.mjs knobs
node bin/game-harness.mjs content-validate --workspace "D:\MyGame"
```

跨模板操作会报错且不改动文件，例如对割草幸存者工程执行 `add_tower` 会提示可用操作列表。每次成功操作会在 Studio 的时间线与预览索引中保留对应快照归属。