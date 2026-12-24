# 模块化（第 7 步）：底板 + 模组 = 你的游戏版本

> 面向小白的三组词（界面与对话里只用这些说法）：
>
> - **底板 = 游戏版本**（也就是 Unity 模板；新旗舰是 `survivor` 割草幸存者）
> - **模块 = 模组**（一个玩家能感觉到的功能块：新武器、新敌人、菜单文案、受击反馈…）
> - **整合包 = 底板 + 已装模组清单**（仓库 `modules/` 是可选模组，项目里 `.game-harness/modules.json` 记这个项目装了哪些）
> - **快照 = 存档**（装/卸/调模组前后都会自动存一份，随时能回）
>
> 先不做模组市场、不跨底板：内置模组都只作用在新旗舰 `survivor` 底板上——6 个是**数据**模组（改 `survivor-content.json`），另加 1 个**代码**型示例 `survivor-kill-heal`（用 `patch_text` 改 `SurvivorRun.cs` 的击杀结算），用来验证代码型模组契约。代码型效果只能在 `applies_to.template` 匹配当前底板时执行。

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
| `kind` | `rule`（规则） / `content`（内容） / `look`（外观/反馈） / `code`（代码，允许 `write_file` / `patch_text`） |
| `applies_to` | `{ "template": "survivor" }` 或数组；不匹配底板直接拒装（代码型模组不匹配时不写任何项目文件） |
| `version` | `x.y.z` |
| `requires` | `{ harness: ">=0.7.23", template: ">=1.0.0" }`，对照 `runtime/manifest.json` 检查 |
| `paramsSchema` | JSON Schema 子集：`type`（number/integer/string/boolean）、`minimum`/`maximum`、`maxLength`、`enum`、`default`、`required`、`additionalProperties: false` |
| `conflicts` | 不能同装的模组 id 列表（双向：对方声明了你也算）；代码型模组修改/写入同一文件也自动判冲突 |
| `provides` | 能力令牌，例如 `weapon:frost-nova`；两个已装模组提供同一令牌即冲突 |
| `uninstall` | `{ "strategy": "reverse-effects", "note": "…" }`：账本里记了追加/覆盖前的原值或代码补丁，卸下时按记录还原 |
| `effects` | 数据改动：`append`（往 `weapons`/`enemies`/`waves`/`upgrades` 追加一条或一组）、`merge`（把 `ui`/`fx` 可选段合并进去）；代码改动（仅 `kind: "code"` 且模板匹配）：`write_file`（`{ op, from, to }`）、`patch_text`（`{ op, file, find, replace }`） |
| `tests` | 模组自带检查（`node --test` 跑，环境变量 `GH_MODULE_WORKSPACE` / `GH_MODULE_CONTENT` / `GH_MODULE_PARAMS`） |
| `versionSummary` | 1–3 条玩家能感觉到的人话变更，装/打开时写进版本摘要 |

**占位符**：`{ "$param": "damage" }` 取参数原值；字符串里 `{{count}}` 取参数，`{{damage_pct}}` 这种以 `_pct` 结尾的参数自动显示成百分比（`0.35` → `35%`）。代码型效果的 `from` / `to` / `file` / `find` / `replace` 也支持 `{{n}}` 占位符（`write_file` 会替换源文件内容里的占位符，`patch_text` 会先把 `replace` 渲染好再写入）。

### 代码型效果约束（`kind: "code"`）

- `write_file`：`{ "op": "write_file", "from": "files/xxx.cs", "to": "UnityProject/Assets/Game/Runtime/Xxx.cs" }`
  - `to` 只能是工作区 `UnityProject/Assets/Game/` 下的相对路径，扩展名限 `.cs` / `.json` / `.txt`；绝对路径、`..`、其他目录或别的扩展名在契约校验阶段就拒绝。
  - 目标文件已存在则安装失败（不覆盖），整个安装按快照自动回滚。
  - 卸载：逆效果直接删掉 `write_file` 写的文件（已不存在则跳过）。
- `patch_text`：`{ "op": "patch_text", "file": "UnityProject/Assets/Game/Runtime/SurvivorRun.cs", "find": "精确串", "replace": "新串" }`
  - `file` 同样只能指向 `UnityProject/Assets/Game/` 下的 `.cs` / `.json` / `.txt`。
  - `find` 必须在当前文件里**恰好出现 1 次**（0 次或多次都失败且不改文件）；`replace` 不能为空且必须与 `find` 不同，保证内容真的发生变化。
  - 卸载：按账本记录做 `replace → find` 反向替换；如果 `replace` 在文件里找不到或出现多次（例如外部改过文件），卸载失败并给出人话，同时回滚本次已做的撤销改动，不静默破坏文件。
- 冲突：`write_file.to` 或 `patch_text.file` 若与其他已装（启用中）模组修改/写入的文件重叠，在 `compat` 阶段直接报冲突。
- 以上效果仅当 `kind === "code"` 且 `applies_to.template` 匹配当前底板时允许；例如在 `tower` 底板装 `survivor-kill-heal` 会报「只适用于割草幸存者底板」，不写任何 Unity 游戏文件/内容/模组账本。

**可选内容段 `ui` / `fx`**（模板 `SurvivorContent.cs` / `SurvivorGameApp.cs` 已支持，不写就全用默认、全部关闭）：

- `ui`：`title`（≤24）、`startHint`（≤60）、`tips`（≤6 条、每条 ≤60）、`winTitle` / `loseTitle`（≤24）、`winHint` / `loseHint`（≤60）、`restartLabel`（≤12）——开始/胜利/失败界面的文案；
- `fx`：`hitFlash`（0–1 受击红屏强度）、`shake`（0–1 震屏强度）、`sound`（true/false 击杀提示音）、`volume`（0–1）——零资源程序合成短音，不引入任何素材文件。

Node 校验器 `lib/survivor-content.mjs` 与 C# `SurvivorContent.Parse` 两条路径都做同样约束（多一个未知字段、漏填必填、超范围、`tips` 非字符串都会被拒）；`survivor-content.schema.json` 的 `required` 仍是原来 10 个根字段，`ui`/`fx` 只是可选属性。

## 2. 内置模组（仓库 `modules/`）

| id | 名称 | kind | 做什么 | 可调参数（默认） |
| --- | --- | --- | --- | --- |
| `frost-nova` | 新武器：霜冻新星 | content | 追加武器 `frost-nova`（5 发扇形、穿透 5、1.6 秒冷却）+ 解锁升级 `unlock-frost-nova` | `damage`=9（2–60）、`count`=5（整数 1–9）、`pierce`=5（整数 0–10） |
| `poison-shroom` | 新敌人：毒蘑菇 | content | 追加敌人 `poison-shroom` + 一波 1:30–3:30 的刷怪 | `hp`=24（4–200）、`speed`=1.9（0.5–6） |
| `battle-upgrades` | 新升级：越战越勇 + 疾风步 | content | 追加升级 `rage`（所有武器伤害 +35%）与 `wind-step`（移速 +12%） | `damage_pct`=0.35（0.05–2）、`speed_pct`=0.12（0.02–1） |
| `elite-waves` | 新关卡：精英三连波 | content | 追加 3 波：2:30 重甲兽 → 3:05 蝙蝠群×2 → 3:45 强化重甲兽（都在 5 分钟总时长内） | `hp_scale`=1.25（0.5–3） |
| `menu-pack` | 开始/结算菜单文案包 | look | `merge ui`：开始标题/提示/三条提示语/胜利/失败/再来一局按钮 | `game_title`=「割草幸存者：暮色试炼」 |
| `hit-feedback` | 受击反馈与音效包 | look | `merge fx`：受击红屏 + 震屏 + 击杀提示音 | `hit_flash`=0.45、`shake`=0.35、`sound`=true、`volume`=0.5 |
| `survivor-kill-heal` | 击杀回血（代码型示例） | code | `patch_text` 在 `SurvivorRun.cs` 击杀结算处插入回血：每击杀 N 只回 1 点血 | `n`=25（整数 10–100） |

每个模组目录下有 `module.json` 和 `tests/<id>.test.mjs`（数据型模组检查内容仍合法、按参数写入、引用关系正确；`survivor-kill-heal` 检查锚点在模板副本上恰好命中 1 次、参数渲染生效、安装后源码含渲染后的代码且无残留占位符）。`runtime/manifest.json` 的 `modules.builtin` 与仓库 `modules/` 保持一致。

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
3. `install` 按 `effects` 应用改动：数据效果写进 `survivor-content.json`（追加/合并；重复 id 报冲突）；代码型效果按预检→写盘应用 `write_file` / `patch_text`；configure 会先按账本 undo 还原（数据 + 代码逆效果）再按新参数重写，不会叠加；纯代码模组不会重写 `survivor-content.json`
4. `validate` 用 `lib/survivor-content.mjs` 正反校验（字段/范围/引用/重复键）；纯代码模组的当前内容也必须保持合法
5. `module_tests` 用 `node --test` 跑模组自带 `tests/*.test.mjs`（针对当前项目内容与源码；环境变量同前）
6. `regression` 全量回归：`unity_editmode_tests`（要求全部通过且总数 > 0）+ `unity_build_windows`（要求通过且生成 `GameHarness.exe`）；`--no-unity` 时标为“跳过”，不算失败
7. `ledger` 写 `.game-harness/modules.json`（代码型模组额外记录 `code_files`，`undo` 里混存内容记录和代码 `delete-file` / `reverse-patch` 记录）
8. `version` 写版本摘要（`addVersion`，1–3 条人话；自动连带一份装好后的存档）

**remove / disable**：`snapshot → compat → install（按账本 undo 还回：数据 `undoModuleEffects` + 代码 `undoCodeEffects`）→ validate → regression → ledger → version`；不跑模组自带检查。代码型逆效果找不到反向串时 `install` 失败并给人话，随后走快照自动回滚，不会把文件改坏。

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

`undo` 的记录：
- 数据型：`remove-values`（追加的条目按 id 或整条相等删掉；没有 id 的波次按整条 JSON 相等删）、`restore`（`merge` 前该键不存在就整段删掉，存在就恢复原值）；
- 代码型：`delete-file`（`{ op, file, module_id }`，卸载删掉 `write_file` 写的文件）、`reverse-patch`（`{ op, file, find, replace, module_id }`，卸载做 `replace → find` 反向替换）；代码型账本条目还带 `code_files: ["UnityProject/Assets/Game/..."]` 供跨模组文件冲突检测。

`modules.json` 会被快照收录，所以回滚存档时清单也一起回滚；`remove` 之后如果把模组内容手动改过，数据还原会如实写“没找到”，代码逆效果找不到反向串则卸载失败并回滚，不会乱删别的东西。

## 4. 单测（`tests/harness.test.mjs`）

- `module contract`：全部内置模组 `module.json` 合法、`modules.builtin` 与仓库一致；版本号比较；参数默认值/未知参数/越界/非整数；`apply/undo` 往返与模板原内容严格相等（武器+升级、ui、fx）；重复 id 报错；Node 校验器对 `ui`/`fx` 非法值报错；模板 C# 文件含 ui/fx 解析与反馈代码。
- `module pipeline`：同一工作区依次 add/configure/disable/enable/remove 数据型模组（注入假 `runPreset`）：步序、计数、ui/fx 整段撤回、账本参数、版本摘要文本；重复 add、打包失败、模组自带检查失败均自动回滚且文件逐字节/对象不变；list/info。
- `module pipeline: compatibility failures`：未装不能卸、provides 令牌冲突、底板不匹配、`--no-unity` 跳过、参数越界回滚。
- `module CLI`：真实子进程跑 `module list/info/add/configure/disable/enable/remove --no-unity`、`--json` 坏 JSON/非对象报错、装上再卸下内容与最初完全一致、版本摘要。
- 代码型模组单测（纯 Node，不依赖 Unity）：
  - `module code contract: manifest validates kind code ops, write_file creates or rejects target safely`：`kind`、路径（只准 `UnityProject/Assets/Game/`）、扩展名（`.cs/.json/.txt`）、`find/replace` 校验；`write_file` 写入并渲染参数、目标已存在失败不改原文件、卸载删文件；
  - `module code contract: patch_text requires exactly one anchor, renders params, and undo restores bytes or fails humanely`：锚点 0 次/2 次失败且文件不变；成功渲染参数；卸载后逐字节还原（含原换行）；外部改动导致反向串找不到时卸载失败并保留现场；
  - `module code pipeline: add/configure/disable/enable/remove leave content untouched and restore source byte-for-byte`：注入假回归/跳 Unity，走完整 `runModule` 流水线验证版本、账本 `code_files`/`undo`、configure 不叠加、停用/卸载后源码 hash 与安装前一致且内容文件完全没被重写；
  - `module code pipeline: anchor failure rolls back workspace and never writes a version or ledger entry`：双锚点导致安装失败，快照回滚、无版本无账本；
  - `module code conflicts and template gate: overlap rejected; tower install writes no game files`：账本已有其他代码型模组占用同文件时冲突拒绝；`tower` 底板安装 `survivor-kill-heal` 报「只适用于割草幸存者底板」，`UnityProject/Assets/Game` 全树 hash 不变且不写模组账本。
- `wish rules`：AGENTS 规则 + SCOPE 范围卡/许愿池 + studio 文案含三档/三态/开局 3 问，无禁用词；REA 可选提示与 `docs/advanced/`。

完整测试数量与结果以实际 `npm test` 输出为准，文档不写死数字；`npm run check` 覆盖 `lib/modules.mjs`。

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

装完 6 个数据型模组后跑真实构建的 `GameHarness.exe -gh-shot`：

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

### 代码型示例模组真实流水线运行（`examples/survivor-slice`，2026-12-24）

在已到第 4 版的真实示例工作区上，不带 `--no-unity` 完整跑：

```powershell
node bin/game-harness.mjs module add survivor-kill-heal --workspace examples\survivor-slice
node bin/game-harness.mjs module remove survivor-kill-heal --workspace examples\survivor-slice
```

| 项 | 真实结果 / 证据 |
| --- | --- |
| 安装 `survivor-kill-heal`（默认 `n=25`） | 成功：`1 个检查文件全部通过（3 个通过）`；`EditMode 测试（job-my11xehm-aac6 passed · 14/14 通过，失败 0） + 打包（job-my11xnrp-8c32 passed · 已生成 GameHarness.exe）`；内容摘要 `4 种武器 · 4 种敌人 · 9 波 · 10 个升级 · 含菜单文案`；账本共 2 个模组（`menu-pack` + `survivor-kill-heal`）；第 5 版「装上模组：击杀回血」（连带第 11 版存档，操作前快照第 10 版） |
| 安装后源码 | `examples/survivor-slice/UnityProject/Assets/Game/Runtime/SurvivorRun.cs` 在 `Kills++;` 后插入 `if (Kills % 25 == 0) { Hp = Math.Min(MaxHp, Hp + 1); }`；SHA256 `bb7dd50168a9124d48c3b089454f65efb56b2bce753b9619222711df9be5f825` |
| 安装前源码 SHA256 | `3fb29a11765adc83c6cb2cf5c7a75e01627f789ed5085f0de36343076e9a0e21` |
| 卸载 `survivor-kill-heal` | 成功：`EditMode 测试（job-my11ylnt-e895 passed · 14/14 通过，失败 0） + 打包（job-my11yv3z-a144 passed · 已生成 GameHarness.exe）`；账本剩 1 个模组（`menu-pack`）；第 6 版「卸下模组：击杀回血」（连带第 13 版存档，操作前快照第 12 版） |
| 卸载后源码 hash 对账 | SHA256 回到 `3fb29a11765adc83c6cb2cf5c7a75e01627f789ed5085f0de36343076e9a0e21`，与安装前备份逐字节一致（`BYTE_IDENTICAL_TO_BEFORE=True`）；`survivor-content.json` 全程未被代码型模组重写 |

`game_survivor_sim` 前后数字（3 个 bot × 10 个种子 × 300 秒，均由 `node bin/game-harness.mjs survivor-sim --workspace examples\survivor-slice` 真实跑出；内容哈希始终为 `689aefb15ca92c76a00ebf5854c3015e428fadf155160d81684dfb886be745cb`）：

| 状态 | results_hash | idle（胜/中位/最小–最大） | normal | skilled | 门槛 |
| --- | --- | --- | --- | --- | --- |
| 安装前（第 4 版） | `73cd74b04421815017204ef3bd3b311f01692f496645aed2548ef06b8dc8e801` | 0/10 · 21.367s · 16.183–154.306s | 7/10 · 300s · 21.2–300s | 10/10 · 300s · 300–300s | 全部通过 |
| 安装后（n=25，第 5 版） | `d8418996c27683b0e78ef9962ffe547d28bad66362c9eeed272a4c812ffcaafc` | 0/10 · 21.367s · 16.183–154.823s | 7/10 · 300s · 21.2–300s | 10/10 · 300s · 300–300s | 全部通过 |
| 卸载后（第 6 版） | `73cd74b04421815017204ef3bd3b311f01692f496645aed2548ef06b8dc8e801` | 0/10 · 21.367s · 16.183–154.306s | 7/10 · 300s · 21.2–300s | 10/10 · 300s · 300–300s | 全部通过 |

说明：安装后 `results_hash` 从 `73cd74b0…` 变成 `d8418996…`，卸载后回到 `73cd74b0…`，说明补丁确实进入了规则层；`idle` 的最大死亡秒从 154.306 变为 154.823（其余聚合值碰巧不变）。最后一次 `survivor-sim` 在卸载后执行，因此仓库里的 `examples/survivor-slice/.game-harness/sim/latest.json` 对应恢复后的基线结果。

## 6. 未验证 / 没做（如实记录）

- **真人试玩未验证**：没有让真人上手点过装了模组的版本；“试玩仍通过”的证据是构建成功 + `-gh-shot` 进对局截到画面 + 日志里的 `enemies=5 waves=13 upgrades=13`（内容确实被新构建读到）。
- **界面与反馈的肉眼确认未做**：`menu-pack` 的开始/结算文案与 `hit-feedback` 的红屏闪烁 / 震屏 / 提示音只验证到“C# 编译通过 + EditMode 解析校验通过 + 构建成功”；`-gh-shot` 自动截图走固定种子脚本、只截对局中画面且偏暗（IMGUI 线性空间已知问题），没有截到开始/结算界面，也没有真人盯着看红屏/听声音。
- **代码型模组对模板源码变化敏感**：`patch_text` 依赖精确锚点；模板升级/重构 `SurvivorRun.cs`（或任何被补丁的 `UnityProject/Assets/Game/...` 文件）后，`find` 可能不再命中 1 次，需要重新校验锚点、更新模组版本并重跑模组测试与 EditMode。`survivor-kill-heal` 当前只针对本版 `SurvivorRun.cs`（`Kills++;` 单行锚点）验证过。
- **代码型模组只验证了 `survivor-kill-heal`**：`write_file` 只做了纯 Node 单测（成功、目标已存在失败、路径/扩展名校验、卸载删文件），没有做一个真实带 `write_file` 的示例模组走 Unity 全流水线；`patch_text` 的真实 Unity 全流水线只覆盖了 survivor 底板；`tower` 底板只做了拒装与不写游戏文件单测，没有 tower 的代码型示例。
- **规则层源码哈希已纳入 `sim` 的 `fresh`：已决定并实现（第 10 轮 0.1）**。割草 `latest.json`（schema 2）与塔防 `latest.json`（schema 1）现在都写 `source_hash`（`UnityProject/Assets/Game/Runtime/` 下所有 `.cs` 的排序哈希，算法见 `docs/sim.md`）；`simIsFresh(sim, workspace)` 要求 `content_hash` 与 `source_hash` 都匹配当前工作区才为真。代码型模组改的是 `.cs` 而不是 `survivor-content.json`，所以安装/卸载后不重跑 sim 就会 `fresh=false`，重跑后才回到 `true`；旧版缺 `source_hash` 的 `latest.json` 仍可读但 `fresh` 必为假。第 10 轮已在 `examples/survivor-slice` 重跑 `survivor-sim` 验证（`job-my1f0ch9-b240`，`source_hash` 前 12 `2a0fb03fd99e`，与 Node `simSourceHash` 一致，`fresh=true`）。
- **代码型模组与 `rule` 类关系**：`kind: "rule"` 仍只有契约字段、没有通用脚本/沙箱执行通道；本轮只交付 `kind: "code"` 的声明式文件效果（`write_file` / `patch_text`）。
- **模组市场、跨底板代码型模组、第三方模组签名/来源校验**：没做。
- **`assets`（模组自带素材文件）**：契约允许目录里放，但内置模组没有用到资源复制/卸载逻辑，相关代码未写未验。
- **`write_file` 删文件后不清理空目录**：卸载会删掉写入的文件，但不递归删除新建的空目录（不影响源码逐字节与游戏内容）。
- 第 0 步基线、启动器等既有未验证项不变（见 `docs/baseline.md` / `docs/launcher.md`）。