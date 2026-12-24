# Game Harness

> **第一次听说这个项目？** 它是一个「让 AI 帮你做小游戏」的本地工具包：你负责说想改什么、点按钮试玩，AI 负责改 Unity 工程、跑测试、打包并把结果摆到你面前。适合不会写代码、或想快速做出可玩小原型的人。你现在能做的四步：① 双击 `launcher/GameHarnessLauncher.cmd` 按提示准备环境 → ② 浏览器打开本地工作台（Studio）→ ③ 点「▶ 试玩」玩这一版，不满意点「↩ 回到上一版」→ ④ 在底部输入框说一句「怪太多 / 加个新东西」，点「按我说的改一轮」让 AI 改一轮。下面是给开发者和 AI 看的架构说明。

让 AI 在 Unity 里做**可验证的游戏开发**：Unity 工具层（工程检查与静态诊断、结构化编辑器操作、编译/测试诊断）、项目账本、任务板、阶段门、Unity 工程模板、后台编译/测试/构建、可核对证据、试玩记录，以及 **REA 参考游戏拆解**（Unity 源码工程/Mono 构建、JS 应用、APK 只读静态清点）与 **3D 美术管线**（程序化低模、导入检查、素材台账、可选外部 Sculta）。目标不是“一键生成大型游戏”，也不是只打磨某一款示例游戏，而是提供一套可被不同模型调用、能做出各类游戏原型的工具与验证闭环。

同一套核心有三种入口：

1. **软件版（独立 CLI + MCP 服务器）**：`bin/game-harness.mjs`，不依赖 DSH，任何能跑命令或支持 MCP 的 AI 都能用；
2. **DeepSeek Harness 插件**：`index.mjs` + `cordis.patch.yml`，把同一批工具和 `game-harness` 技能注册进 DSH；
3. **项目模板**：`templates/survivor-slice/`（**默认新旗舰**：俯视角割草幸存者——自动攻击 + 波次 + 升级三选一）、`templates/tower-slice/`（**第二底板**：俯视 2D 网格塔防——固定路径 + 3 种塔 + 5 波）、`templates/unity-slice/`（2D 格子肉鸽，旧夹具）与 `templates/rollball-3d/`（3D 物理探针），都是真实可编译、可测试、可构建的 Unity 工程骨架。

项目源码位于 `C:\Users\admin\Documents\game-harness`。

> **不会写代码？** 从 [QUICKSTART.md](QUICKSTART.md) 开始：双击 `launcher/GameHarnessLauncher.cmd`，按屏幕提示走完 6 步，就能在浏览器里看到自己的游戏并试玩。

## 当前状态：V0.7.23 之后 · 新旗舰「割草幸存者」+ 模组化 / 快照回退 / 试玩 / 版本摘要 / 一键启动器 / 机器人试跑（2026-12-24）

环境：Windows 10 IoT 企业版 LTSC 21H2 · Unity Hub 4.0.3 · **Unity 6000.7.1f1** · Node 22.23.2 · i5-10400 / 16GB / GT 730 2GB。

| 项目 | 状态 |
| --- | --- |
| 单元测试与检查 | 以实际 `npm test` 输出为准；`npm run check` 通过（含 `lib/ledger.mjs`、`lib/snapshots.mjs`、`lib/playtests.mjs`、`lib/studio.mjs`、`lib/studio-page.mjs`、`lib/round-run.mjs`、`lib/previews.mjs`、`lib/sim.mjs`、`lib/inbox.mjs`、`lib/round.mjs`、`lib/export.mjs`、`lib/doctor.mjs`、`launcher/launcher-core.mjs`、`lib/survivor-content.mjs`、`lib/intents.mjs`、`lib/modules.mjs`） |
| 软件版 CLI | 已完成：`doctor [--fix] / init / mode / status / scaffold / inspect / editor / diagnose / art-inspect / sculta / content-validate / context-export / reference-study / rea-analyze / tool / preset / wait / cancel / jobs / snapshot [restore --rebuild] / playtest / version / round brief|done / studio [--timeout-ms] / intent / module / knobs / survivor-sim / mcp / tools` |
| MCP stdio 服务器 | 已完成：`initialize / tools/list / tools/call` + `resources/list|read`（工作流 skill）+ `prompts/list|get`（`game-harness-workflow`） |
| DSH 插件 | 已完成；注册 **40** 个 `game_*` 工具（与软件版共用 `lib/tools.mjs`） |
| 第 0 步 基线（「底座够硬」停止线） | 已完成（`docs/baseline.md`、`docs/baseline-runs.json`）：GridRun 夹具 3 条黄金路径（A 改数值 / B 加敌人 / C 加一关），`scripts/golden-path.mjs` 自动判分（内容校验 → EditMode 测试 → Windows 构建 → exe `-gh-smoke` 核对运行态），`scripts/baseline-trial.mjs` 用 `deepseek-flash[1m]`（claude CLI）每条路径各跑 5 次：**14/15 通过（93.3%）**，总耗时中位 **171.9 秒**（约 2.9 分钟），达到停止线（≥ 80% 且中位 ≤ 10 分钟）→ V0.7.23 后冻结桥动作，转产品线；唯一失败是 C-2 模型多改 `GridGameApp.cs` 把 smoke 输出行改坏、判分读不到 `smoke-ok` 行超时；只测了一个模型、只测 GridRun 夹具（新旗舰未按此格式跑基线） |
| 新旗舰第 8 步（V0.7.23 之后，2026-12-24） | **回退后 stale/自动重建/试玩拦截 + 无头机器人试跑 + 启动器 bootstrap 抽取 + Studio 固定阶段与截图归属 + 文档清理**：A `lib/snapshots.mjs` `restores` 记 `{seq, at, at_ms, before_seq}` 与 `lastRestoreAt`，快照排除 `sim`；Studio 按回退时间算 `stale.build/tests/shots`、四项可信度同步收紧；`POST /api/snapshots/restore` 自动启动重新打包（无工程/无 Unity 给 `rebuild_reason`，无则启动 `unity_build_windows` 写 `.game-harness/studio/rebuild.json`）；`serviceRebuild` 轮询任务、通过后自动截图并写归属索引、失败写人话；`stale.build` 时 `/api/launch` 返回 409；`computeRestoreTarget` 去掉随便第二份快照兜底；回退文案固定。B 新增 `templates/survivor-slice/.../SurvivorBotSimTests.cs`（与示例同步，`[Category("SurvivorBotSim")]`，种子 20261224、步长 1/60、固定升级评分与移动策略，写 `.game-harness/sim/latest.json` 且无时间戳）、`lib/sim.mjs`、CLI `survivor-sim`、工具 `game_survivor_sim`（工具总数 38）、Studio 机器人卡片、`docs/sim.md`；真实 Unity 跑两局均胜利（300 秒、击杀 536、等级 23、血量 200/200、无伤、刷出 543 只、22 次升级），`latest.json` SHA256 两次一致 `4097F3B69DD24D50DF0CD7EA481DC242D35CACE41AB698E810FC7D636B7F72D2`；另真跑完整 EditMode 回归含机器人分类。C 抽离 `nodeBootstrapPlan / downloadNodeInstaller / runNodeInstaller / bootstrapNode`（可注入 fetch/spawnSync），3 条 mock 单测覆盖下载失败/指纹不符不装/校验通过才 `msiexec /i <msi> /qb /norestart`；`.cmd --simulate-no-node` 实测真实下载 nodejs.org v22.23.2 MSI（31727616 字节）+sha256 校验 + 演练模式打印；真实运行 msiexec `/qb` 停在安装窗口（`/qb` 带基本界面），未在干净 Windows 验证；`docs/launcher.md` 验证记录表与 `QUICKSTART.md` 小白首屏改写。D Studio 固定阶段规则（0 刚起步；1 要编译/测试/打包且晚于回退；2 内容 ≥30 或模组 ≥1 或 G4；3 当前版 fun≥3 试玩 ≥3 或 G3；4 G5；不能跳过第 1 阶段）、截图 `previews/index.json` 归属绑定（意图/模组/自动重建成功截图都写索引；`latest`/`previous` 按版本而不按 mtime；回退前旧图 `/api/shot` 404）、单测 D1–D5 覆盖；`examples/survivor-slice` 实测 `/api/state`：阶段 1「能玩了」、stale 全 false、`from_index:false`、`restore:null`。E 新增 `docs/sim.md`、`OPEN_SOURCE_REFERENCES.md` 移到 `docs/advanced/` 并更新引用、README 首段/状态/计数/目录、`docs/studio.md` 重写、`lib/tools.mjs` SKILL 加试跑与快照纪律；`npm test` 全部通过、`npm run check` 通过。未验证：真实 Unity 自动重建整条链路与页面新卡片肉眼复核、干净 Windows 无 Node/Unity 安装、MCP 客户端真实加载、DSH 官方联网安装、`update` 真实 git pull、真人试玩 |
| 新旗舰 v5「按我说的改一轮」（V0.7.23 之后，2026-12-24） | **Studio 内一键启动 AI 回合 + 6 项真件复验**：新增 `lib/round-run.mjs`（`POST /api/round/run`，单一并发运行中 409；生成 `.game-harness/studio/rounds/<id>/prompt.md` 与 `run.log`；命令优先级 `GH_AI_CMD` > `.game-harness/studio/ai.json` 的 `command` > 默认 `claude -p --output-format text --dangerously-skip-permissions`；prompt 经 stdin 传入；超时默认 15 分钟，`studio --timeout-ms` 可调；结束后检查版本号 +1 与未处理 inbox 清零，缺项写入 `missing_steps`；`/api/state` 新增 `round{running,id,started_ms,elapsed_ms,last,error,available,unavailable_message}`）；页面动手区新增主按钮「按我说的改一轮」（有未处理 inbox 时高亮，运行中禁用并轮询，完成 toast+刷新，失败复用「让 AI 修」）；5 条假 CLI 单测覆盖 success/partial/timeout/并发 409/缺 CLI 409；真实 Claude Code 通过启动器写入的 MCP 配置在 `examples/survivor-slice` 实跑 `round-20261224031213-230e`：第 3 版→第 4 版「史莱姆慢下来一点」、inbox 0、`round.last.ok=true`、`sim` fresh 达标；`docs/e2e-run.md` 用真实浏览器截图（`docs/screenshots/e2e/`）、真实启动器向导日志、解压第 3 版 zip 真窗口玩到 00:35、Claude 会话工具时间线逐条更新三态；`docs/studio.md`/`QUICKSTART.md`/`README.md` 同步 v5。干净 Windows（无 Sandbox 组件）仍未做 |
| 新旗舰 v4 闭环（V0.7.23 之后，2026-12-24） | **Studio → AI 闭环（第 8 步 B 收尾之后）**：`lib/inbox.mjs`（`inbox.jsonl` 只追加，done 追加标记不删原记录）、`lib/round.mjs`（`game_round_brief` / CLI `round brief` 汇总未处理 inbox、版本摘要、试玩 4 问、机器人 sim 含 pass/fresh、stale 和可粘贴指令）、`game_inbox_done` / `round done`；SKILL 第 0/10 步写入开工先读 round brief、收尾 version_add + inbox 标 done；Studio 显示未处理计数与可复制 AI 指令；`POST /api/export` 零依赖 zip 打包 `Builds/Windows` + `怎么运行.txt` 到 `exports/<游戏名>-第N版.zip` 并显示路径/打开文件夹；`examples/survivor-slice` 真实跑通 说一句话 → round brief → intent/module → version_add → 刷新 → 试玩 → 导出 zip（第2/3版解压 `-gh-smoke` 退出 0），预览 `previews/index.json` 三条绑定 v1/v2/v3 且 `from_index:true`；示例最终 sim 连续两次 `job-my0xqod5-d9e9` / `job-my0xxnqj-c940` 均达标 fresh 且 `results_hash` 一致（idle 0/10 中位 55.636、normal 6/10、skilled 10/10）；`docs/e2e-run.md` 逐条三态记录；真人试玩与干净 Windows 启动器引导未验证 |
| 新旗舰第 7 步（V0.7.23 之后） | **模块化：底板 + 模组**（`docs/modules.md`、`lib/modules.mjs`、`modules/`）：契约 `modules/<id>/module.json`（id/名称/人话说明/kind `rule|content|look|code`/适用底板/版本/依赖/`paramsSchema`/冲突/`provides`/`uninstall`/`effects`/`tests`/`versionSummary`）；6 个数据型内置模组（纯数据改 `survivor-content.json`）+ 代码型示例 `survivor-kill-heal`（`kind: "code"`，`patch_text` 改 `SurvivorRun.cs` 击杀结算，每击杀 N 只回 1 血，逆效果卸载逐字节还原）：`frost-nova` 新武器霜冻新星（可调伤害/发数/穿透）、`poison-shroom` 新敌人毒蘑菇、`battle-upgrades` 越战越勇 + 疾风步、`elite-waves` 精英三连波、`menu-pack` 开始/结算菜单文案（`ui`）、`hit-feedback` 受击红屏/震屏/击杀提示音（`fx`）；模板 C# 与 schema 新增可选 `ui`/`fx` 段（不写就默认、全关，不引资源文件）；CLI `module list/info/add/configure/disable/enable/remove`（`--json` 调参、`--no-unity` 只改内容不跑 Unity），固定流水线 快照→兼容检查→写入→内容校验→模组自带检查→EditMode 全量回归 + Windows 打包→账本 `.game-harness/modules.json`→版本摘要（自动快照），任一步失败自动回到操作前存档；账本记 undo 记录，卸下/关掉按记录精确还原（append 删条目、merge 还原整段或删键）；第 4 节「用户愿望三档回应 / 许愿池 今天做·以后做·换个做法 / WIP=1 / 开局 3 问→人话范围卡」写进 AGENTS 规则、范围卡模板与 studio 许愿池卡片；REA 文档移到 `docs/advanced/REFERENCE_STUDY.md`，REA 不可用报错注明「可选高级功能，未装或没网不影响其它功能」；
`npm test` 全部通过（以实际输出为准）；真实临时副本跑通 6 个模组 add/configure/disable/enable/remove（每次 EditMode 13/13 + 打包）与 `-gh-shot`。未验证：真人试玩、界面文案与红屏/震屏/提示音的肉眼确认、模组市场/跨底板/第三方模组/`assets` 素材复制/`rule` 类模组执行通道 |
| 新旗舰第 6 步（V0.7.23 之后） | **意图动词 + 内容校验**（`docs/intents.md`、`lib/intents.mjs`、`lib/survivor-content.mjs`）：3 个面向 studio / 弱模型的稳定动词 `tune_wave`（改一波怪：每批几只 / 这一波血量倍率 / 这种怪跑速）/ `add_enemy`（加新敌人并自动排一波）/ `add_upgrade`（加升级，8 种 kind，自动写人话说明）；MCP 工具 `game_tune_wave` / `game_add_enemy` / `game_add_upgrade`，CLI `intent <动词> --json '…'`；固定流水线：改前自动快照 → 改 `survivor-content.json`（保持一行一条排版）→ Node 内容校验 → 真实 EditMode 测试 → Windows 打包 → 跑打包出的 exe `-gh-shot <png>` 自动截图（15 秒，尽力而为）→ 校验/测试/打包任一步失败自动回滚到改前快照（改坏那版留「回退前」快照）；「人话旋钮表」39 个旋钮（`game_content_knobs` / `game-harness knobs [--json]`）；Node 校验与 C# `SurvivorContent.Parse` 同规则，`content-validate` / `game_content_validate` 自动识别 survivor 与 grid；`SurvivorContentTests` 改为结构不变量（不再写死默认数量），`SurvivorGameApp` 加 `-gh-shot <png>`；新增 10 条单测（动词正反例、注入 runner 的流水线成功、EditMode/打包失败回滚、参数错误不写文件、CLI+工具）；真实临时副本跑通三个动词（EditMode 13/13、打包、截图）；未让真实中等模型只看工具描述调动词；grid 夹具无新动词（回归对照仍走 golden-path） |
| 新旗舰第 5 步（V0.7.23 之后） | **一键启动器 v1**（`QUICKSTART.md`、`docs/launcher.md`、`runtime/manifest.json`）：`launcher/GameHarnessLauncher.cmd`（双击入口；有 Node 直接进向导，没 Node 先 `curl.exe` 下载 v22.23.2 MSI → `Get-FileHash` 对清单 sha256 → `msiexec` 安装；不静默装 Unity）+ `launcher/launcher-core.mjs`（`wizard` 六步：查 Node → 查 Unity/Hub → 许可提示 → 给检测到的 Claude Code / Claude Desktop / Cursor 写 `mcpServers["game-harness"]`（改前备份 `*.bak-<时间>`、坏 JSON 跳过不改、已一致不重写、没装跳过）+ DSH 给官方插件命令；`--yes` 免问答、`--dsh-plugin` 才尝试装插件 → 选底板（默认新旗舰 survivor，可改 grid 旧夹具）并建游戏 → 起 studio 打开浏览器；另有 `status` / `fix` / `update`（仅 git pull --ff-only））；`runtime/manifest.json` 钉住 Node 22.23.2 下载地址 + sha256 + 大小、Unity 6000.7.1f1（需登录、不自动下载）、模板与默认底板 survivor、`rea_agents.preinstall=false`；`doctor --fix`（`lib/doctor.mjs`）补 `~/.game-harness`、docs 目录、缺失的编辑器桥或打包脚本、缺失的整套默认底板；`docs/ENGINE_SETUP.md` 版本同步为 6000.7.1f1；新增 5 条 `launcher:` 单测（清单与 .cmd 常量一致、sha256 校验、MCP 合并/备份/坏 JSON/未装跳过、wizard 全流程、status/update/help）。**未在全新 Windows（无 Node/无 Unity）实机走下载安装**；DSH 插件命令、Claude Desktop 读取、`update` 真实 git pull 未实测；真人试玩未验证 |
| 新旗舰第 1–4 步（V0.7.23 之后） | **Studio v1**（`docs/studio.md`）：`lib/studio.mjs` + `lib/studio-page.mjs` + CLI `studio [--port <端口>] [--no-open]`（127.0.0.1 单页，零依赖）：一屏显示「我的游戏 · 第 N 版」+ 五段人话阶段（刚起步→能玩了→有内容了→好玩了→可以分享了，不显示内部编号）+ 上次试玩分数 / 最新截图大图（可切上一版）/ 这一轮改了什么（≤3 条）/ [▶ 试玩][↩ 回到上一版][发给朋友 占位] / 已确认（能编译、测试 N/N、能打包、截图已看）/ 底部一句话输入 + 4 快捷词；试玩自动计时，回来弹 4 问写 `playtests.json` 并对比上次分数；出错一句人话 + [让 AI 修] + 折叠「给懂技术的人看」；API `GET /api/state|snapshots|doctor|shot`、`POST /api/snapshots/restore|playtests|launch|inbox`；单测断言页面文案无内部术语、回退后文件逐字节回到快照（新增 6 条 studio 测试）；`examples/survivor-slice` 已记录第 1 版与快照并实拍页面核对排版；第 1–4 步时「发给朋友」为占位、收件箱 `inbox.jsonl` 尚无 AI 侧读取（v4 已改为真 zip 导出、round brief 读取并标 done）；试玩分数需真人上手（未验证）。**快照回退**：`lib/snapshots.mjs` + CLI `snapshot create/list/latest/restore` + 工具 `game_snapshot_create/list/restore`（存 `.game-harness/snapshots/<seq>/`，排除 Library/Builds 等；`game_unity_editor` 写动作与任务开工前自动快照；恢复前自动存“回退前”快照，摘要不一致拒恢复）。**试玩与版本**：`lib/playtests.mjs` + CLI `playtest add/list`、`version add/list/show` + 工具 `game_playtest_record`、`game_version_add/list`（写版本摘要自动快照，diff 上一版的 1–3 条人话变更与试玩分数）。**新旗舰**：`templates/survivor-slice/`（俯视角割草幸存者：4 武器 / 4 敌人 / 9 波次 / 10 升级 / 5 分钟；规则零引擎依赖；EditMode 13/13、Windows 构建、`-gh-smoke` 通过；截图 `docs/screenshots/`；选型报告 `docs/flagship.md`）；`scaffoldUnityProject` 默认模板改为 `survivor`，`grid` 降级为回归夹具；真人 10 分钟试玩**未验证** |
| V0.7.23 UI 画布与布局构建 | `game_unity_editor` 新增 `create_ui_canvas` / `add_ui_element` / `get_ui_layout`（动作数 37）：`create_ui_canvas` 在已有场景创建 Screen Space Overlay Canvas（自动加 `CanvasScaler`、`GraphicRaycaster`，按需创建唯一 `EventSystem`；默认 `constant_pixel_size` / `ui_scale_factor=1` / `ui_sort_order=0` / `ui_pixel_perfect=false` / `ui_event_system=true`，缩放模式支持 `ui_reference_resolution` 与 `ui_match_width_or_height`，跨模式专属字段会被拒绝）；`add_ui_element` 批量添加 `empty / panel / image / text / button`（1–100 项，支持父子层级、9 点锚点与 stretch、`anchor_min/anchor_max/pivot/anchored_position/size_delta`、颜色、文本/字号/对齐、按钮 `interactable` 与 horizontal/vertical/grid 布局组，整批预校验失败不落盘、成功保存一次）；`get_ui_layout` 只读返回 Canvas/CanvasScaler/GraphicRaycaster 摘要、元素层级、RectTransform 锚点/偏移/rect、`world_corners`、`world_rect_*` 与 `screen_rect_*`（强制布局重建后采样，不保存场景）。新探针 `examples/probes/ui-canvas` 自建 `UiLab.unity`（2 Canvas、10 个 UI 元素、唯一 EventSystem）并用 `UiCanvasTests` 2 项验证层级持久化与布局数值；真实 EditMode `job-my097es9-4caa` **9/9 通过**（RollBall 7 + `UiCanvasTests` 2），`get_ui_layout` `job-my09768i-c816` 实测主 Canvas 640×480 与 ScaleCanvas/GridLayoutGroup 单元格坐标；整批重复路径、缺失父级、前置引用、重复 Canvas、常量模式传 ref 等负向均被拒且场景哈希不变；T1 done / G0 passed；外部 RedRunner 副本更新 0.7.23 复验 `Assets/Validation/V0723UiScene.unity`（1 Canvas/8 RectTransform/唯一 EventSystem，布局 `job-my09b0n6-ab72`，EditMode 2/2 `job-my09ba19-9036`，T13 done）；全部 15 份桥与 asmdef 同步 `0.7.23` + `GAME_HARNESS_UGUI` 条件编译（SHA256 `048006824CC0…`）；依赖工程已安装 `com.unity.ugui`，不生成美术/字体资产、不做 TextMeshPro 高级排版或运行时点击交互测试 |
| V0.7.22 Play Mode 运行态预览 | `game_unity_editor` 新增 `capture_runtime_preview`（动作数 34）：按 `scene_path` 打开场景并进入真实 Play Mode，等待 `wait_frames`（0–600 整数，默认 30）帧后截图；`camera_path` 可选（省略时依次选 `Camera.main`、启用的场景相机、按包围盒临时创建自动相机），`width`/`height` 64–2048 默认 960×540，`output_path` 在 workspace 内且为 `.png`（默认 `.game-harness/previews/runtime-*.png`），`background_color` 仅用于无相机临时相机；返回预览路径/字节数与运行态快照 `runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created`；桥以 `GAME_HARNESS_BRIDGE_KEEP_ALIVE=1` + 状态文件跨域重载恢复，省略 `-quit` 并以图形模式启动，写 PNG 后统计活动场景根对象后代 Transform 数、读取 Console 错误摘要（最多 20 条、过滤内部 Search 噪声），写响应后退出进程结束 Play Mode，不保存场景；失败写 `ok=false` 并 exit=1，90 秒看门狗。新探针 `examples/probes/runtime-preview` 用自建 `Mover`（逐帧移动/旋转并在运行时生成 `RuntimeMarker`）与 `RuntimeErrorProbe` 真实验证：`RuntimeLab.unity` 第 3 帧（480×270、57822 字节、18 对象、Console 0）与第 35 帧（56355 字节、18 对象）画面内容不同；`ErrorLab.unity` 第 4 帧（320×180、26670 字节、16 对象、Console 错误 1 条 `RuntimeErrorProbe expected error`）；缺失 `camera_path` 被拒 exit=1 且不生成 PNG；场景文件哈希运行前后一致；EditMode `job-my07zl8w-66a9` **9/9 通过**（RollBall 7 + `RuntimePreviewTests` 2），T1 done / G0 passed；外部 RedRunner 副本更新 0.7.22 复验 `Assets/Scenes/Play.unity` 第 5 帧（9877 字节、388 对象）与第 60 帧（9829 字节、284 对象、显式 `Main Camera`）均 exit=0、Console 0，`Play.unity` 哈希不变，T12 done；全部 14 份桥与 `package.json` 同步 `0.7.22`；无相机临时自动相机、`background_color` 与 `wait_frames=0` 分支尚未单独做真实 Unity 截图验证 |
| V0.7.21 动画片段读写与预览采样 | `game_unity_editor` 新增 `get_animation_clip` / `set_animation_clip`（动作数 33），扩展 `capture_preview` 动画采样参数：`get_animation_clip` 按 `animation_clip_path` 只读 `.anim`，返回时长、采样率、WrapMode/循环、曲线路径/属性/关键帧/切线/插值（Transform 绑定映射为 `localPosition/localRotation/localScale` 友好名，按 path + unity property 排序）；`set_animation_clip` 整体创建或替换 `.anim`，`curves` 1–24 组（`path` 相对采样根对象，省略为空串根对象；`property` 为 `localPosition/localRotation/localScale`），每组展开 3/4 条标量曲线，关键帧 `time` 0–3600 严格递增、`interpolation` 默认 `linear`（`constant/linear/smooth`），四元数归一化并拒绝零向量，上限每组 256 帧、总 4096 帧、总 64 条标量绑定，可选 `loop` 默认 true、`frame_rate` 1–240 默认 30，整批校验后一次保存、失败不落盘；`capture_preview` 传 `animation_clip_path + animation_time (+ scene_path 时必填 animation_object_path)` 在渲染前按 Transform 曲线采样姿态，场景目标可为任意对象（clip 路径相对该对象根），资产预览仅允许 prefab/model 且目标路径相对资源根，渲染后恢复原姿态/销毁临时对象、不保存场景或资产，响应增加 `preview_animation_applied/clip_path/object_path/time/length`。新探针 `examples/probes/animation-clip` 用自建 `Lift.anim`（SHA256 `8D5F1D0D…`）、`Actor.prefab` 与 `Lab.unity` 真实验证：场景 t=0/t=1 预览 `Previews/scene-t0.png`（5084 字节）与 `scene-t1.png`（6201 字节）内容不同，透明资产预览 `actor-t0.png`（5410 字节）/ `actor-t1.png`（8095 字节，RGBA）内容不同，采样后场景姿态已恢复；负向 `animation_time` 超片段长度、缺失目标对象、非法曲线时间等均被拒且不落盘；EditMode `job-my06ufv5-3666` **9/9 通过**（RollBall 7 + `AnimationClipTests` 2），T1 done / G0 passed；外部 RedRunner 副本更新 0.7.21，复验 `V0721Lift.anim` 读取、场景动画采样与透明资产预览（`job-my06t9ts-7e02` / `job-my06tirq-1bf1` / `job-my06tsd7-411b` 均 exit=0，T11 done）；全部 13 份桥与 `package.json` 同步 `0.7.21` |
| V0.7.20 预制体资产读写与批处理编辑 | `game_unity_editor` 新增 `get_prefab` / `edit_prefab`（动作数 31）：`get_prefab` 对 `Assets/` 下 `.prefab` 用 `PrefabUtility.LoadPrefabContents` 只读加载，返回含根对象名的完整层级（`path/name/depth/active/components/local_position/local_euler/local_scale/prefab`，嵌套预制体实例根才填 `prefab` 资产路径）、材质槽（`object_path/material_paths/material_count/mesh_submesh_count`）、对象数、contents 空间包围盒与 `saved: false`，在 `finally` 卸载且不保存；`edit_prefab` 按 `prefab_path` + 非空 `steps`（1–100 步）在同一个临时 Prefab Contents 上顺序执行 9 种 `op`：`add_object`（empty/cube/sphere/capsule/cylinder/plane/quad）、`delete_object`（禁止删根）、`rename_object`、`set_transform`（局部变换/激活）、`set_parent`（空串挂回根，禁止挂到自身/后代）、`add_component` / `set_component` / `remove_component`（字段写入复用组件属性并支持预制体内对象引用 + `component_type`，禁止增删 Transform/RectTransform）、`assign_material`（单槽或整组 `material_paths`）；任一步失败直接抛出并卸载、不调用保存，全部成功后只保存一次并返回 `applied_count` / `modified_paths` / `saved: true` 与修改后摘要。新探针 `examples/probes/prefab-edit` 用自建 `Gate.prefab` 真实跑通初始读取 `job-my05luu0-d2f3`、13 步批处理 `job-my05mb5q-9ed1`、失败批处理 `job-my05mou3-0b36` 与删根 `job-my05mws3-f2ac` 均 exit=1 且前后哈希一致未落盘、失败后复读 `job-my05n4bl-d88d`；EditMode `job-my05nvz2-c127` **9/9 通过**（RollBall 7 + `PrefabEditTests` 2），T1 done / G0 passed；外部 RedRunner 副本更新 0.7.20，复验 `V0720Gate.prefab` 读取 `job-my05ptly-3316`、13 步编辑 `job-my05qdl7-1342`、失败不落盘复查 `job-my05r9tv-4530` 与透明预览 `job-my05s9ir-6bbe` 均 exit=0，T10 done；全部 12 份桥与 `package.json` 同步 `0.7.20`；`create_prefab_variant` 按路线图可选项未硬凑、留后续 |
| V0.7.19 网格编辑闭环 | `game_unity_editor` 新增 `copy_mesh_to_asset` / `sync_mesh_references`（动作数 29）：不可读网格在 `get_mesh include_geometry` 或任何 `set_mesh*` 写动作中明确报 `MESH_NOT_READABLE`；`copy_mesh_to_asset` 从 `Assets/` 下模型（`.obj/.fbx/.glb/.gltf/.dae/.3ds/.dxf/.blend`）或 `.asset` 复制单个网格到新可读 `.asset`（可选 `mesh_name` / `mesh_index` / `overwrite` 默认拒绝覆盖），对不可读模型临时置 `ModelImporter.isReadable=true` 重导入，复制后恢复原设置且不改源模型内容；`sync_mesh_references` 按 `scene_path`（可选 `object_path` / `mesh_path` / `save` 默认 true）重新加载网格并刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用，返回 `refreshed_paths`、分类计数与跳过数。探针 `mesh-edit` 新增自建 `ProbeModel.obj`、`ModelCopy.asset`、`ColliderScene.unity` 与 2 项 `MeshEditTests`，真实 EditMode `job-my01gr1w-3da9` **13/13 通过**（RollBall 7 + 网格编辑 6），T3 done / G0 passed；外部 RedRunner 副本更新 0.7.19，复验非可读 OBJ 复制（`job-my01hwdk-e5e4`）、编辑（`job-my01i5sa-2069` / `job-my01iwjb-ac23`）、碰撞体引用刷新（`job-my01j5ba-a849`）与透明预览（`job-my01je40-2b23`）均 exit=0，T9 done；全部 11 份桥与 `package.json` 同步 `0.7.19`；五版路线图写入 `docs/ROADMAP.md` |
| V0.7.18 参数化预览 | 扩展 `capture_preview`（动作数仍 27）：新增 `camera_position` + `camera_target` 自定义取景（可选 `camera_fov` 1–179、`camera_up` 非零且不平行视线、`camera_orthographic` + `camera_orthographic_size` 正交模式，省略尺寸按包围盒自动适配）；`light_direction / light_color / light_intensity`（0.01–8）与 `ambient_color` 控制预览主光与环境光（场景已有灯光时传 `light_*` 临时隐藏原灯并用预览主光，渲染后恢复）；`transparent_background` 输出透明背景 RGBA PNG 并返回 `preview_transparent`；场景已有相机临时覆盖位姿/镜头参数并恢复，不保存场景。探针 `mesh-topology-preview` 新增 `mesh-params.png`（256×256 RGBA 透明，自定义相机/FOV/up/光照/环境光）、`mesh-ortho.png`（256×256 RGBA 透明正交）、`scene-params.png`（320×180 自定义相机/光照/背景），`PreviewTests` 增至 8 项；真实 EditMode `job-mxzxfgjr-d43c` **17/17 通过**（RollBall 7 + 拓扑 2 + 预览 8），T2 done / G0 passed；外部 RedRunner 副本更新 0.7.18 复验透明资产、正交资产与场景覆盖预览（T8 done，核心 job `job-mxzxhtr1-e94d` / `job-mxzxi2yh-6c74` / `job-mxzxic62-dba8` 均 exit=0）；全部 11 份桥与 `package.json` 同步 `0.7.18` |
| V0.7.17 网格属性与顶点编辑 | `game_unity_editor` 新增 `set_mesh_attributes` / `set_mesh_vertices`（动作数 27）：`set_mesh_attributes` 按平铺数组整组写入 
ormals`（单位向量）、`tangents`（xyz 单位向量、w=±1）、`uvs`、`colors`（RGB/RGBA，0–1），`clear_attributes` 清除 
ormal / tangent / uv0 / color`，长度必须匹配顶点数，整批校验后一次保存；`set_mesh_vertices` 用平铺 xyz 数组替换顶点（1–65536），可同传 `submeshes` 按新顶点数重建子网格/索引（支持逐顶点增删、三角形增删与索引重排），顶点数变化必须传 `submeshes` 并清空旧属性（返回 `dropped_attributes`，桥使用 `mesh.Clear(false)` 丢弃顶点布局），顶点数不变可只改位置或重排索引；`get_mesh include_geometry` 现在同时返回前 128 个顶点的 `mesh_normals / mesh_tangents / mesh_uvs / mesh_colors` 采样。探针 `mesh-edit` 补 `AttrMesh.asset` / `VertMesh.asset` 与两项 `MeshEditTests`，真实 EditMode `job-mxzw94w9-961c` **11/11 通过**（RollBall 7 + 网格编辑 4），T2 done / G0 passed；外部 RedRunner 副本更新 0.7.17 并用 `V0717AttrMesh / V0717VertMesh` 复验（T7 done，核心 job `job-mxzwavpp-62ff` / `job-mxzwb92m-4ceb` / `job-mxzwbiii-3c22` / `job-mxzwbve6-8351` / `job-mxzwc9j7-e738` / `job-mxzwcihn-9dd5` 均 exit=0）；全部 11 份桥与 `package.json` 同步 `0.7.17` |
| V0.7.16 渲染器材质槽读写与预览边界补齐 | `game_unity_editor` 新增 `get_renderer_materials`，扩展 `assign_material` 支持整组 `material_paths`（动作数 25）：读取/返回 `material_paths`（空串表示空槽）、`material_count` 与 `mesh_submesh_count`；多槽赋值要求非空数组最多 16 项且数量严格等于网格子网格数，整组写入 `renderer.sharedMaterials`，单槽 `material_path` 保留写入 `sharedMaterial` 的旧语义，两者互斥；数量不符在桥侧拒绝且不保存场景。探针 `mesh-topology-preview` 补 `SlotScene` 双材质槽（`PreviewMat` + `PreviewMatB`，`Previews/material-slots.png`）、`PreviewTexture.png` 资产预览（`Previews/texture.png`）与无相机场景自动相机/方向光预览（`PreviewNoCamera.unity` → `Previews/scene-nocamera.png`）；EditMode `job-mxzruo2p-6610` **15/15 通过**（RollBall 7 + 拓扑 2 + 预览 6），T1 done / G0 passed。外部 RedRunner 验证副本更新 0.7.16，复验 `get_material / set_material / get_mesh / set_mesh / set_mesh_topology / capture_preview / get_renderer_materials / assign_material` 全部 exit=0（T6 done，证据 job 见 `docs/CROSS_PROJECT_VALIDATION.md` 7.15 节），预览在 `redrunner-workspace/docs/validation/v0716-*.png`；全部 11 份桥与 `package.json` 同步 `0.7.16` |
| V0.7.15 网格拓扑编辑与预览截图 | `game_unity_editor` 新增 `set_mesh_topology` / `capture_preview`（当时动作数 24）：`set_mesh_topology` 对 `Assets/` 下可读 `.asset` 网格重建子网格与拓扑（`submeshes` 最多 16 项、索引合计最多 131072，topology 支持 `triangles / quads / lines / line_strip / points`，可选 `recalculate_normals / recalculate_tangents`；要求全部 triangles 才能重算切线，整批校验失败不落盘）；`capture_preview` 按 `scene_path` 或 `asset_path` 二选一输出 PNG（场景默认 960×540、资产默认 512×512，支持 prefab/model、mesh、material、texture；workspace 内 `output_path`、`background_color` 3/4 通道；以带图形模式启动 Unity、省略 `-nographics`，当前活动场景内临时对象用后销毁、不保存场景）。新探针 `examples/probes/mesh-topology-preview` 真实跑通：`TopoMesh` 混合拓扑 6 子网格/44 索引 `job-mxzkavhw-b6ca`，`TopoTangent` 全三角形重算法线/切线 `job-mxzkb7cl-ce01`（属性含 `tangent`），越界索引 `99` 被拒 `job-mxzkbjb4-b32a`；场景预览 `job-mxzkkaw7-5ab4`（960×540、96833 字节，自动选 `Main Camera`），网格预览 `job-mxzkkjge-69dc`（9721 字节）与 `job-mxzkkrfc-9be4`（10563 字节），材质球预览 `job-mxzkkzdz-0a63`（49783 字节）；真实 Unity 暴露多子网格 `MeshRenderer.sharedMaterials` 未填满会整张空白、`renderer.bounds` 新建时可能为零，已分别修复并复测。EditMode `job-mxzklkwd-8392` 当时 **12/12 通过**（RollBall 7 + 拓扑 2 + 预览 3）并回填 T1 done / G0 passed；该版本全部模板与探针桥（11 份）、`package.json` 同步 `0.7.15` |
| V0.7.14 网格资产读取与几何编辑 | `game_unity_editor` 新增 `get_mesh` / `set_mesh`（动作数 22）：`get_mesh` 按 `mesh_path` 读取顶点/三角形/子网格/包围盒/属性摘要，`include_geometry: true` 返回前 128 个顶点与前 128 个三角形索引并标截断；`set_mesh` 编辑已有 `Assets/` 下 `.asset` 网格：`translate`、`scale`（三分量 >0，先缩放后平移）、`flip_winding`（仅 triangles 且 baseVertex=0）、`recalculate_normals`、`recalculate_tangents`（需 UV0 与法线/同时重算法线，非均匀缩放且已有切线时必须同时重算）；整批预校验后一次保存，失败不落盘。新探针 `examples/probes/mesh-edit` 真实跑通：`ProbeMesh` 缩放/平移 `job-mxzjmxom-ddd2` 后读回 `job-mxzjq1kv-f31e` 首顶点 `-2,0.5,-0.25`、包围盒 4×1×0.5；`ProbeMeshFlip` 翻转绕序并重算法线/切线 `job-mxzjngsz-cbc7`，读回 `job-mxzjo462-f019` 首三角形 `[0,1,2]`→`[0,2,1]`；非均匀缩放缺 `recalculate_tangents` 被拒 `job-mxzjns9n-0eb3` 且网格未变，补重算后 `job-mxzjobw8-342e` 包围盒 1×2×2；缺失资产 `job-mxzjomr8-2770` 被拒；EditMode 首轮 `job-mxzjpdso-0249` 因 `submeshCount` 拼写编译失败，修正为 `subMeshCount` 后 `job-mxzjppdx-1d35` **9/9 通过**并回填 T1 done / G0 passed；全部模板与探针桥（10 份）、`package.json` 同步 `0.7.14` |
| V0.7.13 材质属性读写 | `game_unity_editor` 新增 `get_material` / `set_material`（动作数 20）：按 `material_path` 读取 shader、keywords 与属性（`float / range / int / color / vector / texture`，贴图另带 scale/offset）；`set_material` 按 `properties` 写入并/或替换 `keywords`（`[]` 清空），整批先校验后保存一次，失败不落盘。真实 Unity 细节：ShaderLab `Integer` 对应 `int` 且必须用 `Material.GetInteger/SetInteger`（旧 `Int` 是 float 存储，按 `float` 读写）。新探针 `examples/probes/material-edit` 真实跑通：全类型写入 `job-mxzj11iv-d7d8`、只改关键字 `job-mxzj19ig-2b53`、贴图与关键字清空 `job-mxzj291v-80fd`、四类负向拒绝均失败且不落盘（`job-mxzj2ubp-e8a9` / `job-mxzj32bs-bb36` / `job-mxzj39v3-8623` / `job-mxzj3h7p-714d`）；EditMode 首轮 `job-mxzj404m-ad61` 因测试误用 `GetInt` 8/9，改用 `GetInteger` 后 `job-mxzj4fyj-b5c0` **9/9 通过**并回填 T1 done / G0 passed；全部模板与探针桥、`package.json` 同步 `0.7.13` |
| V0.7.12 PlayMode 测试预设 | 新增 `unity_playmode_tests`（`-batchmode -nographics -runTests -testPlatform PlayMode`），测试 XML 按 job 隔离为 `test-results/playmode-<jobId>.xml`；NUnit 解析读取 XML `platform` 属性，证据回查与诊断会拒绝平台不匹配（`EVIDENCE_TESTS_PLATFORM_MISMATCH` / 诊断未通过）。任务验收文本提到 `EditMode` 必须提供 `unity_editmode_tests`、提到 `PlayMode` 必须提供 `unity_playmode_tests`，两者都提到则两项都要有，只写“测试”则任一平台通过即可（均要求本任务 XML 全通过）。RollBall 模板补 PlayMode 测试样例；新探针 `examples/probes/playmode-tests` 真实验证：首轮失败 job `job-mxzieizl-14c0` 被正确诊断 1/2 失败，修正夹具后 PlayMode `job-mxzifflm-f505` **2/2 通过**、`job-mxzigb7h-945f` 回填 T1，同工程 EditMode `job-mxzigjgq-d3ba` **7/7** 回填 T2；用 EditMode job 给验收含 PlayMode 的 T1 标 done 被 `EVIDENCE_TESTS_REQUIRED` 拒绝；G0 passed，T1/T2 done（该版本当时同步 `0.7.12`） |
| V0.7.11 外部验证与二进制 inspect 边界 | RedRunner（MIT，Unity 6，master `0d96182b…`）仓库外验证：`inspect`、`reference-study`（120 类/17 类设计信号）、`unity_compile`（`job-mxzh5qqb-2c28`）、自建 EditMode 夹具 **2/2**（`job-mxzh6lx8-2b5d`，真实打开二进制 `Play.unity`）、Windows 构建（`job-mxzh7a6n-77b8`，仅打包 `Assets/Scenes/Play.unity`）、**18 个编辑器桥动作全部通过**（T4）；签名账本 T1–T5 全 done、G0 passed，旧 job 被 `EVIDENCE_JOB_STALE` 拒绝、跨任务复用被 `EVIDENCE_JOB_REUSED` 拒绝，G1–G5 保持 pending。修复 `inspect` 对二进制序列化场景/预制体/Build Settings 误报“0 对象/0 场景”：显式标记 `binary_serialized`、计入数量并发出提醒，提示用 `get_hierarchy` / `project_info` 读取；新增单测（56/56）。真实 **Claude Code 2.1.337** 以临时 `--mcp-config` 调用 `game_project_get` / `game_unity_inspect` 成功，非法 job id 返回 `INVALID_ID`；模板与探针桥同步为 `0.7.11` |
| V0.7.10 证据链与任务监管 | `lib/ledger.mjs` 为 job 记录写 HMAC-SHA256 签名（密钥默认 `~/.game-harness/ledger.key`，可用 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖），runner 记录日志 `log_sha256` 与测试 XML `xml_sha256`；`verifyEvidence` 回查签名、状态/退出码、日志/XML 摘要、任务时效（晚于任务工作基线或阶段门上次更新）与跨任务复用，校验 evidence 数字声明；任务 `done` 重验全部已存证据，验收含测试字样时强制 `unity_editmode_tests` 且 XML 全通过。**这是防误改/防直接手写，不是 OS 权限隔离；能读密钥者可重签。** 启动锁只覆盖 harness 自己发起的引擎预设/桥任务，`game_custom_run` 直接调 Unity 不经过锁；`listJobs` 跳过遗留 `*.spec.json` |
| V0.7.10 内容、桥与构建 | `grid-content.json` 校验升级为 token 级严格检查（拒绝重复键与 `20.0`/`3e0` 等数字 token），与 C# `GridContent.Parse` 对齐；`GridGameApp` 写 `grid-content-loaded|fallback` 日志与 smoke `content/contentSource`，诊断把回退判不通过；`HarnessBridge.cs` 增加 `BridgeVersion = "0.7.10"` 显式版本比对，`add_objects` 的 `primitive` 与 `mesh_path` 两侧互斥；`BuildGame.cs` 只构建 enabled 且磁盘存在的场景（缺失/空直接失败并输出场景清单，诊断校验数量），不再全量发现或建占位场景 |
| V0.7.10 Sculta 与 APK 加固 | 原生 sculta 必须 `--version` 报告固定支持版本 `0.4.7`（PATH 不兼容回退 npx，显式 `sculta_bin` 不兼容报错）；`script_path` 必须位于 workspace 内（realpath 防符号链接逃逸）且为 `.sculta`；同名输出默认拒绝（`SCULTA_TARGET_EXISTS`），`overwrite: true` 先备份 `.bak-<时间戳>` 并移除未生成的旧 PNG/GLB；APK 中央目录/条目数设上限，条目 64 KB 分块流式解压并硬截断（`uncompSize=0` zip-bomb 触发 `APK_ENTRY_TOO_LARGE`），`libunity.so` 版本检测逐块扫描 |
| V0.7.10 同步守护与旗舰示例账本 | 新增单测守护：两份模板桥、所有探针桥哈希一致且等于 `package.json` 版本；`BuildGame.cs` 各副本一致；`GridGameApp.cs`/`GridContentTests.cs` 模板与示例一致。`examples/first-slice` 补齐真实签名 job 证据：T1/T2/T3 全 done，G0/G1/G2/G4 passed（`job-mxzfyoaf-b8e7` / `job-mxzfxjde-52a2` / `job-mxzfxsyj-dc6f` / `job-mxzfy6sd-2d72`），**G3（试玩 2/5）与 G5 保持 pending**；GDD 20 条升级设计池标注 6 已实现 / 14 规划，DECISIONS 已写实；新增单测核对旗舰账本状态与 G3/G5 未完成边界。上述 4 个签名 job 记录/日志与 2 个 XML 用 `git add -f` 随仓库提交（`.gitignore` 默认忽略运行产物），签名密钥不提交，换机器后旧签名需用本机密钥或重新运行验证 |
| V0.7.9 组件字段与批量预制体 | `game_unity_editor` 新增 `get_component / add_component / set_component / remove_component`（动作数 18），读写 float/int/bool/string/enum/vector2-4/color/object 顶层序列化字段；`add_objects` 支持 `prefab_path` 批量实例化并保留预制体链接；旧桥按版本在启动 Unity 前报 `BRIDGE_OUTDATED`。探针 `examples/probes/component-edit` 真实跑通 EditMode 8/8、构建与 `-rb-smoke` |
| V0.7.8 场景对象编辑 | `set_object / delete_object / instantiate_prefab`：改名、局部变换、重挂/移根、激活切换、删除、实例化已有 `.prefab`；探针 `examples/probes/scene-edit` EditMode 8/8 + 构建 + smoke |
| V0.7.7 与 V0.7.6/0.7.5 3D/Sculta | `add_objects` 1–200 项批量搭建（校验失败不保存、成功保存一次）；`examples/probes/sculta-props` 用 8 个 MIT recipe 生成并组装 3D 探针，EditMode 10/10 + 构建 + `-rb-smoke`。Sculta 为外部 GPL-3.0-or-later 可选工具，不捆绑源码/二进制，只以独立进程调用（原生 `0.4.7` 或 
px sculta-3d@0.4.7`） |
| V0.7.4 内容数据化与上下文 | `grid-content.json` + schema + 纯 C# `GridContent`（无 UnityEngine 依赖）控制棋盘/数值/敌人/楼层/升级池；`game_content_validate` 校验；`game_context_export` 生成可选只读 `.game-harness/context/project-context.json/.md` |
| V0.7.3 inspect 只读诊断与 RoboDash | 纯静态扫描场景/预制体结构、缺失脚本、未解析 GUID、asmdef 引用、构建配置与 JSON 解析问题（单文件 8 MB / 总 96 MB / 80,000 `.meta` 上限并提示截断）；MIT 工程 `RoboDash` 仓库外副本跑通 `inspect → reference-study → unity_compile → 最小夹具 EditMode 1/1 → unity_build_windows`，边界（旧 `TilemapCollider2D` 场景打开崩溃、GUID 提醒）见 `docs/CROSS_PROJECT_VALIDATION.md` |
| V0.7.2 APK 只读清点与开源调研 | `lib/apk.mjs` 零依赖读取 AndroidManifest 包信息/引擎指纹/Unity 版本/metadata 版本/程序集名称/ABI/资源体积，不反编译、不脱壳、不提取资源；3 个用户提供的真实 APK 在仓库外验证（1 个 Cocos2d-x、2 个 Unity IL2CPP 2022.3.62）。`docs/advanced/OPEN_SOURCE_REFERENCES.md` 记录 awesome-unity / Mindustry / jynew 的许可边界与借鉴结论 |
| 外部工程与 Mono 构建验证 | `docs/CROSS_PROJECT_VALIDATION.md`：`UnityPlayground`（MIT，inspect/REA/compile/桥 + 自动补装 `BuildGame.cs` 后构建，0/0 测试被拒判）；`UnitySystemsShowcase`（MIT，VContainer 改同版本本地包、测试源码未改）EditMode **85/85**；`Daggerfall Unity` 外部 Mono 构建 REA 6/6 程序集；`RoboDash`（MIT，inspect/REA/compile/夹具 1/1/build + 旧场景边界）；`RedRunner`（MIT，Unity 6，inspect/REA/compile/夹具 2/2/build/27 桥动作/签名账本；V0.7.16 外部副本复验 V0.7.13–V0.7.16 的材质读写、网格几何/拓扑编辑、场景/资产预览与渲染器材质槽动作，T6 done；V0.7.17 复验 `set_mesh_attributes / set_mesh_vertices / get_mesh include_geometry`，T7 done；V0.7.18 复验参数化预览（自定义相机/光照/透明背景），T8 done；V0.7.19 复验非可读模型网格复制、编辑、碰撞体引用刷新与透明预览，T9 done；V0.7.20 复验预制体读取、13 步批处理编辑、失败不落盘与透明预览，T10 done；V0.7.21 复验动画片段读取、场景动画采样与透明资产预览，T11 done；V0.7.22 复验 Play Mode 运行态预览，T12 done；V0.7.23 复验 UI 画布、元素层级与布局查询，T13 done；二进制资源边界）；真实 Claude Code MCP 只读工具与错误路径已实测 |
| RollBall 同源样本组 | 基础 `examples/probes/roll-ball` 与 `templates/rollball-3d`：EditMode 7/7、构建、`-rb-smoke`、窗口渲染/移动/超时失败遮罩。四个同源变体各只新增一项能力证据（`meta-save` 存档、`tool-layer` 桥动作/`CS0103` 诊断、`art-pipeline` 6 种程序化网格、`reference-unity-study` REA 分析），**不再并列展示 N/N** |
| REA JS 参考闭环 | `rea-agents@6.0.0` 分析自建 `examples/probes/reference-js` 成功；据此写行为规格与验收用例，**11/11** 通过 |
| 旗舰示例 GridRun | `examples/first-slice/UnityProject`：V0.7.10 真实 `unity_editmode_tests` **24/24 通过**（含 `GridContentTests` 严格 token 用例）、Windows 构建 passed 并校验打包场景 1 个；2 条真人试玩记录（V0.3 fun 2/5、V0.5 10 层通关 fun 3.5/5），G3 仍需 3 次试玩 |
| 强代理模式 | `mode: "free"` 放宽 WIP/P0 与阶段门硬约束；模式切换入口只在用户 CLI（`game-harness mode guided|free`），`project.json` 位于工作区，`mode_policy: "user_only"` 是流程约束与工具侧校验而非 OS 隔离；`free` 下任务 `done` 仍必须引用可回查的通过 job 证据 |

## Unity 工具层

不是只靠提示词告诉模型“怎么写 Unity”，而是把模型最需要的操作做成可执行工具，由 DSH / MCP / CLI 共用：

| 工具 | 作用 | 实现边界 |
| --- | --- | --- |
| `game_unity_inspect` | 只读扫描 Unity 版本、包/Test Framework、场景/预制体/材质/脚本、asmdef 引用、构建场景与桥/构建脚本状态；静态诊断结构、缺失脚本、未解析 GUID、构建配置与 JSON 解析问题；二进制序列化场景/预制体/Build Settings 显式标未解析、不伪造空结构 | 直接读 `ProjectSettings`、`manifest.json`、`packages-lock.json`（Test Framework 回退）、`Assets` 与 `.meta` 索引，不启动 Unity、不改工程；二进制资源只做字节级识别与计数，需要层级/构建场景用编辑器桥 `get_hierarchy` / `project_info`；超限时提示截断 |
| `game_unity_editor` | 受控编辑器桥（**37 动作**）：`project_info`、`list_assets`、`get_hierarchy`、`create_scene`、`add_object`、`add_objects`、`set_object`、`delete_object`、`instantiate_prefab`、`get_component`、`add_component`、`set_component`、`remove_component`、`create_material`、`get_material`、`set_material`、`get_mesh`、`set_mesh`、`set_mesh_attributes`、`set_mesh_vertices`、`set_mesh_topology`、`copy_mesh_to_asset`、`sync_mesh_references`、`get_prefab`、`edit_prefab`、`get_animation_clip`、`set_animation_clip`、`capture_preview`、`capture_runtime_preview`、`create_prefab`、`get_renderer_materials`、`assign_material`、`set_build_scenes`、`create_procedural_mesh`、`create_ui_canvas`、`add_ui_element`、`get_ui_layout` | 每次动作启动一次 Unity 批处理，经 `GAME_HARNESS_BRIDGE_REQUEST/RESPONSE` 传 JSON；桥文件只补缺失不覆盖，调用前按 `BridgeVersion >= 0.7.23` 与动作存在性检查，不满足报 `BRIDGE_OUTDATED`。`add_objects` 1–200 项，`primitive`/`mesh_path`/`prefab_path` 三选一互斥，按数组顺序解析父对象，整批预校验、失败不保存、成功保存一次；`set_object` 改名称/局部变换/父级/激活；`instantiate_prefab` 保留链接；组件动作基于 `SerializedObject` 顶层简单字段，禁止增删 `Transform`/`RectTransform`；材质动作基于 `ShaderUtil` 属性表，`get_material` 最多返回 256 项并带 `properties_truncated`，`set_material` 单次最多 64 项、整批校验后保存一次（`.mat` 资产，不动 shader，不含数组/纹理数组/实例覆写）；网格动作要求 `Assets/` 下可读 `.asset` 网格，几何采样上限 128 顶点/128 三角形；`set_mesh` 只做整体变换与法线/切线重算；`set_mesh_attributes` 整组写入或清除法线/切线/UV/顶点色（长度必须匹配顶点数，法线/切线方向单位化并校验，失败不落盘）；`set_mesh_vertices` 替换顶点并可选重建子网格/索引（1–65536 顶点，顶点数变化必须传 `submeshes` 且旧属性会被清空并返回 `dropped_attributes`，索引越界拒绝）；`set_mesh_topology` 只重建子网格/拓扑并可选重算法线/切线，不改顶点位置/属性、无跨调用事务；`copy_mesh_to_asset` 将模型/`.asset` 单个网格复制为可读 `.asset`（不覆盖已有目标除非 `overwrite: true`，临时开启 `ModelImporter.isReadable` 并在复制后恢复，不改源模型）；`sync_mesh_references` 按场景重载并刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用（可限定 `object_path` / `mesh_path`，失败/跳过无资产路径引用计数返回）；`get_renderer_materials` 读取对象 `Renderer` 的材质槽路径（空串为空槽）与网格子网格数，`assign_material` 支持单槽 `material_path`（写入 `sharedMaterial`，多子网格只改首槽）或整组 `material_paths`（最多 16 项、数量必须等于子网格数，整组写入 `sharedMaterials`），两者互斥；`capture_preview` 只输出 PNG 预览（场景/资产），支持自定义相机/正交取景、预览主光/环境光覆盖与透明背景 RGBA，临时对象不保存场景，不支持序列帧或视频；`get_prefab` 只读列出 `.prefab` 内层级/组件/材质槽与包围盒，`edit_prefab` 在临时 Prefab Contents 上批处理增删改名/局部变换/父级/组件字段/材质槽（最多 100 步，对象路径须含根对象名，禁删根，任一步失败不落盘，全部成功只保存一次；不支持预制体 override 合并、变体、嵌套 prefab 新增或预制体阶段 UI，跨调用无事务回滚）；`get_animation_clip` 只读列出 `.anim` 的 Transform 标量曲线/关键帧，`set_animation_clip` 整体创建或替换 Transform `localPosition/localRotation/localScale` 标量曲线（1–24 组、每组 1–256 帧、总 4096 帧、总 64 条标量绑定，整批校验后一次保存，失败不落盘；不编辑 Animator Controller、骨骼/BlendShape/事件轨道），`capture_preview` 动画采样仅按 Transform 曲线评估姿态并在渲染后恢复原姿态、不保存场景或资产；`capture_runtime_preview` 在真实 Play Mode 中等待 `wait_frames` 后截图并返回运行态快照（对象数、游戏/真实耗时、Console 错误摘要），桥省略 `-quit` 并以图形模式启动，截图后退出进程结束 Play Mode、不保存场景，不支持输入模拟/视频；UI 动作 `create_ui_canvas` 创建 Screen Space Overlay Canvas + CanvasScaler + GraphicRaycaster 并按需创建唯一 EventSystem（常量/缩放两种缩放模式，默认 1920×1080 match 0.5），`add_ui_element` 对 empty/panel/image/text/button 做 1–100 项批量层级与锚点/颜色/文本/按钮/布局组搭建（整批校验失败不落盘、成功保存一次），`get_ui_layout` 只读返回 Canvas 配置与布局计算后的世界/屏幕矩形（要求工程安装 `com.unity.ugui`，脚本以 `GAME_HARNESS_UGUI` 条件编译并在缺包时降级报错；不生成美术/字体资产、不处理 TextMeshPro 高级排版、不做运行时点击交互测试）；无相机时临时自动相机、`background_color` 与 `wait_frames=0` 仅由单测覆盖，未单独真实截图验证 |
| `game_unity_diagnose` | 解析 job 日志与本任务隔离的 `test-results/editmode-<jobId>.xml` 或 `playmode-<jobId>.xml`：编译错误文件/行号/错误码、失败测试、测试统计与平台、构建失败与成功标记、打包场景清单、内容加载/回退信号 | 不读共享 `editmode.xml`、不用 mtime 兜底；`ok` 需 job passed、exit=0、日志非空、无编译/通用错误、测试 XML 全通过且 `platform` 与预设匹配（构建还需 `[GameHarness] Windows build scenes (N)` 与数量一致），内容回退判不通过 |
| `game_art_inspect` | 统计模型/程序化网格/贴图/材质/音频/动画，读取 PNG/JPEG 尺寸与部分 `.meta`，检查 `ArtIncoming/` 队列与素材台账，给出美术路线（含可选 Sculta） | 只读；`.blend` 仅提醒导出 FBX/GLB |
| `game_sculta_status` | 检查可选 Sculta：原生二进制（`SCULTA_BIN`/`sculta_bin`/PATH）须 `--version` 报告 `0.4.7`，PATH 不兼容回退 npx，显式不兼容报错；npx 固定 `sculta-3d@0.4.7`；列出内置 recipe | 不自动安装、不捆绑、不复制 GPL-3.0-or-later 源码或二进制 |
| `game_sculta_generate` | 调独立进程 Sculta，支持内置 `recipe`（8 个原创 MIT 模板脚本）或 `script`/`script_path` 生成硬表面低模；校验 `--json` 水密/几何统计，写 OBJ/预览 PNG/源脚本/报告到 `SourceArt/Sculta/`，默认复制 OBJ 到 `UnityProject/Assets/Art/Sculta/`（可 `include_glb`） | `script_path` 限 workspace 内 realpath 且 `.sculta` 后缀；同名目标默认拒绝，`overwrite: true` 先备份 `.bak-<时间戳>`；OBJ 无 UV/法线，Z-up 需 Unity `rotation: [-90,0,0]`；不替代 Blender/有机建模 |
| `game_reference_study` | **REA 参考拆解**：识别 Unity 源码工程 / Unity Mono 构建 / JS 应用 / `.apk`，生成 `REFERENCE_STUDY.md`、`study.json`（Mono 构建另含原始 REA 证据）；强制 `authorized: true` | 只分析有权分析的参考对象；不复制源码/素材；不提供破解/去 DRM/绕过付费/广告/授权；APK 只读清点且防 zip-bomb，不反编译/脱壳/提取资源 |

说明与边界：

- 目前是“窄而硬”的原语，不是通用 Unity C# 执行沙盒：桥支持固定动作集合，复杂逻辑仍走 `game_custom_run` 或直接写 C#/Editor 脚本；强模型上限不被限制。
- 批处理每次新进程，`add_object / add_objects / set_object / delete_object / instantiate_prefab / get_component / add_component / set_component / remove_component / assign_material / create_prefab / get_hierarchy` 等应显式传 `scene_path`；一次布置多件道具/关卡模块用 `add_objects`，调整已有对象用 `set_object`，复制已有预制体用 `instantiate_prefab`；组件字段先用 `get_component` 查准字段名与类型再用 `add_component / set_component` 写入；材质先用 `get_material` 查 shader、属性名与类型，再用 `set_material` 写入（ShaderLab 旧式 `Int` 按 `float` 读写；真正的 `Integer` 按 `int` 读写；`texture` 的 value 为 `Assets/` 贴图路径、空串或 null，可附 `scale`/`offset`；`keywords` 是替换语义）；网格先用 `get_mesh` 读摘要/几何（`include_geometry: true` 只取前 128 顶点/三角形索引及法线/切线/UV/顶点色采样），再用 `set_mesh` 做整体缩放/平移、绕序反转或重算法线/切线，已有切线的网格非均匀缩放时必须同时 `recalculate_tangents: true`；改属性用 `set_mesh_attributes`（整组平铺数组或 `clear_attributes`），增删顶点/重排索引用 `set_mesh_vertices`（`vertices` 平铺 xyz，顶点数变化必须同传 `submeshes`），只重建子网格/拓扑用 `set_mesh_topology`；遇到不可读模型先用 `copy_mesh_to_asset` 复制成可读 `.asset`（`source_path` → `asset_path`，可选 `mesh_name`/`mesh_index`/`overwrite`）再编辑，编辑后用 `sync_mesh_references` 按 `scene_path` 刷新场景中的网格/碰撞体引用；需要直观检查场景或资产用 `capture_preview`（场景/资产二选一，输出 PNG 到 workspace 内，只作预览、不改工程；可传 `camera_position/camera_target/camera_fov/camera_up/camera_orthographic` 自定义取景，`light_*`/`ambient_color` 控制预览光照，`transparent_background: true` 输出透明 RGBA PNG）；对象材质槽先用 `get_renderer_materials` 读取，再用 `assign_material` 赋单个 `material_path` 或整组 `material_paths`（数量必须等于网格子网格数，按顺序对应 `sharedMaterials`）；预制体资产先用 `get_prefab` 读 `prefab_hierarchy`、材质槽与包围盒（返回对象路径含根对象名），再用 `edit_prefab` 传 `prefab_path` 与 `steps`（`op` 为 `add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material`），步骤按顺序在同一个临时 Prefab Contents 上执行，失败不保存；组件属性可用 `properties` 数组与顶层组件动作同形，`object` 引用支持 `Assets/` 资产或预制体内对象完整路径；动画片段先用 `get_animation_clip` 读 `animation_curves`（路径相对采样根对象，空串为根对象），再用 `set_animation_clip` 传 `curves` 整包创建或替换 `.anim`（每组 `{ path, property, keys }`，`localRotation` 用四元数 `x,y,z,w`，`interpolation` 默认 `linear`，整批校验失败不落盘）；预览动画姿态用 `capture_preview` 传 `animation_clip_path` + `animation_time`，场景预览必传 `animation_object_path`，资产预览仅支持 prefab/model 且省略目标路径表示根对象，采样后恢复姿态且不保存场景/资产；运行态预览用 `capture_runtime_preview`（`scene_path` 必传，可传 `wait_frames`、`camera_path`、`width`/`height`、`output_path`、`background_color`），在真实 Play Mode 截取等待帧后的画面并返回对象数/时间/Console 错误摘要，退出即结束 Play Mode、不保存场景（无相机自动相机、`background_color` 与 `wait_frames=0` 尚未单独真实 Unity 验证）。UI 画布与布局先用 `create_ui_canvas` 在已有场景创建画布（默认 Screen Space Overlay，自动加 `CanvasScaler`、`GraphicRaycaster`，按需创建唯一 `EventSystem`；`ui_scale_mode` 为 `constant_pixel_size` 或 `scale_with_screen_size`，常量模式传 `ui_scale_factor`，缩放模式传 `ui_reference_resolution` 与 `ui_match_width_or_height`，跨模式专属字段会被拒绝），再用 `add_ui_element` 按 `canvas_path` 批量添加 empty/panel/image/text/button（1–100 项，父级须为画布或已有/本批靠前元素，支持锚点预设与 stretch、`anchor_min/anchor_max/pivot/anchored_position/size_delta`、颜色、文本/字号/对齐、按钮 `interactable` 与 horizontal/vertical/grid 布局组，整批校验失败不保存），最后用 `get_ui_layout` 只读核对 Canvas/元素层级、RectTransform 数值与计算后的世界/屏幕矩形（依赖工程已安装 `com.unity.ugui`，不生成美术/字体资产、不做 TextMeshPro 高级排版或运行时点击交互测试）。
- 桥文件自举只补缺失：旧工作区不会自动升级，调用前 `assertBridgeActionSupport` 会按 `BridgeVersion` 拒绝旧桥；请从 `templates/rollball-3d/Assets/GameHarness/Editor/HarnessBridge.cs` 或 `templates/unity-slice/...` 更新（目前仓库内 17 份桥：4 模板 + 13 探针，哈希一致；每份对应 asmdef 均带 `GAME_HARNESS_UGUI` 条件编译）。
- 构建脚本自举：`unity_build_windows` 缺少 `BuildWindows` 时自动补装通用 `Assets/GameHarness/Editor/BuildGame.cs`，已有同名类但缺方法抛 `BUILD_HELPER_CONFLICT`。`BuildGame.cs` **只构建 `EditorBuildSettings` 中 enabled 且磁盘存在的场景**；没有任何启用场景或启用场景文件缺失直接失败并提示先 `set_build_scenes`，不再自动发现 `Assets` 全量场景或建占位场景；诊断要求日志 `[GameHarness] Windows build scenes (N)` 数量与列表一致。默认输出 `Builds/Windows/GameHarness.exe`（`GAME_HARNESS_BUILD_DIR` 可覆盖目录）。
- 证据纪律：`game_task_update` / `game_gate_set` 的 `evidence` 必须包含真实 `job_id`；工具回查签名、状态/退出码、日志与 XML 摘要、XML 平台、时间顺序、跨任务复用与数字声明；验收文本提到 `EditMode` 时必须提供通过的 `unity_editmode_tests` 证据，提到 `PlayMode` 时必须提供通过的 `unity_playmode_tests` 证据，两者都提到则两项都要有，只写“测试”时任一测试预设通过即可。HMAC 密钥默认 `~/.game-harness/ledger.key`（`GAME_HARNESS_LEDGER_KEY_FILE` 可覆盖），属于防误改/防手写而非 OS 隔离；旧版无签名 job 不被接受。
- 模式策略：`project.json` 记录 `mode_policy: "user_only"`；`game_project_update` 不暴露 `mode`，`game_project_init` 非用户传 `free` 报 `MODE_USER_ONLY`；切换入口由用户在 CLI 执行 `game-harness mode guided|free`。`project.json` 仍在工作区，这属于流程约束与工具侧校验，不能宣称强隔离。
- 后台任务：每个 job 独立监管进程写状态，含 `pid` / `timeout_ms` / `test_results_path` / `tests` 快照 / `log_sha256` / `integrity`；超时标 `timed_out`、取消标 `cancelled`，都终止进程树并释放锁。启动锁只锁 harness 自己发起的引擎预设与桥任务（`unity:<abs project path>`），`game_custom_run` 直接调 Unity 不经过锁。CLI 启动任务立即返回。
- 非 DSH 客户端除 40 个工具外，还能通过 MCP `resources/read`（`game-harness://skill/game-harness`）与 `prompts/get`（`game-harness-workflow`）拿到同一份操作规范。

## 示例切片：GridRun（格子肉鸽）

`examples/first-slice/UnityProject`（以及同步后的 `templates/unity-slice`）是一套可直接玩的占位 UI 回合制格子肉鸽：

- **规则**：6×6 网格、10 层；初始 HP 20 / 攻击 3、每层清场走出口回复 4 HP；史莱姆与重甲兽随楼层成长；第 10 层清场走出口获胜，HP 归零失败。
- **回合**：移动或等待后敌人行动；相邻敌人攻击，否则朝玩家靠近；撞向敌人即攻击并消耗回合。
- **升级**：到达出口三选一（当前 6 种：锋利边缘 +2 攻、重击 +3 攻 -3 生命上限、铁皮身躯 +5 生命上限并回复 5、深呼吸回复 12、战斗节奏 +1 攻 +3 生命上限、吞噬击杀回复 2）；GDD 另列 14 条未实现设计候选。
- **反馈**：右栏敌人摘要固定多行（5 敌不压住“行动日志”标题）；伤害飘字、受击/击杀描边闪烁、轻微震屏、低血警示、清场提示；结算显示历史最佳与本地新纪录（`Application.persistentDataPath/gridrun-meta.txt`）。
- **操作**：方向键 / WASD 或点击相邻格移动，`Space` 等待，数字键 `1–3` 选升级，`R` 重开。
- **入口**：`examples/first-slice/UnityProject/Builds/Windows/GameHarness.exe`（1280×720，`GameBootstrap` 自动启动）。
- **账本**：`.game-harness` 的 T1/T2/T3 全部 done 且带 V0.7.10 签名 job；G0/G1/G2/G4 passed，G3（真人试玩 2/5）与 G5 保持 pending，见 `docs/design/GDD.md`、`docs/design/DECISIONS.md`、`docs/qa/PLAYTESTS.md`。

## 第二底板：塔防切片（`tower`）

`templates/tower-slice/` + `examples/tower-slice/`：俯视角 2D 网格塔防（12×8 地图、6 个 waypoint 固定路径、3 种塔、3 种敌人、5 波 37 敌人）。规则层 `TowerRun.cs` 零 UnityEngine 依赖，EditMode 测试 13/13；`-gh-smoke` 输出 `[GameHarness] tower-smoke-ok ... towers=3 enemies=3 waves=5 ...`；Studio `/api/state` 对塔防显示 `template:"tower"` 且默认内容阶段停在「能玩了」，改了 `tower-content.json` 后进入「有内容了」。详见 `docs/tower.md`。

## 3D 物理模板：RollBall（能力探针）

`examples/probes/roll-ball` 验证 Unity 3D 物理路线，并抽象为 `templates/rollball-3d`：

- **玩法**：45 秒内控制蓝色球收集 6 个光球，红色追猎者会追击并造成伤害；3 HP 归零或超时失败，收集全部光球获胜，`R` 重开；
- **结构**：`RollBallRules` 纯规则（EditMode 7/7），`RollBallGame` 运行时用 primitive 搭建 3D 场景、Rigidbody 移动、触发器拾取、失败/胜利遮罩；`templates/rollball-3d` 与 `examples/probes/playmode-tests` 另带 PlayMode 运行时测试夹具（2/2，`unity_playmode_tests`）；
- **坑点修复**：构建后 Standard shader 被剔除导致洋红，改为 `Resources/RuntimeColor.mat` 克隆材质；相机偏移/FOV 调整；追猎者碰撞体禁用，使用 trigger + 距离兜底拾取；
- **模板选择**：`game-harness scaffold --template grid|rollball` 或工具 `game_unity_scaffold({ template })`，已有工程不覆盖；不要在同一 UnityProject 混用两套启动逻辑。

## 软件版（CLI + MCP）

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"

node bin/game-harness.mjs doctor
node bin/game-harness.mjs doctor --fix --workspace "D:\MyGame"
node launcher/launcher-core.mjs status            # 启动器体检（或双击 launcher\GameHarnessLauncher.cmd）
node bin/game-harness.mjs init --workspace "D:\MyGame" --name "我的游戏" --genre "3D 物理" --core-loop "滚球收集"
node bin/game-harness.mjs mode guided --workspace "D:\MyGame"   # 用户在终端切换模式
node bin/game-harness.mjs scaffold --workspace "D:\MyGame" --template rollball
node bin/game-harness.mjs inspect --workspace "D:\MyGame"
node bin/game-harness.mjs editor create_scene --workspace "D:\MyGame" --json '{"scene_path":"Assets/Demo/Demo.unity","include_default_objects":true}'
node bin/game-harness.mjs preset unity_editmode_tests --workspace "D:\MyGame" --timeout-ms 1800000
node bin/game-harness.mjs preset unity_playmode_tests --workspace "D:\MyGame" --timeout-ms 1800000
node bin/game-harness.mjs wait <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs diagnose <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs cancel <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs status --workspace "D:\MyGame"
```

常用命令：

| 命令 | 作用 |
| --- | --- |
| `doctor [--fix] [--workspace <dir>]` | 探测 Unity Hub / Unity Editor 与项目路径；`--fix` 补齐缺的东西（`~/.game-harness`、docs 目录、编辑器桥/打包脚本、整套默认底板），不改已有文件 |
| `init --name ... [--mode guided\|free]` | 由用户初始化 `.game-harness`、GDD、范围卡、AGENTS.md；模式后续由用户用 `mode` 切换 |
| `mode <guided\|free>` | 仅用户：切换项目模式并刷新 `AGENTS.md`；工具不提供代理改模式入口 |
| `scaffold [--template survivor\|tower\|grid\|rollball]` | 套用 Unity 模板（默认 `survivor` 新旗舰；`tower` 第二底板塔防；`grid` 旧夹具；含 `HarnessBridge.cs` 与 `BuildGame.cs`，不覆盖已有文件） |
| `inspect` | 只读检查 Unity 工程结构并做静态诊断 |
| `editor <action> --json '<args>'` | 调用受控 Unity Editor 桥（37 动作：列资源/读层级/场景对象与组件/材质创建与属性读写/网格读取、几何与拓扑/属性与顶点编辑/非可读网格复制与场景引用刷新/预制体资产读取与批处理编辑/动画片段读写/场景与资产预览截图及动画采样/Play Mode 运行态预览/渲染器材质槽读写/预制体/程序化网格/UI 画布与布局构建） |
| `diagnose [jobId]` | 解析本任务隔离日志、EditMode/PlayMode XML（含平台校验）、内容信号与打包场景为结构化诊断；缺 XML 或平台不符标未验证/未通过 |
| `content-validate [--file <path>] [--workspace <dir>]` | 校验内容文件：自动找 `survivor-content.json` / `grid-content.json`（都有就都校验）；grid 仍 token 级严格（拒绝重复键/小数/指数），survivor 按与 C# 同套规则校验字段/范围/引用/重复键；失败退出 1 |
| `intent list` / `intent <tune_wave\|add_enemy\|add_upgrade> --json '<参数>' [--no-unity] [--no-shot]` | 意图动词：自动快照 → 改内容 → 校验 → EditMode 测试 → 打包 → 截图，失败自动回滚（`docs/intents.md`） |
| `knobs [--json]` | 割草幸存者「人话旋钮表」：玩家说法 → 数据字段 → 范围 → 默认值（39 个） |
| `context-export [--stdout]` | 生成可选项目上下文快照 `.game-harness/context/project-context.json/.md` |
| `art-inspect [--incoming-dir ArtIncoming]` | 美术资产、程序化网格、导入队列检查与路线建议 |
| `sculta status [--check-version]` | 检查可选 Sculta 是否可用（原生须 0.4.7，否则回退 npx）、许可说明并列出内置 recipe |
| `sculta recipes` | 列出 8 个内置 Sculta 硬表面道具配方 |
| `sculta [name] --recipe <recipe> [--glb] [--no-import] [--overwrite]` | 用内置配方生成低模 OBJ/预览/源脚本；省略 name 默认取 recipe 名 |
| `sculta <name> --script-file <file> [--glb] [--no-import] [--overwrite]` | 用 workspace 内 `.sculta` 脚本生成低模；同名默认拒绝，`--overwrite` 备份后覆盖 |
| `rea-analyze <dir> --authorized` | 用 REA 6.0.0 生成参考 JS 应用的证据与摘要（输出在参考目录之外） |
| `reference-study <ref> --authorized [--output-dir <dir>]` | REA 参考拆解：Unity 源码工程、Unity Mono 构建、JS 应用或 `.apk`（APK 只读清点） |
| `preset <name> [--timeout-ms N]` | 后台运行 `unity_compile / unity_editmode_tests / unity_playmode_tests / unity_build_windows / unity_open`；省略超时时批任务默认 30 分钟、`unity_open` 不超时 |
| `wait <jobId>` / `jobs` / `cancel <jobId>` | 等待并看日志尾部 / 列出历史任务 / 取消并终止进程树释放锁 |
| `tool <name> --json '<json>'` | 调用任意工具（含 `game_custom_run` 任意命令） |
| `snapshot create/list/latest/restore <seq>` | 存/列/看/回退快照（`.game-harness/snapshots/<seq>/`，回退前自动保存当前状态并校验摘要） |
| `playtest add --fun <1-5> [...]` / `playtest list` | 记一条 4 问试玩（写 `playtests.json`）/ 列出 |
| `version add --title ... --summary ...` / `version list` / `version show [seq]` | 写 1–3 条人话版本摘要（自动存快照）/ 列出 / 看与上一版的 diff |
| `studio [--port <端口>] [--no-open] [--timeout-ms <毫秒>]` | 起本机网页面板：我的游戏 · 第 N 版 / 截图对比 / 一键试玩计时 / 回到上一版 / 许愿池 / 一句话收件箱 / 「按我说的改一轮」（后台 AI 回合，`POST /api/round/run`；`docs/studio.md`） |
| `module list/info/add/configure/disable/enable/remove` | 模组：列出/看参数/装/调参/关/开/卸（`--json '<参数>'`、`--no-unity`、`--workspace`）；装/卸/调参后自动跑 EditMode + 打包并写版本摘要，失败回滚（`docs/modules.md`） |
| `mcp --workspace <dir>` | 启动 MCP stdio 服务器，给任意 MCP 客户端接入 |

REA 参考拆解（只对有权分析的参考对象使用；`--authorized` 必填）：

```powershell
node bin/game-harness.mjs rea-analyze examples/probes/reference-js --authorized --output-dir examples/probes/reference-js-analysis/generated
node bin/game-harness.mjs reference-study "C:\Refs\SomeOpenSourceUnityGame" --authorized --output-dir "C:\Refs\out\some-project"
node bin/game-harness.mjs reference-study "C:\Refs\SomeGame\Builds\Windows" --authorized --output-dir "C:\Refs\out\some-build"
node bin/game-harness.mjs reference-study "C:\Refs\sample.apk" --authorized --output-dir "C:\Refs\out\sample-apk-study"
```

美术与可选 Sculta：

```powershell
node bin/game-harness.mjs art-inspect --workspace examples/probes/art-pipeline
# 可选 Sculta 硬表面低模（不随 Game Harness 分发；可用原生 0.4.7 二进制或 npx 按需运行）
node bin/game-harness.mjs sculta status --workspace <workspace> --check-version
node bin/game-harness.mjs sculta recipes
node bin/game-harness.mjs sculta Crate --recipe crate --workspace <workspace>
node bin/game-harness.mjs sculta Crate --workspace <workspace> --script-file custom/Crate.sculta --overwrite
```

MCP 客户端配置示例见 `docs/MCP_SETUP.md`。核心原则是**适配器很薄、核心不锁死**：任何 AI 都可以只把 Game Harness 当“Unity 执行器 + 证据账本”，也可以完全不用它的流程。

## DeepSeek Harness 插件

项目本身是 DSH bundle（`package.json` 的 `dsh.bundle.patch` → `cordis.patch.yml`）。安装前确保 PATH 中有 `pnpm`（
pm install -g pnpm`）：

```powershell
npx -y @deepseek-ai/dsh plugin --profile web add "C:\Users\admin\Documents\game-harness"
npx -y @deepseek-ai/dsh web
```

启动后会话中有 40 个 `game_*` 工具与 `game-harness` 技能。DSH 插件只是 `lib/tools.mjs` 的薄适配器，与软件版共用完全相同的实现。

## 两种运行模式：不限制强 AI 的上限

| 模式 | 适合谁 | 规则 |
| --- | --- | --- |
| `guided`（默认） | 弱/中型代理、需要防跑偏 | 阶段门推进；一次只做一个 P0；`done` 需可回查的 job evidence；阶段门 `passed` 需可回查的 job evidence |
| `free` | 强代理、想自由发挥 | 阶段门、范围卡、P0/`doing` 上限只是可选账本，不再因 WIP 或阶段门无证据而抛错；可并行、可扩展、可跳过流程；但任务 `done` 仍必须引用真实通过、可回查的 job 证据 |

- 模式由用户在初始化时选择（终端 `init --mode free`），之后由用户执行 `game-harness mode guided|free` 修改；工具不提供代理改模式入口：`game_project_update` 不含 `mode`，非用户 `game_project_init` 传 `mode: "free"` 报 `MODE_USER_ONLY`，报错文案不会引导代理切 `free`。`project.json` 位于工作区，`mode_policy: "user_only"` 是流程约束与工具侧校验，不是 OS 权限隔离。
- `AGENTS.md` 受管块随模式更新，`free` 模式写明“不限制代理的架构、功能范围与任务并行”，同时注明 `done` 仍要真实 job 证据。
- 逃生口 `game_custom_run` 不设命令白名单（command + args 直接启动，不经 shell；需要 shell 用 `cmd /c` 或 `powershell`），仍保留后台 job、日志、超时与取消；它直接调用 Unity，不受 harness 启动锁约束。
- 后台任务由独立监管进程管理：启动后立即返回 `job id` 与 `pid`；`game_job_cancel` 或 CLI `cancel` 可取消，超时标 `timed_out`；`game_job_wait` 一次拿到最终状态与日志尾部。
- 核心逻辑不依赖 DSH，MCP 让更多 AI 客户端可接入；后续可再加 GUI 安装包或桌面壳，而不动核心。

## 工具（40 个，DSH / MCP / CLI 共用）

| 工具 | 作用 |
| --- | --- |
| `game_project_init` | 初始化项目账本、GDD、范围卡、AGENTS.md（引擎仅 `unity`；`mode` 由用户初始化选择，代理传 free 被拒） |
| `game_project_get` | 读取模式、范围卡、阶段门、任务摘要 |
| `game_project_update` | 更新 `editor_path`、Unity 工程路径、核心循环（不含 `mode`） |
| `game_engine_status` | 探测 Unity Hub / Unity Editor（当前不支持 Unreal） |
| `game_unity_scaffold` | 套用已验证 Unity 模板：`survivor`（默认）、`tower`（第二底板塔防）、`grid` 或 `rollball`（含编辑器桥与构建脚本，不覆盖已有文件） |
| `game_unity_inspect` | 只读检查 Unity 版本、包、场景/预制体/材质/脚本、asmdef 与构建场景，并给出静态诊断；二进制资源标未解析不报 0 对象 |
| `game_unity_editor` | 受控 Editor 桥（37 动作）：场景/对象/批量对象/对象编辑与预制体实例化/组件增删与字段读写/材质创建与属性读写/网格读取、几何与拓扑/属性与顶点编辑/非可读网格复制与场景引用刷新/预制体资产读取与批处理编辑/动画片段读写/场景与资产预览截图及动画采样/Play Mode 运行态预览/渲染器材质槽读写/预制体/程序化网格/UI 画布与布局构建/构建场景 |
| `game_unity_diagnose` | 解析 job 日志、本任务隔离的 EditMode/PlayMode XML（含 platform 校验）、内容加载信号与打包场景清单；缺 XML、平台不符或 `tests === null` 判未验证/失败 |
| `game_art_inspect` | 美术资产与导入队列检查：模型/程序化网格/贴图尺寸/音频/材质/台账/路线建议 |
| `game_content_validate` | 自动识别并校验内容文件：`survivor-content.json`（字段/范围/引用/重复键，与 C# 同规则）或 `grid-content.json`（字段/范围/引用/楼层覆盖/容量/升级池，拒绝重复键和小数/指数 token） |
| `game_context_export` | 可选导出 `.game-harness/context/project-context.json/.md`；`write: false` 只返回 Markdown |
| `game_sculta_status` | 检查可选 Sculta（GPL-3.0-or-later 外部工具）：原生须报告 0.4.7，否则回退 npx 固定版本；不安装、不捆绑；列出 8 个 recipe |
| `game_sculta_generate` | 调独立进程 Sculta，按内置 `recipe` 或 workspace 内 `.sculta` 脚本生成硬表面低模 OBJ/PNG/源脚本/报告；默认拒绝覆盖，`overwrite: true` 先备份 |
| `game_reference_study` | REA 参考拆解：Unity 源码工程 / Unity Mono 构建 / JS 应用 / APK 只读清点，输出报告与证据（需 `authorized: true`） |
| `game_rea_analyze_reference` | 对有权分析的本地 JS 应用生成 REA 证据摘要（`evidence.json` / `rea-summary.md`） |
| `game_task_create` / `game_task_update` / `game_task_list` | 任务板；`done` 的 evidence 必须带真实 job id 并通过签名/摘要/时效/复用/验收门槛回查，free 模式同样要求 |
| `game_gate_set` | G0–G5 阶段门；guided 下 `passed` 需已验证且晚于上次门更新的证据，free 可省略证据但提供时仍回查 |
| `game_preset_run` | `unity_compile` / `unity_editmode_tests` / `unity_playmode_tests` / `unity_build_windows` / `unity_open`；支持 `timeout_ms`，带 harness 引擎任务启动锁与按 job 隔离的 `editmode-` / `playmode-` 测试 XML |
| `game_custom_run` | 任意命令后台任务（强代理逃生口），支持 `timeout_ms`（默认 30 分钟）；直接调 Unity 不受启动锁约束 |
| `game_job_status` / `game_job_wait` / `game_job_log` / `game_jobs_list` | 后台任务查询（含 pid/超时/退出码/测试快照/日志摘要）；列表跳过遗留 spec |
| `game_job_cancel` | 取消运行中的 job，终止进程树、释放启动锁 |
| `game_playtest_add` | 追加试玩记录到 `docs/qa/PLAYTESTS.md` |
| `game_tune_wave` | 意图动词：改割草幸存者某一波的数量 / 血量倍率 / 这种怪的跑速（选波：`wave_index` 或 `enemy`+`at_second`）；快照→改→校验→EditMode 测试→打包→截图，失败自动回滚 |
| `game_add_enemy` | 意图动词：加一种新敌人并自动排一波；同上流水线 |
| `game_add_upgrade` | 意图动词：给升级三选一加一个新升级（8 种 kind，自动写人话说明）；同上流水线 |
| `game_content_knobs` | 割草幸存者「人话旋钮表」39 个旋钮（中文名 → 数据字段 → 范围 → 默认值；text / json） |
| `game_survivor_sim` | 无头机器人试跑：只跑 `SurvivorBotSim` 分类的 EditMode 测试，3 个机器人（idle/normal/skilled）× 固定种子 1..10 × 300 秒，读 `.game-harness/sim/latest.json` 并校验 schema 2 门槛与 fresh（见 `docs/sim.md`）；只支持割草幸存者底板 |
| `game_round_brief` | 每轮开工输入包：未处理 inbox、当前版本摘要、最新试玩 4 问、机器人 sim（含 pass/fresh）与 stale 状态；同名 CLI `round brief`（见 `docs/studio.md`） |
| `game_inbox_done` | 把已处理的 inbox 条目标为 done（追加记录、不删原始条目）；同名 CLI `round done <id...>` |

## 开发者命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
npm test                 # 单元测试（数量以实际输出为准）
npm run check            # 语法检查（含 lib/ledger.mjs、lib/doctor.mjs、launcher/launcher-core.mjs、lib/survivor-content.mjs、lib/intents.mjs、lib/modules.mjs）
node bin/game-harness.mjs module list   # 列出内置模组（6 个；见 docs/modules.md）
node examples/probes/reference-js-analysis/acceptance-cases.mjs  # REA 行为规格 11 条验收用例
node scripts/doctor.mjs  # 探测 Unity
node bin/game-harness.mjs intent list   # 意图动词说明
node bin/game-harness.mjs knobs          # 割草幸存者人话旋钮表（见 docs/intents.md）
node scripts/golden-path.mjs all   # 黄金路径自检（真实跑内容校验 + EditMode 测试 + 构建 + smoke；见 docs/baseline.md）
node scripts/baseline-trial.mjs --case A --runs 1  # 中等模型试跑一次（claude CLI；结果追加到 docs/baseline-runs.json）
```

## 目录结构

```text
game-harness/
├─ index.mjs                 ← DSH 插件薄适配器
├─ QUICKSTART.md             ← 编程小白 6 步上手（双击启动器）
├─ launcher/                 ← 一键启动器
│  ├─ GameHarnessLauncher.cmd ← Windows 双击入口（无 Node 时引导下载并校验 sha256）
│  └─ launcher-core.mjs      ← 启动向导 + status / fix / update
├─ runtime/manifest.json     ← 推荐 Node（含 sha256）/ Unity 版本 / 模板 / AI 工具接入清单
├─ bin/game-harness.mjs      ← 软件版 CLI + MCP 入口
├─ lib/
│  ├─ tools.mjs              ← 40 个工具的唯一定义（DSH/MCP/CLI 共用）
│  ├─ mcp.mjs                ← 零依赖 MCP stdio 服务器（tools + resources + prompts）
│  ├─ harness.mjs            ← 项目/任务/阶段门/模式/试玩账本与证据准入
│  ├─ ledger.mjs             ← job 记录 HMAC 签名、日志/XML SHA256 与账本密钥
│  ├─ evidence.mjs           ← evidence 回查签名、状态、日志/XML 摘要、时效与声明比对
│  ├─ engines.mjs            ← Unity 探测、预设命令、测试 XML 模板与编辑器桥命令
│  ├─ jobs.mjs               ← 后台任务 API（pid/取消/超时/启动锁/spec 过滤）
│  ├─ job-runner.mjs         ← 每任务独立监管进程（签名、测试快照、日志摘要）
│  ├─ scaffold.mjs           ← 双模板复制与 manifest 合并
│  ├─ unity.mjs              ← Unity 工程检查、桥版本校验/调用与桥安装
│  ├─ unity-parsers.mjs      ← 纯 Unity 日志 / NUnit XML 解析与通过判定
│  ├─ unity-diagnostics.mjs  ← 按 job 隔离的 Unity 诊断（测试/内容信号/构建场景）
│  ├─ assets.mjs             ← 美术资产检查（模型/贴图/程序化网格/导入队列/路线建议）
│  ├─ sculta.mjs             ← 可选 Sculta 外部进程适配器（版本/路径/覆盖保护；不捆绑 GPL 代码）
│  ├─ apk.mjs                ← APK 只读清点（流式安全解压与上限）
│  ├─ reference.mjs          ← REA 参考拆解（Unity 源码/构建、JS 应用、APK、报告渲染）
│  ├─ rea.mjs                ← REA 6.0.0 调用 + 证据摘要 + 授权/路径边界
│  ├─ content.mjs            ← grid-content.json 严格 token 校验与 schema 约束
│  ├─ survivor-content.mjs   ← 割草幸存者内容校验（与 C# 同规则）+ 人话旋钮表 + 回写排版
│  ├─ intents.mjs            ← 意图动词（tune_wave / add_enemy / add_upgrade）与固定流水线
│  ├─ modules.mjs            ← 模组契约/目录/兼容检查/effects 应用与撤回/流水线/CLI 支撑
│  ├─ context.mjs            ← 可选项目上下文快照（.game-harness/context/）
│  ├─ doctor.mjs             ← 环境自检与修复（doctor --fix / 启动器 fix）
│  ├─ previews.mjs           ← 截图归属索引（previews/index.json）与 -gh-shot 自动截图
│  ├─ sim.mjs                ← 无头机器人试跑入口与结果格式化
│  ├─ studio.mjs             ← studio 本地网页控制台（状态推导 + API + 启停）
│  ├─ round-run.mjs          ← 「按我说的改一轮」后台 AI 回合（prompt/日志/超时/完成检查）
│  └─ studio-page.mjs        ← studio 单页 HTML（零外部资源）
├─ modules/                  ← 内置模组（每个含 module.json + tests/；6 个数据型 + 代码型示例 survivor-kill-heal，只作用于 survivor 底板）
├─ templates/survivor-slice/ ← 割草幸存者模板（默认新旗舰；含 HarnessBridge 0.7.23、BuildGame、survivor-content 与可选 ui/fx）
├─ templates/tower-slice/    ← 塔防切片模板（第二底板；俯视 2D 网格塔防 + 固定路径 + 5 波，tower-content）
├─ templates/unity-slice/    ← GridRun 2D 模板（含 MetaProgress、HarnessBridge 0.7.23、BuildGame、grid-content）
├─ templates/rollball-3d/    ← RollBall 3D 物理模板（含 HarnessBridge 0.7.23、BuildGame、EditMode + PlayMode 测试）
├─ templates/sculta-props/   ← 8 个 MIT Sculta 道具模板脚本 + recipes.json + README
├─ examples/first-slice/     ← GridRun 示例项目 + 真实签名账本（G0/G1/G2/G4 passed，G3 2/5） + 设计文档/试玩记录
├─ examples/probes/roll-ball/           ← RollBall 3D 物理基础探针
├─ examples/probes/meta-save/           ← 存档探针（复用 RollBall 模板）
├─ examples/probes/tool-layer/          ← 工具层探针（inspect/editor/diagnose + 构建 + smoke）
├─ examples/probes/art-pipeline/        ← 美术管线探针（6 程序化网格 + Showcase 场景）
├─ examples/probes/sculta-props/        ← Sculta 道具模板与批量搭建探针（8 recipe + 竞技场构建/冒烟）
├─ examples/probes/scene-edit/          ← 场景对象编辑探针（set_object/delete_object/instantiate_prefab）
├─ examples/probes/component-edit/      ← 组件字段与批量预制体探针（EditMode 8/8 + 构建/冒烟）
├─ examples/probes/playmode-tests/      ← PlayMode 测试预设探针（EditMode 7/7 + PlayMode 2/2 + 平台证据拒判）
├─ examples/probes/material-edit/       ← 材质属性读写探针（get_material/set_material、EditMode 9/9、T1 done/G0 passed）
├─ examples/probes/mesh-edit/           ← 网格读取/几何/属性/顶点/复制/引用刷新探针（get_mesh/set_mesh*/copy_mesh_to_asset/sync_mesh_references、EditMode 13/13、T1/T2/T3 done、G0 passed）
├─ examples/probes/mesh-topology-preview/ ← 网格拓扑编辑、参数化预览与渲染器材质槽探针（set_mesh_topology/capture_preview/get_renderer_materials/assign_material、EditMode 17/17、T1/T2 done、G0 passed）
├─ examples/probes/prefab-edit/          ← 预制体资产读写与批处理编辑探针（get_prefab/edit_prefab、EditMode 9/9、T1 done、G0 passed）
├─ examples/probes/animation-clip/       ← 动画片段读写与预览采样探针（get_animation_clip/set_animation_clip、场景/透明资产动画预览、EditMode 9/9、T1 done、G0 passed）
├─ examples/probes/runtime-preview/      ← Play Mode 运行态预览探针（capture_runtime_preview、移动/旋转场景、Console 错误夹具、EditMode 9/9、T1 done、G0 passed）
├─ examples/probes/ui-canvas/            ← UI 画布与布局构建探针（create_ui_canvas/add_ui_element/get_ui_layout、UiLab.unity、EditMode 9/9、T1 done、G0 passed）
├─ examples/probes/reference-unity-study/ ← REA 参考拆解报告与证据（自建 RollBall 构建/源码）
├─ examples/probes/reference-js/        ← 自建授权 JS 参考样本
├─ examples/probes/reference-js-analysis/ ← REA 摘要 → 行为规格 → 11 条验收用例
├─ docs/PLAN.md              ← 路线与验收
├─ docs/ROADMAP.md           ← V0.7.19–V0.7.23 五版工具层路线图（五版全部完成）
├─ docs/CROSS_PROJECT_VALIDATION.md ← 跨项目与自建样本验证、外部对象来源及失败边界
├─ docs/modules.md           ← 模块化：契约/内置模组与代码型示例/CLI/账本/真实 e2e 与未验证边界
├─ docs/advanced/REFERENCE_STUDY.md ← REA 参考拆解指南与合规边界（可选高级功能，已移到 advanced）
├─ docs/advanced/OPEN_SOURCE_REFERENCES.md ← 开源参考许可边界与借鉴结论（已移到 advanced）
├─ docs/sim.md               ← 无头机器人试跑：命令、JSON 字段、实测 hash 与边界
├─ docs/ART_PIPELINE.md      ← 3D 美术与资源管线（程序化/导入/CC0/Blender/Sculta）
├─ docs/ENGINE_SETUP.md      ← LTSC 安装记录与 Unity 指引
├─ docs/baseline.md          ← 第 0 步基线：3 条黄金路径 × 5 次试跑、停止线判定（原始记录 baseline-runs.json）
├─ docs/studio.md            ← studio 本地网页面板设计与实测
├─ docs/launcher.md          ← 一键启动器设计与实测记录
├─ docs/intents.md           ← 意图动词与内容校验：规则、接口、真实实测记录与边界
├─ docs/MCP_SETUP.md         ← MCP 接入示例
├─ docs/WORKFLOW.md          ← guided/free 工作流、证据与任务纪律
└─ tests/harness.test.mjs    ← 单元测试（含模组契约/流水线/兼容失败/CLI、许愿规则、模板同步守护、材质/网格/拓扑/参数化预览/网格复制与引用刷新/预制体资产/动画片段/运行态预览/UI 画布与布局动作校验、PlayMode 平台校验与二进制 inspect 边界、回退 stale/自动重建/阶段规则/截图归属/机器人试跑/启动器 bootstrap）
```

## 许可与边界

- 本项目 MIT；DSH 为 MIT；Unity 为权利人商标，本包不分发引擎或游戏素材；Unreal 不在当前支持范围。
- Sculta 为外部可选工具，许可证 **GPL-3.0-or-later**；本包不捆绑、不复制、不修改其源码或二进制，不把它列为 npm 依赖；只通过独立进程调用用户环境中的原生 `sculta`（须为适配的 0.4.7）或 
px -y sculta-3d@0.4.7`。选择“推荐下载 + 外部调用”可降低再分发/衍生作品风险，但不是法律意见或自动免责；商业发布前请自行核对 GPL 义务。
- 只分析/使用你拥有或明确获授权的参考程序；REA 只用于静态证据、行为规格与验收用例，不复制源码或素材。
- 当前参考拆解覆盖 Unity 源码工程、Unity Mono 构建（REA 读取托管 DLL 元数据）、JS 应用及 Android APK 只读静态清点；Windows IL2CPP 构建只做文件清点，不脱壳、不反编译、不提供商业游戏加密资源包解密/解包。
- 不做绕过付费墙、会员、广告、授权校验、DRM 或模型越狱的组件；个人免费版引擎的收益门槛与商用条款以官网当前条款为准。
- 本机 REA 默认锁定 `rea-agents@6.0.0`：实测 6.5.0/6.7.0 的 Windows 原生自检（私有对象 DACL）失败，7.x 要求更高 Node 22 小版本；升级 Node 或修复自检后可用 `GAME_HARNESS_REA_PACKAGE` 覆盖并重跑探针。
- 证据签名的密钥默认位于仓库外的 `~/.game-harness/ledger.key`（可 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖），不在本仓库内；签名用于防误改/防直接手写 job，不是 OS 权限隔离或远程证明，换机器或丢密钥后旧签名无法校验，需要重新运行验证。