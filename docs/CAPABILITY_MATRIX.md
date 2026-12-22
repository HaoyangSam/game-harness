# 跨项目能力验证矩阵（2026-12-22）

目的：不把验证局限在单个示例上。用多个独立项目分别压测不同能力，再把确认可复用的部分整合进 `game-harness` 核心与模板；未通过或只验证了一半的能力明确保留为后续项。

## 1. 探针项目

| 探针 | 验证的能力 | 真实验证证据 | 结论 / 已整合 |
| --- | --- | --- | --- |
| `examples/first-slice`（GridRun V0.3 → V0.5） | 2D 规则、IMGUI 表现、完整局流程、真实试玩与问题闭环 | V0.3：EditMode 11/11、Windows 构建、`-gh-smoke`、实机通关 `#515902`（5 层，HP 20/22，15 击杀，50 步，约 3–4 分钟），fun 2/5。V0.5：修右栏摘要重叠（5 敌也不压日志标题）、扩到 10 层/35 敌、重做升级与敌人成长、加伤害飘字/受击描边/震屏/低血警示/清场提示、结算历史最佳；EditMode **19/19**、构建、`-gh-smoke`、实机通关 `#17518`（10 层，HP 13/35，35 击杀，100 步，约 10–12 分钟），fun 3.5/5 | 闭环成立，V0.5 反馈问题已修进 `examples/first-slice` 与 `templates/unity-slice`。试玩也暴露并修正了一次过陡数值（初版第 4 层几乎必死）。仍需更多真人试玩（2/5）与音效/美术。 |
| `examples/probes/roll-ball`（RollBall 3D 探针） | 3D 场景、Rigidbody 物理、运行时 primitive 搭建、Resources 材质、3D 输入与失败遮罩 | 独立工程 EditMode 7/7、Windows 构建、`-rb-smoke`、窗口渲染/移动/超时失败遮罩；同步 `templates/rollball-3d` 后从零 `init → scaffold → unity_editmode_tests` 得 7/7、构建通过、`-rb-smoke` 退出 0 且日志 `moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing` | 3D 物理路线可用，已整合为可选模板 `rollball`。关键教训：构建后 Standard shader 被剔除导致洋红，改为从 `Resources/RuntimeColor.mat` 克隆材质；多个玩法模板不能在同一 UnityProject 里混用，因此脚手架**单选模板**。 |
| `examples/probes/meta-save`（本地最佳记录 / 存档） | 纯 C# 规则可测试性、文件原子写入、损坏/缺失降级、Unity `persistentDataPath` 真实落盘 | EditMode **10/10**（探针自身 3 个 + 模板 RollBall 7 个）；Windows 构建通过；`-batchmode -nographics -meta-smoke` 退出 0，日志 `meta-smoke-ok runs=2 wins=1 bestFloor=10 bestKills=35 bestWinSteps=100 path=.../metasave-probe/meta-progress.txt` | 能力成立。`MetaProgress.cs` 已复制进 GridRun 与模板的 `Assets/Game/Runtime/`，GridRun 结算自动记录并写 `gridrun-meta.txt`，结算界面显示历史最佳与新纪录提示；失败/损坏/负数会降级但不会崩。 |
| `examples/probes/reference-js` + `reference-js-analysis` | REA 静态证据、证据摘要生成、行为规格提炼、验收用例验证（只针对自建、有权分析的 JS 参考样本） | `npx -y rea-agents@6.0.0 analyze-javascript-application` 成功：3 个 JS 文件、1092 AST 节点、7 个具名函数、4 条模块依赖、114 条静态未知项；整合命令 `game-harness rea-analyze ... --authorized` 约 8.3 秒生成证据/摘要；据此写 `BEHAVIOR_SPEC.md` 与 11 条验收用例，`acceptance-cases.mjs` 11/11 通过 | REA 证据 → 行为规格 → 验收用例的闭环成立，已整合为 `lib/rea.mjs`、工具 `game_rea_analyze_reference`、CLI `rea-analyze`。默认锁定 `rea-agents@6.0.0`（高版本 Windows 原生 DACL 自检失败、7.x 要求更高 Node 小版本）；只支持本地 JS 目录/ASAR，静态结果不等于运行证明。 |

## 2. 从不同项目得到的整合原则

1. **能力先独立探针验证，再回写核心**：3D 物理先有窗口实机与失败遮罩，存档先有独立探针的 3 测试 + 真实 `persistentDataPath` 冒烟，REA 先有证据和 11 条验收用例，之后才写进模板与工具目录；避免把未经验证的“纸面能力”包装成已完成。
2. **模板按项目单选，不搞隐式叠加**：`game_unity_scaffold({ template: "grid" | "rollball" })` 明确选择玩法骨架，已有工程不覆盖；单工程内同时混用两套启动逻辑会互相遮挡。
3. **验证分四层**：规则 EditMode 测试 → 引擎真实构建与确定性 smoke → 窗口/真实输入/试玩记录 → 规格与验收用例（REA 参考分析时）。没有运行的层不写成已通过。
4. **真正试玩能发现纸面测试发现不了的问题**：GridRun V0.3 的 UI 重叠/过短，V0.5 第一版的第 4 层过陡，都是实机操作与截图才暴露；每次调完数值都要重新构建并实际玩一局，而不是只跑单测。
5. **同一文件同时作为探针与模板源**：`MetaProgress.cs` 先在 `meta-save` 中验证，再原样进入 `examples/first-slice` 与 `templates/unity-slice`，避免出现“探针能跑、模板是另一套实现”。
6. **REA 只做证据索引，不替 AI 下结论**：摘要只给出文件、模块依赖、函数源位置、未知项与局限；行为规则必须由源位置核对并用自有验收用例验证；禁止复制源码/素材或用于绕过付费、会员、广告、DRM、访问控制。
7. **工具不锁强 AI**：`free` 模式、`game_custom_run`、`game_job_wait` 保留；REA 是可选步骤，不进入引导流程的强制门。

## 3. 尚未完成 / 明确风险

- GridRun 真人试玩记录仍为 2/5，距 G3 目标还差 3 条；伤害飘字/受击闪烁持续时间较短，截图难以捕捉，需继续真人确认手感。
- GridRun 尚无音效、动画、内容数据化（层/敌人/升级仍在 C# 中）与元进度解锁系统；`MetaProgress` 只记录历史最佳，不提供解锁奖励。
- RollBall 目前是能力探针（计时收集 6 光球，追猎者伤害），不是完整产品；还没有把 3D 模板与玩法深度（关卡、成长、胜负反馈）结合。
- 模板仍是“一项目一模板”，尚无只复用存档/物理等子能力的可组合模块机制；目前靠复制单个纯 C# 文件。
- REA 只有 JavaScript 应用路径在本机跑通；原生二进制/APK/Electron ASAR 的真实分析未验证（Ghidra、jadx 等外部引擎未安装，且本机高版本 REA 自检受限）。
- 任何第三方参考程序都必须先确认授权；本仓库只包含自建样本与自建游戏工程，不含第三方源码或素材。