# 新旗舰选型报告（第 3 步）

日期：2026-12-23 · 状态：候选骨架 + 可玩切片 + 自动化验证已完成；**真人试玩未验证**（见文末）。

## 结论

选 **俯视角割草幸存者**（自动攻击 + 波次 + 升级三选一）当新旗舰：

- 模板：`templates/survivor-slice/`（模板 key `survivor`，已设为 `scaffoldUnityProject` 默认模板）
- 示例工作区：`examples/survivor-slice/`（可直接跑 EditMode 测试、构建、冒烟、截图）
- 旧模板 `grid`（`templates/unity-slice` + `examples/first-slice`）降级为回归夹具，不再打磨；`rollball` 探针保持原样。

## 选型标准（来自施工单）

1. 编程小白 10 分钟内能听懂、能上手的一句话循环；
2. 占位美术（IMGUI 圆 + 方块）也能看清：敌人在哪、子弹在打谁、经验球掉在哪；
3. 改一行 JSON 就能感到“游戏变了”——数值旋钮直观；
4. 中等模型容易改对：改动面小、反馈快、验证便宜；
5. 规则层脱离引擎也能测（EditMode 可测），构建产物能 `-gh-smoke` 冒烟；
6. 天然适合模块化：新武器 / 新敌人 / 新升级 / 新波次 / 开始结算菜单 / 音效受击反馈 都能做成独立模块。

## 候选对比

| 候选 | 一句话循环 | 占位美术可读性 | 旋钮直观度 | 规则可测 | 模块化空间 | 结论 |
| --- | --- | --- | --- | --- | --- | --- |
| 俯视角割草幸存者 | 走位躲怪 → 自动打 → 捡经验 → 三选一 → 撑到 5 分钟 | 高（圆点 + 血条 + 倒计时） | 极高（伤害 / 冷却 / 血量 / 波次间隔） | 高（纯 C# 模拟，带种子可复现） | 高（6 个模块全部可数据化） | **选中** |
| 2D 平台跳跃 | 跳 / 冲刺过坑到终点 | 中 | 中 | 中（物理漂移、手感难测） | 中 | 否决：移动手感与关卡调参成本高，中等模型很难改到“好玩” |
| 打砖块 / 弹幕 | 挡板反弹清块 | 高 | 中 | 高 | 中 | 否决：旋钮类型单一，内容量撑不起“有内容了 → 好玩了”两个阶段 |
| 塔防 | 建塔 → 守波 | 中 | 中 | 中 | 中 | 否决：寻路 / 网格 / 多实体类型，第一切片复杂度超预算 |
| 继续打磨格子肉鸽（GridRun） | 走格子 → 选门 → 下一层 | 中 | 高 | 高 | 中 | 否决：已打磨成熟；只围着一款示例转违反“工具层可做多类游戏”的原则；保留为回归夹具 |

## 第一切片范围（做了什么）

- 场地 26×16；玩家中心出生，WASD / 方向键移动（夹紧在场地内）；300 秒撑到最后判胜，血量归零判负；
- 4 种武器：追踪飞镖（初始）、三向散射、穿透长矛、爆裂火球；多发 / 散射角 / 穿透 / 爆炸半径 / 冷却 / 射程 / 弹速 全来自 JSON；
- 4 种敌人：史莱姆、蝙蝠、重甲兽、史莱姆王；9 条波次（起止秒、生成间隔、每批数量、血量倍率）；
- 10 条升级：伤害 +20%、冷却 -12%、最大生命 +25、回血 40、移速 +8%、拾取范围 +40%、3 把新武器、飞镖多发 1；
- 升级三选一：候选池自动过滤（已拥有的武器不再出“新武器”；没拥有的武器不出“多一发”；满血不出回血）；选择期间时间暂停；
- 表现层（IMGUI 占位美术）：标题、战斗中（血条 / 经验条 / 倒计时 / 击杀 / 武器列表）、升级三选一、胜利/失败结算 + 再来一局；
- `-gh-smoke` 运行时冒烟：跳过界面跑 3 秒模拟，打印 `[GameHarness] survivor-smoke-ok ...` 后退出。

代码位置（模板内，`scaffold` 会整份拷进新工程）：

| 层 | 文件 | 说明 |
| --- | --- | --- |
| 规则（零引擎依赖，`noEngineReferences: true`） | `Assets/Game/Runtime/SurvivorContent.cs`、`SurvivorRun.cs` | 严格 JSON 解析 + 范围校验；一局模拟（带种子） |
| 表现 | `Assets/Game/Presentation/SurvivorGameApp.cs`、`SurvivorBootstrap.cs` | IMGUI 绘制 + 输入；任意场景自动挂载 |
| 内容 | `Assets/Game/Resources/survivor-content.json` + `survivor-content.schema.json` | 数据驱动全部玩法数值 |
| 测试 | `Assets/Game/Tests/EditMode/SurvivorContentTests.cs`、`SurvivorRunTests.cs`、`SurvivorBotSimTests.cs` | 4 个内容测试 + 9 个规则测试 + 1 个无头机器人整局试跑（`[Category("SurvivorBotSim")]`，见 `docs/sim.md`） |
| 构建 | `Assets/Game/Editor/BuildGame.cs`、`Assets/GameHarness/Editor/HarnessBridge.cs` | 与其他模板逐字节一致（同步守护测试） |

## 内容旋钮表（`survivor-content.json` → 玩家感受）

| 玩家说法 | 字段 | 范围 | 默认值 |
| --- | --- | --- | --- |
| “怪太肉了 / 太脆了” | `enemies[].hp`、`waves[].hpScale` | 1..9999 / 0.1..20 | 史莱姆 16、重甲兽 64、史莱姆王 380 |
| “怪太多 / 太少了” | `waves[].spawnInterval`、`waves[].count`、`waves[].startSecond/endSecond` | 0.05..120 秒 / 1..20 / 0..duration | 开局每 1.5 秒 1 只，后期 0.95 秒 1 只 |
| “怪跑太快了” | `enemies[].speed` | 0.1..12 | 史莱姆 1.7、蝙蝠 3.0、重甲兽 1.15 |
| “武器太弱 / 太慢” | `weapons[].damage`、`weapons[].cooldown` | 1..999 / 0.05..10 秒 | 飞镖 12 / 0.85 秒 |
| “子弹太短 / 太慢 / 打一个” | `weapons[].range`、`projectileSpeed`、`pierce`、`count`、`spreadDegrees`、`aoeRadius` | 见 schema | 飞镖 8.5 / 15 / 0 / 1 / 0 / 0 |
| “血太少 / 跑得慢” | `player.maxHp`、`moveSpeed`、`pickupRadius`、`radius` | 10..9999 / 0.5..20 / 0.5..12 / 0.1..2 | 100 / 5.4 / 1.7 / 0.42 |
| “每局太长 / 太短” | `run.durationSeconds` | 30..1800 | 300 |
| “同屏怪太多卡了” | `run.maxEnemies` | 10..400 | 140 |
| “升级不够爽” | `upgrades[].kind` + `value` | 按 kind 校验（见 schema） | 10 条 |
| “我想加新武器 / 新敌人” | 在 `weapons[]` / `enemies[]` 加一条，再被 `upgrades[]` / `waves[]` 引用 | 8 武器 / 12 敌人 / 32 波次 / 32 升级 | 4 / 4 / 9 / 10 |

> C# 解析器（`SurvivorContent.Parse`）与 `survivor-content.schema.json` 已按同一套范围写死；Node 侧校验器与中文旋钮命令在后续步骤补齐（第 6 步），届时 AI 与 studio 共用同一套规则。

## 验证记录（真实命令 + 真实输出）

1. **EditMode 测试 13/13（第 3 步当时）** — `node bin/game-harness.mjs preset unity_editmode_tests --workspace examples\survivor-slice` → `job-my0ava6g-9fec · passed · 13/13 通过`（`SurvivorContentTests` 4 个 + `SurvivorRunTests` 9 个）。第 8 步加入机器人整局测试后，真实完整 EditMode 回归 `job-my0fqjgi-39bf` **14/14 通过**（含 `SurvivorBotSimTests` 1 条）。
2. **Windows 构建** — `node bin/game-harness.mjs preset unity_build_windows --workspace examples\survivor-slice` → `job-my0avm9y-887d · passed`（38 秒），产物 `UnityProject/Builds/Windows/GameHarness.exe`。
3. **运行时冒烟** — `GameHarness.exe -gh-smoke -logFile %TEMP%\gh-survivor-smoke.log`：
   ```
   exit=0
   [GameHarness] survivor-content-loaded id=survivor-default schemaVersion=1 source=resources
   [GameHarness] survivor-smoke-ok content=survivor-default contentSource=resources weapons=4 enemies=4 waves=9 upgrades=10 duration=300 simTime=3.00 spawned=2 alive=2 projectiles=1 hp=100 kills=0
   ```
4. **看图（已看）** — 窗口化启动构建产物并用键盘模拟（Space / WASD），截了三张 1280×720 客户端截图：
   - `docs/screenshots/survivor-01-title.png`：标题页（规则 4 行 + “按 空格 或 点击鼠标 开始”）；
   - `docs/screenshots/survivor-02-gameplay.png`：战斗中（生命 100/100、等级 1、倒计时、击杀、史莱姆带血条、飞行子弹、经验球）；
   - `docs/screenshots/survivor-03-upgrade.png`：升级三选一弹层（时间暂停在 00:13，三张卡片：手速更快 / 跑得更快 / 新武器：穿透长矛，等级 2、经验 2/18、击杀 7）。
5. **试玩验证边界** — 施工单要求的“至少 3 个真人各玩 10 分钟打分（fun 1–5 + 四问）”：**未验证**。本机没有真人玩家，不能伪造试玩数据；`examples/survivor-slice/.game-harness/playtests.json` 目前为空。真人试玩后可用 `game-harness playtest add --fun <1-5> --minutes 10 ...` 补记，再决定是否进入 G3。

## 已知不足 / 下一轮

- 数值只按纸面推过，不代表“好玩”，需真人试玩后再调；
- 敌人之间没有分离力，会重叠（占位美术可接受）；
- 没有音效、受击反馈、开始/结算菜单、远程怪（留给第 7 步模块）；
- 长跑 5 分钟的稳定性：早期只做了 3 秒冒烟 + 单人 14 秒人工试跑；第 8 步起 `SurvivorBotSimTests` 会在规则层自动跑完一整局 300 秒（见 `docs/sim.md`），但这只是固定策略的规则层回归，不等同于真人在运行时/渲染层的 5 分钟体验。

## 与其它步骤的衔接

- 第 4 步 studio：默认展示工作区用 `examples/survivor-slice`，启动按钮跑 `Builds/Windows/GameHarness.exe`；
- 第 5 步 launcher：`runtime/manifest.json` 推荐模板 = `survivor`（6000.7.1f1），选底板默认新旗舰；
- 第 6 步意图动词：`tune_wave` / `add_enemy` / `add_upgrade` 等直接改 `survivor-content.json` 并跑同一套校验；
- 第 7 步模块：新武器 / 新敌人 / 新升级 / 新波次 / 开始结算菜单 / 音效受击反馈，全部挂 `survivor` 底板；
- `examples/first-slice`（GridRun）只做回归夹具与黄金路径基准，不再加功能。