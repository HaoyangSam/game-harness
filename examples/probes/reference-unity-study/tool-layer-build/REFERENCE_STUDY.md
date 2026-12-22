# 参考游戏拆解：UnityProject (Windows)

> 合规边界：本文件只整理结构、设计与证据索引，用于产出行为规格和黑盒验收用例；不复制参考源码/素材，不包含破解、去 DRM、绕过付费或加密容器解包。

- 拆解类型：`unity-build`
- 参考对象：`C:\Users\admin\Documents\game-harness\examples\probes\tool-layer\UnityProject\Builds\Windows`
- REA 包：`rea-agents@6.0.0`
- 生成时间：2026-12-22T01:22:03.347Z

## 构建概览

- 构建名：`Windows` · 数据目录：`GameHarness_Data`
- 后端：Mono / 托管程序集
- 可执行标记：GameHarness.exe、UnityCrashHandler64.exe、UnityPlayer.dll
- 数据清点：关卡 1 · sharedassets 1 · .assets 3 (0.09 MB) · StreamingAssets 0 个 (0.00 MB)
- 托管 DLL：共 119 个，过滤后分析 2 个用户程序集

## REA 托管静态证据

### RollBall.Core.dll

- Provider：rea-dotnet-static v1 · SHA-256：`175e611023edb0b5…` · 托管：是
- 类型 3（用户类型 2）· 方法 18（有 IL 方法体 18）· 字段 14 · 调用边 32 · 覆盖 complete

| 类型 | 方法数 | 字段数 | 方法名（部分） |
| --- | --- | --- | --- |
| `GameHarness.RollBall.RollBallRules` | 18 | 10 | get_TimeLimit, get_TotalPickups, get_MaxHealth, get_TimeLeft, set_TimeLeft, get_Score, set_Score, get_Health |
| `GameHarness.RollBall.RollBallState` | 0 | 4 | — |

- 限制：Metadata tokens are build-local coordinates and are only meaningful with the reported artifact SHA-256 and MVID.
- 限制：CIL instruction anchors are decoded from file-backed method bodies only; no target assembly is loaded or executed.
- 限制：Signatures are decoded for common ECMA-335 primitive, class, valuetype, pointer, byref, array, and generic variable forms; unsupported forms retain raw signature hashes.

### RollBall.Presentation.dll

- Provider：rea-dotnet-static v1 · SHA-256：`7dc88431f13eca2b…` · 托管：是
- 类型 7（用户类型 5）· 方法 39（有 IL 方法体 39）· 字段 40 · 调用边 390 · 覆盖 complete

| 类型 | 方法数 | 字段数 | 方法名（部分） |
| --- | --- | --- | --- |
| `GameHarness.RollBall.RollBallGame` | 23 | 31 | Awake, Start, SetupCameraAndLight, BuildArena, BuildActors, CreatePrimitive, CreateRuntimeMaterial, Restart |
| `RollBall__Presentation__SFR` | 6 | 0 | F9yBX, FJMkL, F7rIw, F4Gkp, Register, RegisterLifecycleMethod |
| `GameHarness.RollBall.RollBallPickup` | 2 | 2 | OnTriggerEnter |
| `__UnityModuleInitialization` | 1 | 0 | Initialize |
| `GameHarness.RollBall.RollBallBootstrap` | 1 | 0 | AutoStart |

- 限制：Metadata tokens are build-local coordinates and are only meaningful with the reported artifact SHA-256 and MVID.
- 限制：CIL instruction anchors are decoded from file-backed method bodies only; no target assembly is loaded or executed.
- 限制：Signatures are decoded for common ECMA-335 primitive, class, valuetype, pointer, byref, array, and generic variable forms; unsupported forms retain raw signature hashes.

> REA 只读取 PE/CLI 元数据、类型/方法/字段与 IL 锚点，不加载或执行目标程序，不复制方法体代码。

## 警告

- Managed 中共 119 个 DLL，已过滤引擎/系统程序集，只分析前 2 个用户程序集

## 它是怎么做成一款游戏的：拆解清单

> 目标不是“知道用了什么库”，而是能迁移到你自己项目的设计规则与验收标准。逐条回答，并给每条标注证据位置。

1. **核心循环与节奏**：玩家每 30 秒反复做什么决策？一次成功/失败循环多长？哪些数值调节奏？
2. **系统边界**：把游戏拆成 3–7 个系统（规则、输入、关卡/生成、AI、战斗、资源、UI、存档），标出每个系统读写什么状态、谁调用谁。
3. **内容与数据管线**：关卡、敌人、道具、升级、文本是硬编码、ScriptableObject、JSON 还是表？新增一条内容要改几个文件？
4. **场景与预制体组织**：启动场景是什么？哪些对象是预制体？场景里放什么、运行时动态生成什么？
5. **表现与反馈**：移动/命中/收集/失败时有什么视觉、音效、镜头或 UI 反馈？哪些是纯逻辑、哪些是表现层？
6. **输入、存档与设置**：操作如何映射？存档格式、失败降级、版本迁移怎么做？
7. **数值与难度曲线**：初始值、成长公式、随机种子、失败保护；最小可调参数集是什么？
8. **可迁移 / 不可迁移**：列出 3 条可迁移的设计思路（写成自己的规则）与明确不照搬的部分（代码、素材、命名、界面）。
9. **最小验证切片**：用自己的工程复刻哪一条核心规则？对应哪条 EditMode/黑盒验收用例？

## 下一步

1. 先基于本文件与原始证据写 `BEHAVIOR_SPEC.md`：每条格式为“输入 → 分支/规则 → 输出/数值”，标注证据来源；静态观察标为“观察”，推断标为“假设”。
2. 把关键规则改写成自己的 `ACCEPTANCE_CASES.md` 与可执行测试（不依赖参考代码）。
3. 用 `game_unity_scaffold` + 工具层做最小自有实现，跑编译/EditMode/构建验证。
4. 不复制参考程序的源码、美术、音频、关卡数据、内部命名或界面。
