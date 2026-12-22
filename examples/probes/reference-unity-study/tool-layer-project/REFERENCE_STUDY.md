# 参考游戏拆解：UnityProject

> 合规边界：本文件只整理结构、设计与证据索引，用于产出行为规格和黑盒验收用例；不复制参考源码/素材，不包含破解、去 DRM、绕过付费或加密容器解包。

- 拆解类型：`unity-project`
- 参考对象：`C:\Users\admin\Documents\game-harness\examples\probes\tool-layer\UnityProject`
- REA 包：`rea-agents@6.0.0`
- 生成时间：2026-12-22T01:22:31.258Z

## 工程概览

- Unity 版本：6000.7.1f1
- 包数量：8（com.unity.modules.audio、com.unity.modules.imgui、com.unity.modules.jsonserialize、com.unity.modules.physics、com.unity.modules.physics2d、com.unity.modules.ui、com.unity.modules.uielements、com.unity.test-framework）
- 资源：脚本 8 · 场景 2 · 预制体 1 · 材质 3 · 贴图 0 · 模型 0 · 音频 0 · asmdef 5
- 类：共 13（MonoBehaviour 2，ScriptableObject 0，Editor 7，Test 1）
- 构建场景：Assets/Game/Scenes/Main.unity

### 程序集边界

| 程序集 | 平台 | 引用 |
| --- | --- | --- |
| GameHarness.Editor | Editor | — |
| GameHarness.Bridge.Editor | Editor | — |
| RollBall.Presentation | all | RollBall.Core |
| RollBall.Core | all | — |
| RollBall.Tests.EditMode | Editor | RollBall.Core, UnityEngine.TestRunner, UnityEditor.TestRunner |

### 模块分布（按脚本数）

- `Assets/RollBall/Presentation`：3 个脚本
- `Assets/Game/Editor`：1 个脚本
- `Assets/GameHarness/Editor`：1 个脚本
- `Assets/RollBall/Editor`：1 个脚本
- `Assets/RollBall/Runtime`：1 个脚本
- `Assets/RollBall/Tests/EditMode`：1 个脚本

### 类与职责（静态）

| 类 | 类型/基类 | 文件 | 标记 |
| --- | --- | --- | --- |
| `GameHarness.Bridge.BridgeRequest` | class Editor | `Assets/GameHarness/Editor/HarnessBridge.cs:14` | 518 行 |
| `GameHarness.Bridge.BridgeAsset` | class Editor | `Assets/GameHarness/Editor/HarnessBridge.cs:39` | 518 行 |
| `GameHarness.Bridge.BridgeHierarchyItem` | class Editor | `Assets/GameHarness/Editor/HarnessBridge.cs:47` | 518 行 |
| `GameHarness.Bridge.BridgeResponse` | class Editor | `Assets/GameHarness/Editor/HarnessBridge.cs:59` | 518 行 |
| `GameHarness.Bridge.HarnessBridge` | class Editor | `Assets/GameHarness/Editor/HarnessBridge.cs:100` | 518 行 |
| `GameHarness.EditorTools.BuildGame` | class Editor | `Assets/Game/Editor/BuildGame.cs:15` | 62 行 |
| `GameHarness.RollBall.EditorTools.RollBallMaterialBuilder` | class Editor | `Assets/RollBall/Editor/RollBallMaterialBuilder.cs:11` | 33 行 |
| `GameHarness.RollBall.RollBallBootstrap` | class | `Assets/RollBall/Presentation/RollBallBootstrap.cs:11` | 22 行 |
| `GameHarness.RollBall.RollBallGame` | class MonoBehaviour | `Assets/RollBall/Presentation/RollBallGame.cs:13` | 408 行 |
| `GameHarness.RollBall.RollBallPickup` | class MonoBehaviour | `Assets/RollBall/Presentation/RollBallPickup.cs:8` | 18 行 |
| `GameHarness.RollBall.RollBallState` | enum | `Assets/RollBall/Runtime/RollBallRules.cs:5` | 82 行 |
| `GameHarness.RollBall.RollBallRules` | class | `Assets/RollBall/Runtime/RollBallRules.cs:16` | 82 行 |
| `GameHarness.RollBall.Tests.RollBallRulesTests` | class Test | `Assets/RollBall/Tests/EditMode/RollBallRulesTests.cs:7` | 117 行 |

### 设计信号（按代码模式出现次数）

| 信号 | 出现文件数 | 出现次数 |
| --- | --- | --- |
| 编辑器工具（EditorWindow / MenuItem / AssetDatabase） | 3 | 24 |
| 旧输入 Input.GetKey/GetAxis | 1 | 9 |
| 自动化测试（[Test] / [UnityTest]） | 1 | 7 |
| Debug.Log 日志 | 4 | 6 |
| 存档 / 文件 / PlayerPrefs | 1 | 4 |
| 场景切换 SceneManager | 1 | 3 |
| 音频 AudioSource / AudioClip | 2 | 2 |
| 协程 IEnumerator / StartCoroutine | 1 | 2 |
| MonoBehaviour 组件 | 2 | 2 |
| 3D 物理 Rigidbody / CharacterController / Physics | 1 | 2 |
| 动画 Animator / Animation | 1 | 1 |
| 全局单例 / DontDestroyOnLoad | 1 | 1 |
| 状态 / 状态机 | 1 | 1 |
| UI（Canvas / RectTransform / IMGUI） | 1 | 1 |

> 源码拆解使用本地静态扫描（类、模块、资源与代码模式）；若需 REA 托管证据，请对 Mono 构建目录运行 `reference-study`。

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
