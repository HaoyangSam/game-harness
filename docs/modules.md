# 模块化（第 7 步）：底板 + 模组 = 你的游戏版本

> 面向小白的三组词（界面与对话里只用这些说法）：
>
> - **底板 = 游戏版本**（也就是 Unity 模板；新旗舰是 `survivor` 割草幸存者）
> - **模块 = 模组**（一个玩家能感觉到的功能块：新武器、新敌人、菜单文案、受击反馈…）
> - **整合包 = 底板 + 已装模组清单**（仓库 `modules/` 是可选模组，项目里 `.game-harness/modules.json` 记这个项目装了哪些）
> - **快照 = 存档**（装/卸/调模组前后都会自动存一份，随时能回）
>
> 先不做模组市场、不跨底板：首批 6 个模组都只作用在新旗舰 `survivor` 底板上，全部是**数据**（改 `survivor-content.json`），不改一行玩法代码。

## 1. 契约：`modules/<id>/module.json`

```json
{
  "id": "frost-nova",
  "name": "新武器：霜冻新星",
  "description": "加一把扇形冰弹武器…",
  "kind": "content",
  "applies_to": { "template": "survivor" },
  "version": "1.0.0",
  "requires": { "harness": ">=0.7.23", "template": ">=1.0.0" },
  "paramsSchema": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "damage": { "type": "number", "minimum": 2, "maximum": 60, "default": 9 }
    }
  },
  "conflicts": [],
  "provides": ["weapon:frost-nova", "upgrade:unlock-frost-nova"],
  "uninstall": { "strategy": "reverse-effects", "note": "卸下时自动去掉新武器和它的解锁升级" },
  "effects": [
    { "op": "append", "path": "weapons", "value": { "id": "frost-nova", "damage": { "$param": "damage" }, "…": "…" } }
  ],
  "tests": ["tests/frost-nova.test.mjs"],
  "versionSummary": ["新武器「霜冻新星」：一次扇形打 {{count}} 发冰弹，能穿透 {{pierce}} 只怪"]
}
```

| 字段 | 说明 |
| --- | --- |
| `id` | 小写字母/数字/短横，必须和目录名一致 |
| `name` / `description` | 人话名字与一句说明（≤30 / ≤120 字） |
| `kind` | `rule`（规则） / `content`（内容） / `look`（外观/反馈） |
| `applies_to` | `{ "template": "survivor" }` 或数组；不匹配底板直接拒装 |
| `version` | `x.y.z` |
| `requires` | `{ harness: ">=0.7.23", template: ">=1.0.0" }`，对照 `runtime/manifest.json` 检查 |
| `paramsSchema` | JSON Schema 子集：`type`（number/integer/string/boolean）、`minimum`/`maximum`、`maxLength`、`enum`、`default`、`required`、`additionalProperties: false` |
| `conflicts` | 不能同装的模组 id 列表（双向：对方声明了你也算） |
| `provides` | 能力令牌，例如 `weapon:frost-nova`；两个已装模组提供同一令牌即冲突 |
| `uninstall` | `{ "strategy": "reverse-effects", "note": "…" }`：账本里记了追加/覆盖前的原值，卸下时按记录还原 |
| `effects` | 数据改动：`append`（往 `weapons`/`enemies`/`waves`/`upgrades` 追加一条或一组）、`merge`（把 `ui`/`fx` 可选段合并进去） |
| `tests` | 模组自带检查（`node --test` 跑，环境变量 `GH_MODULE_WORKSPACE` / `GH_MODULE_CONTENT` / `GH_MODULE_PARAMS`） |
| `versionSummary` | 1–3 条玩家能感觉到的人话变更，装/打开时写进版本摘要 |

**占位符**：`{ "$param": "damage" }` 取参数原值；字符串里 `{{count}}` 取参数，`{{damage_pct}}` 这种以 `_pct` 结尾的参数自动显示成百分比（`0.35` → `35%`）。

**可选内容段 `ui` / `fx`**（模板 `SurvivorContent.cs` / `SurvivorGameApp.cs` 已支持，不写就全用默认、全部关闭）：

- `ui`：`title`（≤24）、`startHint`（≤60）、`tips`（≤6 条、每条 ≤60）、`winTitle` / `loseTitle`（≤24）、`winHint` / `loseHint`（≤60）、`restartLabel`（≤12）——开始/胜利/失败界面的文案；
- `fx`：`hitFlash`（0–1 受击红屏强度）、`shake`（0–1 震屏强度）、`sound`（true/false 击杀提示音）、`volume`（0–1）——零资源程序合成短音，不引入任何素材文件。

Node 校验器 `lib/survivor-content.mjs` 与 C# `SurvivorContent.Parse` 两条路径都做同样约束（多一个未知字段、漏填必填、超范围、`tips` 非字符串都会被拒）；`survivor-content.schema.json` 的 `required` 仍是原来 10 个根字段，`ui`/`fx` 只是可选属性。

## 2. 首批 6 个模组（仓库 `modules/`）

| id | 名称 | kind | 做什么 | 可调参数（默认） |
| --- | --- | --- | --- | --- |
| `frost-nova` | 新武器：霜冻新星 | content | 追加武器 `frost-nova`（5 发扇形、穿透 5、1.6 秒冷却）+ 解锁升级 `unlock-frost-nova` | `damage`=9（2–60）、`count`=5（整数 1–9）、`pierce`=5（整数 0–10） |
| `poison-shroom` | 新敌人：毒蘑菇 | content | 追加敌人 `poison-shroom` + 一波 1:30–3:30 的刷怪 | `hp`=24（4–200）、`speed`=1.9（0.5–6） |
| `battle-upgrades` | 新升级：越战越勇 + 疾风步 | content | 追加升级 `rage`（所有武器伤害 +35%）与 `wind-step`（移速 +12%） | `damage_pct`=0.35（0.05–2）、`speed_pct`=0.12（0.02–1） |
| `elite-waves` | 新关卡：精英三连波 | content | 追加 3 波：2:30 重甲兽 → 3:05 蝙蝠群×2 → 3:45 强化重甲兽（都在 5 分钟总时长内） | `hp_scale`=1.25（0.5–3） |
| `menu-pack` | 开始/结算菜单文案包 | look | `merge ui`：开始标题/提示/三条提示语/胜利/失败/再来一局按钮 | `game_title`=「割草幸存者：暮色试炼」 |
| `hit-feedback` | 受击反馈与音效包 | look | `merge fx`：受击红屏 + 震屏 + 击杀提示音 | `hit_flash`=0.45、`shake`=0.35、`sound`=true、`volume`=0.5 |

每个模组目录下有 `module.json` 和 `tests/<id>.test.mjs`（3 条检查：内容仍合法、按参数写入内容、引用关系正确）。`runtime/manifest.json` 的 `modules.builtin` 与仓库 `modules/` 保持一致。

## 3. CLI：`game-harness module ...`

```powershell
node bin/game-harness.mjs module list [--json] [--workspace <dir>]
node bin/game-harness.mjs module info <id> [--json] [--workspace <dir>]
node bin/game-harness.mjs module add <id> [--json '<参数JSON>'] [--no-unity] [--workspace <dir>]
node bin/game-harness.mjs module configure <id> --json '<参数JSON>' [--no-unity] [--workspace <dir>]
node bin/game-harness.mjs module disable <id> [--no-unity] [--workspace <dir>]   # 单独关掉（参数与还原记录保留）
node bin/game-harness.mjs module enable <id> [--no-unity] [--workspace <dir>]    # 再打开
node bin/game-harness.mjs module remove <id> [--no-unity] [--workspace <dir>]
```

**add / enable / configure 固定流水线**（每步一条 `✓/✗`，任一步失败自动回到操作前存档）：

1. `snapshot` 备份存档（`createSnapshot`，reason `module:add:<id>`）
2. `compat` 检查能不能装：底板匹配、`requires.harness` / `requires.template` 版本、`conflicts` 与 `provides` 令牌冲突、是否已装/已停用、参数校验（`paramsSchema`）
3. `install` 把 `effects` 写进 `survivor-content.json`（追加/合并；重复 id 报冲突；configure 会先按账本 undo 还原再按新参数重写，不会叠加）
4. `validate` 用 `lib/survivor-content.mjs` 正反校验（字段/范围/引用/重复键）
5. `module_tests` 用 `node --test` 跑模组自带 `tests/*.test.mjs`（针对当前项目内容）
6. `regression` 全量回归：`unity_editmode_tests`（要求全部通过且总数 > 0）+ `unity_build_windows`（要求通过且生成 `GameHarness.exe`）；`--no-unity` 时标为“跳过”，不算失败
7. `ledger` 写 `.game-harness/modules.json`
8. `version` 写版本摘要（`addVersion`，1–3 条人话；自动连带一份装好后的存档）

**remove / disable**：`snapshot → compat → install（按账本 undo 还回）→ validate → regression → ledger → version`；不跑模组自带检查。

**账本 `.game-harness/modules.json`**：

```json
{ "schema": 1, "updated_at": "…", "modules": [
  { "id": "frost-nova", "version": "1.0.0", "name": "新武器：霜冻新星", "kind": "content", "enabled": true,
    "params": { "damage": 14, "count": 3, "pierce": 5 },
    "provides": ["weapon:frost-nova", "upgrade:unlock-frost-nova"],
    "undo": [ { "op": "remove-values", "path": "weapons", "ids": ["frost-nova"], "values": [ … ] }, … ],
    "changed": ["weapons +1（frost-nova）", "upgrades +1（unlock-frost-nova）"],
    "snapshot_before": 14, "updated_at": "…" }
] }
```

`undo` 的两种记录：`remove-values`（追加的条目按 id 或整条相等删掉；没有 id 的波次按整条 JSON 相等删）、`restore`（`merge` 前该键不存在就整段删掉，存在就恢复原值）。`modules.json` 会被快照收录，所以回滚存档时清单也一起回滚；`remove` 之后如果把模组内容手动改过，还原会如实写“没找到”（不会乱删别的东西）。

## 4. 单测（`tests/harness.test.mjs`，第 7 步新增 5 条）

- `module contract`：6 个内置模组 `module.json` 全部合法、`modules.builtin` 与仓库一致；版本号比较；参数默认值/未知参数/越界/非整数；`apply/undo` 往返与模板原内容严格相等（武器+升级、ui、fx）；重复 id 报错；Node 校验器对 `ui`/`fx` 非法值报错；模板 C# 文件含 ui/fx 解析与反馈代码。
- `module pipeline`：同一工作区依次 add/configure/disable/enable/remove 全部 6 个模组（注入假 `runPreset`）：步序、计数（5 武器 / 5 敌人 / 13 波 / 13 升级）、ui/fx 整段撤回、账本参数、版本摘要文本；重复 add、打包失败、模组自带检查失败均自动回滚且文件逐字节/对象不变；list/info。
- `module pipeline: compatibility failures`：未装不能卸、provides 令牌冲突、底板不匹配、`--no-unity` 跳过、参数越界回滚。
- `module CLI`：真实子进程跑 `module list/info/add/configure/disable/enable/remove --no-unity`、`--json` 坏 JSON/非对象报错、装上再卸下内容与最初完全一致、版本摘要。
- `wish rules`：AGENTS 规则 + SCOPE 范围卡/许愿池 + studio 文案含三档/三态/开局 3 问，无禁用词；REA 可选提示与 `docs/advanced/`。

第 7 步当时快照：`npm test` 全部通过（以实际输出为准）；`npm run check` 通过（`package.json` 的 check 链加了 `lib/modules.mjs`）。当前测试数量以实际 `npm test` 输出为准（第 8 步继续增加了单测）。

## 5. 真实端到端（Unity 6000.7.1f1，临时副本 `%TEMP%\gh-modules-ws-1` = `examples/survivor-slice` 拷贝）

每次 add/configure/enable/disable/remove 都真实跑 EditMode 测试 + Windows 打包（约 30–60 秒一次），全程全部通过：

| 操作 | 结果（真实输出摘要） |
| --- | --- |
| `module add frost-nova` | `EditMode 13/13` + `已生成 GameHarness.exe`；内容 5 武器 · 4 敌人 · 9 波 · 11 升级；第 2 版「装上模组：新武器：霜冻新星」 |
| `module add poison-shroom` | 13/13 + 打包；5 武器 · 5 敌人 · 10 波 · 11 升级；第 3 版 |
| `module add battle-upgrades` | 13/13 + 打包；5 武器 · 5 敌人 · 10 波 · 13 升级；第 4 版 |
| `module add elite-waves` | 13/13 + 打包；5 武器 · 5 敌人 · 13 波 · 13 升级；第 5 版 |
| `module add menu-pack` | 13/13 + 打包；摘要含「含菜单文案(ui)」；第 6 版 |
| `module add hit-feedback` | 13/13 + 打包；摘要含「含菜单文案(ui) · 含反馈音效(fx)」；第 7 版 |
| `module configure frost-nova --json '{"damage":14,"count":3}'` | 13/13 + 打包；`weapons +1（frost-nova）；upgrades +1（unlock-frost-nova）`（重写不是叠加）；第 8 版「调整模组」 |
| `module disable poison-shroom` | 13/13 + 打包；5 武器 · 4 敌人 · 12 波 · 13 升级；第 9 版「关掉模组」 |
| `module enable poison-shroom` | 13/13 + 打包；回到 5 武器 · 5 敌人 · 13 波 · 13 升级；第 10 版「打开模组」 |
| `module remove menu-pack` | 13/13 + 打包；`ui` 整段去掉、`fx` 保留；第 11 版「卸下模组」 |
| `module remove hit-feedback` | 13/13 + 打包；`fx` 去掉；剩余 4 个模组；第 12 版 |
| `module add frost-nova`（已装过） | `✗ 检查能不能装：已经装过了` → `✓ 自动回退：已回到操作前（第 24 版存档）`，退出码 1，内容没变 |

装完 6 个模组后跑真实构建的 `GameHarness.exe -gh-shot`：

```
[GameHarness] survivor-shot-ok path=…\gh-mod-shot-all.png mode=Playing simTime=15.0 hp=88 kills=6 enemies=5 waves=13 upgrades=13
```

卸掉 `menu-pack` 与 `hit-feedback` 后再跑一次：

```
[GameHarness] survivor-shot-ok path=…\gh-mod-shot-after-remove.png mode=Playing simTime=15.0 hp=88 kills=6 enemies=5 waves=13 upgrades=13
退出码 0，PNG 29664 字节
```

`game-harness content-validate`（卸掉后）：

```
内容校验：通过
摘要：id=survivor-default · schemaVersion=1 · 场地 26x16 · 5 种武器 · 5 种敌人 · 13 波 · 13 个升级 · 每局 300 秒
敌人：slime=史莱姆, bat=蝙蝠, brute=重甲兽, king=史莱姆王, poison-shroom=毒蘑菇
```

`module info frost-nova` 真实输出：

```
模组：新武器：霜冻新星（frost-nova）
说明：加一把扇形冰弹武器「霜冻新星」：一次打 5 发、能穿透 5 只怪，升级三选一里会多出它的解锁选项。
类型：content（内容） · 版本 1.0.0
适用底板：survivor（当前底板：survivor，能用）
需要：Game Harness >=0.7.23 · 底板 >=1.0.0
可调参数：
  · damage（number，≥2 ≤60，默认 9） — 每发冰弹的伤害
  · count（integer，≥1 ≤9，默认 5） — 一次打几发
  · pierce（integer，≥0 ≤10，默认 5） — 每发能穿几只怪
提供：weapon:frost-nova, upgrade:unlock-frost-nova · 冲突：无
内容改动：append weapons；append upgrades
卸载方式：reverse-effects（卸下时自动去掉新武器和它的解锁升级；若内容被别的方式改过会如实提示）
自带检查：tests/frost-nova.test.mjs
当前状态：已装 · 参数 {"damage":14,"count":3,"pierce":5}
```

## 6. 未验证 / 没做（如实记录）

- **真人试玩未验证**：没有让真人上手点过装了模组的版本；“试玩仍通过”的证据是构建成功 + `-gh-shot` 进对局截到画面 + 日志里的 `enemies=5 waves=13 upgrades=13`（内容确实被新构建读到）。
- **界面与反馈的肉眼确认未做**：`menu-pack` 的开始/结算文案与 `hit-feedback` 的红屏闪烁 / 震屏 / 提示音只验证到“C# 编译通过 + EditMode 解析校验通过 + 构建成功”；`-gh-shot` 自动截图走固定种子脚本、只截对局中画面且偏暗（IMGUI 线性空间已知问题），没有截到开始/结算界面，也没有真人盯着看红屏/听声音。
- **模组市场、跨底板、第三方模组签名/来源校验**：没做（施工单明确先不做）。
- **`assets`（模组自带素材文件）**：契约允许目录里放，但首批 6 个模组都是纯数据改动，没有用到资源复制/卸载逻辑，相关代码未写未验。
- **`rule` 类模组**：`kind` 允许 `rule` 且校验接受，但 `effects` 目前只支持 `append` / `merge` 数据改动，没有执行自定义代码/规则的通道，首批也没有 `rule` 模组。
- **手动改过模组内容后再卸下**：单测覆盖“没找到会如实提示”，真实场景未演练。
- 第 0 步基线、启动器等既有未验证项不变（见 `docs/baseline.md` / `docs/launcher.md`）。