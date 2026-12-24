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
- Studio / round brief：`buildStudioState` 对塔防读取 `tower-content.json`；`template: "tower"`。阶段规则：能玩了仍要求编译/测试/打包通过；“有内容了”对塔防 = 能玩了 且（当前 `tower-content.json` 的 SHA256 ≠ 模板默认文件 或 已启用模组 ≥1 或 G4 passed）。`round brief` 的机器人试跑一行写「这个底板还没有机器人试跑」，不报错。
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

## 局限

- 塔防暂时没有机器人试跑（`survivor-sim` 只支持割草幸存者）与专用意图动词/内容模组；改数值直接改 `tower-content.json` 并跑 `content-validate` + 测试。
- 画面是 IMGUI 占位色块，没有美术资源、音效、存档或关卡选择；建塔操作目前是“点格子 + 数字键 1/2/3”，没有鼠标点按钮建造。
- `-gh-shot` 截出来的战斗/建塔图偏暗（与现有 survivor `-gh-shot` 表现一致），标题图用真实窗口桌面截屏补足；没有真人长时间试玩验证。
- 只验证了一张固定路径地图与 5 波内容；路径不支持斜线、分叉或多张地图。