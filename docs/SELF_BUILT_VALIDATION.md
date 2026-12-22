# 自建样本验证（2026-12-22）

> **证据边界**：本文件只记录本仓库**自建样本**上的验证结果。当前**尚未**在一个陌生开源 Unity 工程或一个外部 Mono 构建上跑通工具层与 REA 参考拆解，因此不称为“跨项目验证矩阵”；多个 RollBall 变体属于同源样本，只用于分别压测不同能力，不互相充当独立项目证据。
>
> 对应代码：Game Harness V0.7.1（23 个工具，36 项 Node 单元测试）。

## 1. 独立自建样本

### 1.1 GridRun（2D 规则 + IMGUI + 真实试玩）

样本：`examples/first-slice`，模板：`templates/unity-slice`。

- 规则核心：6×6 网格、10 层、35 个敌人、三选一升级、层间回复、确定性种子；规则层不依赖 Unity 引擎，可跑 EditMode 测试。
- V0.5 真实验证：EditMode 通过、Windows 构建通过、`-gh-smoke` 退出 0；实机试玩 2 条（V0.3 种子 `#515902` fun 2/5；V0.5 种子 `#17518` 10 层通关、HP 13/35、35 击杀、100 步、约 10–12 分钟，fun 3.5/5）。
- 整合内容：`MetaProgress.cs` 本地最佳记录与结算展示；模板与示例源码 hash 一致。
- 局限：仍为占位美术/无音效；真人试玩仅 2/5；内容仍主要在 C# 中，尚未数据化。

### 1.2 REA JavaScript 参考样本

样本：`examples/probes/reference-js`，分析结果：`examples/probes/reference-js-analysis`。

- `rea-agents@6.0.0 analyze-javascript-application` 真实跑通：3 个 JS 文件、1092 个 AST 节点、7 个具名函数、4 条模块依赖、114 条静态未知项。
- 适配器 `game-harness rea-analyze ... --authorized` 生成证据与摘要约 8.3 秒；据此编写的 11 条行为验收用例全部通过。
- 边界：自建授权样本，只证明“REA 证据 → 行为规格 → 验收用例”的流程；静态结果不等于运行证明，也未验证第三方 JS/ASAR 应用。

## 2. RollBall 同源样本组

基础样本：`examples/probes/roll-ball`，模板：`templates/rollball-3d`。其下探针共享同一套 RollBall 规则、模板与基础测试集，只是各自附加不同能力夹具。

### 2.1 基础样本：RollBall 3D 物理

- 验证内容：3D 场景、Rigidbody 移动、触发器拾取、追猎者伤害、Resources 材质、失败/胜利遮罩。
- 真实验证：独立工程 Windows 构建通过、`-rb-smoke` 退出 0、窗口渲染/移动/超时失败遮罩验证；从 `templates/rollball-3d` 新目录 `init → scaffold → unity_editmode_tests` 复验通过，`-rb-smoke` 日志 `moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`。
- 整合结论：3D 物理路线可用，已固化为可选模板 `rollball`；同一 Unity 工程只能单选一个玩法模板，避免两套启动逻辑互相遮挡。

以下变体**不并列展示全套测试通过数**：它们都复用基础 RollBall 规则与模板，因此只列相对基础样本新增的验证内容。

| 同源变体 | 新增验证内容（相对基础 RollBall） | 与基础样本的关系 / 结论 |
| --- | --- | --- |
| `examples/probes/meta-save`（本地最佳记录 / 存档） | 新增 `MetaProgress` 的 3 条规则测试；Windows 构建通过；`-meta-smoke` 真实写入 `persistentDataPath/meta-progress.txt` 并退出 0（`runs=2 wins=1 bestFloor=10 bestKills=35 bestWinSteps=100`）；覆盖损坏/缺失/负数降级 | 探针测试包含基础 RollBall 测试集再加自身 3 条，合并总数不是独立项目证据。已验证的 `MetaProgress.cs` 才被复制进 GridRun 与模板。 |
| `examples/probes/tool-layer`（Unity 工具层探针） | `inspect` 读出 Unity 版本/Test Framework/asmdef；Editor 桥 9 类动作共 12 次成功调用（另有 1 次漏传 `scene_path` 的错误路径验证），创建场景、材质、对象、预制体并读回 5 个对象层级；临时写入 `Broken.cs` 后诊断返回 `Assets\ToolDemo\Broken.cs(5,9) [CS0103]` 文件/行号 | 工程仍由 RollBall 模板生成，测试集为基础模板测试；该探针证明的是工具层，不是新的独立玩法工程。已整合 `lib/unity.mjs`、`lib/unity-diagnostics.mjs`、`lib/engines.mjs` 的桥命令与 `game_unity_inspect/editor/diagnose`。 |
| `examples/probes/art-pipeline`（3D 美术管线探针） | `create_procedural_mesh` 真实生成 6 种网格（Ramp 18 顶点/8 三角、Stairs 100/50、Arch 224/112、Column 80/32、Platform 240/96、Rock 240/80）；`Showcase.unity` 放入 7 个网格对象（含 Column 子对象）并读回 MeshFilter/MeshRenderer/MeshCollider；`art-inspect` 识别 6 个 `.asset` 程序化网格；Windows 构建 + `-rb-smoke` 通过 | 同一 RollBall 模板工程与基础测试集。已整合 `lib/assets.mjs`、`game_art_inspect`、`create_procedural_mesh` 与 `add_object(mesh_path)`。Blender 未安装；真实 FBX/GLB 导入未实测。 |
| `examples/probes/reference-unity-study`（REA 参考拆解探针） | 对自建 RollBall Windows Mono 构建运行 `reference-study --authorized`：119 个 DLL 过滤出 2 个用户程序集（`RollBall.Core.dll`、`RollBall.Presentation.dll`），2/2 分析成功；用户类型 7、方法 57、调用边 422、覆盖率 complete；源码工程扫描 13 类、8 脚本、2 场景、1 预制体、14 类设计信号；报告含 9 条“怎么做成一款游戏”拆解清单 | 分析对象是本仓库自建 RollBall 构建/源码，不是第三方或陌生开源工程。已整合 `lib/reference.mjs`、`game_reference_study`、CLI `reference-study`。只分析有权分析的对象；不复制源码/素材；IL2CPP 只清点不脱壳；不提供破解/去 DRM/加密资源包解包。 |

## 3. V0.7.1 真实 Unity 复核（自建 RollBall 同源工程）

对 `examples/probes/art-pipeline`（RollBall 同源模板工程）用 CLI 运行 `preset unity_editmode_tests --timeout-ms 180000`：

- 命令约 318 ms 返回 job `job-mxy1sg8j-822e`（pid 18636，状态 running），后台独立监管进程继续执行；
- 等待结束：`passed`、exit=0、耗时约 10.1 s；测试快照 `total=7, passed=7, failed=0, skipped=0, result=Passed`；
- 测试 XML 输出到隔离路径 `.game-harness/test-results/editmode-job-mxy1sg8j-822e.xml`（旧共享 `editmode.xml` 未被读取/覆盖为本次结果）；
- `diagnose job-mxy1sg8j-822e` 输出“诊断：通过 · 7/7 通过 · result=Passed”并给出本任务 XML 路径；
- `verifyEvidence` 接受 `job-mxy1sg8j-822e passed；EditMode 7/7 通过，failed=0`；把声明改成 `8/8 通过` 被拒：`EVIDENCE_CLAIM_MISMATCH`。

这是同源自建样本上的真实 Unity 复核，仍不算陌生开源工程或外部 Mono 构建的跨项目验证。

## 4. 从自建样本得到的整合原则

1. **能力先独立探针验证，再回写核心**：只有真实跑通并留下日志/测试 XML/job 记录的能力才写进工具与模板；未运行的层不写成已通过。
2. **同源样本不冒充跨项目证据**：RollBall 的基础与变体共享规则/模板，合并后的测试数不是独立项目数；在跑通陌生开源 Unity 工程和外部 Mono 构建前，文档只称“自建样本验证”。
3. **模板按项目单选**：`grid` 与 `rollball` 二选一，已有工程不覆盖；单工程混用两套启动逻辑会互相遮挡。
4. **验证分四层**：规则 EditMode 测试 → 真实构建与确定性 smoke → 窗口/输入/试玩记录 → REA 行为规格与自有验收用例。没有运行的层不写成已通过。
5. **证据必须可回查**：`evidence` 必须带真实 `job_id`，由工具回查 `jobs/*.json` 的 `status`/`exit_code`、日志与测试数；EditMode 测试 XML 按 job 隔离（`test-results/editmode-<jobId>.xml`），`tests === null` 或缺 XML 一律判未验证/失败；没有证据不能把任务标为 `done`。
6. **运行模式只能由用户切换**：`guided` / `free` 只能由用户在终端通过 `game-harness mode guided|free` 切换；`free` 只放宽 WIP/P0 与阶段门硬约束，任务 `done` 仍要求可回查的 job 证据。
7. **后台任务受监管**：每个 job 有独立监管进程记录 `pid`、执行超时、支持取消（终止进程树）并释放启动锁；同一 Unity 工程同一时间只允许一个引擎任务。
8. **工具不锁强 AI，但不伪装能力**：`game_custom_run` 与编辑器脚本保留自由度；当前只支持 Unity，Unreal 探测与预设已移除，不再作任何 Unreal 支持宣称。
9. **示例游戏是夹具，不是主线**：GridRun/RollBall 只用于验证执行闭环、体验与工具能力；能力进步通过独立能力探针衡量。
10. **REA 只做证据索引，不替 AI 下结论**：摘要只给文件、模块依赖、函数源位置、未知项与局限；行为规则必须由源位置核对并用自有验收用例验证；禁止复制源码/素材或用于绕过付费、会员、广告、DRM、访问控制。

## 5. 尚未完成 / 明确风险

- **未验证陌生项目**：尚未在一个陌生开源 Unity 工程上验证工具层（inspect/editor/test/build）与参考拆解，也尚未分析一个外部 Mono 构建（非本仓库自建）。跑通前不恢复“跨项目验证”表述。
- **Unity 编辑器桥**只有 10 个固定动作（`project_info / list_assets / get_hierarchy / create_scene / add_object / create_material / create_prefab / assign_material / set_build_scenes / create_procedural_mesh`）；没有删除/移动对象、任意组件属性设置、批量预制体变体或 Play Mode 控制。复杂逻辑仍需写 C#/Editor 脚本或 `game_custom_run`。
- **批处理每次都是新 Unity 进程**：`add_object/assign_material/create_prefab/get_hierarchy` 等必须显式传 `scene_path`，否则使用未保存空场景并报错。
- **诊断覆盖范围**：已支持按 job 隔离的 EditMode NUnit XML、日志编译错误与 Windows 构建成功标记；PlayMode 测试 XML、构建报告 JSON 与更细的编辑器异常栈尚未解析。
- **GridRun 体验**：真人试玩记录仍为 2/5；无音效、动画与内容数据化；`MetaProgress` 只记录历史最佳，不提供解锁奖励。
- **RollBall 只是能力探针**：计时收集 6 光球，不是完整产品；尚未与更深玩法结合。
- **REA 覆盖范围**：已验证 JavaScript 应用与 Unity Mono 托管构建（`rea-dotnet-static`）；IL2CPP 构建仅清点、不脱壳；原生二进制/APK/ASAR 未验证。任何第三方参考程序都必须先确认授权；本仓库只包含自建样本。
- **3D 美术**：程序化低模与检查工具已实测；Blender 未安装（脚本建模路线未实测）；`ArtIncoming/` 尚未放入真实 FBX/GLB 走完导入；角色/绑定/动画/复杂着色器仍依赖外部工具与用户素材。

## 6. 下一阶段：真正跑通跨项目验证

补齐以下两项并把命令、job id、原始输出与失败记录写回本文件，才把标题改回“跨项目验证”：

1. **陌生开源 Unity 工程**：选择一个许可证允许分析的公开开源 Unity 工程（优先 Mono 或带源码的工程），从全新 clone 开始运行 `inspect`、`reference-study --authorized`，在环境允许时运行 `unity_compile` / `unity_editmode_tests`；记录哪些能力通过、哪些因包/版本/IL2CPP 限制失败。
2. **外部 Mono 构建**：选择一个非本仓库产出、已获分析的 Mono 构建，运行 `reference-study --authorized`，记录 DLL 过滤、用户程序集识别、类型/方法/调用边与失败原因。