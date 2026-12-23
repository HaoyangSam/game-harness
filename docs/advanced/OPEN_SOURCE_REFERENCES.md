# 开源参考源调研（2026-12-22）

> 目的：从外部优秀游戏/工具项目中提炼**工程结构与工作流经验**，为 Game Harness 的下一阶段开发定方向；不是引入第三方源码或素材。所有仓库均不复制代码/资源进本仓库，使用前请以各仓库最新 LICENSE 为准。

## 1. 三个参考源速览

| 参考源 | 定位 | 许可证要点 | 对 Game Harness 的价值 |
| --- | --- | --- | --- |
| [baba-s/awesome-unity-open-source-on-github](https://github.com/baba-s/awesome-unity-open-source-on-github) | 800+ Unity 开源项目导航（README 约 47k 字符） | 导航列表本身仅作索引；**每个被列出项目许可证不同，必须逐个核对** | 提供外部验证样本池与工具层功能对照（静态诊断、测试、优化、示例工程）；不提供代码 |
| [Anuken/Mindustry](https://github.com/Anuken/Mindustry) | Java/libGDX 自动化塔防 RTS | **GPLv3**（强 copyleft；不把其代码复制进 MIT 项目） | 学习跨平台模块拆分、内容驱动 + 构建时代码生成、headless 测试隔离 |
| [jynew/jynew](https://github.com/jynew/jynew) | 《金庸群侠传 3D 重制版》/ Wuxia GO! | **自定义限制性许可**（根 LICENSE 声明非公开授权不允许使用本工程任何资源和代码；另有社区许可补充） | **不可复制代码/素材**；仅借鉴 AI 原生工作流与只读归档约束的设计理念 |

调研下载的原始文档保存在仓库外的 `game-harness-validation/external-research/`，未纳入本仓库。

## 2. 逐项拆解与可借鉴点

### 2.1 awesome-unity-open-source-on-github

- 分类覆盖 Shader、Editor Extensions、UI、Script、Mobile、ECS、Optimization、Test、Static Code Analysis、Reverse Engineering、Tool、Asset、Lua、Sample Project 等。
- 与 Game Harness 直接相关的观察：
  - **`Sample Project` 约 31 项**：`Unity-Technologies/2d-gamedemo-robodash`、`Unity-Technologies/2d-techdemos`、`RedRunner`、`TowerDefense`、`MatchThreeGame`、`UnityGameTemplate`、`unity-design-patterns` 等适合作为后续“陌生开源工程验证池”候选（需逐一检查许可证、Unity 版本、测试依赖与离线可用性）。
  - **`Test` 仅 1 项**（`dogu-team/gamium`）：脚本化模拟游戏用户行为。说明生态里“可执行的行为测试/试玩自动化”仍是稀缺能力——Game Harness 已有 EditMode/构建/smoke/试玩记录闭环，可以继续走“可重复的 headless 行为探针”路线。
  - **`Static Code Analysis` 约 21 项**：`mooble`（场景/预制体静态分析）、`sanity-checker`（缺失引用）、`DTValidator`（对象校验）、`uni-common-test-runner`、`UnityResourceChecker`、`UnityAssetUsageDetector` 等。Game Harness 已在 V0.7.3 为 `game_unity_inspect` 增加**场景/预制体结构、缺失脚本、未解析脚本/资源/预制体 GUID、asmdef GUID 引用与构建配置的只读诊断**（借鉴问题域，实现自研；未做“未使用资源”检测）。
  - **`Reverse Engineering` 4 项**（UABE、UtinyRipper、Il2CppDumper、AssetStudio）：说明行业存在资源提取/IL2CPP 脱壳工具，但本项目的边界是不引入脱壳/解密/资源提取；只学习“结构清点”思路。
- **行动建议**：
  1. 从 Sample Project 分类里挑选 1–2 个许可证清晰（优先 MIT/Apache-2.0）且不依赖联网包拉取的小型工程，作为外部验证样本；只验证工具层，不复制素材或代码。
  2. 以后 `game_reference_study` 可支持识别并给出“推荐参考工程分类”，但实际分析仍以用户本地已授权对象为准。

### 2.2 Mindustry

- 构建：Gradle 多模块 `settings.gradle` 包含 `desktop`、`core`、`server`、`ios`、`annotations`、`tools`、`tests`（有 Android SDK 时加 `android`）。`desktop`/`server`/`android` 只是平台壳，核心逻辑在 `core`。
- 内容管线：`mindustry.gen` 不在源码中，由 `@Remote`、组件类/内容定义和资源在构建时生成；`build.gradle` 还生成 `assets/basepartnames`、`assets/locales`、`version.properties` 等内容/版本文件。
- 测试：独立 `tests` 模块，JUnit Jupiter 5.7.1 + `arc:backend-headless`，每个测试独立 fork，避免全局状态/mods 相互污染；README 要求 JDK 17。
- 工程纪律：`CONTRIBUTING.md` 明确 AI 只能辅助审查/总结/翻译人工消息，不允许直接提交 AI 生成的 PR/正文——强调“人对最终提交负责”的协作规则。
- **可借鉴（不复制 GPL 代码）**：
  1. **纯核心与平台壳分离**：Game Harness 的 `first-slice` 已把 `GridRun` 规则放进 `noEngineReferences` 的纯 C# 程序集；后续模板继续坚持“规则核心可无头测试、表现层只是壳”。
  2. **内容驱动 + 生成产物**：下一阶段可把关卡/敌人/升级表从硬编码移到 JSON/ScriptableObject/表格，并提供 schema/导入校验；Unity 侧用 ScriptableObject 或 JSON 生成，避免 AI 每次改逻辑代码。
  3. **测试隔离**：现有 Unity job 启动锁与按 job 隔离 XML 已是类似思路；自定义测试可继续按测试文件/场景拆分，减少全局单例污染。
  4. **多端共享核心**：Game Harness 未来若加独立模拟器/服务器验证，可复用纯规则层而不依赖 Unity 渲染。

### 2.3 jynew

- **许可证提醒（重要）**：根 `LICENSE` 是自定义限制性许可，声明“非本项目公开声明授权，不允许使用本工程任何资源和代码”；另有 `COMMUNITY_LICENSE_FOR_JYX2` 补充协议。**不能将其当 MIT 项目，不能复制代码、资源、配置或文本内容**；只学习其公开描述的工作流设计。
- 结构：当前活跃工作区为 `jyx3/`（Three.js + React 19 + TypeScript 5 + Tauri v2/Rust）；旧 `jyx2/` 是封存只读的 Unity 2022.3 LTS 版本（C#/UGUI/xLua），作为 1:1 玩法/资源参考；仓库用 `.githooks/pre-commit`、`.gitattributes`、`.vscode/settings.json` 强制只读。
- AI 原生工作流：
  - 分层 `AGENTS.md`（根 Level 0 + workspace Level 1 + 按任务加载 Level 2 docs）与明确 import 边界表；
  - 本地 MOD 多文件工作区 `mod.manifest.json` / `data/` / `scenes/` / `events/` / `scripts/**/*.ts` / `locales/` / `assets/`；
  - 自动生成 `AGENTS.md`、`ai-context.json`、`.jyx3/jyx3.d.ts`；
  - CLI：`mod:project init|unpack|context|apply-patch`、`validate:mod`、`export:schema`、`generate:sdk-dts`；
  - Zod schema 输出 `schemas/mod.schema.json`；
  - 纯 headless core（`src/core/` 不依赖 React/Three/DOM）+ 35+ Vitest 套件；无头浏览器自测使用 `--mute-audio` 与 `?mute=1`；
  - 强制第三方开源组件署名（`openSourceCredits.ts` + README + About 页面 + 自动测试）；版本号与 changelog 同步校验。
- **可借鉴（理念层面）**：
  1. **紧凑 AI 上下文包**：Game Harness 可以在 `study.json` / `game_unity_inspect` 之上增加可选“上下文导出”（例如精简的工程地图、类型/资源索引），让模型少读大文件；但保持工具层可被强 AI 绕过。
  2. **可校验补丁/内容 schema**：借鉴“schema 校验后应用”的思路，为内容表（关卡/敌人/升级）与任务产物增加 JSON schema/一致性检查；不要依赖某个特定编辑器。
  3. **参考归档只读**：可给 `reference-study` 的输出及原参考对象加只读提示/校验（当前已禁止输出目录落在参考对象内部）；不要把参考工程当工作区。
  4. **无头核心测试 + 署名台账**：项目已有素材台账 `docs/assets/ASSETS.md` 与资产检查，可进一步在构建/测试里校验第三方署名和许可证字段。

## 3. 三个 APK 样本的架构观察（只读静态，不反编译）

样本仅验证 `lib/apk.mjs` 的容器/清单清点能力；输出在仓库外 `game-harness-validation/apk-study/`，不提交，不摘录密钥/签名/证书值。

| 样本 | 引擎 / 版本 | 观察到的工程结构线索（仅来自文件名/目录/清单） |
| --- | --- | --- |
| 样本 A（Hill Climb Racing 2 中国渠道包，1.55.3） | Cocos2d-x C++（`libcocos2dcpp.so`） | 9,342 个 assets 文件（`assets/HD`、`assets/Common` 等，大量 `.ogg`/图片）；2 组 ABI；包含第三方 SDK 原生库；资源与逻辑主要走 Cocos C++ 壳 |
| 样本 B（Phigrim，2.0.3） | Unity 2022.3.62f1 · IL2CPP · metadata v31 | 164 个脚本程序集名；`Assembly-CSharp.dll`、`Phigrim.Core.dll`、`Phigrim.Test.dll` 呈现“核心/测试分离”的命名；依赖 `UniTask`、`DOTween`、`VYaml`、`SQLite`、`ClosedXML` 等；主要资产集中在 `data.unity3d`（182 MB）与 `resources.resource`（187 MB） |
| 样本 C（贪吃蛇大作战/WePie 渠道包，5.46.5） | Unity 2022.3.62f2 · IL2CPP · metadata v31 | 235 个脚本程序集名；出现 `HybridCLR.Runtime.dll`、多组 `*.Hotfix.dll`、`NetFrameGame.Hotfix.dll`、`MCPForUnity.Runtime.dll` 等命名线索；`assets/ScriptsDLL` 37 个文件约 13 MB；`assets` 下同时有 `.lua`（388 个）与 `.dat` 资源；原生插件与 SDK 众多（Zego、FFmpeg、Audio360 等），`libil2cpp.so` 双 ABI 合计约 316 MB（解压体积） |

### 对 Game Harness 的启示

1. **Unity 商业项目常见“热更新/混合架构”**：HybridCLR + Hotfix DLL、Lua、资源目录分层等命名线索在 APK 清点中可见，但静态文件名不等于代码细节。Game Harness 的参考拆解应把这些列为“待人工核对的架构假设”，而不是可执行结论；也再次说明只清点不脱壳的边界是必要的。
2. **包体优化/内容分层可观察**：按顶层目录、资源扩展名、大文件 Top N 清点，能快速看出项目是“大 AssetBundle/资源包为主”还是“散资源为主”；这可直接指导我们自己的构建设置与资源导入路线。
3. **参考样本只是起点**：APK 静态清点只回答“装了什么引擎、多大、有哪些命名线索”；要回答“它是怎么做成一款游戏的”，仍需开源工程/授权源码/Mono 构建 + REA 元数据，或运行黑盒观察 + 行为规格。

## 4. 建议落地顺序（与当前代码对应）

| 优先级 | 事项 | 状态 |
| --- | --- | --- |
| P0 | `reference-study` 支持 `.apk` 只读静态清点（容器/清单/引擎/程序集名称/资源体积），带授权确认与仓库外输出 | **已完成（V0.7.2）** |
| P1 | 从 awesome-unity 选择 MIT/Apache-2.0 小型示例工程，验证 `inspect → reference-study → compile → editmode → build` 的跨项目流程；记录许可证与边界 | **已完成（V0.7.3）**：`Unity-Technologies/2d-gamedemo-robodash`（MIT，commit `51793174…`，声明 Unity 2019.3.0f3，仓库外副本用 6000.7.1f1 打开）；`inspect` 错误 0/提醒 2，REA 68 类/15 类设计信号，编译 `job-mxy4x9u6-4fea` exit=0，验证副本新增最小 EditMode 夹具 `job-mxy56exh-0cd4` **1/1 通过**，构建 `job-mxy56sli-b125` exit=0（`GameHarness.exe` 139,380,561 bytes）。边界：原工程无测试；旧场景在 6000.7.1 的 `EditorSceneManager.OpenScene` 下会崩（`TilemapCollider2D` v1 < 最低 v2），见 `docs/CROSS_PROJECT_VALIDATION.md` |
| P1 | 给 `game_unity_inspect` 增加只读诊断：缺失脚本/引用、场景与预制体结构、构建配置检查（借鉴 Static Code Analysis 分类，问题域自研） | **已完成（V0.7.3）**：纯静态读取 `Assets` 场景/预制体/资源 YAML 与 `.meta` 索引，输出缺失脚本、未解析脚本/资源/预制体 GUID、asmdef GUID 引用、场景/预制体结构、构建配置问题；不启动/修改 Unity；新增 1 项 Node 单测（41/41 通过） |
| P2 | 模板内容数据化 + schema 校验（关卡/敌人/升级表），让 AI 通过数据文件扩展内容而非改规则代码 | **已完成（V0.7.4）**：`templates/unity-slice` / `examples/first-slice` 新增 `Assets/Game/Resources/grid-content.json` + `grid-content.schema.json`；纯 C# `GridContent` 解析/校验并接入 `GridRun`、`GridGameApp`（`Resources.Load`，无效回退默认）；`game_content_validate` / CLI `content-validate` 校验字段、引用、楼层覆盖、容量与升级池。真实 Unity EditMode 23/23；临时改 5×5/`startHp=17` 后构建并 `-gh-smoke` 读回 `hp=17/17 exit=(4,4)`，随后恢复默认内容 |
| P2 | 可选上下文导出（紧凑工程地图/AI 上下文包）与内容 schema 导出，保持强 AI 不被限制 | **已完成（V0.7.4）**：`game_context_export` / CLI `context-export` 输出 `.game-harness/context/project-context.json/.md`（项目/阶段门/任务、Unity inspect 摘要、grid-content 摘要、最近 job、文档与建议）；`write=false` / `--stdout` 只返回 Markdown；只读辅助、不限制强 AI 直接读写工程。内容 schema 以 `grid-content.schema.json` 随模板/示例交付，校验规则由 C#/Node 同源实现 |
| P2 | 3D 硬表面低模补缺：评估并接入 Sculta 作为可选外部工具（GPL-3.0-or-later，不捆绑） | **已完成（V0.7.5 / V0.7.6 / V0.7.7）**：`lib/sculta.mjs`、`game_sculta_status` / `game_sculta_generate` 与 CLI `sculta`；检测原生二进制或回退固定版本 `npx -y sculta-3d@0.4.7`；V0.7.6 新增 8 个 MIT 道具模板 recipe（`crate/barrel/platform/door/barrier/wall_module/pipe/gear`）、`recipe` 参数、`sculta recipes` CLI 与真实 3D 组装探针 `examples/probes/sculta-props`（8 个 recipe 全部 `--strict` 水密，Unity EditMode 9/9，job `job-mxytwjgq-b4b8`）；V0.7.7 用 `game_unity_editor add_objects` 一次批量搭建 `ScultaArena.unity`（19 个对象，job `job-mxyugiee-9e7f`），EditMode 10/10（job `job-mxyuhssn-28c4`）、Windows 构建 passed（job `job-mxyuij8p-e62b`）与 `-rb-smoke` 退出 0；Node 51/51 通过（V0.7.9） |
| P3 | 第三方许可/署名检查扩展到模板与依赖清单 | 待做 |

## 5. 许可与合规清单

- `Anuken/Mindustry`：GPLv3，仅借鉴架构思想，不复制源码/资源；若未来需要集成 GPL 代码，必须单独做许可证兼容评估，当前不集成。
- `jynew/jynew`：自定义限制性许可，**不复制**其任何代码、素材、文本、配置或文档；仅记录公开仓库体现的工作流思路。
- `baba-s/awesome-unity-open-source-on-github`：仅作为列表索引；下载/使用任何列出的项目之前，逐个检查其 LICENSE 与素材授权。
- 用户提供的 3 个 APK：仅用于只读静态清点验证，不反编译、不脱壳、不提取资源、不绕过广告/付费/授权；分析输出不进入本仓库。
- `Unity-Technologies/2d-gamedemo-robodash`：仓库 `LICENSE.md` 为 MIT（Copyright (c) 2016 Unity Technologies）；只作为仓库外验证样本，未复制其源码/场景/素材进本仓库；验证副本新增的测试夹具与 Unity 升级改写只存在于仓库外工作区。
- 本项目代码为 MIT；文档中的仓库链接与调研摘要不改变其各自许可。

## 6. Sculta 调研（V0.7.5–V0.7.7，2026-12-22）

- 仓库：<https://github.com/wrong-nebula/sculta>；npm 包：`sculta-3d`（本次固定并实测 **0.4.7**）；许可证：**GPL-3.0-or-later**（强 copyleft，与本项目 MIT 不同）。
- 定位：面向 AI 代理的纯 Rust/无头声明式 3D 多面体/B-rep 建模引擎，支持 CLI、`npx sculta-3d`（WASM/JS）、`sculta-mcp` 与 `SKILL.md`；语法示例 `box(...) | bevel(...) | cut(...) | align(z, min, 0)`，支持语义选择器、布尔/倒角/shell/细分/pipe/loft/sweep/text3d、阵列/镜像、约束对齐、clearance/section/features/lint、QEM 减面、LSCM UV、平滑法线与切线、PBR 因子；输出 OBJ/GLB/STL/3MF/STEP/SVG/PNG 与四视图 PNG。
- 适用：没有 Blender/外部素材时补**参数化硬表面低模**（箱体、齿轮、管道、台阶、建筑模块等），零 GPU 渲染预览；水密/流形/包围盒/体积等 JSON 字段可作机器可核对证据。
- 不适用/边界：不做有机雕刻、角色绑定、动画、着色器节点、贴图绘制或路径追踪；第三方评测指出“重写 Blender”宣传夸大、npm 版缺失 README 提到的 `sculta inspect`、性能基准/token 宣称在 issue 中有争议；本项目的“跨项目验证”不把 Sculta 输出算作外部工程验证。
- 实测（Windows 10 LTSC + Node 22.23.2 + Unity 6000.7.1f1）：
  - `npx -y sculta-3d@0.4.7` 可用；`box(1,1,0.8) | bevel(all,0.06,segs=1) | flat() | align(z,min,0)` 输出 24 顶点/26 面/44 三角、`watertight=true`、`non_manifold_edges=0`、体积 0.781、尺寸 1×1×0.8 m，生成耗时约 15–30 ms（不含 npx 启动）。
  - Sculta 默认 Z-up、Unity Y-up；Unity 6000.7.1f1 对 OBJ `bakeAxisConversion: 0`，实测非对称 `box(1,2,3) | align(z,min,0)` 导入后局部包围盒仍为 `size=(1,2,3)`、`center=(0,0,1.5)`；因此放进 Unity 时用 `rotation: [-90,0,0]` 立起且底面落在 y=0（`align(z,min,0)` 后）。
  - 0.4.7 的 `--pivot base` 未改变实测 OBJ 包围盒（仍居中）；脚本尾部用 `align(z, min, 0)` 实测有效（Z 0..0.8）。
  - OBJ 导出只有 `v`/`f`；即使脚本含 `unwrap()` 与 `smooth()`，实测 OBJ 仍 `vt=0, vn=0`。GLB 可带 PBR/UV，但 Unity 6000.7.1f1 默认将 `.glb` 标为 `other`（需 glTFast/UnityGLTF 或经 Blender 转换）。
  - 接入本项目的真实探针（仓库外 `game-harness-validation/sculta-integration-workspace`，V0.7.5）：`game_sculta_status` 识别原生/npx；`game_sculta_generate` 生成 `Crate` 并复制 OBJ 到 `Assets/Art/Sculta/Crate.obj`；`game_art_inspect` 识别为模型；`game_unity_editor add_object(rotation:[-90,0,0], add_collider:true)` 成功（`job-mxyt35q0-1058`），`get_hierarchy` 读回 `ScultaCrate [MeshFilter, MeshRenderer, MeshCollider]`（`job-mxyt42gt-1d00`）。
  - 自建道具模板与 3D 组装探针（V0.7.6，`examples/probes/sculta-props`）：8 个原创模板脚本（MIT，**不复制 Sculta 源码/示例**）全部经 `npx sculta-3d@0.4.7 --strict` 水密生成并导入 Unity；`ScultaShowcase.unity` 组装 4 块平台 + 10 个道具/模块（14 个 MeshCollider，3 个纯色材质）；`get_hierarchy` job `job-mxytxz7v-54b3`；`unity_editmode_tests` 9/9 通过（`job-mxytwjgq-b4b8`）。同时记录一项导入边界：布尔开槽旧版 `wall_module` 在 Sculta 报 316 三角、Unity 重三角化为 276 三角，改成横梁+三立柱全盒体框架后两者均为 228 三角。该探针为自建样本，不是外部工程验证，V0.7.6 当时未做 Windows 构建。V0.7.7 新增的 `ScultaArena.unity` 用 `add_objects` 一次批量创建 `ScultaArena` + 18 个道具/模块（job `job-mxyugiee-9e7f`），EditMode 10/10（job `job-mxyuhssn-28c4`），Windows 构建 passed（job `job-mxyuij8p-e62b`）且 `-rb-smoke` 退出 0；仍属自建 RollBall 同源验证。
- 许可策略：不复制 Sculta 源码/二进制/示例素材进本仓库，不添加为 npm 依赖；工具只在运行时以独立进程调用用户环境中的原生二进制或 `npx sculta-3d@0.4.7`，并自动生成许可边界说明与 `sculta-report.json`。这样可以降低被认定为再分发 GPL 软件/衍生作品的风险，**但不是法律意见或自动免责**；若修改或随安装包再分发 Sculta，需履行 GPL 义务或先做法律评估。