# Game Harness

让 AI 在 Unity 里做**可验证的游戏开发**：Unity 工具层（工程检查与静态诊断、结构化编辑器操作、编译/测试诊断）、项目账本、任务板、阶段门、Unity 工程模板、后台编译/测试/构建、日志证据、试玩记录，以及 **REA 参考游戏拆解**（Unity 源码工程/Mono 构建、JS 应用、APK 只读静态清点）与 **3D 美术管线**（程序化低模、导入检查、素材台账）。目标不是“一键生成大型游戏”，也不是只打磨某一款示例游戏，而是提供一套可被不同模型调用、能做出各类游戏原型的工具与验证闭环。

同一套核心有三种入口：

1. **软件版（独立 CLI + MCP 服务器）**：`bin/game-harness.mjs`，不依赖 DSH，任何能跑命令或支持 MCP 的 AI 都能用；
2. **DeepSeek Harness 插件**：`index.mjs` + `cordis.patch.yml`，把同一批工具和 `game-harness` 技能注册进 DSH；
3. **项目模板**：`templates/unity-slice/`（2D 格子肉鸽）与 `templates/rollball-3d/`（3D 物理探针），都是真实可编译、可测试、可构建的 Unity 工程骨架。

项目源码位于 `C:\Users\admin\Documents\game-harness`。

## 当前状态：V0.7.9 组件字段配置与批量预制体实例化（2026-12-22）

环境：Windows 10 IoT 企业版 LTSC 21H2 · Unity Hub 4.0.3 · **Unity 6000.7.1f1** · Node 22.23.2 · i5-10400 / 16GB / GT 730 2GB。

| 项目 | 状态 |
| --- | --- |
| 单元测试 | **51/51 通过**（`npm test`）；`npm run check` 通过（含 `lib/sculta.mjs` 与 `lib/unity.mjs`） |
| 软件版 CLI | 已完成：`doctor / init / mode / status / scaffold / inspect / editor / diagnose / art-inspect / sculta / content-validate / context-export / reference-study / rea-analyze / tool / preset / wait / cancel / jobs / mcp / tools` |
| MCP stdio 服务器 | 已完成：`initialize / tools/list / tools/call` + `resources/list|read`（工作流 skill）+ `prompts/list|get`（`game-harness-workflow`） |
| DSH 插件 | 已完成；注册 **27** 个 `game_*` 工具 |
| V0.7.9 组件字段配置与批量预制体 | `game_unity_editor` 新增 `get_component` / `add_component` / `set_component` / `remove_component`（动作数 14 → 18，工具总数仍 27），基于 `SerializedObject`/`SerializedProperty` 读写 float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object 字段，支持场景对象与 `Assets/` 资产引用；`add_objects` 单项新增 `prefab_path` 批量实例化已有 `.prefab` 并保留预制体链接；调用旧桥时启动 Unity 前报 `BRIDGE_OUTDATED`。独立探针 `examples/probes/component-edit`：批量创建 6 对象（`job-mxyxykdl-1942`），配置 `Rigidbody`（`job-mxyxzppz-1c9a`）与 `ProbeTunable` 全部 12 种字段（`job-mxyy0vfs-5e1f`，读回 `job-mxyy1489-6dc9`），`add_component` 同时写 `SphereCollider.m_Radius=0.4`（`job-mxyy1ohs-b802`）；最终 `get_hierarchy` 9 个对象含 3 个 Connected 预制体实例（`job-mxyy5201-e883`）、EditMode **8/8 通过**（`job-mxyy3mnq-d058`）、Windows 构建 passed（`job-mxyy3x79-9423`）且 `-rb-smoke` 退出 0（`moved=4.19 collected=1`）；负向拒绝（`job-mxyy2ay2-462e`、`job-mxyy2jbl-0016`、`job-mxyy2qui-4241`、`job-mxyy2ys7-cfb3`）且未污染已保存场景 |
| V0.7.8 场景对象编辑与预制体实例化 | `game_unity_editor` 新增 `set_object` / `delete_object` / `instantiate_prefab`（动作数 14）：`set_object` 只修改传入的 `new_name` / `parent` / `position` / `rotation` / `scale` / `active` 字段（空 `parent` 移到场景根，存在重名或循环挂父拒绝）；`delete_object` 删除场景对象；`instantiate_prefab` 将现有 `.prefab` 实例化到场景并指定名称/父级/局部变换（缺失预制体或重复目标路径拒绝）。独立探针 `examples/probes/scene-edit`：初始 6 个对象 `job-mxyv6wy4-ab55` → 改名/变换/失活 `job-mxyv78b1-070c` → 重挂并改名 `job-mxyv8bxs-dbcb` → 创建并实例化 `Marker.prefab`（`job-mxyv8rmz-c0e2`、`job-mxyv9403-815d`、`job-mxyv9bys-6792`）→ `parent:""` 移到根 `job-mxyv9jj0-19da` → 删除 2 个对象（`job-mxyv9r29-f56c`、`job-mxyv9yt3-d533`）；最终 `get_hierarchy` 8 个对象（`job-mxyvg205-04e7`）、EditMode **8/8 通过**（`job-mxyvd9gq-959b`）、Windows 构建 passed（`job-mxyvdkzc-8149`）且 `-rb-smoke` 退出 0（`moved=4.19 collected=1`）；缺失/重复/循环负向请求均被拒 |
| V0.7.5 Sculta 可选适配 | `game_sculta_status` / `game_sculta_generate` 与 CLI `sculta`：检测用户原生 `sculta` 或回退 `npx -y sculta-3d@0.4.7`（固定版本，独立进程）；不把 GPL-3.0-or-later 的 Sculta 源码/二进制加入本仓库或依赖。生成校验后的 OBJ/预览 PNG/源脚本/诊断 JSON 到 `SourceArt/Sculta/`，默认复制 OBJ 到 `UnityProject/Assets/Art/Sculta/`。真实探针：`Crate`（24 顶点/26 面/44 三角，水密），`art-inspect` 识别模型；Unity 6000.7.1f1 `add_object(rotation:[-90,0,0], add_collider:true)` 成功（`job-mxyt35q0-1058`），`get_hierarchy` 读回 `ScultaCrate [MeshFilter, MeshRenderer, MeshCollider]`（`job-mxyt42gt-1d00`） |
| V0.7.7 批量搭建与可玩 3D 验证 | `game_unity_editor` 新增 `add_objects`（1–200 个对象一次创建：按序解析父路径、预校验网格/材质/重复路径、失败不保存、成功只保存一次并返回 `object_paths`）；`templates/unity-slice` 与 `templates/rollball-3d` 的 `HarnessBridge.cs` 同步。真实探针 `examples/probes/sculta-props` 用 `sculta-arena-kit.json` 一次创建 19 个对象（`ScultaArena` + 18 个带碰撞/材质的道具网格，`job-mxyugiee-9e7f`）；`ScultaArena.unity` 加入 Build Settings，EditMode **10/10 通过**（`job-mxyuhssn-28c4`），`unity_build_windows` passed（`job-mxyuij8p-e62b`），`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0（`moved=4.19 collected=1`）；缺失网格的批量请求被预校验拒绝且场景未写入（`job-mxyuh4zm-feb3`） |
| V0.7.6 Sculta 道具模板包与 3D 组装探针 | `templates/sculta-props/` 内置 8 个 MIT 模板脚本 + `recipes.json`：crate / barrel / platform / door / barrier / wall_module / pipe / gear；`game_sculta_generate` 支持 `recipe`（与 `script`/`script_path` 三选一，省略 `name` 默认取 recipe 名），CLI 支持 `sculta recipes` 与 `sculta [name] --recipe <name>`。真实探针 `examples/probes/sculta-props`：8 个 recipe 经 `npx sculta-3d@0.4.7 --strict` 全部水密生成并导入 Unity；`ScultaShowcase.unity` 组装 4 块平台 + 10 个道具/模块（`ScultaAssembly` 层级，14 个 `MeshCollider`，3 个纯色材质；`get_hierarchy` job `job-mxytxz7v-54b3`）；`unity_editmode_tests` **9/9 通过**（`job-mxytwjgq-b4b8`，含 8 个 OBJ 导入尺寸/三角数与场景组装断言）；`art-inspect` 识别 8 个模型，`inspect` 错误 0 提醒 0 |
| V0.7.4 内容数据化与 schema | GridRun 模板/示例新增 `Assets/Game/Resources/grid-content.json` + `grid-content.schema.json` 与纯 C# `GridContent`（无 UnityEngine 依赖）：棋盘、规则、敌人、楼层生成表、升级池均可改数据，`GridRun` 新增 `GridContent` 构造重载并保留原默认构造；`GridGameApp` 通过 `Resources.Load<TextAsset>("grid-content")` 读取，缺失/无效时回退内置默认内容并日志提示；`game_content_validate` / `content-validate` 校验字段、范围、敌人引用、1..maxFloor 楼层覆盖、每层容量与升级数量（校验失败 CLI 退出 1） |
| V0.7.4 可选上下文导出 | `game_context_export` / `context-export` 生成 `.game-harness/context/project-context.json` 与 `.md`（项目/阶段门/任务、Unity inspect 摘要、grid-content 摘要、最近 job、文档与下一步建议）；`write=false` / `--stdout` 只输出 Markdown；只读采集，不限制强 AI 直接读写工程 |
| V0.7.2 APK 参考清点 | `lib/apk.mjs` 零依赖只读读取 APK：AndroidManifest 包名/版本/SDK/权限/启动 Activity、引擎指纹（Unity IL2CPP/Mono、Cocos2d-x、Flutter、React Native、Unreal、Godot）、Unity 版本与 `global-metadata.dat` 元数据版本、`ScriptingAssemblies.json` 程序集名称、ABI/原生库/资源体积；3 个用户提供的真实 APK 在仓库外验证（1 个 Cocos2d-x C++、2 个 Unity IL2CPP 2022.3.62 + metadata v31），不反编译、不脱壳、不提取资源/代码 |
| V0.7.2 开源参考调研 | `docs/OPEN_SOURCE_REFERENCES.md`：整理 awesome-unity 导航、Mindustry（GPLv3）与 jynew（自定义限制性许可，不复制代码/素材）的工程结构与 AI 工作流经验，并列出下一阶段落地顺序 |
| V0.7.3 inspect 只读诊断 | `game_unity_inspect` 新增纯静态诊断（不启动 Unity）：场景/预制体对象与嵌套结构、`m_Script` 缺失脚本、未解析脚本/资源/预制体 GUID、asmdef GUID 引用、构建配置（启用/缺失/重复场景、`BuildGame.cs` 状态）、manifest/asmdef JSON 解析问题；单文件 8 MB、总量 96 MB、`.meta` 索引 80,000 个上限并显式提示截断 |
| V0.7.3 RoboDash 外部验证 | MIT 工程 `Unity-Technologies/2d-gamedemo-robodash`（commit `51793174…`，声明 Unity 2019.3.0f3，在仓库外副本用 Unity 6000.7.1f1 自动升级）跑通 `inspect → reference-study → unity_compile → unity_editmode_tests → unity_build_windows`：诊断错误 0、提醒 2；REA 拆解 68 类/56 脚本/1 场景/28 预制体/15 类设计信号；编译 `job-mxy4x9u6-4fea` exit=0；验证副本新增的最小 EditMode 夹具 `job-mxy56exh-0cd4` **1/1 通过**；构建 `job-mxy56sli-b125` exit=0，产出 `GameHarness.exe`（139,380,561 bytes）。边界：原工程无测试、旧场景在 6000.7.1 的 `EditorSceneManager.OpenScene` 下会崩（`TilemapCollider2D` v1 低于最低 v2），详见 `docs/CROSS_PROJECT_VALIDATION.md` |
| V0.7.1 判定与证据 | `tests === null` 或缺本任务测试 XML 一律判未验证/失败；EditMode XML 按 job 隔离为 `test-results/editmode-<jobId>.xml`；`evidence` 必须带真实 `job_id`，由工具回查 `jobs/*.json` 的 status/exit_code、日志与测试数，对不上就拒；运行模式只能由用户通过 `game-harness mode` 切换，`free` 也不能免 `done` 证据 |
| V0.7.1 后台任务 | 每个 job 由独立监管进程记录 `pid`、执行超时、支持 `cancel` 终止进程树并释放启动锁；同一 Unity 工程同时只允许一个引擎任务；Unreal 探测与预设已移除，当前只支持 Unity |
| 跨工程修复 | `inspect` 读取 `manifest.json` 直接依赖，缺失时回退 `packages-lock.json` 识别内置/传递 Test Framework；`unity_build_windows` 在缺少 `BuildGame.cs` 时自动补装通用 `Assets/GameHarness/Editor/BuildGame.cs`（不覆盖已有实现，冲突抛 `BUILD_HELPER_CONFLICT`） |
| GridRun 真实工程 | `examples/first-slice/UnityProject`：EditMode **23/23**、Windows 构建通过；临时把 `grid-content.json` 改为 5×5/起始生命 17 后构建并 `-gh-smoke` 读回 `hp=17/17 exit=(4,4)`（`job-mxyaeqm0-76c1` 构建 passed，smoke exit=0），证明运行时确实读取数据文件而不只是硬编码默认值 |
| GridRun 真实试玩 | 2 条记录：V0.3 种子 `#515902` fun **2/5**；**V0.5 种子 `#17518` 10 层通关**（HP 13/35、35 击杀、100 步、约 10–12 分钟）fun **3.5/5**；见 `PLAYTESTS.md` |
| RollBall 同源样本组 | 基础 `examples/probes/roll-ball`：3D 物理、Windows 构建、`-rb-smoke`、窗口渲染/移动/超时失败遮罩验证；同步为 `templates/rollball-3d` 后从新目录 `init → scaffold → unity_editmode_tests` 复验 + 构建 + smoke 通过（`moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`）。四个同源变体各只新增一项能力证据，**不再并列展示 N/N**：`meta-save` 新增 3 条 `MetaProgress` 测试与 `-meta-smoke` 磁盘落盘；`tool-layer` 完成 9 类 Editor 桥动作 12 次成功调用（另有 1 次漏传 `scene_path` 错误路径）并验证 `Broken.cs` 诊断返回 `CS0103` 文件/行号；`art-pipeline` 生成 6 种程序化低模（7 个网格对象放进 `Showcase.unity` 读回组件）并完成构建 + smoke；`reference-unity-study` 用 REA 分析自建 RollBall Windows Mono 构建（119 个 DLL 过滤出 2 个用户程序集，2/2 分析成功；用户类型 7/方法 57/调用边 422）与源码工程（13 类/14 类设计信号） |
| REA JS 参考闭环 | `rea-agents@6.0.0` 分析自建 `examples/probes/reference-js` 成功；据此写行为规格与验收用例，**11/11** 通过 |
| 强代理模式 | `mode: "free"` 放宽 WIP/P0 与阶段门硬约束；模式只能由用户在终端用 `game-harness mode guided|free` 切换；`free` 下任务 `done` 仍必须引用可回查的通过 job 证据；`game_custom_run` 可跑任意命令 |
| 跨项目与自建样本验证 | 见 `docs/CROSS_PROJECT_VALIDATION.md`：陌生 MIT 开源工程 `UnityPlayground` 跑通 `inspect`、REA 源码拆解（103 类/14 类设计信号）、`unity_compile`（`job-mxy2ifx9-061b`，exit=0，错误 0）、Editor 桥 `project_info` / `get_hierarchy`（50 对象）；修复后识别内置 `Test Framework 1.9.0（builtin）`，自动补装 `BuildGame.cs` 后 Windows 构建通过（`job-mxy3hygf-69c8`，exit=0，Mono 构建）；外部测试工程 `UnitySystemsShowcase`（MIT，VContainer 改同版本本地包、测试源码未改）EditMode **85/85** 通过（`job-mxy3pzqd-cca0`）且证据回查接受，原样 manifest 因 GitHub git 连接重置失败（`job-mxy3nzoh-fe3b`）列为网络边界；外部 Mono 构建 `DaggerfallUnity v1.1.1` 的 REA 分析 6/6 程序集成功（3,145 用户类型/27,594 方法，最多 6 个程序集）；`UnityPlayground` 0/0 测试被正确拒判 |

## Unity 工具层（V0.6 起，V0.7/V0.7.1/V0.7.2/V0.7.3 扩展）

不是只靠提示词告诉模型“怎么写 Unity”，而是把模型最需要的三类操作做成可执行工具，由 DSH / MCP / CLI 共用：

| 工具 | 作用 | 实现边界 |
| --- | --- | --- |
| `game_unity_inspect` | 只读扫描 Unity 版本、包/Test Framework、场景/预制体/材质/脚本数量、asmdef 程序集引用、构建场景与桥/构建脚本状态；静态诊断场景/预制体结构、缺失脚本、未解析脚本/资源/预制体 GUID、asmdef GUID 引用、构建配置与 JSON 解析问题 | 直接读 `ProjectSettings`、`manifest.json`、`packages-lock.json`（Test Framework 回退来源）、`Assets`、`.asmdef`、场景/预制体/资源 YAML 与 `.meta` 索引，不需要启动 Unity；只读不改工程；超限（单文件 8 MB/总量 96 MB/80,000 个 `.meta`）时提示截断 |
| `game_unity_editor` | 受控的编辑器桥（18 动作）：`project_info`、`list_assets`、`get_hierarchy`、`create_scene`、`add_object`、`add_objects`、`set_object`、`delete_object`、`instantiate_prefab`、`get_component`、`add_component`、`set_component`、`remove_component`、`create_material`、`create_prefab`、`assign_material`、`set_build_scenes`、`create_procedural_mesh` | 每次动作启动一次 Unity 批处理，通过 `GAME_HARNESS_BRIDGE_REQUEST/RESPONSE` 传 JSON；首次调用自动把 `HarnessBridge.cs` 补进工程（已有旧文件不覆盖；新增动作在启动 Unity 前检测桥文件，缺失对应 `case` 时抛 `BRIDGE_OUTDATED` 并提示更新）。`add_objects` 按数组顺序批量创建 1–200 个对象，每项可用 `primitive` / `mesh_path` / `prefab_path` 之一；父对象须为已有对象或本批靠前对象，整批预校验名称/父路径/网格/材质/预制体/重复路径，失败不保存、成功只保存一次；`set_object` 只改传入的 `new_name`/`parent`/`position`/`rotation`/`scale`/`active`，空 `parent` 移到场景根，循环挂父/重名拒绝；`delete_object` 删除场景对象；`instantiate_prefab` 实例化已有 `.prefab`；组件动作 `get_component` 读取可编辑字段名/类型/值（`unsupported` 标只读），`add_component`/`set_component` 用 `properties` 写字段（`float/int/bool/string/enum/vector2/vector3/vector4/color/object`），`remove_component` 移除组件（禁止增删 `Transform`/`RectTransform`）；不驱动 GUI、不手改场景 YAML |
| `game_unity_diagnose` | 解析 job 日志与本任务隔离的 `test-results/editmode-<jobId>.xml`：编译错误文件/行号/错误码、失败测试消息与堆栈、通过/失败/跳过统计、构建失败与成功标记；缺 XML 或 `tests === null` 输出“未验证/失败”及原因 | 不再读取共享 `editmode.xml`，也不再用 mtime 兜底；`ok` 需要 job passed、exit=0、日志非空、无编译/通用错误，测试任务还需 XML 全部通过 |
| `game_art_inspect` | 统计模型/程序化网格/贴图/材质/音频/动画，读取 PNG/JPEG 尺寸与部分 `.meta` 参数，检查 `ArtIncoming/` 导入队列与素材台账，给出五条美术路线（含可选 Sculta） | 只读；不修改工程；`.blend` 仅提醒导出 FBX/GLB |
| `game_sculta_status` | 检查可选 Sculta 是否可用：原生 `sculta` 二进制（`SCULTA_BIN`/PATH）优先，否则提示使用 Node 自带 npx 按需运行固定版本 `sculta-3d@0.4.7`；可 `check_version`，并列出内置道具 recipe | 不自动安装、不捆绑、不复制 GPL-3.0-or-later 工具源码或二进制；仅说明推荐下载与许可边界 |
| `game_sculta_generate` | 调用独立进程 Sculta，支持内置 `recipe`（`crate/barrel/platform/door/barrier/wall_module/pipe/gear`，模板脚本 MIT）或 `script`/`script_path` 生成硬表面低模：校验 `--json` 水密/几何统计，写源脚本/OBJ/预览 PNG/诊断 JSON 到 `SourceArt/Sculta/`，默认复制 OBJ 到 `UnityProject/Assets/Art/Sculta/`（可 `include_glb`） | OBJ 无 UV/法线，适合纯色低模；默认 Z-up，`align(z,min,0)` 贴地，Unity `add_object` 用 `rotation:[-90,0,0]`；不替代 Blender/有机建模 |
| `game_reference_study` | **REA 参考拆解**：识别 Unity 源码工程 / Unity Mono 构建 / JS 应用 / `.apk`，生成 `REFERENCE_STUDY.md`、`study.json`（Mono 构建另含原始 REA 证据）；强制 `authorized: true` | 只分析有权分析的参考对象；不复制源码/素材；Windows IL2CPP 构建只清点不脱壳；APK 只读清点清单/引擎/程序集名称/资源体积，不反编译、不脱壳、不提取资源；不提供破解/去 DRM/绕过付费/广告/授权 |

说明与边界：

- 目前是“窄而硬”的原语，不是通用 Unity C# 执行沙盒：桥支持固定动作集合，复杂逻辑仍走 `game_custom_run` 或直接写 C#/Editor 脚本；强模型上限不被限制。
- 批处理每次都是新进程，`add_object` / `add_objects` / `set_object` / `delete_object` / `instantiate_prefab` / `add_component` / `set_component` / `remove_component` / `assign_material` / `create_prefab` / `get_hierarchy` 等应显式传 `scene_path`；需要一次搭多件道具/关卡模块时用 `add_objects`，避免每个对象各启动一次 Unity；调整已有对象用 `set_object`，复制已有预制体用 `instantiate_prefab`，不要重建网格；组件字段先用 `get_component` 查准字段名与类型，再用 `add_component` / `set_component` 写入。
- 桥文件自举只补缺失：V0.7.8 / V0.7.9 新增的动作需要新桥；旧工作区已有的 `Assets/GameHarness/Editor/HarnessBridge.cs` 不会被自动覆盖，调用新动作会得到 `BRIDGE_OUTDATED`，请先从 `templates/rollball-3d/Assets/GameHarness/Editor/HarnessBridge.cs` 更新该文件再调用。
- 非 DSH 客户端除了 27 个工具，还能通过 MCP `resources/read`（`game-harness://skill/game-harness`）和 `prompts/get`（`game-harness-workflow`）拿到同一份操作规范。
- 证据纪律：`game_task_update` 与 `game_gate_set` 传入的 `evidence` 必须包含真实 `job_id`（如 `job-mxxxx-1a2b`）；工具回查 `jobs/<id>.json` 的 `status/exit_code`、日志非空、本任务测试 XML 与测试数，并与 evidence 文本中的 `7/7 通过`、`passed=7`、`failed=0` 等声明比对，对不上就拒绝。
- 运行模式策略：`project.json` 记录 `mode_policy: "user_only"`；`game_project_update` 不暴露 `mode`，代理调用会被 `MODE_USER_ONLY` 拒绝；只有用户终端 `game-harness mode guided|free` 能切换。
- 后台任务：启动时先原子抢锁（Unity 锁键为 `unity:<abs project path>`），同一工程已有活跃任务时抛 `JOB_LOCKED`；每个 job 由独立监管进程写状态，含 `pid`/`timeout_ms`/`test_results_path`/`tests` 快照；超时标 `timed_out`，取消标 `cancelled`，都会终止进程树并释放锁。CLI 启动任务后立即返回，不会因后台子进程阻塞。
- 构建脚本自举：`unity_build_windows` 缺少 `GameHarness.EditorTools.BuildGame.BuildWindows` 时，会自动安装通用 `Assets/GameHarness/Editor/BuildGame.cs`；已有同名类但缺 `BuildWindows` 抛 `BUILD_HELPER_CONFLICT`。场景选择优先 `EditorBuildSettings` 中启用且存在的场景，否则按路径使用 `Assets` 下全部场景，都没有才创建占位场景；默认输出 `Builds/Windows/GameHarness.exe`（`GAME_HARNESS_BUILD_DIR` 可覆盖目录）。

## V0.7.9：组件字段配置、批量预制体与旧桥检测

- **组件动作**：`game_unity_editor` 新增 `get_component` / `add_component` / `set_component` / `remove_component`，工具总数仍 27，动作数 14 → 18。组件用 `object_path` + `component_type`（类名或全名，大小写不敏感；重名组件用 `component_index` 0 起始，省略且重名时报错列出）定位，禁止增删 `Transform`/`RectTransform`。
- **字段类型与校验**：`properties` 每项 `{ name, type, value, component_type? }`，支持 `float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object`；`enum` 可写枚举名或整数索引/掩码；`object` 空串/null 为 null、`Assets/...` 按资产加载、其余按场景路径找 GameObject（可配 `component_type` 取组件）并在写入后校验引用未被类型系统拒绝。Node 侧严格校验载荷（`INVALID_INPUT`）；桥侧先校验全部属性再 `ApplyModifiedProperties` 并保存，任一失败整批不保存。`get_component` 过滤 `m_ObjectHideFlags` 等元字段，最多返回 100 项并标 `truncated`；Quaternion、LayerMask 等不支持的属性标 `editable:false`。
- **批量预制体**：`add_objects` 单项新增 `prefab_path`（不能与 `primitive`/`mesh_path`/`material_path`/`add_collider:true` 同用），整批预校验 `.prefab` 资产后按序 `PrefabUtility.InstantiatePrefab`，保留预制体链接并支持名称/父级/局部变换。`set_object` 仍不支持组件字段；对象组件配置走新增动作。
- **旧桥检测**：`runUnityEditorAction` 在启动 Unity 前读取工程内 `HarnessBridge.cs`，缺少当前动作的 `case "<action>":` 时抛 `BRIDGE_OUTDATED` 并提示覆盖模板桥；已在旧 `scene-edit` 工程实测拒绝且不启动任务。模板 `templates/unity-slice` 与 `templates/rollball-3d` 的 `HarnessBridge.cs` 同步，最终哈希 `D077E0E6B313B322E03630DB4852DC5B65AF0DD6719A6AFDB14D52EDECB0B55B`。
- **真实探针**：新建独立 `examples/probes/component-edit`（RollBall 自建夹具 + 原创 `ProbeTunable` 脚本/`ComponentEditTests.cs`）。`add_objects` 用 `prefab_path` 一次创建 6 个对象（`job-mxyxykdl-1942`），`get_hierarchy` job `job-mxyxyv5r-e36d` 读回 9 个对象与 3 个 Connected 预制体实例；`Rigidbody` 配置（`job-mxyxzppz-1c9a`）；`ProbeTunable` 12 个字段全部写入（`job-mxyy0vfs-5e1f`）并由 `get_component` 读回（`job-mxyy1489-6dc9`，含场景 Transform、`.mat` 与 `.prefab` 引用）；`remove_component` 移除 `SphereCollider`（`job-mxyy1gqs-2dab`）；`add_component` 同时配置 `SphereCollider.m_Radius=0.4`（`job-mxyy1ohs-b802`）。首轮 `get_component`（`job-mxyy0dud-48fe`）暴露 Unity 对 string 字段 `isArray=true` 导致误标只读，修正后复验通过。
- **负向、测试与构建**：`remove_component Transform`（`job-mxyy2ay2-462e`）、错误类型写 `m_Mass`（`job-mxyy2jbl-0016`）、未知组件（`job-mxyy2qui-4241`）、添加 `Transform`（`job-mxyy2ys7-cfb3`）均失败且未保存，最终 Rigidbody 读回仍为 2.5/false/true（`job-mxyy4tmw-22df`）；最终 `get_hierarchy` job `job-mxyy5201-e883` 9 个对象；`inspect` 错误 0、提醒 0；`unity_editmode_tests` job `job-mxyy3mnq-d058` **8/8 通过**（7 RollBall + 1 ComponentEdit）；`unity_build_windows` job `job-mxyy3x79-9423` passed/exit=0（约 27 秒）；`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `component-edit-smoke.log` 记录 `rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`。
- **边界**：仍是自建 RollBall 同源探针，不是外部第三方工程或完整游戏验证；组件动作只覆盖顶层简单序列化字段，不支持数组/列表、嵌套 struct、Quaternion/LayerMask、子资产引用或 `.prefab` 资产内部/变体编辑；不提供跨调用事务回滚。

## V0.7.8：场景对象编辑闭环与预制体实例化

- **动作扩展**：`game_unity_editor` 新增 `set_object`、`delete_object`、`instantiate_prefab`，工具总数仍 27，动作数 11 → 14。`set_object` 按 `object_path` 定位场景对象，只对传入字段生效：`new_name`、`parent`（空字符串移到场景根）、`position`/`rotation`/`scale`（局部值）、`active`；拒绝空/含 `/` 的新名称、重名目标、循环挂父（自身或后代）；不传 `material_path` 等未支持字段。`delete_object` 删除指定对象并保存场景。`instantiate_prefab` 接受 `prefab_path`、可选 `name`/`parent`/`position`/`rotation`/`scale`，校验 `.prefab` 存在、父路径存在和目标路径不重复后实例化并保存，保留预制体链接。
- **校验与模板**：Node 侧 `buildRequestPayload` 严格校验三类载荷（缺目标、空/非法新名、非法 `parent`/`active`/变换数组、缺失或非 `.prefab` 扩展名均抛 `INVALID_INPUT`）；`templates/unity-slice` 与 `templates/rollball-3d` 的 `HarnessBridge.cs` 同步实现并保持哈希一致；`tests/harness.test.mjs` 新增 1 项综合测试（当前 50/50）。
- **真实探针**：新建独立 `examples/probes/scene-edit`（基于 RollBall 夹具）。`scene-edit-kit.json` 用 `add_objects` 创建 6 个初始对象；随后真实调用 `set_object` 完成改名/变换/失活、重挂改名、重新激活、空 `parent` 移根与 Group 抬高；`create_prefab` 生成 `Marker.prefab` 后由 `instantiate_prefab` 创建 `Marker_A`/`Marker_B`；`delete_object` 删除 `Template`/`DeleteMe`。负向覆盖循环挂父、缺失删除对象、缺失预制体、重复实例路径，均拒绝且未写入多余对象；最终 `get_hierarchy` job `job-mxyvg205-04e7` 读回 8 个对象（2 个 Connected 预制体实例）。
- **测试与构建**：`SceneEditTests`（独立 EditMode 程序集）断言最终场景的层级、局部/世界变换、激活状态、删除结果、预制体实例链接、材质与 `BoxCollider`；最终 EditMode job `job-mxyvd9gq-959b` **8/8 通过**；`inspect` 错误 0、提醒 0；`EditLab.unity` 设为唯一构建场景，`unity_build_windows` job `job-mxyvdkzc-8149` passed/exit=0，`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0（`moved=4.19 collected=1`）。首轮修正了一次测试断言（误写 `Marker_A` 世界 y），详情见探针 README。
- **边界**：`scene-edit` 仍是自建 RollBall 同源探针，不是外部第三方工程或完整游戏验证；`set_object` 只覆盖名称、局部变换、父级与激活，不添加/移除组件，不改材质/网格/组件字段，也不编辑 `.prefab` 资产内部；尚无批量编辑或跨调用事务回滚。旧工作区自带旧版 `HarnessBridge.cs` 不会被覆盖，使用新动作前需手动更新。

## V0.7.7：批量场景搭建与可玩 3D 竞技场验证

- **批量动作 `add_objects`**：`game_unity_editor` 新增该动作（工具总数仍 27，动作数变 11），传 `scene_path` + `objects` 数组（1–200 项）；每项支持 `name` / `primitive` / `parent` / `position` / `rotation` / `scale` / `material_path` / `mesh_path` / `add_collider`。数组按顺序创建，父对象可以是场景已有对象或本批靠前的对象；整批先校验名称/父路径/网格资产/材质资产与重复目标路径，失败不保存场景，成功后只保存一次并返回 `object_paths`。Node 侧同样做严格的字段/类型/长度校验（`INVALID_INPUT`）。
- **模板同步**：`templates/unity-slice` 与 `templates/rollball-3d` 的 `HarnessBridge.cs` 同步加入 `add_objects`，并保持单对象 `add_object` 行为不变。
- **真实探针**：`examples/probes/sculta-props/sculta-arena-kit.json` 用一次 `editor add_objects` 在 `Assets/Game/ScultaArena.unity` 创建 `ScultaArena` + 18 个网格对象（4 块平台、3 面模块墙、门、路障×2、管道立/卧、齿轮、木箱×3、木桶×2），全部赋纯色材质并带 `MeshCollider`；`get_hierarchy` job `job-mxyugtcc-6872` 读回 21 个对象（含相机/灯光）。负向验证：首项合法、次项引用缺失网格的请求被拒绝（`job-mxyuh4zm-feb3`），场景未写入 `ShouldNotExist`。
- **可玩构建与冒烟**：`ScultaArena.unity` 设为唯一构建场景；`unity_editmode_tests` job `job-mxyuhssn-28c4` **10/10 通过**（新增 `PlayableArenaSceneHasBatchAssembledPropsAndClearSmokePath`：18 个网格/碰撞体/材质、叠放与贴地位置、+X 冒烟通道与 6 个拾取点周围保持净空）；`unity_build_windows` job `job-mxyuij8p-e62b` passed/exit=0；构建产物 `GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`。
- **边界**：`ScultaArena` 仍是自建 RollBall 同源探针，用于验证批量场景搭建、碰撞/材质保存、真实构建与启动路径，不是完整游戏或外部项目验证；`add_objects` 当前没有删除/移动/改组件能力，场景仍只保存一次，不支持事务回滚已存在的资产变更（批处理中未保存的新对象不会落盘）。

## V0.7.6：Sculta 硬表面道具模板包与 3D 组装探针

- **内置模板包**：`templates/sculta-props/` 提供 8 个由本项目编写的 MIT 模板脚本与 `recipes.json` 清单（`crate`、`barrel`、`platform`、`door`、`barrier`、`wall_module`、`pipe`、`gear`），每个脚本统一 Z-up、米、`align(z, min, 0)` 贴地；详细尺寸/用法见 `templates/sculta-props/README.md`。模板脚本是原创 Sculta-Pipe 表达式，未复制 Sculta 源码或示例。
- **工具与 CLI**：`game_sculta_generate` 新增 `recipe` 参数（与 `script`、`script_path` 互斥）；仅传 `recipe` 时输出名默认取 recipe 名，报告记录 `recipe` 名称/模板文件/MIT 许可。`game_sculta_status` 列出可用 recipe；CLI 新增 `sculta recipes` 与 `sculta [name] --recipe <name>`。
- **真实探针** `examples/probes/sculta-props`：用 `npx -y sculta-3d@0.4.7 --strict` 真实生成 8 个道具（全部水密，统计与 `recipes.json` 的 `expected` 一致），导入 `UnityProject/Assets/Art/Sculta/`；在 `Assets/Art/ScultaShowcase.unity` 组装 4 块平台 + 墙×2、门、木箱×2（叠放）、木桶、路障、齿轮、管道立放/横放，共 14 个网格对象，全部带 `MeshRenderer`、纯色材质（Wood/Stone/Metal）与 `MeshCollider`，挂在 `ScultaAssembly/PlatformDeck` 层级下。
- **证据**：`get_hierarchy` job `job-mxytxz7v-54b3`（18 对象/14 网格对象均含 MeshCollider）；`unity_editmode_tests` job `job-mxytwjgq-b4b8` **9/9 通过**（RollBall 原有 7 项 + `ScultaPropTests` 2 项：8 个 OBJ 的 Unity 导入包围盒尺寸与三角数、场景 14 个 MeshCollider/材质/层级/叠放间距 0.8m/横放管道贴地）；`art-inspect` 识别 8 个模型与 4 个材质；`inspect` 错误 0、提醒 0。
- **首轮修正**：旧版 `wall_module` 用布尔开槽产生 n 边形，Sculta 报告 316 三角而 Unity 重三角化为 276 三角（首轮 job `job-mxytusk2-b110` 8/9）；改为上下横梁 + 三立柱的框架脚本后，Sculta/Unity 均为 228 三角，复跑 9/9 通过。
- **边界**：这是**自建样本验证**，不是外部第三方工程或完整游戏验证；V0.7.6 当时未做 Windows 打包（V0.7.7 已补 `ScultaArena.unity` 的构建与 `-rb-smoke`），也不把 8 个探针 OBJ 当作成品美术。OBJ 仍无 UV/法线，只适合纯色低模原型；Sculta 仍是 GPL-3.0-or-later 外部独立进程，模板包 MIT 不代表 Sculta 被并入本项目。

## V0.7.5：可选 Sculta 硬表面低模工具

- **定位**：`Sculta`（`wrong-nebula/sculta`，npm `sculta-3d`）是面向 AI 的声明式 3D 硬表面/B-rep 建模工具，适合在没有 Blender/外部素材时补参数化箱体、齿轮、管道、模块件等低模；不做有机雕刻、角色绑定、动画、着色器节点或贴图绘制。
- **可选、不捆绑**：Sculta 为 **GPL-3.0-or-later**，Game Harness 为 MIT。本项目不把其源码/二进制加入仓库、安装包或 `package.json` 依赖，只调用用户环境中的独立进程：优先 `SCULTA_BIN` / `sculta_bin` / PATH 中的原生二进制，否则回退 `npx -y sculta-3d@0.4.7`（首次需联网下载到 npm 缓存）。这是降低再分发/衍生作品风险的边界，**不是法律意见或自动免责**；商业再分发前请核对 GPL 义务。
- **工具**：`game_sculta_status` 检查可用性；`game_sculta_generate` 生成 `SourceArt/Sculta/<name>.{sculta,obj,png,sculta-report.json}`（可选 GLB），默认复制 OBJ 到 `UnityProject/Assets/Art/Sculta/<name>.obj`。CLI：`node bin/game-harness.mjs sculta status|generate...`（示例见 `docs/ART_PIPELINE.md` 路线 E）。
- **实测要点**：Windows Node 22.23.2 + `npx sculta-3d@0.4.7` 正常；箱子 24 顶点/26 面/44 三角、`watertight=true`；Unity 6000.7.1f1 原生识别 `.obj`（`.glb` 默认被标为 `other`，需 glTFast）；`add_object` 可直接引用 `.obj`，`rotation: [-90,0,0]` 把 Z-up 立成 Y-up，`add_collider: true` 生成 MeshCollider；OBJ 导出即使加 `unwrap()`/`smooth()` 也不含 UV/法线（`vt=0, vn=0`），只适合纯色/低模占位。`--pivot base` 在 0.4.7 未改变 OBJ 包围盒，脚本用 `align(z, min, 0)` 实测贴地有效。
- **验证**：Node 47/47（新增 Sculta 检测/npx 固定版本、生成管线、CLI、许可边界与失败清理测试）；仓库外探针 `sculta-integration-workspace` 跑通 `sculta status → sculta Crate → art-inspect 识别 Assets/Art/Sculta/Crate.obj → add_object`（`job-mxyt35q0-1058`）→ `get_hierarchy` 读回 `ScultaCrate [MeshFilter, MeshRenderer, MeshCollider]`（`job-mxyt42gt-1d00`）。详见 `docs/ART_PIPELINE.md` 与 `docs/OPEN_SOURCE_REFERENCES.md`。

## V0.7.4：数据驱动内容与可选上下文导出

- **网格肉鸽内容数据化**：`templates/unity-slice` 与 `examples/first-slice` 新增 `Assets/Game/Resources/grid-content.json` 及同目录 `grid-content.schema.json`。`GridContent.cs`（`Game.Runtime`，`noEngineReferences: true`）用轻量内置 JSON 解析器读取并校验；`GridRun` 保留原构造签名与静态默认辅助方法，新增 `GridRun(seed, GridContent, ...)` 重载；`GridGameApp` 从 `Resources` 加载，缺失或解析失败回退内置默认内容并日志提示。扩展关卡/敌人/升级时改 JSON 即可，不必先改规则代码。
- **校验入口**：`node bin/game-harness.mjs content-validate [--file <path>] [--workspace <dir>]` 或 `game_content_validate` 工具；检查必填字段/未知字段/类型/范围、敌人引用、楼层恰好覆盖 `1..maxFloor`、重复楼层/重复 id、每层敌人数量不超过 `width*height-2`、升级数量不少于 `upgradeChoices`。C# 运行时与 Node 校验使用同一组约束；内容无效时 CLI 退出码为 1。
- **可选上下文包**：`node bin/game-harness.mjs context-export [--max-items 20] [--stdout] [--workspace <dir>]` 或 `game_context_export` 工具，写出 `.game-harness/context/project-context.json` / `.md`（默认 `write: true`；`--stdout` 不落盘）。它只是只读快照，强 AI 仍可直接读任意文件或调用其他工具，不构成上限。
- **验证**：Node 44/44（新增内容校验、CLI/tool、上下文导出 3 项）；`examples/first-slice` 真实 Unity EditMode **23/23**（`job-mxyae2or-b3da`，含 `Resources.Load<TextAsset>("grid-content")` 解析测试）；临时修改示例内容为 5×5、`startHp=17` 后 `content-validate` 通过，构建 `job-mxyaeqm0-76c1` passed/exit=0，`GameHarness.exe -batchmode -nographics -gh-smoke` 退出 0 并输出 `[GameHarness] smoke-ok ... hp=17/17 enemies=2 exit=(4,4)`。验证后已恢复模板与示例的默认内容（两者 `Assets/Game` 哈希一致）。

## V0.7：REA 参考拆解与 3D 美术管线

两份专题文档与一份调研：

- `docs/REFERENCE_STUDY.md`：REA 能分析什么（Unity 源码/Mono 构建/JS 应用/APK 只读清点）、合规边界、报告怎么变成行为规格与验收用例、自建 RollBall 构建与 3 个 APK 样本验证结果；
- `docs/ART_PIPELINE.md`：用户导入之外的路线（程序化低模、免费 CC0 素材包、Blender 脚本/AI 辅助、可选 Sculta 硬表面低模）以及各类资源（模型/贴图/动画/音效/UI/特效）的替代方案与导入规格；
- `docs/OPEN_SOURCE_REFERENCES.md`：awesome-unity、Mindustry、jynew 三个参考源的许可边界、可借鉴结构与下一阶段建议。

**REA 参考拆解**要点：Unity 编辑器构建的托管 DLL（`*_Data/Managed/Assembly-CSharp*.dll`）可直接由 `rea-dotnet-static` 读取类型/方法/字段/IL 锚点与调用边；APK 走零依赖只读清点，给出包信息、引擎与后端、程序集名称线索和资源体积，不反编译/不脱壳/不提取资源；报告用 9 条“拆解清单”引导写 `BEHAVIOR_SPEC.md` 与 `ACCEPTANCE_CASES.md`。**不做破解、去 DRM、绕过付费/会员/广告/授权或解密商业资源包**，只分析你拥有或获授权的对象。

**3D 美术**要点：`create_procedural_mesh` 在 Unity 编辑器内直接生成 `ramp / stairs / arch / column / disc / rock` 六种低模（每面独立顶点、硬边、y=0 贴地）；`add_object(mesh_path, add_collider)` 直接把网格放进场景。需要更精细美术时走 `ArtIncoming/` → `game_art_inspect` → `Assets/Art/...`，或 Blender 脚本（本机当前未安装 Blender，需要用户安装），硬表面低模还可选用外部 Sculta（`game_sculta_generate`，不随仓库分发）。

## 示例切片：GridRun（格子肉鸽）

`examples/first-slice/UnityProject`（以及同步后的 `templates/unity-slice`）是一套可直接玩的占位 UI 回合制格子肉鸽：

- **规则**：6×6 网格、10 层（共 35 个敌人）；初始 HP 20 / 攻击 3、层间回复 4 HP；史莱姆与重甲兽按层数成长，最终层 5 个敌人；
- **回合**：移动或等待后敌人行动；相邻敌人攻击，否则朝玩家靠近；撞向敌人即攻击并消耗回合；
- **出口**：清空本层敌人后出口解锁；到达出口三选一升级（6 种中随机 3 种：锋利边缘 +2 攻、重击 +3 攻 -3 生命上限、铁皮身躯 +5 生命上限并回复 5、深呼吸回复 12、战斗节奏 +1 攻 +3 生命上限、吞噬击杀回复 2），随后进入下一层；通过第 10 层出口获胜，HP 归零失败；
- **V0.5 反馈修复**：右栏敌人摘要预留固定多行区域（5 个敌人也不再压住“行动日志”标题）；加入伤害飘字、受击/击杀描边闪烁、轻微震屏、低血警示与清场提示；结算界面显示历史最佳与本地新纪录（`Application.persistentDataPath/gridrun-meta.txt`）；
- **操作**：方向键 / WASD 或点击相邻格移动，`Space` 等待，数字键 `1–3` 选升级，`R` 重开；
- **入口**：`examples/first-slice/UnityProject/Builds/Windows/GameHarness.exe`（1280×720，`GameBootstrap` 自动启动）。

规则核心在 `Assets/Game/Runtime/GridRun.cs`（纯 C#、`noEngineReferences`），本地记录在 `Assets/Game/Runtime/MetaProgress.cs`，占位 UI 在 `Assets/Game/Presentation/GridGameApp.cs`。V0.5 已按试玩反馈修复 UI 重叠、拉长到 10 层并重做升级取舍；当前仍有美术/音效占位、真人试玩记录 2/5 等未完成项。

## 3D 物理模板：RollBall（能力探针）

`examples/probes/roll-ball` 验证 Unity 3D 物理路线，并抽象为 `templates/rollball-3d`：

- **玩法**：45 秒内控制蓝色球收集 6 个光球，红色追猎者会追击并造成伤害；3 HP 归零或超时失败，收集全部光球获胜，`R` 重开；
- **结构**：`RollBallRules` 纯规则（EditMode 7/7），`RollBallGame` 运行时用 primitive 搭建 3D 场景、Rigidbody 移动、触发器拾取、失败/胜利遮罩；
- **坑点修复**：构建后 Standard shader 被剔除导致洋红，改为 `Resources/RuntimeColor.mat` 克隆材质；相机偏移/FOV 调整；追猎者碰撞体禁用，使用 trigger + 距离兜底拾取；
- **模板选择**：`game-harness scaffold --template grid|rollball` 或工具 `game_unity_scaffold({ template })`，已有工程不覆盖；不要在同一 UnityProject 混用两套启动逻辑。

## 软件版（CLI + MCP）

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"

node bin/game-harness.mjs doctor
node bin/game-harness.mjs init --workspace "D:\MyGame" --name "我的游戏" --genre "3D 物理" --core-loop "滚球收集"
node bin/game-harness.mjs mode guided --workspace "D:\MyGame"   # 仅用户在终端切换模式
node bin/game-harness.mjs scaffold --workspace "D:\MyGame" --template rollball
node bin/game-harness.mjs inspect --workspace "D:\MyGame"
node bin/game-harness.mjs editor create_scene --workspace "D:\MyGame" --json '{"scene_path":"Assets/Demo/Demo.unity","include_default_objects":true}'
node bin/game-harness.mjs editor get_hierarchy --workspace "D:\MyGame" --json '{"scene_path":"Assets/Demo/Demo.unity"}'
node bin/game-harness.mjs preset unity_editmode_tests --workspace "D:\MyGame" --timeout-ms 1800000
node bin/game-harness.mjs wait <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs diagnose <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs cancel <job-id> --workspace "D:\MyGame"
node bin/game-harness.mjs status --workspace "D:\MyGame"
```

工具层常用命令：

| 命令 | 作用 |
| --- | --- |
| `inspect` | 只读检查 Unity 工程结构（版本/包/资源/程序集/构建场景） |
| `editor <action> --json '<args>'` | 运行 Unity Editor 桥动作并返回结构化结果（含 `create_procedural_mesh`） |
| `diagnose [jobId]` | 结构化诊断最近或指定 job 的编译/测试/构建错误；缺本任务 XML 标未验证 |
| `art-inspect [--incoming-dir ArtIncoming]` | 检查美术资产、程序化网格、导入队列与素材台账，给出可用美术路线 |
| `sculta status [--check-version]` | 检查可选 Sculta 外部工具是否可用（不安装）、推荐下载/许可说明并列出内置 recipe |
| `sculta recipes` | 列出 8 个内置 Sculta 硬表面道具配方（尺寸/三角数/说明/用法） |
| `sculta [name] --recipe <recipe> [--glb] [--no-import]` | 用内置道具配方生成硬表面低模 OBJ/预览/源脚本；省略 name 默认取 recipe 名；默认复制 OBJ 到 `Assets/Art/Sculta/` |
| `sculta <name> --script-file <file> [--glb] [--no-import]` | 用自定义 Sculta 脚本生成硬表面低模 OBJ/预览/源脚本；默认复制 OBJ 到 `Assets/Art/Sculta/` |
| `reference-study <参考对象> --authorized [--output-dir <目录>]` | 用 REA/静态扫描拆解参考 Unity 工程、Unity Mono 构建、JS 应用或 `.apk`（APK 只读清点），生成 `REFERENCE_STUDY.md` 与 `study.json` |
| `mode <guided|free>` | 仅用户：切换项目运行模式并刷新 `AGENTS.md` 规则 |
| `cancel <jobId>` | 取消运行中的后台任务、终止进程树并释放启动锁 |

REA 参考拆解（只对有权分析的参考对象使用；`--authorized` 必填）：

```powershell
# JS 应用（旧路径仍可用）
node bin/game-harness.mjs rea-analyze examples/probes/reference-js --authorized --output-dir examples/probes/reference-js-analysis/generated
node bin/game-harness.mjs reference-study "C:\Refs\SomeGame\Builds\Windows" --authorized --output-dir examples/probes/reference-unity-study/some-build
node bin/game-harness.mjs reference-study "C:\Refs\SomeOpenSourceUnityGame" --authorized --output-dir examples/probes/reference-unity-study/some-project
node bin/game-harness.mjs reference-study "C:\Refs\sample.apk" --authorized --output-dir "C:\Refs\out\sample-apk-study"
```

美术检查示例：

```powershell
node bin/game-harness.mjs art-inspect --workspace examples/probes/art-pipeline

# 可选 Sculta 硬表面低模（不随 Game Harness 分发；可用原生二进制或 npx 按需运行）
node bin/game-harness.mjs sculta status --workspace <workspace> --check-version
node bin/game-harness.mjs sculta recipes
node bin/game-harness.mjs sculta Crate --recipe crate --workspace <workspace>
node bin/game-harness.mjs sculta Crate --workspace <workspace> --script-file crate.sculta
```

或直接调用工具：`game_sculta_generate({ recipe: "crate", name: "Crate" })`（`name` 可省略）。

常用命令：

| 命令 | 作用 |
| --- | --- |
| `doctor` | 探测 Unity Hub / Unity Editor 与项目路径（当前仅支持 Unity） |
| `init --name ... [--mode guided\|free]` | 由用户初始化 `.game-harness`、GDD、范围卡、AGENTS.md；创建后模式只能由用户用 `mode` 切换 |
| `mode <guided\|free>` | 仅用户：切换项目模式；代理调用 `game_project_update` 改变模式会被 `MODE_USER_ONLY` 拒绝 |
| `scaffold [--template grid\|rollball]` | 套用已验证的 Unity 模板（含 `HarnessBridge.cs`，不覆盖已有文件） |
| `inspect` | 只读检查 Unity 工程结构 |
| `editor <action> --json '<args>'` | 调用受控 Unity Editor 桥（列资源/读层级/建场景对象/材质/预制体等） |
| `diagnose [jobId]` | 解析本任务隔离日志与 EditMode XML 为结构化诊断；缺 XML 判未验证 |
| `rea-analyze <dir> --authorized` | 用 REA 6.0.0 生成参考 JS 应用的证据与摘要（输出在参考目录之外） |
| `art-inspect [--incoming-dir <dir>]` | 美术资产/程序化网格/导入队列检查与路线建议 |
| `reference-study <ref> --authorized` | REA 参考拆解：Unity 源码工程、Unity Mono 构建、JS 应用或 `.apk`（APK 只读清点，不反编译/不脱壳） |
| `preset <name> [--timeout-ms N]` | 后台运行 `unity_compile / unity_editmode_tests / unity_build_windows / unity_open`，省略 `--timeout-ms` 时批任务默认 30 分钟、`unity_open` 不超时 |
| `wait <jobId>` / `jobs` | 等待任务并看日志尾部 / 列出历史任务（含 pid/exit/测试摘要） |
| `cancel <jobId>` | 取消运行中任务并释放启动锁 |
| `tool <name> --json '<json>'` | 调用任意工具（含 `game_custom_run` 任意命令） |
| `mcp --workspace <dir>` | 启动 MCP stdio 服务器，给任意 MCP 客户端接入 |

MCP 客户端配置示例见 `docs/MCP_SETUP.md`。核心原则是**适配器很薄、核心不锁死**：任何 AI 都可以只把 Game Harness 当“Unity 执行器 + 证据账本”，也可以完全不用它的流程。

## DeepSeek Harness 插件

项目本身是 DSH bundle（`package.json` 的 `dsh.bundle.patch` → `cordis.patch.yml`）。安装前确保 PATH 中有 `pnpm`（`npm install -g pnpm`）：

```powershell
npx -y @deepseek-ai/dsh plugin --profile web add "C:\Users\admin\Documents\game-harness"
npx -y @deepseek-ai/dsh web
```

启动后会话中有 27 个 `game_*` 工具与 `game-harness` 技能。DSH 插件只是 `lib/tools.mjs` 的薄适配器，与软件版共用完全相同的实现。

## 两种运行模式：不限制强 AI 的上限

| 模式 | 适合谁 | 规则 |
| --- | --- | --- |
| `guided`（默认） | 弱/中型代理、需要防跑偏 | 阶段门推进；一次只做一个 P0；`done` 需可回查的 job evidence；`passed` 需可回查的 job evidence |
| `free` | 强代理、想自由发挥 | 阶段门、范围卡、P0/`doing` 上限只是可选账本，不再因 WIP 或阶段门无证据而抛错；可并行、可扩展、可跳过流程；但任务 `done` 仍必须引用真实通过、可回查的 job 证据 |

- 模式由用户在初始化时选择（仅终端 `init --mode free`），**创建后只能由用户在终端执行 `game-harness mode guided|free` 修改**；`game_project_update` 不暴露模式，代理自行调用会被 `MODE_USER_ONLY` 拒绝；代理通过 `game_project_init` 传 `mode: "free"` 同样被拒（默认 `guided`），报错文案不会引导代理切 `free`；
- `AGENTS.md` 受管块会随模式更新，`free` 模式明确写着“不限制代理的架构、功能范围与任务并行”，同时注明 `done` 仍要真实 job 证据；
- 逃生口 `game_custom_run` 不设命令白名单（command + args 直接启动，不经 shell；需要 shell 时可用 `cmd /c` 或 `powershell`），仍保留后台 job、日志、超时、取消与启动锁；
- 后台任务由独立监管进程管理：`game_custom_run` / `game_preset_run` 启动后立即返回 `job id` 与 `pid`；`game_job_cancel` 或 CLI `cancel` 可取消，任务超时标 `timed_out`；
- `game_job_wait` 让 MCP/CLI 一次拿到最终状态与日志尾部；
- 核心逻辑不依赖 DSH，MCP 让更多 AI 客户端可接入；后续可再加 GUI 安装包或桌面壳，而不动核心。

## 工具（27 个，DSH / MCP / CLI 共用）

| 工具 | 作用 |
| --- | --- |
| `game_project_init` | 初始化项目账本、GDD、范围卡、AGENTS.md（引擎仅 `unity`；可选 `mode` 由用户初始化选择） |
| `game_project_get` | 读取模式、范围卡、阶段门、任务摘要 |
| `game_project_update` | 更新 `editor_path`、Unity 工程路径、核心循环（**不含 mode**；模式仅用户 CLI 可改） |
| `game_engine_status` | 探测 Unity Hub / Unity Editor（当前不支持 Unreal） |
| `game_unity_scaffold` | 套用已验证的 Unity 模板：`grid` 或 `rollball`（含编辑器桥，不覆盖已有文件） |
| `game_unity_inspect` | 只读检查 Unity 版本、包、场景/预制体/材质/脚本、asmdef 与构建场景，并给出场景/预制体结构、缺失脚本、未解析 GUID 与构建配置静态诊断 |
| `game_unity_editor` | 受控 Editor 桥（14 动作）：列资源、读层级、创建场景/对象/批量对象（`add_objects`）、编辑/删除对象（`set_object` / `delete_object`）、实例化预制体（`instantiate_prefab`）、材质/预制体/程序化网格、赋材质、设置构建场景 |
| `game_unity_diagnose` | 把 job 日志与本任务隔离的 EditMode XML 解析为编译错误/失败测试/统计；缺 XML 或 `tests === null` 判未验证/失败 |
| `game_art_inspect` | 美术资产与导入队列检查：模型/程序化网格/贴图尺寸/音频/材质/台账/路线建议 |
| `game_content_validate` | 校验 `grid-content.json`（字段/范围/引用/楼层覆盖/容量/升级池），与 schema、C# 解析及 Node 校验同源（第 24 个工具） |
| `game_context_export` | 可选导出 `.game-harness/context/project-context.json/.md` 紧凑项目上下文包；`write: false` 只返回 Markdown（第 25 个工具） |
| `game_sculta_status` | 检查可选 Sculta（GPL-3.0-or-later 外部工具）是否可用：原生二进制优先，否则提示 npx 固定版本；不安装、不捆绑；列出 8 个内置 recipe（第 26 个工具） |
| `game_sculta_generate` | 调用独立进程 Sculta，按内置 `recipe`（8 个 MIT 模板脚本）或自定义脚本生成硬表面低模 OBJ/PNG/源脚本/诊断 JSON；校验水密并默认复制 OBJ 到 `Assets/Art/Sculta/`（第 27 个工具） |
| `game_reference_study` | REA 参考拆解：Unity 源码工程 / Unity Mono 构建 / JS 应用，输出报告与证据（需 `authorized: true`） |
| `game_rea_analyze_reference` | 对有权分析的本地 JS 应用生成 REA 证据摘要（`evidence.json` / `rea-summary.md`） |
| `game_task_create` / `game_task_update` / `game_task_list` | 任务板；`done` 的 evidence 必须带真实 job id 并通过回查，free 模式同样要求 |
| `game_gate_set` | G0–G5 阶段门；guided 下 `passed` 需已验证证据，free 可省略证据但提供时仍回查 |
| `game_preset_run` | `unity_compile` / `unity_editmode_tests` / `unity_build_windows` / `unity_open`；支持 `timeout_ms`，带 Unity 启动锁与按 job 隔离的测试 XML |
| `game_custom_run` | 任意命令后台任务（强代理逃生口），支持 `timeout_ms`（默认 30 分钟） |
| `game_job_status` / `game_job_wait` / `game_job_log` / `game_jobs_list` | 后台任务查询（含 pid/超时/退出码/测试快照） |
| `game_job_cancel` | 取消运行中的 job，终止进程树、释放启动锁 |
| `game_playtest_add` | 追加试玩记录到 `docs/qa/PLAYTESTS.md` |

## 开发者命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
npm test                 # 51 个单元测试
npm run check            # 语法检查
node examples/probes/reference-js-analysis/acceptance-cases.mjs  # REA 行为规格 11 条验收用例
node scripts/doctor.mjs  # 探测 Unity
```

## 目录结构

```text
game-harness/
├─ index.mjs                 ← DSH 插件薄适配器
├─ bin/game-harness.mjs      ← 软件版 CLI + MCP 入口
├─ lib/
│  ├─ tools.mjs              ← 27 个工具的唯一定义（DSH/MCP/CLI 共用）
│  ├─ mcp.mjs                ← 零依赖 MCP stdio 服务器（tools + resources + prompts）
│  ├─ harness.mjs            ← 项目/任务/阶段门/模式/试玩账本与证据准入
│  ├─ evidence.mjs           ← evidence 回查 jobs/*.json、日志与测试数声明比对
│  ├─ engines.mjs            ← Unity 探测、预设命令、测试 XML 模板与编辑器桥命令
│  ├─ jobs.mjs               ← 后台任务 API（pid/取消/超时/启动锁）
│  ├─ job-runner.mjs         ← 每任务独立监管进程（脱离 CLI/MCP 生命周期）
│  ├─ scaffold.mjs           ← 双模板复制与 manifest 合并
│  ├─ unity.mjs              ← Unity 工程检查、编辑器桥调用与桥安装
│  ├─ unity-parsers.mjs      ← 纯 Unity 日志 / NUnit XML 解析与通过判定
│  ├─ unity-diagnostics.mjs  ← 按 job 隔离的 Unity 诊断与 ok/未验证判定
│  ├─ assets.mjs             ← 美术资产检查（模型/贴图/程序化网格/导入队列/路线建议）
│  ├─ sculta.mjs             ← 可选 Sculta 外部进程适配器（检测/生成/校验；不捆绑 GPL 代码）
│  ├─ reference.mjs          ← REA 参考拆解（Unity 源码/构建、JS 应用、报告渲染）
│  ├─ rea.mjs                ← REA 6.0.0 调用 + 证据摘要 + 授权/路径边界
│  ├─ content.mjs            ← grid-content.json schema 约束校验（镜像 C# GridContent.Parse）
│  └─ context.mjs            ← 可选项目上下文快照（.game-harness/context/）
├─ templates/unity-slice/    ← GridRun 2D 模板（EditMode 23/23，含 MetaProgress、HarnessBridge 与 grid-content 数据/schema）
├─ templates/rollball-3d/    ← RollBall 3D 物理模板（EditMode 7/7，含 HarnessBridge）
├─ templates/sculta-props/   ← 8 个 MIT Sculta 硬表面道具模板脚本 + recipes.json + README（Sculta 本身不随仓库分发）
├─ examples/first-slice/     ← GridRun V0.5 示例项目 + 已构建工程 + 试玩记录
├─ examples/probes/roll-ball/           ← RollBall 3D 物理基础探针
├─ examples/probes/meta-save/           ← 存档探针（相对基础样本新增 3 条存档测试 + `-meta-smoke`；复用 RollBall 模板）
├─ examples/probes/tool-layer/          ← 工具层探针（inspect/editor/diagnose + 构建 + smoke；复用 RollBall 模板）
├─ examples/probes/art-pipeline/        ← 美术管线探针（6 程序化网格、Showcase 场景；复用 RollBall 模板）
├─ examples/probes/sculta-props/        ← Sculta 道具模板与批量搭建探针（8 个 recipe；V0.7.7 批量竞技场构建/冒烟；复用 RollBall 模板）
├─ examples/probes/scene-edit/          ← 场景对象编辑探针（set_object/delete_object/instantiate_prefab；EditMode 8/8 + 构建/冒烟；复用 RollBall 模板）
├─ examples/probes/reference-unity-study/ ← REA 参考拆解报告与证据（自建 RollBall 构建/源码）
├─ examples/probes/reference-js/        ← 自建授权 JS 参考样本
├─ examples/probes/reference-js-analysis/ ← REA 摘要 → 行为规格 → 11 条验收用例
├─ docs/PLAN.md              ← 路线与验收
├─ docs/CROSS_PROJECT_VALIDATION.md ← 跨项目与自建样本验证、外部对象来源及失败边界
├─ docs/REFERENCE_STUDY.md   ← REA 参考拆解指南与合规边界
├─ docs/ART_PIPELINE.md      ← 3D 美术与资源管线（程序化/导入/CC0/Blender/Sculta）
├─ docs/ENGINE_SETUP.md      ← LTSC 安装记录与 Unity 指引
├─ docs/MCP_SETUP.md         ← MCP 接入示例
├─ docs/WORKFLOW.md          ← guided/free 工作流、证据与任务纪律
└─ tests/harness.test.mjs    ← 51 个单元测试
```

## 许可与边界

- 本项目 MIT；DSH 为 MIT；Unity 为权利人商标，本包不分发引擎或游戏素材；Unreal 不在当前支持范围。
- Sculta 为外部可选工具，许可证 **GPL-3.0-or-later**；本包不捆绑、不复制、不修改其源码或二进制，不把它列为 npm 依赖；只通过独立进程调用用户环境中的 `sculta` 或 `npx -y sculta-3d@0.4.7`。选择“推荐下载 + 外部调用”可降低再分发/衍生作品风险，但不是法律意见或自动免责；商业发布前请自行核对 GPL 义务。
- 只分析/使用你拥有或明确获授权的参考程序；REA 只用于静态证据、行为规格与验收用例，不复制源码或素材。
- 当前参考拆解覆盖 Unity 源码工程、Unity Mono 构建（REA 读取托管 DLL 元数据）、JS 应用及 Android APK 只读静态清点；Windows IL2CPP 构建只做文件清点，不脱壳、不反编译、不提供商业游戏加密资源包解密/解包。
- 不做绕过付费墙、会员、广告、授权校验、DRM 或模型越狱的组件；个人免费版引擎的收益门槛与商用条款以官网当前条款为准。
- 本机 REA 默认锁定 `rea-agents@6.0.0`：实测 6.5.0/6.7.0 的 Windows 原生自检（私有对象 DACL）失败，7.x 要求更高 Node 22 小版本；升级 Node 或修复自检后可用 `GAME_HARNESS_REA_PACKAGE` 覆盖并重跑探针。