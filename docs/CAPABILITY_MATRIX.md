# 跨项目能力验证矩阵（2026-12-21）

目的：不把验证局限在单个示例上。用三个独立项目分别压测不同能力，再把确认可复用的部分整合进 `game-harness` 核心；未通过或只验证了一半的能力明确保留为后续项。

## 1. 三个探针项目

| 探针 | 验证的能力 | 真实验证证据 | 结论 / 已整合 |
| --- | --- | --- | --- |
| `examples/first-slice`（GridRun V0.3） | 2D 规则、IMGUI 表现、完整局流程、真实试玩与问题记录 | Unity EditMode 11/11；Windows 构建；`-gh-smoke` 退出 0；人工实机通关种子 `#515902`（第 5 层胜利，HP 20/22，击杀 15，步数 50，约 3–4 分钟）；`PLAYTESTS.md` 记录 fun 2/5 | 闭环跑通，但“像游戏，离成品远”：第 4 敌人时右栏摘要换行压住日志标题；单局偏短；加攻升级明显最优；战斗反馈偏平。规则核心继续作为 `grid` 模板保留，玩法与 UI 待下一轮按试玩反馈修。 |
| `examples/probes/roll-ball`（RollBall 3D 探针） | 3D 场景、Rigidbody 物理、运行时 primitive 搭建、Resources 材质、3D 输入与失败遮罩 | 先以独立工程验证 7/7 规则测试、Windows 构建、`-rb-smoke`、窗口渲染/移动/超时失败遮罩；再把修复同步进 `templates/rollball-3d`，从零 `init → scaffold → unity_editmode_tests` 得 7/7、构建通过、`-rb-smoke` 退出 0 且日志 `moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing` | 3D 物理路线可用，已整合为可选模板 `rollball`。关键教训：构建后 Standard shader 被剔除导致洋红，改为从 `Resources/RuntimeColor.mat` 克隆材质；多个玩法模板不能在同一 UnityProject 里混用（旧 grid 的 `GameBootstrap` 会启动不透明 IMGUI 覆盖 3D），因此定为脚手架时**单选模板**。 |
| `examples/probes/reference-js` + `reference-js-analysis` | REA 静态证据、证据摘要生成、行为规格提炼、验收用例验证（只针对自建、有权分析的 JS 参考样本） | `npx -y rea-agents@6.0.0 analyze-javascript-application` 成功：3 个 JS 文件、1092 AST 节点、7 个具名函数、4 条模块依赖、114 条静态未知项；整合命令 `game-harness rea-analyze ... --authorized` 约 8.3 秒生成证据/摘要；据此写 `BEHAVIOR_SPEC.md` 与 11 条验收用例，`acceptance-cases.mjs` 11/11 通过 | REA 证据 → 行为规格 → 验收用例的闭环成立，已整合为 `lib/rea.mjs`、工具 `game_rea_analyze_reference`、CLI `rea-analyze`。本机 REA 6.5.0/6.7.0 的 Windows 原生自检失败（私有对象 DACL 访问被拒），7.x 还要求更高 Node 小版本，因此默认锁定 `6.0.0`；只支持本地 JS 目录/ASAR，静态结果不等于运行证明。 |

## 2. 从不同项目得到的整合原则

1. **能力先独立探针验证，再回写核心**：3D 物理先有窗口实机与失败遮罩，REA 先有证据和 11 条验收用例，之后才写进模板与工具目录；避免把未经验证的“纸面能力”包装成已完成。
2. **模板按项目单选，不搞隐式叠加**：`game_unity_scaffold({ template: "grid" | "rollball" })` 明确选择玩法骨架，已有工程不覆盖；单工程内同时混用两套启动逻辑会互相遮挡。
3. **验证分四层**：规则 EditMode 测试 → 引擎真实构建与确定性 smoke → 窗口/真实输入/试玩记录 → 规格与验收用例（REA 参考分析时）。没有运行的层不写成已通过。
4. **REA 只做证据索引，不替 AI 下结论**：摘要只给出文件、模块依赖、函数源位置、未知项与局限；行为规则必须由源位置核对并用自有验收用例验证；禁止复制源码/素材或用于绕过付费、会员、广告、DRM、访问控制。
5. **工具不锁强 AI**：`free` 模式、`game_custom_run`、`game_job_wait` 保留；REA 是可选步骤，不进入引导流程的强制门。

## 3. 尚未完成 / 明确风险

- GridRun 的 UI 重叠、局内时长与升级/反馈问题尚未修复；当前只有 1 条真实试玩记录，距 G3 的 5 条还差 4 条。
- RollBall 目前是能力探针（计时收集 6 光球，追猎者伤害），不是完整产品；还没有把 3D 模板与玩法深度（关卡、成长、胜负反馈）结合。
- 模板仍是“一项目一模板”，尚无只复用物理/场景而不带入整套启动 UI 的模板组合机制。
- REA 只有 JavaScript 应用路径在本机跑通；原生二进制/APK/Electron ASAR 的真实分析未验证（Ghidra、jadx 等外部引擎未安装，且本机高版本 REA 自检受限）。
- 任何第三方参考程序都必须先确认授权；本仓库只包含自建样本 `reference-js` 和自建游戏工程，不含第三方源码或素材。