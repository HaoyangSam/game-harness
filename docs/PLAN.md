# Game Harness 项目方案（V0.7.23 更新）

> 目标：让个人开发者与不同模型用工具化方式操作 Unity 并完成**可验证**的游戏开发循环。示例游戏只是测试工具能力的夹具，主线是可复用的 Unity 工具层：工程检查、受控编辑器操作、结构化诊断、构建/测试执行与证据账本。对强 AI 不设能力上限：工具是可选的执行器与账本。

## 1. 产品形态：一个核心，三种入口

| 入口 | 文件 | 作用 |
| --- | --- | --- |
| 软件版（CLI + MCP） | `bin/game-harness.mjs`、`lib/mcp.mjs` | 不依赖 DSH；任何能跑命令或支持 MCP 的 AI 都能用 |
| DSH 插件 | `index.mjs`、`cordis.patch.yml` | 把同一批工具 + `game-harness` 技能注册进 DeepSeek Harness |
| Unity 模板 | `templates/unity-slice/`、`templates/rollball-3d/` | 真实可编译、可测试、可构建的 2D 格子肉鸽与 3D 物理探针工程（脚手架时单选模板） |

核心 `lib/tools.mjs` 是唯一工具定义（27 个工具），三个入口都只是薄适配器。MCP 除工具外还提供 `resources/read`（工作流 skill）与 `prompts/get`（`game-harness-workflow`），让非 DSH 客户端也能拿到同一套操作规范。

## 2. 强 AI 不设上限的设计

- **guided / free 双模式**：默认 `guided` 保留证据与 WIP 约束；`free` 模式放宽 P0/`doing` 上限与阶段门无证据的硬报错，AGENTS.md 明确写明“不限制架构、功能范围与任务并行”。但 `free` 只放宽流程，任务标 `done` 仍必须引用可回查的通过 job 证据；模式切换由用户运行 `game-harness mode guided|free`，工具不提供代理改模式的入口。`project.json` 位于工作区，`mode_policy: "user_only"` 是流程约束与工具侧校验，不是 OS 权限隔离。
- **`game_custom_run` 逃生口**：不设命令白名单，可后台运行任何 command + args，仍保留 job 日志、pid、超时与取消；启动锁只锁 harness 自己发起的引擎预设/桥任务，`game_custom_run` 直接调用 Unity 不经过该锁。
- **`game_job_wait` / `game_job_cancel`**：等待并拿到最终状态与日志尾部，或取消运行中任务并释放启动锁。
- **工具即原语**：阶段门/任务板是账本，不会拦截文件编辑、功能数量或架构选择；强 AI 可以只用引擎执行和日志能力。
- **模板不锁死**：`game_unity_scaffold` 只创建缺失文件，不覆盖用户已有工程；可只借模板，也可完全自建。

## 3. 当前已验收（2026-12-23 更新）

- 环境：LTSC 21H2 · Unity Hub 4.0.3 · Unity 6000.7.1f1 · Node 22.23.2 · GT 730 2GB。
- **五版路线图**：V0.7.19–V0.7.23 的工具层路线、每版范围/验收/边界与推进顺序见 `docs/ROADMAP.md`（V0.7.19 网格编辑闭环、V0.7.20 预制体资产编辑、V0.7.21 动画片段与预览采样、V0.7.22 Play Mode 运行态预览、V0.7.23 UI 画布与布局构建均已完成，五版路线图收口）。
- **V0.7.23 已验证部分（2026-12-23 · UI 画布与布局构建）**：
  - `game_unity_editor` 新增 `create_ui_canvas` / `add_ui_element` / `get_ui_layout`（动作数 37）：`create_ui_canvas` 在已有场景创建 Screen Space Overlay Canvas（自动加 `CanvasScaler`、`GraphicRaycaster`，按需创建唯一 `EventSystem`；默认 `constant_pixel_size` / `ui_scale_factor=1` / `ui_sort_order=0` / `ui_pixel_perfect=false` / `ui_event_system=true`，缩放模式支持 `ui_reference_resolution` 与 `ui_match_width_or_height`，跨模式专属字段拒绝）；`add_ui_element` 1–100 项批量添加 `empty / panel / image / text / button`，支持父子层级（父级须为 canvas_path 或已有/本批靠前元素）、锚点预设/显式锚点与 stretch、`anchor_min/anchor_max/pivot/anchored_position/size_delta`、颜色、文本/字号/对齐、按钮 `interactable`、horizontal/vertical/grid 布局组与 padding/spacing/cell_size/constraint/child_alignment，整批严格校验、重复路径或失败不保存；`get_ui_layout` 只读返回 Canvas/CanvasScaler/GraphicRaycaster 配置、元素层级、RectTransform 锚点/偏移/rect、`world_corners`、`world_rect_*` 与 `screen_rect_*`（强制布局重建后采样，拒绝 `save`）。
  - 自建探针 `examples/probes/ui-canvas`：`UiLab.unity` 含 2 Canvas / 12 RectTransform / 10 个 UI 元素 / 唯一 EventSystem；`UiCanvasTests` 2 项（重开场景层级/组件/颜色/锚点与布局组持久化、主 Canvas 世界/屏幕矩形与 Vertical/GridLayoutGroup 行/单元格位置）；真实 EditMode `job-my097es9-4caa` **9/9 通过**（RollBall 7 + `UiCanvasTests` 2），`get_ui_layout` `job-my09768i-c816` 实测主 Canvas 640×480、TitleBar `0,416 640×64`、SettingsButton `488,424 140×48`、ListPanel `24,24 320×220`、ScaleCanvas 缩放下 GridPanel/Cell 世界矩形；重复路径、批内前置引用、缺失 Canvas、重复 Canvas 等负向均 exit=1 且场景哈希不变；T1 done / G0 passed。
  - 外部 RedRunner 验证副本更新 0.7.23，新增 `Assets/Validation/V0723UiScene.unity`：1 Canvas / 8 RectTransform / 唯一 EventSystem，`get_ui_layout job-my09b0n6-ab72` 实测 TopBar `0,452.287 640×27.713`、ItemList `7.698,7.698 138.564×100.074`、Slot1/Slot2 间距 4 单位，EditMode `job-my09ba19-9036` 2/2 通过；T13 done；未改业务源码/上游场景。
  - 模板与探针共 15 份 `HarnessBridge.cs` 与 `GameHarness.Bridge.Editor.asmdef` 同步 `0.7.23`，asmdef 加 `versionDefines: com.unity.ugui >= 1.0.0 -> GAME_HARNESS_UGUI`，桥在缺 UGUI 时降级并报错；脚手架自动写 `com.unity.ugui: 2.7.0`；统一 SHA256 `048006824CC04EA89EC9791D225500A85C69EEE1682DBC2A57EE2E9B7CEBFDB0`；全量单测全部通过（以实际 `npm test` 输出为准）、`npm run check` 通过；未打 release 包。
  - 边界：只处理 UGUI 基础元素与布局组，不生成美术贴图/字体资产、不做 TextMeshPro 高级排版、动画/交互事件绑定或运行时点击测试；要求工程已安装 `com.unity.ugui`；真实 Unity 曾暴露 JsonUtility 把缺失 layout 反序列化为非 null 空对象，桥已归一化为 null，CanvasScaler 新建后补默认 1920×1080/match 0.5，GridPanel 锚点与 anchored_position 需按画布尺寸设置。
- **V0.7.22 已验证部分（2026-12-23 · Play Mode 运行态预览）**：
  - `game_unity_editor` 新增 `capture_runtime_preview`（动作数 34）：按 `scene_path` 打开场景并进入真实 Play Mode，等待 `wait_frames`（0–600 整数，默认 30）帧后以图形模式截图；`camera_path` 可选（省略时依次 `Camera.main`、启用的场景相机、按 Renderer 包围盒临时创建自动相机），`width/height` 64–2048 默认 960×540，`output_path` 为 workspace 内 `.png`（默认 `.game-harness/previews/runtime-*.png`），`background_color` 仅用于无相机临时相机；返回 `preview_path / preview_width / preview_height / preview_bytes` 与运行态快照 `runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created`；拒绝 `asset_path / object_path / camera_position / light_* / transparent_background / animation_*` 等静态/动画预览专属字段。
  - 桥 `HarnessBridge.cs` 0.7.22：`[InitializeOnLoad]` + `GAME_HARNESS_BRIDGE_STATE` 状态文件跨域重载恢复，省略 `-quit` 并保留图形设备，订阅 `EditorApplication.update` 与 `Application.logMessageReceived`；等帧后渲染 PNG、统计活动场景根对象后代 Transform 数、读取 Console 错误摘要（最多 20 条、过滤 `UnityEditor.Search.SearchDatabase/SearchInit` 批处理噪声），写响应后清理状态/错误文件并 `EditorApplication.Exit(0)`；失败 `ok=false` 并 exit=1，90 秒看门狗；不保存场景。
  - 自建探针 `examples/probes/runtime-preview` 用自写 `Mover`（逐帧移动/旋转并生成运行时 `RuntimeMarker`）与 `RuntimeErrorProbe` 验证：`RuntimeLab.unity` 第 3 帧（`job-my07zykg-a7d3`，480×270、57822 字节、18 对象、Console 0）与第 35 帧（`job-my0807ch-64ba`，56355 字节、18 对象）内容不同；`ErrorLab.unity` 第 4 帧（`job-my080fqv-403b`，320×180、26670 字节、16 对象、Console 错误 1 条）；缺失 `camera_path` 被拒（`job-my080o4a-16c9` exit=1 且无 PNG）；场景哈希不变；真实 EditMode `job-my07zl8w-66a9` **9/9 通过**（RollBall 7 + `RuntimePreviewTests` 2），T1 done / G0 passed。
  - 外部 RedRunner 副本更新 0.7.22，对真实 `Assets/Scenes/Play.unity` 复验：`job-my0813z4-1e6e` 等待 5 帧（480×270、9877 字节、388 对象、Console 0）、`job-my081h1h-6a22` 等待 60 帧并显式 `Main Camera`（480×270、9829 字节、284 对象、Console 0）均 exit=0，`docs/validation/v0722-play-f5.png` / `v0722-play-f60.png` 内容不同，`Play.unity` 哈希不变；T12 done。
  - 全量单测全部通过（以实际 `npm test` 输出为准）；`npm run check` 通过；14 份桥（2 模板 + 12 探针）与 `package.json` 同步 `0.7.22`；未打 release 包。边界：批处理不模拟输入、不录视频；无相机临时自动相机、`background_color` 与 `wait_frames=0` 仅单测覆盖，未单独真实 Unity 截图验证。
- **V0.7.21 已验证部分（2026-12-23 · 动画片段读写与预览采样）**：
  - `game_unity_editor` 新增 `get_animation_clip` / `set_animation_clip`（动作数 33），扩展 `capture_preview` 动画采样参数：`get_animation_clip` 按 `animation_clip_path` 只读 `.anim`，返回 `animation_length / animation_frame_rate / animation_wrap_mode / animation_loop / animation_curve_count` 与 `animation_curves`（每项 `path/property/unity_property/property_type/type/key_count/keys`，Transform 绑定映射为 `localPosition/localRotation/localScale` 友好名，按 path + unity property 排序）；`set_animation_clip` 整体创建或替换 `.anim`，`curves` 1–24 组（`path` 相对采样根对象，空串/省略为根对象；`property` 为 `localPosition/localRotation/localScale`），每组展开 3/4 条标量曲线，关键帧 `time` 0–3600 严格递增、`interpolation` 默认 `linear`（`constant/linear/smooth`），`localRotation` 为四元数 `x,y,z,w` 且拒绝零向量、桥内归一化；上限每组 256 帧、总 4096 帧、总 64 条标量绑定，`loop` 默认 true（`WrapMode.Loop`，false 为 `ClampForever`）、`frame_rate` 1–240 默认 30，整批校验后一次保存、失败不落盘；`capture_preview` 传 `animation_clip_path + animation_time`（场景预览必填 `animation_object_path`，资产预览仅允许 prefab/model 且可省略目标路径表示根对象），桥内 `SampleTransformAnimation` 按绑定直接评估 Transform 曲线并在渲染后恢复目标及全部后代 Transform 姿态与 activeSelf（资产预览销毁临时对象），不保存场景/资产，响应增加 `preview_animation_applied/clip_path/object_path/time/length`。
  - 自建探针 `examples/probes/animation-clip` 用 CLI 初始化并套用 RollBall 模板，真实动作生成 `Assets/AnimLab/{Accent.mat,Dark.mat,Lab.unity,Lift.anim}` 并 `create_prefab` 为 `Actor.prefab`：`Lift.anim` 3 组曲线 / 10 条标量曲线 / 6 关键帧 / 1 秒 / 30fps / Loop，SHA256 `8D5F1D0DF3ED42EBCFD5ADEB75DFAAD7E966BB499BFFA22325082E616853F511`；场景动画采样 t=0/t=1 预览 `Previews/scene-t0.png`（5084 字节）与 `scene-t1.png`（6201 字节）内容不同且 t0 为恢复后的静止姿态，透明资产预览 `actor-t0.png`（5410 字节）/ `actor-t1.png`（8095 字节 RGBA）内容不同；负向 `animation_time` 超过片段长度（`job-my06nsin-e23b`）、缺失目标对象（`job-my06o0vk-a494`）、非法曲线时间均在 Node/桥侧被拒且不落盘。
  - 探针新增 `AnimationClipTests` 2 项（`LiftClipHasExpectedTransformCurves` 验证 10 条标量绑定、位置/缩放/旋转端点值与缩放 smooth 中点 1.2；`ActorPrefabMatchesAnimationRig` 验证 Actor/Cube/Arm 局部变换与 Accent/Dark 材质槽），真实 EditMode `job-my06ufv5-3666` **9/9 通过**（RollBall 7 + AnimationClipTests 2），T1 done / G0 passed。
  - 外部 RedRunner 副本更新桥 0.7.21，仅新增 `Assets/Validation/V0721Lift.anim`、`V0721Scene.unity`、`V0721Actor.prefab` 与 `docs/validation/v0721-{scene-t0,scene-t1,actor}.png`：复验动画片段读取 `job-my06t9ts-7e02`、场景动画采样 `job-my06tirq-1bf1` 与透明资产动画预览 `job-my06tsd7-411b` 均 exit=0，T11 done；未改业务源码/上游场景。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增动画两动作 payload 正负向/上限/重复曲线/零四元数/时间递增/插值、预览采样参数与负数、格式化、schema/skill、桥关键实现与 13 份桥同步、探针 T1/9 项与 `Lift.anim` 哈希/PNG 差异守护）；`npm run check` 通过；13 份桥（2 模板 + 11 探针）与 `package.json` 同步 `0.7.21`；未打 release 包。
- **V0.7.20 已验证部分（2026-12-23 · 预制体资产读写与批处理编辑）**：
  - `game_unity_editor` 新增 `get_prefab` / `edit_prefab`（动作数 31）：`get_prefab` 按 `prefab_path`（`Assets/` 下 `.prefab`，拒绝 `..` 与 `.meta`）用 `PrefabUtility.LoadPrefabContents` 只读返回完整层级（`path/name/depth/active/components/local_position/local_euler/local_scale/prefab`，嵌套预制体实例根才填 `prefab`）、材质槽（`object_path/material_paths/material_count/mesh_submesh_count`）、对象数、contents 空间包围盒与 `saved: false`，`finally` 卸载且不保存；`edit_prefab` 传 `prefab_path` + 非空 `steps`（1–100 步），9 种 `op`：`add_object`（empty/cube/sphere/capsule/cylinder/plane/quad，可带父级/变换/材质/碰撞体）、`delete_object`（禁止删根）、`rename_object`、`set_transform`（局部变换/激活至少一项）、`set_parent`（空串回根，禁止挂到自身/后代）、`add_component` / `set_component` / `remove_component`（可带 `component_index` 与 `properties`，object 引用支持 `Assets/` 资产或预制体内对象完整路径 + `component_type`，禁止增删 Transform/RectTransform）、`assign_material`（单槽或整组 `material_paths`）；步骤在同一个临时 Prefab Contents 上顺序执行，任一步失败抛错并卸载、不保存，全部成功后只 `SaveAsPrefabAsset` 一次并保存刷新，返回 `applied_count / modified_paths / saved: true` 与修改后摘要；对象路径统一含根对象名。
  - 自建探针 `examples/probes/prefab-edit` 用 CLI 初始化并套用 RollBall 模板，在 `Assets/PrefabLab/` 用真实动作生成 `Accent.mat` / `Dark.mat` / `Lab.unity` / `Gate`（Body + Trim）并 `create_prefab` 为 `Gate.prefab`：`get_prefab` 初始 `job-my05luu0-d2f3`（3 对象、2 材质槽对象、包围盒 1.2×2.55×0.5）；13 步批处理 `job-my05mb5q-9ed1` 依次 add Mount/Banner/Temp、delete Temp、rename Trim→Finial、改 Body 变换、把 Banner 重挂到 Mount 并改局部位置、新增并回写 Finial Rigidbody 字段（最终 mass 3.25/useGravity=false）、移除 SphereCollider、给两对象 assign_material，结果 5 对象/3 材质槽对象/包围盒 1.5×3×0.5；中途失败批处理 `job-my05mou3-0b36`（先 rename/delete 后第 3 步引用缺失路径）与删根 `job-my05mws3-f2ac` 均 exit=1 且 `Gate.prefab` 前后 SHA256 均为 `0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F` 未落盘，随后 `get_prefab` `job-my05n4bl-d88d` 读回未污染结构。
  - 探针新增 `PrefabEditTests` 2 项（`GatePrefabStructureMatchesBatchEdits` 检查 5 Transform、改名/临时/失败残留不存在、Body/Finial/Mount/Banner 局部变换与组件/材质槽/Rigidbody 字段；`EditedPrefabInstantiatesWithExpectedComponents` 在空场景实例化并核对 Banner 世界位置 (0,3.1,0)），真实 EditMode `job-my05nvz2-c127` **9/9 通过**（RollBall 7 + PrefabEditTests 2），T1 done / G0 passed。
  - 外部 RedRunner 副本更新桥 0.7.20，仅新增 `Assets/Validation/V0720Scene.unity`、`V0720Gate.prefab` 与 `docs/validation/v0720-prefab.png`：初始 `get_prefab` `job-my05ptly-3316`（3 对象）、13 步 `edit_prefab` `job-my05qdl7-1342`（5 对象/3 材质槽对象/包围盒 1.5×3×0.5）、失败批处理 `job-my05qrnq-20cc` 与删根 `job-my05r11p-d710` 均 exit=1 且文件 SHA256 保持 `3890FEB7C4D4B11AD9B41FD36ED82406FC0F212DE32289280174C4994C7DD320`、复读 `job-my05r9tv-4530` 未污染、透明预览 `job-my05s9ir-6bbe`（320×320 RGBA、10582 字节）均 exit=0，T10 done；未改业务源码/上游场景。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增预制体两动作 payload 正负向、9 种 step 规范化、格式化、工具 schema/skill、桥关键实现与探针 T1/9 项/`Gate.prefab` 哈希守护）；`npm run check` 通过；12 份桥与 `package.json` 同步 `0.7.20`；未打 release 包。
- **V0.7.19 已验证部分（2026-12-23 · 网格编辑闭环）**：
  - `game_unity_editor` 新增 `copy_mesh_to_asset` / `sync_mesh_references`（动作数 29）：不可读网格在 `get_mesh include_geometry` 或任何 `set_mesh*` 写动作中明确报 `MESH_NOT_READABLE`；`copy_mesh_to_asset` 从 `Assets/` 下模型（`.obj/.fbx/.glb/.gltf/.dae/.3ds/.dxf/.blend`）或 `.asset` 复制单个网格到可读 `.asset`（`mesh_name` / `mesh_index` / `overwrite`，默认拒绝覆盖；源模型不可读时临时置 `ModelImporter.isReadable=true` 重导入并在复制后恢复，不修改源模型）；`sync_mesh_references` 按 `scene_path`（可选 `object_path` / `mesh_path` / `save` 默认 true）重新加载网格并刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用，返回 `refreshed_paths`、分类计数、跳过数与保存结果。
  - 自建探针 `examples/probes/mesh-edit` 新增自建 `ProbeModel.obj`（默认不可读）、`ModelCopy.asset`、`ColliderScene.unity` 与 `MeshEditTests` 2 项：真实 Unity 验证 `copy_mesh_to_asset`（`job-my01ddpl-3587`，16 顶点/6 三角形，源不可读、导入器已恢复，`.obj.meta` 的 `isReadable: 0`）、覆盖拒绝（`job-my01dw09-907a`）、`set_mesh` 缩放/平移（`job-my01ejy6-ed5a` / `job-my01fbmj-5566`）、`sync_mesh_references` 刷新 1 MeshFilter + 1 MeshCollider（`job-my01fjsk-c555`）；EditMode `job-my01gr1w-3da9` **13/13 通过**（RollBall 7 + 网格编辑 6），T3 done / G0 passed（3 条证据）。
  - 外部 RedRunner 副本更新 0.7.19，用自建 `Assets/Validation/V0719Model.obj` 复验复制（`job-my01hwdk-e5e4`）、缩放/平移（`job-my01i5sa-2069` / `job-my01iwjb-ac23`）、`V0719Scene.unity` 对象引用刷新（`job-my01j5ba-a849`）与透明预览 `docs/validation/v0719-mesh.png`（`job-my01je40-2b23`，256×256 RGBA、7944 字节）均 exit=0，T9 done；未改业务源码/上游场景。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增复制/同步动作 payload 正负向、格式化、工具 schema、桥关键实现与探针 T3/13 项守护）；`npm run check` 通过；11 份桥与 `package.json` 同步 `0.7.19`；未打 release 包。
- **V0.7.18 已验证部分（2026-12-23 · 参数化预览）**：
  - `game_unity_editor` 扩展 `capture_preview`（动作数仍 27）：`camera_position` + `camera_target` 自定义取景（可选 `camera_fov` 1–179、`camera_up` 非零且不平行视线、`camera_orthographic` + `camera_orthographic_size` 正交模式，省略尺寸按包围盒自动适配）；`light_direction / light_color / light_intensity`（0.01–8）与 `ambient_color` 控制预览主光与环境光（场景已有灯光时传 `light_*` 临时禁用原灯并使用预览主光，渲染后恢复原状态）；`transparent_background` 输出透明背景 RGBA PNG 并返回 `preview_transparent`；场景已有相机临时覆盖位姿/镜头参数并恢复，不保存场景。
  - 自建探针 `examples/probes/mesh-topology-preview` 新增 `Previews/mesh-params.png`（256×256 RGBA 透明，自定义相机/FOV/up/光照/环境光，`job-mxzxd75u-9dcd`）、`mesh-ortho.png`（256×256 RGBA 透明，正交 + 1.2 半高，`job-mxzxdoh0-944f`）、`scene-params.png`（320×180 RGB，场景相机/灯光/环境光/背景覆盖，`job-mxzxdwul-aad7`）；`PreviewTests` 增至 8 项，断言 RGBA 透明通道/不透明几何/场景非空；EditMode `job-mxzxfgjr-d43c` **17/17 通过**（RollBall 7 + 拓扑 2 + 预览 8），T2 done / G0 passed。
  - 外部 RedRunner 副本更新 0.7.18，复验透明资产预览 `job-mxzxhtr1-e94d`、正交透明预览 `job-mxzxi2yh-6c74`、场景相机/灯光覆盖预览 `job-mxzxic62-dba8`，均 exit=0，PNG 在 `docs/validation/v0718-*.png`，T8 done；未改业务源码/上游场景。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（扩展 `capture_preview` payload 正负向、工具 schema、桥关键实现、探针 PNG 与 T2 账本守护）；`npm run check` 通过；11 份桥与 `package.json` 同步 `0.7.18`；未打 release 包。
- **V0.7.17 已验证部分（2026-12-23 · 网格属性与顶点编辑）**：
  - `game_unity_editor` 新增 `set_mesh_attributes` / `set_mesh_vertices`（编辑器桥 27 动作）：`set_mesh_attributes` 整组写入或清除 `normals / tangents / uvs / colors`（平铺数组、长度匹配顶点数，法线/切线方向单位化并校验，`clear_attributes` 支持 `normal / tangent / uv0 / color` 且不能与同属性写入同用，整批校验后一次保存）；`set_mesh_vertices` 替换顶点（1–65536，平铺 xyz）并可同时按新顶点数重建 `submeshes`（最多 16 项、索引越界 Node 侧直接拒绝），顶点数变化时必须传 `submeshes` 且桥用 `mesh.Clear(false)` 丢弃旧顶点布局并返回 `dropped_attributes`，顶点数不变且省略 `submeshes` 时保留子网格与属性；`get_mesh include_geometry` 新增前 128 个顶点的 `mesh_normals / mesh_tangents / mesh_uvs / mesh_colors` 采样。
  - 自建探针 `examples/probes/mesh-edit` 新增 `AttrMesh.asset` / `VertMesh.asset` 与 `MeshEditTests` 两项：真实 Unity 跑通 UV/RGB 与 RGBA 顶点色/切线/法线写入、切线清除、长度不符拒绝不落盘、顶点 18→19 增删、顶点数不变移动、索引重排与删三角形，EditMode `job-mxzw94w9-961c` **11/11 通过**（RollBall 7 + 网格编辑 4），T2 done / G0 passed。
  - 外部 RedRunner 验证副本更新桥至 `0.7.17`，用 `Assets/Validation/V0717AttrMesh.asset` / `V0717VertMesh.asset` 复验 `set_mesh_attributes`（`job-mxzwavpp-62ff`、`job-mxzwb92m-4ceb`）、`get_mesh include_geometry` 回读（`job-mxzwbiii-3c22`）与 `set_mesh_vertices`（`job-mxzwbve6-8351`、`job-mxzwc9j7-e738`、`job-mxzwcihn-9dd5`）全部 exit=0，T7 done；未改业务源码/上游场景。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增属性与顶点动作 payload/负向输入/格式化/工具 schema/桥实现断言与探针 T2 账本守护）；`npm run check` 通过；模板与全部 11 份桥、`package.json` 同步 `0.7.17`；未打 release 包。
- **V0.7.16 已验证部分（2026-12-23 · 渲染器材质槽读写与预览边界补齐）**：
  - `game_unity_editor` 新增 `get_renderer_materials`，扩展 `assign_material` 支持整组 `material_paths`（编辑器桥 25 动作）：读取/返回 `material_paths`（空串为空槽）、`material_count` 与 `mesh_submesh_count`；多槽要求非空数组最多 16 项且数量严格等于网格子网格数、整组写入 `renderer.sharedMaterials`；单槽 `material_path` 保留写入 `sharedMaterial` 的旧语义，两者互斥；桥侧数量不符/缺材质拒绝且不保存。
  - 自建探针 `examples/probes/mesh-topology-preview` 补齐：`SlotScene.unity`（`SlotCube` 两子网格 + `PreviewMat` / `PreviewMatB`，`Previews/material-slots.png`）、`PreviewTexture.png` 资产预览（`Previews/texture.png`）、无相机 `PreviewNoCamera.unity` 自动相机/方向光预览（`Previews/scene-nocamera.png`）；`PreviewTests` 增至 6 项，断言材质槽持久化、无相机场景不保存相机与新增 PNG。真实 Unity EditMode `job-mxzruo2p-6610` **15/15 通过**（RollBall 7 + 拓扑 2 + 预览 6），T1 done / G0 passed。
  - 外部 RedRunner 验证副本更新桥至 `0.7.16`，复验 V0.7.13–V0.7.16 动作：`get_material` / `set_material` / `get_mesh` / `set_mesh` / `set_mesh_topology` / `capture_preview` / `get_renderer_materials` / `assign_material` 全部 exit=0（T6 done，证据 job `job-mxzrxp9s-2455`、`job-mxzrxyoc-d9de`、`job-mxzry7o1-1fa6`、`job-mxzryrwh-baa6`、`job-mxzrz0yz-bd04`、`job-mxzs0a0k-be63`、`job-mxzrzx9o-1314`、`job-mxzrzoaw-db65`）；新增验证资产与预览仅在 `Assets/Validation/V0716*`、`M_V0716*.mat` 与 `docs/validation/v0716-*.png`，未改业务源码/上游场景。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增材质槽 payload/负向输入/输出格式化/工具 schema/桥实现断言，扩展探针 PNG 与 15/15 账本守护）；`npm run check` 通过；模板与全部 11 份桥、`package.json` 同步 `0.7.16`；未打 release 包。
- **V0.7.15 已验证部分（2026-12-23 · 网格拓扑编辑与预览截图）**：
  - `game_unity_editor` 新增 `set_mesh_topology` / `capture_preview`（编辑器桥 24 动作）：`set_mesh_topology` 对 `Assets/` 下可读 `.asset` 网格重建子网格/拓扑（`submeshes` 最多 16 项、索引合计最多 131072，支持 `triangles / quads / lines / line_strip / points`，可选 `recalculate_normals / recalculate_tangents`，重算切线要求全部 triangles；整批校验后一次保存、失败不落盘）；`capture_preview` 按 `scene_path` 或 `asset_path` 二选一输出 PNG（场景默认 960×540、资产默认 512×512；支持 prefab/model、mesh、material、texture；`output_path` 必须位于 workspace 内，`background_color` 3/4 个 0–1 数字；以带图形模式启动 Unity、省略 `-nographics`，在当前活动场景创建临时对象渲染后销毁，不保存场景）。
  - 新探针 `examples/probes/mesh-topology-preview`（RollBall 同源自建，无第三方素材）：`TopoMesh` 混合拓扑 6 子网格/44 索引 `job-mxzkavhw-b6ca`、`TopoTangent` 全三角形重算法线/切线 `job-mxzkb7cl-ce01`（属性含 `tangent`）、越界索引 `99` 被拒 `job-mxzkbjb4-b32a`；场景预览 `job-mxzkkaw7-5ab4`（960×540、96833 字节，自动选 `Main Camera`），网格资产预览 `job-mxzkkjge-69dc`（9721 字节）与 `job-mxzkkrfc-9be4`（10563 字节），材质资产预览 `job-mxzkkzdz-0a63`（49783 字节，橙色高光球体）；预制体预览 `job-mxzkhdm5-f433`（14655 字节，仅调试输出）。
  - 真实 Unity 暴露并修复：多子网格网格的 `MeshRenderer.sharedMaterials` 未按 `subMeshCount` 填满时整张预览空白（4410 字节纯背景），填满后恢复；新建 `MeshRenderer` 的 `renderer.bounds` 批处理同帧可能为零，预览取景改为按 `sharedMesh.bounds`/`localBounds` 八角点变换累积包围盒。
  - EditMode `job-mxzklkwd-8392` **12/12 通过**、`result=Passed`、`platform=EditMode`（RollBall 原有 7 项 + `MeshTopologyTests` 2 项 + `PreviewTests` 3 项），并回填 T1 done / G0 passed；G1–G5 pending。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增拓扑/预览 payload 校验、负向输入、输出格式化、工具 schema、桥关键实现、探针测试与账本守护、11 份桥同步守护、预览动作省略 `-nographics` 校验）；`npm run check` 通过；模板与全部探针桥（11 份）、`package.json` 同步 `0.7.15`；未打 release 包。
- **V0.7.14 已验证部分（2026-12-23 · 网格资产读取与几何编辑）**：
  - `game_unity_editor` 新增 `get_mesh` / `set_mesh`（编辑器桥 22 动作）：`get_mesh` 按 `mesh_path` 读取顶点/三角形/子网格/包围盒/属性摘要，`include_geometry: true` 返回前 128 顶点与前 128 三角形索引并标 `geometry_truncated`；`set_mesh` 支持 `translate`、`scale`（三分量 >0，先缩放后平移）、`flip_winding`（仅 triangles 且 baseVertex=0）、`recalculate_normals`、`recalculate_tangents`（需 UV0 与法线/同时重算法线；非均匀缩放且已有切线时必须同时重算）；整批预校验后一次保存，失败不落盘，不改拓扑/UV/顶点色。
  - 新探针 `examples/probes/mesh-edit`（RollBall 同源自建，无第三方素材）：`create_procedural_mesh` 生成 `ProbeMesh.asset`（ramp 18/8，`job-mxzjlqf3-1747`）与 `ProbeMeshFlip.asset`（column 40/16，`job-mxzjmay7-7b99`）；`get_mesh` 几何读取 `job-mxzjmm9d-d66b`；`ProbeMesh` 缩放/平移 `job-mxzjmxom-ddd2` 后读回 `job-mxzjq1kv-f31e` 首顶点 `-2,0.5,-0.25`、包围盒 4×1×0.5；`ProbeMeshFlip` 翻转绕序并重算法线/切线 `job-mxzjngsz-cbc7`，读回 `job-mxzjo462-f019` 首三角形 `[0,1,2]`→`[0,2,1]`；非均匀缩放缺 `recalculate_tangents` 被拒 `job-mxzjns9n-0eb3` 且网格未变，补重算后 `job-mxzjobw8-342e` 包围盒 1×2×2；缺失资产 `job-mxzjomr8-2770` 被拒。
  - EditMode：首轮 `job-mxzjpdso-0249` 因测试误写 `Mesh.submeshCount`（应为 `subMeshCount`）编译失败；修正后 `job-mxzjppdx-1d35` **9/9 通过**、`result=Passed`、`platform=EditMode`（RollBall 原有 7 项 + `MeshEditTests` 2 项），并回填 T1 done / G0 passed；G1–G5 pending。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增网格动作 payload/负向输入/截断输出格式化、工具 schema、桥关键实现、探针测试与账本守护、10 份桥同步守护）；`npm run check` 通过；模板与全部探针桥（10 份）、`package.json` 同步 `0.7.14`；未打 release 包。
- **V0.7.13 已验证部分（2026-12-23 · 材质属性读写）**：
  - `game_unity_editor` 新增 `get_material` / `set_material`（编辑器桥 20 动作）：按 `material_path` 读取 shader、keywords 与属性（`float / range / int / color / vector / texture`，贴图带 scale/offset；`get_material` 最多 256 项并标截断）；`set_material` 按 `properties` 写入并/或替换 `keywords`（`[]` 清空，省略不改），单次最多 64 项属性、先整批校验后保存一次，失败不落盘。
  - 真实 Unity 暴露并修正 API 细节：ShaderLab 旧式 `Int` 实际以 float 存储、`ShaderUtil` 报 `Float`；真正整数须声明 `Integer`，桥用 `Material.GetInteger/SetInteger` 读写（`GetInt/SetInt` 读不到 `Integer` 槽位）。
  - 新探针 `examples/probes/material-edit`（RollBall 同源自建）：全类型写入 `job-mxzj11iv-d7d8`、只改关键字 `job-mxzj19ig-2b53`、读回 `job-mxzj1guq-c33b`；贴图/关键字设置与清空 `job-mxzj21hv-9b29` / `job-mxzj291v-80fd` / `job-mxzj2geg-2796`；四类负向拒绝（类型错、未知属性、缺失贴图、重复属性）全部失败且材质不变（`job-mxzj2ubp-e8a9` / `job-mxzj32bs-bb36` / `job-mxzj39v3-8623` / `job-mxzj3h7p-714d`，复核 `job-mxzj3ori-d9c8`）。EditMode 首轮 `job-mxzj404m-ad61` 8/9（测试误用 `GetInt`），改用 `GetInteger` 后 `job-mxzj4fyj-b5c0` **9/9 通过**并回填 T1 done / G0 passed；G1–G5 pending。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增材质参数/关键字/输出格式校验、探针源码与账本守护、模板同步守护）；`npm run check` 通过；模板与全部探针桥（9 份）、`package.json` 同步 `0.7.13`；未打 release 包。
- **V0.7.12 已验证部分（2026-12-23 · PlayMode 运行时测试预设）**：
  - 新增 `unity_playmode_tests` 预设（`-batchmode -nographics -runTests -testPlatform PlayMode`），测试 XML 按 job 隔离为 `test-results/playmode-<jobId>.xml`；`parseNUnitXml` 读取 `<property name="platform">`，诊断与 `verifyEvidence` 在 XML 声明平台与预设不符时拒判（`EVIDENCE_TESTS_PLATFORM_MISMATCH` / 诊断未通过）。
  - 任务验收文本点名 `EditMode` 时必须提供 `unity_editmode_tests`，点名 `PlayMode` 时必须提供 `unity_playmode_tests`，两个平台都点名则两项都要有，只写“测试”则任一平台通过即可；均要求本任务 XML 全部通过（`EVIDENCE_TESTS_REQUIRED`）。
  - RollBall 模板补 `Assets/RollBall/Tests/PlayMode/` 测试夹具（2 项运行时测试），新探针 `examples/probes/playmode-tests` 真实 Unity 验证：首轮失败 `job-mxzieizl-14c0`（1/2，球速度被 `FixedUpdate` 覆盖）被正确诊断；修正夹具后 PlayMode `job-mxzifflm-f505` 2/2、`job-mxzigb7h-945f` 2/2 回填 T1，同工程 EditMode `job-mxzigjgq-d3ba` 7/7 回填 T2；用 EditMode job 给验收含 PlayMode 的 T1 标 done 被 `EVIDENCE_TESTS_REQUIRED` 拒绝；G0 passed。
  - 全量单测全部通过（以实际 `npm test` 输出为准）（新增 PlayMode 命令/XML 快照/平台诊断/验收平台校验），`npm run check` 通过；当时模板与 7 份探针桥及 `package.json` 同步 `0.7.12`；未打 release 包。
- **V0.7.11 已验证部分（2026-12-23 · 外部验证 E 与真实 MCP 客户端）**：
  - 陌生开源 Unity 6 游戏工程 `BayatGames/RedRunner`（MIT，master `0d96182b…`，声明 6000.2.6f2）在仓库外副本由 6000.7.1f1 打开（包 43→50、Test Framework 1.6.0→1.9.0）：`inspect`、`reference-study`（120 类 / 17 类设计信号）、`unity_compile`（`job-mxzh5qqb-2c28`）、自建 EditMode 夹具 **2/2**（`job-mxzh6lx8-2b5d`，真实 `OpenScene` 二进制 `Play.unity`）、Windows 构建（`job-mxzh7a6n-77b8`，`set_build_scenes` 显式设为 `Play.unity`，只打包 1 个场景）全部通过。
  - **18 个编辑器桥动作**在 RedRunner 验证副本逐项通过（T4，18 个 job 全 exit=0）；任务 T1–T5 全 `done`、G0 `passed`（`job-mxzheavw-ae37`）、G1–G5 `pending`；负向实测旧 job `EVIDENCE_JOB_STALE`、跨任务复用 `EVIDENCE_JOB_REUSED` 均被拒。
  - 外部验证暴露 `inspect` 把 Unity 二进制序列化场景/预制体/Build Settings 当空 YAML，误报“0 对象/0 构建场景”；V0.7.11 在 `lib/unity.mjs` 增加二进制头检测并显式标记 `binary_serialized`/未解析，不误报空结构，`lib/context.mjs` 同步提示；新增单测，全量 **56/56** 通过，`npm run check` 通过。
  - 真实 **Claude Code 2.1.337** 以仓库外临时 `--mcp-config` + `--strict-mcp-config` 调用 `game_project_get` 与 `game_unity_inspect` 成功（读取 RedRunner 账本与新 inspect 字段），非法 job id 返回 `INVALID_ID`；未修改用户全局 MCP 配置。
  - 桥版本同步为 `0.7.11`（`package.json`、`MIN_BRIDGE_VERSION`、2 个模板 + 5 个探针桥）；RedRunner 仓库外副本桥同步后 `project_info job-mxzhl8yl-2f8d` 通过；未打 release 包。
- **V0.7.10 已验证部分（2026-12-23 · 审查清单收口）**：
  - 证据链：`lib/ledger.mjs` 对 job 记录做 HMAC-SHA256 签名（密钥默认 `~/.game-harness/ledger.key`，可 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖），runner 记录日志与测试 XML 的 SHA256；`verifyEvidence` 校验签名、状态/退出码、日志/XML 摘要、job 时效（晚于任务工作基线/阶段门上次更新）与跨任务复用；任务标 `done` 重验全部已存证据；验收文本含 `测试|用例|test|editmode|playmode` 时必须有 `unity_editmode_tests` 且 XML 全部通过的证据。边界：防误改/防直接手写，不是 OS 权限隔离，能读密钥者可重签；旧无签名 job 不再被接受。
  - 内容与诊断：`lib/content.mjs` 增加 token 级严格校验（拒绝重复键、`20.0`/`3e0` 等小数或指数数字），与 C# `GridContent.Parse` 对齐；`GridGameApp.cs` 写 `grid-content-loaded|fallback` 日志与 smoke `content/contentSource`，`diagnoseUnityJob` 把回退判为不通过；已同步 first-slice 与模板。
  - 桥与场景：`HarnessBridge.cs` 加 `BridgeVersion = "0.7.10"`，Node 侧按 `MIN_BRIDGE_VERSION` 拒绝缺失/过旧桥；`add_objects` 的 `primitive` 与 `mesh_path` 两侧互斥；`BuildGame.cs` 只构建显式启用且存在的场景，缺失/空直接失败并输出场景清单，诊断校验清单数量；两份模板与 8 个 BuildGame 副本、7 份桥文件同步。
  - Sculta / APK：原生 sculta 必须 `--version` 报告 `0.4.7`（PATH 不兼容回退 npx，显式不兼容报错）；`script_path` 限 workspace 内 realpath 且 `.sculta` 后缀；同名输出默认拒绝覆盖（`SCULTA_TARGET_EXISTS`），`overwrite: true` 先备份 `.bak-<时间戳>` 并移除本次未生成的旧 PNG/GLB；APK 中央目录/条目数设上限，条目改为 64 KB 分块流式解压并硬截断输出（`uncompSize=0` zip-bomb 触发 `APK_ENTRY_TOO_LARGE`），`libunity.so` 版本检测流式扫描不保留双份大内存。
  - 同步与文档：新增模板桥/构建脚本/示例副本/package 版本同步守护测试；`listJobs` 过滤遗留 `*.spec.json`；README 去掉状态表与历史小节双重记账；`npm run check` 纳入 `lib/ledger.mjs`；`npm test` 全部通过（以实际输出为准）（含宿主 Windows 真实环境运行）；V0.7.9 的 4 个旧探针桥已同步为 0.7.10（旧桥拒绝由单测桩覆盖）。
- 单元测试在 V0.7.9 为 51/51；V0.7.10 为 55/55；V0.7.11 为 56/56（新增二进制序列化 inspect 边界）；V0.7.12 为 58/58（新增 PlayMode 预设与平台验收）；V0.7.13 为 59/59（新增材质属性读写）；V0.7.14 为 60/60（新增网格资产读取与几何编辑）；V0.7.15 为 61/61（新增网格拓扑编辑与预览截图）；V0.7.16 为 62/62（新增渲染器材质槽读写与预览边界补齐）；V0.7.17 为 63/63（新增网格属性与顶点编辑）；V0.7.18 仍为 63/63（扩展参数化预览与透明 PNG 断言），`npm run check` 通过。
- DSH 插件在临时 0.3.0-rc.4 profile 中启动 Web 无加载错误。
- 真实 Unity 工程 `examples/first-slice/UnityProject`：V0.2 已验收 `unity_compile` / `unity_editmode_tests` 6/6 / `unity_build_windows` / 新目录从零脚手架 6/6 / CLI `game_custom_run` 与 `jobs` / MCP stdio 握手、`tools/list`、`tools/call`。
- **V0.3 已验证部分**：
  - `GridRun` 规则核心扩展为 6×6 × 5 层、两种敌人、撞敌攻击、敌人追击/攻击、清敌开出口、三选一升级、层间回复、胜负与确定性种子；V0.5 已扩为 10 层并重平衡；
  - 新增 `Game.Presentation` 占位 UI（IMGUI，1280×720 虚拟画布，网格/血条/敌人摘要/日志/升级与胜负遮罩/键盘鼠标输入/重开）；
  - 真实 `unity_editmode_tests` **11/11 通过**，Windows 构建通过；
  - 构建产物 `GameHarness.exe -batchmode -nographics -gh-smoke` 退出码 0，日志输出 `[GameHarness] smoke-ok`；窗口模式实机截图确认 UI 渲染正常；
  - `templates/unity-slice` 已同步 V0.3，新目录从零 `init → scaffold → unity_editmode_tests` 通过 11/11。
- **试玩与多项目能力验证（2026-12-21）**：
  - GridRun V0.3 实机通关种子 `#515902`（第 5 层胜利，HP 20/22，15 击杀，50 步，约 3–4 分钟），记录 fun 2/5；V0.5 实机通关 `#17518`（10 层，HP 13/35，35 击杀，100 步，约 10–12 分钟），fun 3.5/5；
  - RollBall 3D 探针 `examples/probes/roll-ball`：EditMode 7/7、Windows 构建、`-rb-smoke`、窗口渲染/移动/失败遮罩验证；已抽象为 `templates/rollball-3d`，从零脚手架复验 7/7 + 构建 + smoke 通过；
  - REA 6.0.0 参考分析探针 `examples/probes/reference-js`：证据摘要 → `BEHAVIOR_SPEC.md` → 11 条验收用例全部通过；已整合 `lib/rea.mjs`、工具 `game_rea_analyze_reference` 与 CLI `rea-analyze`；
  - 自建样本验证与未完成项见 `docs/CROSS_PROJECT_VALIDATION.md`（V0.7.1 时仅自建样本；2026-12-22 已补外部验证，边界见该文件）。
- **V0.5 已验证部分（2026-12-22）**：
  - GridRun 按试玩反馈修复：右栏敌人摘要固定多行区域（5 敌不重叠日志标题）、扩至 10 层/35 敌、重做升级取舍与敌人成长、层间回复 4 HP；
  - 战斗反馈：伤害飘字、受击/击杀描边闪烁、轻微震屏、低血警示/陷阱、清场提示；结算显示历史最佳与本地新纪录；
  - 新探针 `examples/probes/meta-save`：纯 C# `MetaProgress` 规则 + 原子文件存档 + 损坏降级，EditMode 10/10、Windows 构建、`-meta-smoke` 退出 0（`runs=2 wins=1 bestFloor=10 ...`）；已验证后整合进 GridRun 与 `templates/unity-slice`；
  - GridRun EditMode **23/23**、Windows 构建、`-gh-smoke` 通过；实机通关种子 `#17518`（10 层，HP 13/35、35 击杀、100 步、约 10–12 分钟），写入第 2 条试玩记录 fun 3.5/5；并通过等待战败验证结算历史最佳 + `gridrun-meta.txt` 写入；
  - 模板源码核对：`templates/unity-slice` 与 `examples/first-slice` 12 个源码文件 hash 一致。
- **V0.6 已验证部分（2026-12-22 · Unity 工具层）**：
  - 新增 `game_unity_inspect`：只读扫描 Unity 版本、包、场景/预制体/材质/脚本、asmdef 引用与构建场景；
  - 新增 `game_unity_editor` + `HarnessBridge.cs`：受控批处理桥，支持 `project_info / list_assets / get_hierarchy / create_scene / add_object / create_material / create_prefab / assign_material / set_build_scenes`，模板自带桥并自动补装到旧工程；
  - 新增 `game_unity_diagnose`：把 job 日志与 EditMode XML 解析成编译错误文件/行号/错误码、失败测试与通过/失败统计（V0.7.1 起 XML 按 job 隔离，缺 XML 判未验证/失败）；
  - CLI 增加 `inspect / editor / diagnose`；MCP 增加 `resources/list|read` 与 `prompts/list|get`，共享 `game-harness` skill 内容；
  - 独立探针 `examples/probes/tool-layer`：9 类编辑器动作共 12 次成功调用（另有 1 次漏传 `scene_path` 的错误路径验证），创建场景、材质、对象层级、预制体并读回层级；EditMode **7/7**、Windows 构建、`-rb-smoke` 通过；临时写入 `Broken.cs` 后诊断精确返回 `CS0103` 文件/行号，移除后编译恢复；
  - Node 单元测试全部通过（以实际 `npm test` 输出为准），`npm run check` 通过。
- **V0.7 已验证部分（2026-12-22 · REA 参考拆解 + 3D 美术管线）**：
  - 新增 `lib/reference.mjs` 与 `game_reference_study` / CLI `reference-study`：识别 Unity 源码工程、Unity Mono 构建与 JS 应用；强制 `authorized: true`、输出目录不得在参考对象内；生成 `REFERENCE_STUDY.md`、`study.json` 与 raw REA 证据；
  - REA 6.0.0 `rea-dotnet-static` 对本仓库自建 RollBall Windows Mono 构建真实跑通：119 个 DLL 过滤出 2 个用户程序集，2/2 分析成功，用户类型 7 个、方法 57 个、调用边 422 条、覆盖率 complete；报告给出 9 条“怎么做成一款游戏”拆解清单；
  - 源码工程静态扫描：13 个类（MonoBehaviour 2 / Editor 7 / Test 1）、8 个脚本、2 场景、1 预制体、14 类设计信号；探针输出在 `examples/probes/reference-unity-study`；
  - 新增 `lib/assets.mjs` 与 `game_art_inspect` / CLI `art-inspect`：模型/程序化网格/贴图尺寸/音频/材质统计、`ArtIncoming/` 导入检查、素材台账、五条美术路线（`docs/ART_PIPELINE.md`）；
  - `HarnessBridge.cs` 新增 `create_procedural_mesh`，支持 `ramp / stairs / arch / column / disc / rock` 六种低模（底面中心为原点、硬边、确定性 seed），`add_object` 支持 `mesh_path` + `add_collider`；同步 `templates/unity-slice` 与 `templates/rollball-3d`；
  - 独立探针 `examples/probes/art-pipeline`：6 种程序化网格真实验证；`Showcase.unity` 放 7 个网格对象（含 Column 父子层级）并读回 MeshFilter/MeshRenderer/MeshCollider；`art-inspect` 识别 6 个程序化网格；EditMode **7/7**、Windows 构建（约 28 秒）、`-rb-smoke` 退出 0（`rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`）；
  - Node 单元测试全部通过（以实际 `npm test` 输出为准），`npm run check` 通过。
- **V0.7.1 已验证部分（2026-12-22 · 审计修复）**：
  - 判定收紧：新增 `lib/unity-parsers.mjs`（`isPassingTestSummary`）与 `lib/evidence.mjs`（`verifyEvidence`）；`tests === null` 或缺本任务测试 XML 判未验证/失败，ok 需 job passed、exit=0、日志非空、无编译/通用错误、测试 XML 全通过（构建还需成功标记）；
  - XML 按 job 隔离：EditMode 输出到 `.game-harness/test-results/editmode-<jobId>.xml`，不再读取共享 `editmode.xml`，也不用 mtime 兜底；
  - 证据可核对：`evidence` 必须带真实 `job_id`，工具回查 `jobs/*.json` 的 status/exit_code、日志、测试 XML 与测试数；evidence 文本中的 `7/7`、`passed=7`、`failed=0` 等声明与 job 对不上就拒；`free` 模式下任务 `done` 仍要求已验证证据，错误文案不再教代理切 `free`（V0.7.10 进一步加上 HMAC 签名、时效/复用与验收测试门槛，见上）；
  - 模式用户开关：`project.json` 记录 `mode_policy: "user_only"`，`game_project_update` 移除 `mode`，`updateProject` 非用户调用抛 `MODE_USER_ONLY`；CLI 新增 `game-harness mode guided|free`（`ctx.actor='user'`）；`game_project_init` 由代理传 `mode:'free'` 也抛 `MODE_USER_ONLY`，仅用户终端 `init --mode free` 可通过（CLI init 传 `actor:'user'`）；
  - 任务监管：`lib/jobs.mjs` + `lib/job-runner.mjs` 每个 job 由独立监管进程管理，记录 `pid`/`timeout_ms`/测试快照；支持 `cancelJob` 与 `game_job_cancel`/CLI `cancel`；超时标 `timed_out`、取消标 `cancelled` 并终止进程树；Unity 任务用启动锁互斥（`JOB_LOCKED`），CLI 启动后台任务立即返回；
  - 宣称收回：删除全部 Unreal 探测/预设/工具字段（仅支持 Unity）；`docs/CAPABILITY_MATRIX.md` 先改名为 `docs/SELF_BUILT_VALIDATION.md`（现为 `docs/CROSS_PROJECT_VALIDATION.md`），当时明确仅自建样本验证，四个 RollBall 变体合为同源组、不并列 N/N，未做陌生开源 Unity 工程与外部 Mono 构建验证；
  - 23 个工具（新增 `game_job_cancel`），Node 单元测试全部通过（以实际 `npm test` 输出为准），`npm run check` 通过；真实 Unity 工程 `examples/probes/art-pipeline` 经 CLI 运行 `unity_editmode_tests`：job `job-mxy1sg8j-822e` passed/exit=0、7/7、生成隔离 XML `editmode-job-mxy1sg8j-822e.xml`；`verifyEvidence` 接受 `job-mxy1sg8j-822e passed；EditMode 7/7 通过，failed=0`，拒绝 `8/8`（`EVIDENCE_CLAIM_MISMATCH`）。
- **跨项目验证（2026-12-22）**：
  - 陌生开源 Unity 工程 `Unity-Technologies/UnityPlayground`（MIT，commit `1784663d…`，声明 Unity `6000.0.66f2`，用 `6000.7.1f1` 隔离验证）：`inspect`、`reference-study`（103 类/14 类设计信号/91 脚本）、`unity_compile`（`job-mxy2ifx9-061b`，exit=0，编译错误 0）、Editor 桥 `project_info`（`job-mxy2mgzq-93a5`）与 `get_hierarchy`（`job-mxy2tzz7-aff0`，50 对象）通过；
  - `unity_editmode_tests`（`job-mxy2myhd-b60a`）产出 0/0 XML 且 exit=0，`diagnose` 判“未通过/未验证”，`verifyEvidence` 拒绝 `EditMode 0/0 通过`（`EVIDENCE_TESTS_NOT_PASSED`）；
  - 失败边界（同日修复，见下）：`unity_build_windows`（`job-mxy2rw7y-873e`）在未套用脚手架的外部工程报 `executeMethod class 'BuildGame' could not be found`；`inspect` 对内置/传递解析的 Test Framework 提示偏保守；
  - 外部 Mono 构建 `Interkarma/daggerfall-unity` `v1.1.1-cve-2025` Windows 64 位 Release（MIT 代码）：REA 6/6 用户程序集成功，3,145 用户类型/27,594 方法，覆盖全部 complete；边界为 126 个 DLL 只取前 6 个、含 `mcs.dll` 等过滤噪声、原始证据约 196.96 MB；详见 `docs/CROSS_PROJECT_VALIDATION.md`。
- **跨项目验证修复复验（2026-12-22）**：
  - `inspect` 增加 `packages-lock.json` 回退读取 `com.unity.test-framework`，返回 `testFrameworkSource` 与构建脚本状态；UnityPlayground 复跑显示 `Test Framework 1.9.0（builtin）`，不再误报未配置；
  - `unity_build_windows` 自举 `ensureUnityBuildScript`：缺少 `Assets/GameHarness/Editor/BuildGame.cs` 时自动补装通用脚本，已有同名 `GameHarness.EditorTools.BuildGame` 但缺 `BuildWindows` 抛 `BUILD_HELPER_CONFLICT`；`BuildGame.cs` 当前（V0.7.10 起）只构建 `EditorBuildSettings` 中 enabled 且磁盘存在的场景，缺失/无启用场景直接失败并提示 `set_build_scenes`，不再自动发现 `Assets` 全部场景或创建占位场景；模板与示例副本已同步；
  - UnityPlayground 修复后构建通过：`job-mxy3hygf-69c8`，passed/exit=0，自动补装 `BuildGame.cs`，Mono 构建输出 `Builds/Windows/GameHarness.exe`（日志 109,426,318 bytes）；自建 `examples/first-slice` 复验构建 `job-mxy3rbd8-b8d6` 通过、EditMode `job-mxy3sjxo-2d76` 19/19 通过；
  - 外部测试工程 `varadig/UnitySystemsShowcase`（MIT，commit `5c37fc79…`，声明 Unity 6000.3.10f1）：原样运行因 Unity Package Manager 拉取 VContainer GitHub git 依赖连接被重置而 `job-mxy3nzoh-fe3b` failed/exit=1、无 XML（诊断为未验证）；在隔离副本仅把 `manifest.json` 中 VContainer 依赖替换为 1.20.0 同版本本地包（业务/测试源码未改）后，EditMode `job-mxy3pzqd-cca0` passed/exit=0，**85/85 通过**，`game_gate_set` 证据回查接受；PlayMode 未跑；
  - 新增 `inspect` Test Framework 回退与 `ensureUnityBuildScript` 2 项单元测试，Node 单元测试全部通过（以实际 `npm test` 输出为准）。
- **V0.7.2 已验证部分（2026-12-22 · APK 只读参考清点与开源参考调研）**：
  - 新增 `lib/apk.mjs`（纯 Node 零依赖）：ZIP 中央目录（含 Zip64）只读枚举、轻量 Android 二进制 `AndroidManifest.xml` 解析（包名/版本/SDK/权限/启动 Activity）、引擎指纹与后端识别（Unity IL2CPP/Mono、Cocos2d-x、Flutter、React Native、Unreal、Godot）、`libunity.so` 版本候选提取、`global-metadata.dat` 魔数/元数据版本、`ScriptingAssemblies.json` 程序集名称、ABI/原生库/资源目录与体积统计；
  - `detectReferenceKind` / `studyReference` / `game_reference_study` / CLI `reference-study` 支持 `.apk`（`kind: "apk"`）；报告包含“架构/热更新/测试命名线索”和合规说明；**不反编译、不脱壳、不提取/复制资源或代码，不输出清单中的签名/密钥值**；
  - 3 个用户提供的真实 APK 在仓库外 `game-harness-validation/apk-study/` 验证：1 个 Cocos2d-x C++（10,218 条目 / 144.2 MB）、2 个 Unity IL2CPP 2022.3.62（metadata v31；分别 164 与 235 个脚本程序集名，后者可见 `HybridCLR.Runtime.dll`/`*.Hotfix.dll` 命名线索）；不把分析产物提交进仓库；
  - 新增 `docs/advanced/OPEN_SOURCE_REFERENCES.md`：记录 awesome-unity（样本池/静态分析分类）、Mindustry（GPLv3：core/平台壳分离、内容驱动生成、headless 测试隔离）与 jynew（自定义限制性许可：不复制代码/素材；借鉴分层 AGENTS、上下文包、schema/补丁校验、无头测试与署名检查）的调研结论及 P0–P3 落地顺序；
  - 新增 APK 单测 2 项（合成 ZIP + 二进制 AXML），Node 单元测试全部通过（以实际 `npm test` 输出为准）；`npm run check` 纳入 `lib/apk.mjs`。未打 release 包。
- **V0.7.3 已验证部分（2026-12-22 · inspect 静态诊断与 RoboDash 外部验证）**：
  - `game_unity_inspect` 增加只读静态诊断（不启动/修改 Unity）：场景/预制体对象与嵌套结构、`m_Script` 缺失脚本（`fileID: 0` 或全 0 GUID）、未解析脚本/资源/预制体 GUID、asmdef GUID 引用、构建配置（启用/缺失/重复场景、`BuildGame.cs` 是否存在并含 `BuildWindows`）、manifest/asmdef JSON 解析问题；读取 `.unity/.prefab/.asset/.mat/.controller`，单文件 8 MB、总量 96 MB、80,000 个 `.meta` 上限并显式提示截断；
  - 新增 1 项合成 YAML 单测覆盖缺失脚本、未解析引用、场景/预制体结构、asmdef 引用与构建配置问题，Node 单元测试全部通过（以实际 `npm test` 输出为准）；
  - 完成 `docs/advanced/OPEN_SOURCE_REFERENCES.md` 的 P1 外部验证：从 awesome-unity 选择 MIT 工程 `Unity-Technologies/2d-gamedemo-robodash`（commit `51793174…`，声明 Unity 2019.3.0f3），仓库外副本用 Unity 6000.7.1f1 打开后跑通 `inspect`（错误 0/提醒 2，1 场景 9 对象/9 Transform/58 嵌套预制体、28 预制体、构建场景 1/1 启用）→ `reference-study`（68 类/56 脚本/1 场景/28 预制体/15 类设计信号）→ `unity_compile`（`job-mxy4x9u6-4fea` exit=0）→ `unity_editmode_tests`（验证副本新增最小夹具，`job-mxy56exh-0cd4` **1/1 通过**）→ `unity_build_windows`（`job-mxy56sli-b125` exit=0，自动补装 `BuildGame.cs`，`GameHarness.exe` 139,380,561 bytes）；
  - 边界记录：原工程无测试；旧 `TilemapCollider2D` v1 场景在 6000.7.1 的 `EditorSceneManager.OpenScene` 下崩溃（3 次 exit `3221225477`），构建却成功；升级后仍有 1 个旧脚本 GUID + 11 个旧资源引用 GUID 未解析提醒（旧 UGUI/内置包映射，编译构建通过）；详见 `docs/CROSS_PROJECT_VALIDATION.md` 第 4 节。未打 release 包。

## 4. 路线

### V0.2 — Unity 闭环与双入口（已完成）

- [x] Unity 真实工程、EditMode 测试、Windows 构建预设
- [x] 从零脚手架模板
- [x] 软件版 CLI + 零依赖 MCP 服务器
- [x] DSH 插件改为薄适配器，共用工具目录
- [x] guided / free 双模式与 `game_custom_run`

### V0.3 — 第一个真正可玩的垂直切片（代码与构建已完成，待试玩调优）

- [x] 以 `examples/first-slice` 为起点：把 `GridRun` 接到真正可玩的场景（占位 UI、输入、回合、敌人、三选一）
- [x] 关卡/内容数据化，EditMode 测试覆盖规则层（11/11）
- [x] 产出 Windows 可执行构建并通过 `-gh-smoke` 冒烟测试
- [x] 同步 `templates/unity-slice` 并从零目录验证
- [ ] 至少 5 次真实试玩记录（`docs/qa/PLAYTESTS.md`），按反馈继续调整节奏、难度与表现（当前 2/5）

### V0.5 — 试玩闭环调优与本地存档（已完成本轮）

- [x] 修复敌人摘要/日志标题重叠，5 敌布局验证
- [x] 10 层/35 敌节奏、升级取舍与敌人成长重平衡（含一次实机暴露的过陡初版回修）
- [x] 伤害飘字、受击/击杀描边、震屏、低血警示、清场提示
- [x] `meta-save` 独立探针（EditMode 10/10、`-meta-smoke`）→ 整合 `MetaProgress` 到 GridRun 结算与模板
- [x] GridRun EditMode 19/19、构建、`-gh-smoke`、第 2 条实机试玩记录（fun 3.5/5）
- [ ] 音效/动画与更醒目的命中反馈（待真人确认手感）
- [ ] 层/敌人/升级内容数据化（当前仍在 GridRun.cs 中）
- [ ] 把试玩记录补到 5 条并继续打磨 10–15 分钟体验

### V0.6 — Unity 工具层（已完成）

- [x] `game_unity_inspect` 工程结构与程序集扫描
- [x] `game_unity_editor` 受控编辑器桥 + 模板内置 `HarnessBridge.cs`
- [x] `game_unity_diagnose` 日志/测试 XML 结构化诊断
- [x] MCP resources/prompts 让多客户端拿到完整工作流
- [x] 独立 `tool-layer` 探针真实创建场景/对象/材质/预制体，7/7 测试 + 构建 + smoke，编译错误诊断验证
- [ ] 扩展桥动作：删除/移动对象、设置组件属性（Transform 以外的字段）、批量场景/预制体变体
- [ ] 更多通用能力包探针（输入映射、2D Tilemap、UI、音频、数据表）而不是继续打磨单一游戏
- [ ] 打包桌面壳/一键 MCP 配置与发布

### V0.7 — REA 参考拆解 + 3D 美术管线（已完成本轮）

- [x] `game_reference_study` / `reference-study`：Unity 源码工程、Unity Mono 构建（REA `rea-dotnet-static`）、JS 应用的参考拆解报告与证据
- [x] 合规边界：强制授权确认、输出隔离、不复制源码/素材、IL2CPP 只清点不脱壳、不提供破解/去 DRM/加密资源包解包
- [x] `game_art_inspect` / `art-inspect`：美术资产、导入队列、素材台账与路线建议
- [x] `create_procedural_mesh`（6 种低模）+ `add_object(mesh_path, add_collider)`，模板桥同步
- [x] `examples/probes/art-pipeline`：程序化低模 → 场景 → EditMode 7/7 → 构建 → smoke 真实验证
- [x] `examples/probes/reference-unity-study`：自建 RollBall 构建与源码工程真实拆解
- [ ] IL2CPP 商业构建：明确不脱壳；若需分析请改用开源工程/授权源码/Mono 构建
- [ ] Blender 脚本建模路线落地（需用户安装 Blender 后实测导出 FBX/GLB）
- [ ] 可选的用户导入真实 FBX/GLB 样例实测（当前仅 README 占位与检查逻辑单测）
- [ ] 与外部 AI 共用的 MCP 配置与 UI 壳（发布相关，非本轮重点）

### V0.7.2 — APK 只读参考清点与开源参考调研（已完成）

- [x] `lib/apk.mjs`：零依赖只读 APK 清点（AndroidManifest / 引擎指纹 / Unity 版本 / metadata 版本 / 程序集名称 / 资源体积）
- [x] `reference-study` / `game_reference_study` 支持 `.apk`
- [x] 3 个用户提供 APK 样本仓库外验证（Cocos2d-x C++ ×1、Unity IL2CPP ×2）
- [x] `docs/advanced/OPEN_SOURCE_REFERENCES.md`：三个开源参考源的许可边界、可借鉴经验与 P0–P3 路线
- [x] 从 awesome-unity 选择许可证清晰的陌生开源工程做跨项目验证（V0.7.3 完成：RoboDash，见下）

### V0.7.3 — inspect 静态诊断与 P1 跨项目验证（已完成）

- [x] `game_unity_inspect` 只读诊断：场景/预制体结构、缺失脚本、未解析 GUID、asmdef GUID 引用、构建配置、JSON 解析错误与截断提醒
- [x] 新增 1 项合成 YAML 单测（Node 41/41）
- [x] 完成 awesome-unity P1 样本 `Unity-Technologies/2d-gamedemo-robodash`（MIT）仓库外全流程验证与边界记录
- [ ] 第二款外部工程用 `inspect` 静态诊断复验（当前仅 RoboDash 一例真实工程 + 合成单测）
- [ ] `inspect` 后续可选：未使用资源检查、ScriptableObject 自定义字段引用、子资源 fileID 有效性
- [x] 更新 `docs/advanced/OPEN_SOURCE_REFERENCES.md` P1 状态、`docs/CROSS_PROJECT_VALIDATION.md`、`README.md` 与 `lib/tools.mjs` 工具描述

### V0.7.4 — 数据驱动内容与可选项目上下文导出（已完成）

- [x] `templates/unity-slice` / `examples/first-slice` 新增 `Assets/Game/Resources/grid-content.json` + `grid-content.schema.json`（棋盘、规则、敌人缩放、10 层生成表、6 个升级）
- [x] `GridContent.cs` 纯 C# JSON 解析 + 约束校验；`GridRun` 新增 `GridContent` 构造重载并保留默认构造/静态辅助方法；`GridGameApp` 从 `Resources` 加载并在缺失/无效时回退内置默认内容
- [x] `lib/content.mjs`、`game_content_validate` 工具与 CLI `content-validate` 校验同一组字段/范围/引用/楼层覆盖/容量/升级池约束
- [x] `lib/context.mjs`、`game_context_export` 工具与 CLI `context-export` 导出 `.game-harness/context/project-context.json/.md`（可选 `write=false` / `--stdout`）
- [x] Node 44/44 通过；真实 Unity EditMode **23/23**（`job-mxyae2or-b3da`，含 `Resources.Load<TextAsset>("grid-content")` 测试）；临时把内容改为 5×5 / `startHp=17` 后构建 `job-mxyaeqm0-76c1` passed，`GameHarness.exe -batchmode -nographics -gh-smoke` 退出 0 并输出 `hp=17/17 exit=(4,4)`；验证后恢复默认内容且模板/示例 `Assets/Game` 哈希一致
- [x] 更新 README、OPEN_SOURCE_REFERENCES P2、CROSS_PROJECT_VALIDATION、MCP_SETUP、WORKFLOW 与版本号 0.7.4（未打 release 包）
- [ ] P3 第三方许可/署名检查扩展到模板与依赖清单（后续）

### V0.7.5 — 可选 Sculta 硬表面低模工具（已完成）

- [x] 评估 Sculta（`wrong-nebula/sculta`，`sculta-3d@0.4.7`，GPL-3.0-or-later）：Windows 实测 CLI 生成、OBJ/GLB/PNG 产物、Unity 6000.7.1f1 原生 OBJ 导入与 Z-up→Y-up 轴转换边界
- [x] `lib/sculta.mjs`：`game_sculta_status` / `game_sculta_generate` 与 CLI `sculta`，原生二进制优先、`npx -y sculta-3d@0.4.7` 固定版本回退，校验 `--json` 水密/几何统计，生成 `SourceArt/Sculta/` 并默认复制 OBJ 到 `Assets/Art/Sculta/`
- [x] 不捆绑/不复制 GPL 代码或二进制，不加入 npm 依赖；许可边界与推荐下载方式写入 README、`docs/ART_PIPELINE.md` 路线 E、`docs/advanced/OPEN_SOURCE_REFERENCES.md`
- [x] Node 47/47 通过；仓库外真实探针跑通 `sculta status → sculta Crate → art-inspect → Unity add_object`（`job-mxyt35q0-1058`）→ `get_hierarchy`（`job-mxyt42gt-1d00`）
- [x] 版本号 0.7.5（未打 release 包）

### V0.7.6 — Sculta 道具模板包与 3D 组装探针（已完成）

- [x] `templates/sculta-props/`：8 个原创 MIT Sculta-Pipe 模板脚本（crate / barrel / platform / door / barrier / wall_module / pipe / gear）+ `recipes.json` 清单 + `README.md`；全部经真实 `sculta-3d@0.4.7 --strict` 水密校验
- [x] `game_sculta_generate` 支持 `recipe`（与 `script`、`script_path` 互斥；仅传 recipe 时输出名默认取 recipe 名）；报告记录 recipe 名称/模板文件/MIT 许可；`game_sculta_status` 列出 recipe；CLI 新增 `sculta recipes` 与 `sculta [name] --recipe <name>`
- [x] 真实探针 `examples/probes/sculta-props`：8 个 recipe 通过工具真实生成并导入 Unity；`ScultaShowcase.unity` 组装 4 平台 + 10 道具/模块对象（`ScultaAssembly/PlatformDeck` 层级，14 个 `MeshCollider`，3 个纯色材质）；`get_hierarchy` job `job-mxytxz7v-54b3`；EditMode 测试 job `job-mxytwjgq-b4b8` **9/9 通过**（含 8 个 OBJ 的 Unity 导入尺寸/三角数与场景层级/碰撞/叠放/贴地断言）；`art-inspect` 识别 8 模型；`inspect` 错误 0/提醒 0
- [x] 修正 `wall_module` 拓扑：旧版布尔开槽 n 边形在 Unity 重三角化为 276 三角（Sculta 316，首轮 job `job-mxytusk2-b110` 8/9）；改为上下横梁+三立柱框架脚本后 Sculta/Unity 均 228 三角
- [x] Node 48/48 通过；更新 README、ART_PIPELINE、OPEN_SOURCE_REFERENCES、CROSS_PROJECT_VALIDATION、PLAN、NOTICE；版本号 0.7.6（未打 release 包）
- [ ] 后续（未开始）：更多道具/有机或贴图路线、外部第三方工程或完整游戏场景验证；不把本次自建探针称作跨项目验证

### V0.7.7 — 批量场景搭建与可玩 3D 竞技场验证（已完成）

- [x] `game_unity_editor` 新增 `add_objects` 批量动作（1–200 个对象；`name/primitive/parent/position/rotation/scale/material_path/mesh_path/add_collider`）；按数组顺序解析父对象（已有对象或本批靠前对象），整批预校验名称/父路径/网格/材质/重复路径，失败不保存、成功只保存一次并返回 `object_paths`；Node 侧同步严格校验（`INVALID_INPUT`），工具描述与共享 skill 更新（工具总数仍 27，动作数 11）
- [x] `templates/unity-slice` 与 `templates/rollball-3d` 的 `HarnessBridge.cs` 同步 `add_objects` 实现并保持单对象 `add_object` 兼容；探针工程桥同步
- [x] 真实探针 `examples/probes/sculta-props`：`sculta-arena-kit.json` 通过 CLI `editor add_objects` 在 `Assets/Game/ScultaArena.unity` 一次创建 19 个对象（`ScultaArena` + 18 个网格，job `job-mxyugiee-9e7f`）；`get_hierarchy` job `job-mxyugtcc-6872` 读回 21 对象；缺失网格的批量请求被预校验拒绝且未写入场景（job `job-mxyuh4zm-feb3`）
- [x] `ScultaArena.unity` 设为唯一 Build Settings 场景；新增 EditMode `PlayableArenaSceneHasBatchAssembledPropsAndClearSmokePath`；`unity_editmode_tests` job `job-mxyuhssn-28c4` **10/10 通过**（exit=0，result=Passed）
- [x] `unity_build_windows` job `job-mxyuij8p-e62b` passed/exit=0；`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`；`inspect` 错误 0/提醒 0、构建场景 1/1
- [x] Node 49/49 通过；更新 README、ART_PIPELINE、WORKFLOW、CROSS_PROJECT_VALIDATION、OPEN_SOURCE_REFERENCES、探针 README/ASSETS；版本号 0.7.7（未打 release 包）
- [ ] 后续（当时）：~~`add_objects` 的删除/移动/组件属性修改等编辑动作~~（V0.7.8 已实现 `set_object` / `delete_object` / `instantiate_prefab`，组件属性修改仍未做）、更多外部工程或完整游戏验证、贴图/有机美术路线

### V0.7.8 — 场景对象编辑闭环与预制体实例化（已完成）

- [x] `game_unity_editor` 新增 `set_object` / `delete_object` / `instantiate_prefab`（工具总数仍 27，动作数 11 → 14）：`set_object` 只修改传入的 `new_name` / `parent` / `position` / `rotation` / `scale` / `active`（局部变换；空 `parent` 移到场景根；拒绝空/含 `/` 新名、重名目标、循环挂父）；`delete_object` 删除对象；`instantiate_prefab` 实例化已有 `.prefab`，支持名称/父级/局部变换并保留预制体链接，缺失预制体/重复目标路径拒绝
- [x] Node 侧 `buildRequestPayload` 严格校验三类载荷（`INVALID_INPUT`），`templates/unity-slice` 与 `templates/rollball-3d` 的 `HarnessBridge.cs` 同步实现并一致；单测继续新增并全部通过（数量以实际 `npm test` 输出为准）
- [x] 独立探针 `examples/probes/scene-edit`（RollBall 自建夹具）：`add_objects` 建 6 个初始对象（`job-mxyv6wy4-ab55`），`set_object` 完成改名/变换/失活（`job-mxyv78b1-070c`，层级 `job-mxyv7fuq-4833` 读回 `Hero (inactive)` 与 `Hero/Child`）、重挂+改名（`job-mxyv8bxs-dbcb`）、激活恢复（`job-mxyv8k2r-2141`）、空 `parent` 移根（`job-mxyv9jj0-19da`）、Group 抬高（`job-mxyvcexv-9468`）；`create_prefab`（`job-mxyv8rmz-c0e2`）后 `instantiate_prefab` 建 `Marker_A`（`job-mxyv9403-815d`）与 `Marker_B`（`job-mxyv9bys-6792`）；`delete_object` 删除 `Template`（`job-mxyv9r29-f56c`）与 `DeleteMe`（`job-mxyv9yt3-d533`）
- [x] 负向验证：循环挂父 `job-mxyv7sj2-6786`、缺失删除目标 `job-mxyv80oc-3dd3`、缺失预制体 `job-mxyvajhh-2227`、重复实例路径 `job-mxyvarf1-6508` 均被拒绝且未写入多余对象；最终 `get_hierarchy` job `job-mxyvg205-04e7` 读回 8 个对象（含 2 个 Connected 预制体实例）
- [x] `SceneEditTests` 独立 EditMode 程序集断言层级、局部/世界变换、激活、删除、预制体实例链接、材质与 `BoxCollider`；`unity_editmode_tests` job `job-mxyvd9gq-959b` **8/8 通过**（7 RollBall + 1 SceneEdit）；`inspect` 错误 0/提醒 0；`set_build_scenes` job `job-mxyvbfaf-c32d` 将 `EditLab.unity` 设为唯一构建场景；`unity_build_windows` job `job-mxyvdkzc-8149` passed/exit=0（约 27.8 秒）；`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0（`rollball-smoke-ok moved=4.19 collected=1`）
- [x] Node 50/50 通过；更新 README、PLAN、WORKFLOW、CROSS_PROJECT_VALIDATION、OPEN_SOURCE_REFERENCES、探针 README；版本号 0.7.8（未打 release 包）
- [ ] 后续（未开始）：~~组件/材质/网格属性修改与批量编辑事务~~（V0.7.9 已实现组件增删与简单顶层字段读写、`add_objects` 的 `prefab_path` 批量实例化；材质属性与网格几何编辑已分别由 V0.7.13 / V0.7.14 完成；数组/嵌套结构、预制体资产内部编辑与跨调用事务仍未做）、更多外部工程或完整游戏验证、贴图/有机美术路线、V0.4 软件化/MCP 配置生成/发布

### V0.7.9 — 组件字段配置、批量预制体与旧桥检测（已完成）

- [x] `game_unity_editor` 新增 `get_component` / `add_component` / `set_component` / `remove_component`（工具总数仍 27，动作数 14 → 18）：`object_path` + `component_type` 定位组件（支持类名/全名、`component_index`、重名报错）；禁增删 `Transform`/`RectTransform`；`get_component` 返回字段 `name/type/value/editable/component_type` 并过滤元字段（最多 100 项，标 `truncated`；Quaternion/LayerMask 等标 `editable:false`）；`add_component`/`set_component` 通过 `SerializedObject` 写 `properties`，支持 `float/int/bool/string/enum/vector2/vector3/vector4/color/object`，任一校验/写入失败整批不保存；`remove_component` 删除组件并保存
- [x] `add_objects` 单项新增 `prefab_path`：整批预校验 `.prefab` 资产，`PrefabUtility.InstantiatePrefab` 保留预制体链接，不能与 `primitive`/`mesh_path`/`material_path`/`add_collider:true` 同用
- [x] Node 侧 `buildRequestPayload` 严格校验组件动作、`component_index`、`properties` 类型/长度/取值与批量 `prefab_path`（`INVALID_INPUT`）；`formatEditorResult` 输出 `get_component` 字段列表；新增 `assertBridgeActionSupport`，`runUnityEditorAction` 在启动 Unity 前对旧桥抛 `BRIDGE_OUTDATED`
- [x] 两份模板 `HarnessBridge.cs` 同步（最终哈希 `D077E0E6B313B322E03630DB4852DC5B65AF0DD6719A6AFDB14D52EDECB0B55B`）；单测继续新增并全部通过（数量以实际 `npm test` 输出为准）
- [x] 独立探针 `examples/probes/component-edit`（RollBall 自建夹具 + 原创 `ProbeTunable`/`ComponentEditTests`）：创建材质 `job-mxyxwthg-9aff`、场景 `job-mxyxxf5u-a5e8`、初始对象 `job-mxyxxqij-42da`、预制体 `job-mxyxy1bw-7288`；`add_objects` 用 `prefab_path` 一次建 6 对象 `job-mxyxykdl-1942`，`get_hierarchy` job `job-mxyxyv5r-e36d` 读回 9 对象与 3 个 Connected 预制体实例
- [x] 组件动作真实链路：`add_component` Rigidbody `job-mxyxz68d-bd77` → `get_component` `job-mxyxzel9-baf2`（14 字段，Quaternion/LayerMask 标只读）→ `set_component` 2.5/false/true `job-mxyxzppz-1c9a`；`add_component` ProbeTunable `job-mxyxzxw3-64c2`、SphereCollider `job-mxyy05v3-1aad`；首轮 `get_component` ProbeTunable `job-mxyy0dud-48fe` 暴露 string 被 `isArray` 误标为只读，修正后 `set_component` 全 12 字段 `job-mxyy0vfs-5e1f`，读回 `job-mxyy1489-6dc9` 全部一致；`remove_component` SphereCollider `job-mxyy1gqs-2dab`；`add_component` 同时写 `SphereCollider.m_Radius=0.4` `job-mxyy1ohs-b802`，读回 `job-mxyy1wgm-a150`
- [x] 负向：移除 Transform `job-mxyy2ay2-462e`、错误类型写 `m_Mass` `job-mxyy2jbl-0016`、未知组件 `job-mxyy2qui-4241`、添加 Transform `job-mxyy2ys7-cfb3` 均失败且未保存；最终 Rigidbody 读回 `job-mxyy4tmw-22df` 仍为 2.5/false/true；旧 `scene-edit` 工程调用新动作被 `BRIDGE_OUTDATED` 在启动 Unity 前拒绝（V0.7.10 已把各探针桥同步到 0.7.10，旧桥拒绝改由单测桩覆盖）
- [x] 最终 `get_hierarchy` job `job-mxyy5201-e883` 读回 9 对象；`inspect` 错误 0/提醒 0（场景 2、预制体 1、材质 2、脚本 10、asmdef 7、构建场景 1/1）；`set_build_scenes` job `job-mxyy3bol-8316`；`unity_editmode_tests` job `job-mxyy3mnq-d058` **8/8 通过**（7 RollBall + 1 ComponentEdit）；`unity_build_windows` job `job-mxyy3x79-9423` passed/exit=0（约 27 秒）；`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0，日志 `component-edit-smoke.log` 记录 `rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`
- [x] Node 51/51 通过；更新 README、PLAN、WORKFLOW、CROSS_PROJECT_VALIDATION、OPEN_SOURCE_REFERENCES、探针 README；版本号 0.7.9（未打 release 包）
- [ ] 后续（未开始）：在真实第三方 MIT Unity 工程副本复验 V0.7.7–V0.7.9 新编辑动作；数组/嵌套结构与预制体资产编辑（材质与网格基础编辑已分别由 V0.7.13 / V0.7.14 完成）；V0.4 软件化/MCP 配置生成/npm 发布

### V0.7.10 — 审查清单收口：证据链、内容/桥/构建边界与 Sculta/APK 加固（已完成）

- [x] 证据链：`lib/ledger.mjs` HMAC 签名 + 日志/XML SHA256；`verifyEvidence` 校验签名、时效（任务工作基线/阶段门更新时间）、跨任务复用与验收测试门槛（含测试字样须有 `unity_editmode_tests` 且 XML 全通过）；任务标 `done` 与阶段门更新时重验全部证据；模式字段 `mode_policy` 校验与 CLI 用户态修复
- [x] 内容：`lib/content.mjs` token 级严格 JSON 校验拒绝重复键和小数/指数数字；`GridGameApp.cs` 输出 `grid-content-loaded|fallback` 与 smoke `content/contentSource`；`diagnoseUnityJob` 把回退判不通过
- [x] 桥与构建：`BridgeVersion = "0.7.10"` 显式版本比对；`add_objects` `primitive`+`mesh_path` 互斥；`BuildGame.cs` 只构建 enabled 且存在的场景，缺失/空直接失败并输出清单；诊断校验 `Windows build scenes (N)`；`listJobs` 跳过遗留 spec；`startJob` 等待 pid 放宽 5000 ms
- [x] Sculta：原生二进制 `--version` 强制 `0.4.7`（PATH 不兼容回退 npx、显式不兼容报错）；`script_path` 限 workspace realpath 与 `.sculta`；同名覆盖默认拒绝，`overwrite: true` 备份 `.bak-<时间戳>` 并移除未生成的旧 PNG/GLB；工具/CLI 增加 `overwrite`
- [x] APK：中央目录/条目数上限；条目 64 KB 分块流式解压与硬截断（zip-bomb `APK_ENTRY_TOO_LARGE`）；`libunity.so` 版本流式扫描不构建双份大内存
- [x] 同步与文档：模板桥/构建脚本/内容运行时/示例副本/package 版本同步守护测试；同步 5 个旧探针桥；补齐示例 `mode_policy`；README 去双重记账并修正证据/模式/锁/BuildGame 表述；版本号 0.7.10
- [x] 旗舰示例 `examples/first-slice` 账本回填真实签名 job 支撑的任务与阶段门（G3 试玩 2/5、G5 保留 pending）
- [x] 单测 55/55 通过；`npm run check` 通过；未打 release 包
- [ ] 后续：第三方 MIT 工程副本复验新动作；PlayMode/覆盖率；材质/网格字段与预制体资产编辑；软件化/MCP 配置生成/npm 发布

### V0.7.11 — 外部验证 E（RedRunner）与真实 MCP 客户端（已完成）

- [x] 陌生 MIT Unity 6 游戏工程 `BayatGames/RedRunner`（声明 6000.2.6f2，6000.7.1f1 仓库外副本）跑通 `inspect`、`reference-study`、`unity_compile`、自建 EditMode 夹具 2/2、`unity_build_windows`（仅 `Assets/Scenes/Play.unity`）与全部 18 个编辑器桥动作
- [x] 真实签名账本回填：T1–T5 `done`、G0 `passed`、G1–G5 `pending`；负向实测旧 job `EVIDENCE_JOB_STALE` 与复用 `EVIDENCE_JOB_REUSED`
- [x] 修复 `inspect` 对 Unity 二进制序列化场景/预制体/Build Settings 误报 0 对象/0 场景：`binary_serialized` 显式未解析、计数与提醒、上下文透传；新增单测 56/56 通过
- [x] 真实 Claude Code 2.1.337 用临时 `--mcp-config` 验证 `game_project_get` / `game_unity_inspect` 与非法 job id 错误返回；未改全局配置
- [x] 文档更新（README、CROSS_PROJECT_VALIDATION、WORKFLOW、MCP_SETUP、REFERENCE_STUDY、PLAN）；桥与 package 版本同步 0.7.11（未打 release 包）
- [ ] 后续：第二款二进制序列化外部工程复验；真实 MCP 客户端的写动作/长任务/资源与提示；测试过滤/覆盖率；G3 真人试玩仍 2/5

### V0.7.12 — PlayMode 运行时测试预设与平台证据门槛（已完成）

- [x] `lib/engines.mjs` / `lib/job-runner.mjs` / `lib/unity-parsers.mjs`：新增 `unity_playmode_tests`，XML 按 job 隔离为 `playmode-<jobId>.xml`，解析并记录 NUnit XML `platform` 属性与摘要
- [x] `lib/evidence.mjs` / `lib/unity-diagnostics.mjs`：证据回查与诊断校验 XML 平台，不匹配拒判（`EVIDENCE_TESTS_PLATFORM_MISMATCH`）；`formatDiagnosis` 输出 PlayMode 统计
- [x] `lib/harness.mjs`：验收测试门槛按平台解析——点名 EditMode/PlayMode 分别要求对应预设，两者都点名要求同时具备，只写“测试”任选其一；拒绝信息含所需预设
- [x] 工具描述/CLI 帮助同步；RollBall 模板与 `examples/probes/playmode-tests` 同步 PlayMode 测试夹具；新增单测（58/58）覆盖命令、XML 快照、平台误配、任务验收拒判
- [x] 真实 Unity 6000.7.1f1 探针：失败/通过/同工程 EditMode 共存/平台错配拒判/签名证据回填 T1+T2/G0 均验证；文档更新；桥与包版本 0.7.12（未打 release 包）
- [ ] 后续：测试过滤/覆盖率；外部工程 PlayMode 复验；渲染画面/输入验证仍不在 PlayMode 批处理范围内

### V0.7.13 — 材质属性读写（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：`game_unity_editor` 新增 `get_material` / `set_material`（20 动作）；材质属性 `float / range / int / color / vector / texture`，贴图支持 `scale` / `offset`，支持 `keywords` 替换（`[]` 清空）；参数预校验（最多 64 项属性/关键字、重复键/非法路径/非法标识符拒绝）
- [x] `HarnessBridge.cs`：基于 `ShaderUtil` 枚举 shader 属性，读取/写入材质并输出 `shader / keywords / material_properties`；`Integer` 属性用 `GetInteger/SetInteger`；整批预校验后保存一次，类型不符、未知属性、缺失贴图、重复属性拒绝且不落盘；`get_material` 上限 256 项并标 `properties_truncated`
- [x] 新探针 `examples/probes/material-edit`：原创最小 shader（Color/Range/Float/Vector/Integer/2D/Toggle 关键字）、自生成 4×4 棋盘贴图、两份材质与 `MaterialEditTests`；真实 Unity 跑通全部正/负路径与清空路径，EditMode **9/9 通过**（首轮 8/9 为测试误用 `GetInt`），T1 done / G0 passed
- [x] 单元测试 59/59 通过（含材质参数校验、输出格式、探针源码与账本守护、模板/9 份探针桥同步守卫）；`npm run check` 通过；文档同步；桥与包版本 `0.7.13`（未打 release 包）
- [ ] 后续：材质数组/纹理数组、预制体内嵌材质覆写、跨调用事务回滚、测试过滤/覆盖率、外部工程复验材质新动作（网格字段直接编辑已由 V0.7.14 完成）

### V0.7.14 — 网格资产读取与几何编辑（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：`game_unity_editor` 新增 `get_mesh` / `set_mesh`（22 动作）；`mesh_path` 必须为 `Assets/` 下 `.asset` 且无 `..`；`get_mesh` 支持 `include_geometry`；`set_mesh` 支持 `translate` / `scale`（有限 float32 且 >0）/ `flip_winding` / `recalculate_normals` / `recalculate_tangents`，校验至少一项有效修改并拒绝组件/材质字段与 `include_geometry`；非网格动作拒绝网格专属字段
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.14"`；`GetMesh` / `SetMesh` 读取摘要与（可读时）前 128 顶点/三角形；`set_mesh` 整批校验并预生成数组后一次保存：先 scale 后 translate，已有法线逆缩放并归一化，翻转绕序交换每个三角形后两索引并翻转法线/切线 w，重算法线/切线，非均匀缩放且已有切线但未重算切线时拒绝，缺失/不可读资产拒绝
- [x] 新探针 `examples/probes/mesh-edit`：RollBall 同源夹具 + `ProbeMesh` / `ProbeMeshFlip` + `MeshEditTests` 2 项；真实 Unity 跑通摘要/几何读取、缩放平移、绕序反转、切线重算、非均匀缩放边界与缺失资产拒绝，EditMode **9/9 通过**（`job-mxzjppdx-1d35`；首轮 `job-mxzjpdso-0249` 为 `submeshCount` 拼写错误），T1 done / G0 passed
- [x] 单元测试 60/60 通过（含网格 payload/负向/截断格式化、工具 schema、桥关键实现、探针测试与账本守护、模板/10 份桥同步守卫）；`npm run check` 通过；文档同步；桥与包版本 `0.7.14`（未打 release 包）
- [ ] 后续：逐顶点/UV/顶点色编辑、非可读网格处理、跨调用事务回滚、网格渲染画面与碰撞体联动验证、外部工程复验网格新动作（拓扑/子网格编辑与预览截图已由 V0.7.15 完成）

### V0.7.15 — 网格拓扑编辑与预览截图（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs` / `lib/engines.mjs`：`game_unity_editor` 新增 `set_mesh_topology` / `capture_preview`（24 动作）；`submeshes` 逐项校验拓扑、长度/取模、非负整数索引、数量/合计上限；拒绝与 `set_mesh` 变换/翻转/几何采样混用；`capture_preview` 校验 `scene_path`/`asset_path` 二选一、输出 `.png` 在 workspace 内、尺寸 64–2048、背景色 3/4 通道，默认输出 `.game-harness/previews/preview-*.png`；预览动作以图形模式启动（args 含 `-batchmode`，`graphics` 时省略 `-nographics`）
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.15"`；`SetMeshTopology` 先设 `subMeshCount` 再逐子网格 `SetIndices`，可选 `RecalculateNormals` / `RecalculateTangents`，读写索引越界/拓扑规则/切线前提校验，失败不落盘；`CapturePreview` 支持场景（`object_path` 指定相机、否则 `Camera.main`/任意相机/临时相机+方向光）与资产（prefab/model、Mesh、Material 球体、Texture2D Quad）；在活动场景创建临时对象并 `finally` 清理，ARGB32 RenderTexture `ReadPixels` 输出 RGB24 PNG；多子网格 `sharedMaterials` 填满与八角点包围盒取景修复
- [x] 新探针 `examples/probes/mesh-topology-preview`：`TopoMesh` / `TopoTangent` / `PreviewScene.unity` / `PreviewMat.mat` / `Previews/*.png` / `MeshTopologyTests` + `PreviewTests` 5 项；真实 Unity 跑通混合拓扑、重算切线、越界拒绝、场景/网格/材质预览；EditMode **12/12 通过**（`job-mxzklkwd-8392`），T1 done / G0 passed
- [x] 单元测试 61/61 通过（含拓扑/预览 payload/负向/格式化、工具 schema、桥关键实现、探针测试与账本守护、模板/11 份桥同步守卫）；`npm run check` 通过；文档同步；桥与包版本 `0.7.15`（未打 release 包）
- [ ] 后续：UV/顶点色编辑、逐顶点/逐三角形增删与索引重排工具、网格法线/切线分量级编辑、预览更丰富灯光/取景参数（预览纹理与外部工程复验已由 V0.7.16 完成）

### V0.7.16 — 渲染器材质槽读写与预览边界补齐（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：`game_unity_editor` 新增 `get_renderer_materials`，扩展 `assign_material`（25 动作）；校验 `object_path`、单槽 `material_path` 与整组 `material_paths` 互斥/非空/最多 16 项/Assets 下 `.mat`；拒绝组件/材质属性字段；输出材质槽数量、网格子网格数与逐槽路径（空槽显示“（空）”）；`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.16`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.16"`；`GetRendererMaterials` 读 `renderer.sharedMaterials` 与网格子网格数；`AssignMaterial` 支持 `material_paths` 整组写入并校验数量等于 `MeshFilter.sharedMesh.subMeshCount` / `SkinnedMeshRenderer.sharedMesh.subMeshCount`，缺失材质/数量不符/路径非法拒绝且不保存；保留单槽 `sharedMaterial` 兼容语义；响应增 `material_paths / material_count / mesh_submesh_count`
- [x] 探针 `mesh-topology-preview`：新增 `SlotScene` 双材质槽、`PreviewMatB`、`PreviewTexture.png`、`PreviewNoCamera.unity`、`Previews/material-slots.png` / `texture.png` / `scene-nocamera.png`，`PreviewTests` 增材质槽持久化与无相机场景断言；EditMode **15/15 通过**（`job-mxzruo2p-6610`），T1 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.16 并复验 V0.7.13–V0.7.16 动作，T6 done（8 个核心 job 全 exit=0，预览 PNG 在 `docs/validation/v0716-*.png`）
- [x] 单元测试 62/62 通过（含材质槽动作与探针守护）；`npm run check` 通过；11 份桥同步 `0.7.16`；文档同步；未打 release 包

### V0.7.17 — 网格属性与顶点编辑（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：`game_unity_editor` 新增 `set_mesh_attributes` / `set_mesh_vertices`（27 动作）；平铺数组校验（长度/倍数/float32/单位向量/切线 w=±1/颜色 0–1）、`clear_attributes` 枚举/去重/互斥、`vertices` 1–65536 顶点与新顶点数索引越界检查、非网格动作拒绝新字段；输出新增 `法线/切线/UV0/顶点色采样` 与 `已丢弃旧顶点属性`；`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.17`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.17"`；`SetMeshAttributes` 整批校验并归一化法线/切线后写入或清除属性（空列表清除），失败不落盘；`SetMeshVertices` 支持顶点替换与可选 `submeshes` 重建，顶点数变化用 `mesh.Clear(false)` 丢弃旧布局并在 `dropped_attributes` 返回，顶点数不变保留原属性/子网格；`GetMesh` `include_geometry` 返回前 128 顶点的法线/切线/UV/顶点色采样；11 份桥同步
- [x] 探针 `mesh-edit`：新增 `AttrMesh` / `VertMesh` 与 `MeshEditTests` 2 项（属性值与属性丢弃/顶点/索引断言），真实 EditMode **11/11 通过**（`job-mxzw94w9-961c`），T2 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.17，复验 `set_mesh_attributes / set_mesh_vertices / get_mesh include_geometry`，T7 done（6 个核心 job 全 exit=0）
- [x] 单元测试 63/63 通过（含属性/顶点动作与探针守护）；`npm run check` 通过；11 份桥同步 `0.7.17`；文档同步；未打 release 包
- [ ] 后续：非可读网格处理、跨调用事务回滚、网格渲染与碰撞体联动验证

### V0.7.18 — 参数化预览（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：扩展 `capture_preview`（动作数仍 27）——`camera_position` + `camera_target` 成对且不能相同；`camera_up` 非零且不平行视线；`camera_fov` 1–179 且不能与正交同用；`camera_orthographic_size` 0.01–10000 需配 `camera_orthographic: true`；`light_direction` 三元非零；`light_color` / `ambient_color` 3/4 个 0–1 数字；`light_intensity` 0.01–8；`transparent_background` 布尔；非预览动作拒绝这些字段；输出支持“透明背景 RGBA”；`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.18`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.18"`；`PreviewSettings` 解析取景/光照/环境光/透明背景；`ApplyExplicitPreviewCamera` 与 `ApplySceneCameraOverrides` 临时覆盖并恢复场景相机（含 near/far/FOV/正交）；场景已有启用灯光时传 `light_*` 临时禁用并添加预览主光，渲染后恢复；`ambient_color` 临时使用 Flat 环境光后恢复；`RenderCameraToPng` 在透明模式输出 RGBA32 PNG，响应增 `preview_transparent`；11 份桥同步且哈希一致
- [x] 探针 `mesh-topology-preview`：新增 `Previews/mesh-params.png`、`mesh-ortho.png`（256×256 RGBA 透明）与 `scene-params.png`（320×180 RGB 自定义相机/光照/背景），`PreviewTests` 增至 8 项；真实 EditMode **17/17 通过**（`job-mxzxfgjr-d43c`），T2 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.18，复验透明资产预览、正交透明预览与场景相机/灯光覆盖预览，T8 done（3 个核心 job 全 exit=0，PNG 在 `docs/validation/v0718-*.png`）
- [x] 单元测试 63/63 通过（含参数化预览 payload/负向/schema/桥实现/探针 PNG/T2 账本守护）；`npm run check` 通过；11 份桥同步 `0.7.18`；文档同步；未打 release 包
- [ ] 后续：非可读网格处理、跨调用事务回滚、网格渲染与碰撞体联动验证；预览序列帧/视频与环境反射（不在当前范围）

### V0.7.19 — 网格编辑闭环（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：新增 `copy_mesh_to_asset`（`source_path` + `asset_path`，可选 `mesh_name` / `mesh_index` / `overwrite`，来源扩展名白名单，目标必须 `.asset` 且不能与源相同，默认拒绝覆盖）；新增 `sync_mesh_references`（`scene_path` 必填、可选 `object_path` / `mesh_path` 资产过滤 / `save` 默认 true）；非对应动作拒绝新字段；输出格式化来源/导入器恢复与刷新对象/分类计数；`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.19`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.19"`；不可读网格统一 `MESH_NOT_READABLE` 错误并提示先复制；`CopyMeshToAsset` 用 `AssetDatabase.LoadAllAssetsAtPath` 选网格、临时修改 `ModelImporter.isReadable` 并 `SaveAndReimport` 后在 `finally` 恢复（源 `.asset` 不可读时拒绝），`Instantiate` 复制为可读独立 `.asset`（支持覆盖），输出 `source_was_readable` / `importer_restored` / `mesh_count`；`SyncMeshReferences` 按场景对象遍历刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer`，MeshCollider 先置空再赋值以触发重新烘焙，输出 `refreshed_paths` 与计数、`unresolved_count`、`saved`；11 份桥同步且哈希一致
- [x] 探针 `mesh-edit`：新增自建 `ProbeModel.obj`、`ModelCopy.asset`、`ColliderScene.unity`（`ColliderBody` 带 MeshFilter + MeshCollider）与 `MeshEditTests` 2 项（复制产物可读/源非可读且导入器已恢复/独立实例与包围盒；碰撞体场景引用与编辑后包围盒）；真实 EditMode **13/13 通过**（`job-my01gr1w-3da9`），T3 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.19，复验非可读模型复制、编辑、引用刷新与透明预览，T9 done（4 个核心 job 全 exit=0）
- [x] 单元测试 64/64 通过（新增复制/同步动作 payload 正负向、格式化、schema、桥关键实现与探针 T3/13 项守护）；`npm run check` 通过；11 份桥同步 `0.7.19`；文档同步；未打 release 包
- [x] 五版路线图写入 `docs/ROADMAP.md`（V0.7.19–V0.7.23），README/PLAN 建入口
- [x] 后续：已按 `docs/ROADMAP.md` 完成 V0.7.20（见下节）；跨调用事务回滚、骨骼/BlendShape、Play Mode 控制等仍不在当前能力内

### V0.7.20 — 预制体资产读写与批处理编辑（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：新增 `get_prefab`（`prefab_path` 必填，拒绝其它顶层字段）与 `edit_prefab`（`prefab_path` + 1–100 步 `steps`，9 种 `op` 白名单字段与 `PREFAB_STEP_OPS` 导出；`normalizeComponentPropertySpec` 支持嵌套错误路径 `prefix`）；`steps` 顶层仅允许 `edit_prefab`；输出格式化预制体层级、局部变换、组件、嵌套预制体、材质槽、包围盒、编辑步数与 `modified_paths`；`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.20`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.20"`；`BridgeRequest.steps` 与预制体响应字段、`BridgePrefabStep` / `BridgePrefabObjectInfo` / `BridgePrefabMaterialSlot`；`ResolveComponent` 复用 `ResolveComponentOnObject`，`ApplyComponentProperties` / `ApplyPropertyValue` / `ResolveObjectReferenceValue` 增加 `objectRoot` 支持预制体内对象引用；`GetPrefab` 用 `LoadPrefabContents`/`UnloadPrefabContents`（`finally`，不保存）；`EditPrefab` 在同一临时内容上顺序执行 `ApplyPrefabStep`（`AddPrefabObject`、删根/自挂/后代检查、组件字段写入、`ApplyRendererMaterialAssignment` 单槽/整组材质槽），失败直接抛出并卸载不保存，全部成功后只 `SaveAsPrefabAsset` + `SaveAssets`/`Refresh` 一次并填回摘要；12 份桥同步且哈希一致（SHA256 前缀 `55460F59327F`）
- [x] 新建探针 `examples/probes/prefab-edit`（`init` + `scaffold rollball`）：`Assets/PrefabLab/` 自建 `Accent.mat` / `Dark.mat` / `Lab.unity` / `Gate.prefab`（初始 3 对象）与 `PrefabEditTests` 2 项；真实 Unity 跑通 `get_prefab`、13 步批处理编辑（5 对象/3 材质槽对象/包围盒 1.5×3×0.5）、失败批处理与删根均 exit=1 且 `Gate.prefab` 哈希不变未落盘、失败后复读未污染；EditMode **9/9 通过**（`job-my05nvz2-c127`），T1 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.20，复验 `V0720Gate.prefab` 读取、13 步批处理、失败不落盘复读与透明预览 `docs/validation/v0720-prefab.png`，T10 done（4 个核心 job 全 exit=0）
- [x] 单元测试 65/65 通过（新增预制体两动作 payload 正负向、9 种 step 规范化、格式化、schema/skill、桥关键实现、探针 T1/9 项与 `Gate.prefab` 哈希守护）；`npm run check` 通过；12 份桥同步 `0.7.20`；文档同步；未打 release 包
- [x] 后续：已按 `docs/ROADMAP.md` 完成 V0.7.21（见下节）；`create_prefab_variant`、预制体 override 合并、预制体阶段 UI、数组/嵌套 struct 字段与跨调用事务回滚仍不在当前能力内

### V0.7.21 — 动画片段读写与预览采样（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs`：新增 `get_animation_clip`（仅接受 `animation_clip_path`）与 `set_animation_clip`（接受 `animation_clip_path / loop / frame_rate / curves`），导出 `ANIMATION_PROPERTY_TYPES` 与 `ANIMATION_INTERPOLATIONS`；`normalizeAnimationCurveSpec` 校验曲线路径/属性/关键帧时间严格递增/四元数非零/插值/上限（24 组、每组 256 帧、总 4096 帧、总 64 条标量绑定）；`capture_preview` 校验动画字段依赖、场景必填目标与资产 prefab/model 白名单；输出格式化动画摘要/关键帧与 `动画采样：...` 行；`EDITOR_ACTIONS` 31→33，`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.21`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.21"`；`GetAnimationClip` 只读按 path + unity property 排序返回标量曲线与关键帧；`SetAnimationClip` 整批校验 Transform `m_LocalPosition/m_LocalRotation/m_LocalScale` 标量曲线（3/4 条绑定、`WrapMode.Loop`/`ClampForever`、四元数归一化、失败不落盘、一次保存）；`SampleTransformAnimation` 直接按绑定路径求值 Transform 曲线并在场景/资产预览渲染后恢复/销毁，响应字段 `preview_animation_applied / preview_animation_clip_path / preview_animation_object_path / preview_animation_time / preview_animation_length`；13 份桥同步且哈希一致（SHA256 前缀 `C4AD1F98529F`）
- [x] 新建探针 `examples/probes/animation-clip`（`init` + `scaffold rollball`）：真实动作生成 `Assets/AnimLab/{Accent.mat,Dark.mat,Lab.unity,Lift.anim,Actor.prefab}`；`Lift.anim` SHA256 `8D5F1D0D…`；场景 t=0/t=1 预览 `Previews/scene-t0.png`/`scene-t1.png` 内容不同，透明资产预览 `actor-t0.png`/`actor-t1.png` 内容不同；负向时间越界、缺失目标、非法曲线被拒且不落盘；`AnimationClipTests` 2 项，真实 EditMode **9/9 通过**（`job-my06ufv5-3666`），T1 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.21，复验 `V0721Lift.anim` 读取（`job-my06t9ts-7e02`）、场景动画采样（`job-my06tirq-1bf1`）与透明资产动画预览（`job-my06tsd7-411b`），T11 done
- [x] 单元测试 66/66 通过（新增动画两动作与预览采样 payload 正负向、格式化、schema/skill、桥关键实现、13 份桥同步、探针 T1/9 项与 `Lift.anim` 哈希/PNG 差异守护）；`npm run check` 通过；文档同步；未打 release 包
- [x] 后续：已按 `docs/ROADMAP.md` 完成 V0.7.22（见下节）；Animator Controller 状态机、骨骼/BlendShape/事件轨道、复杂曲线自动切线重建与跨调用事务回滚仍不在当前能力内

### V0.7.22 — Play Mode 运行态预览（已完成）

- [x] `lib/engines.mjs` / `lib/unity.mjs` / `lib/tools.mjs`：`buildEditorBridgeCommand` 支持 `keepAlive`（省略 `-quit`，注入 `GAME_HARNESS_BRIDGE_KEEP_ALIVE=1` 与 `GAME_HARNESS_BRIDGE_STATE=<statePath>`）；新增 `capture_runtime_preview` 与导出 `RUNTIME_PREVIEW_ACTION`，校验 `scene_path` 必填 `Assets/*.unity`、`wait_frames` 0–600 默认 30、`width/height` 64–2048 默认 960×540、`output_path` workspace 内 `.png` 默认 `.game-harness/previews/runtime-*.png`、可选 `camera_path`（拒绝空段/`..`/首尾斜杠）与 `background_color`、拒绝静态预览专属字段；运行时预览以图形模式 + keepAlive + `<bridge dir>/runtime-state.json` 执行，默认超时 120000ms；编写运行态快照格式化输出与工具/技能 schema；`EDITOR_ACTIONS` 33→34，`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.22`
- [x] `HarnessBridge.cs`：`BridgeVersion = "0.7.22"`；`[InitializeOnLoad]` + 状态文件跨域重载恢复；`StartRuntimePreview` 打开场景、写状态、订阅 `EditorApplication.update` 与 `Application.logMessageReceived` 并 `EnterPlaymode()`；等待 `wait_frames` 后用显式 `camera_path` / `Camera.main` / 启用场景相机 / 临时自动相机渲染 PNG，统计活动场景根对象后代 Transform 数，收集 Console 错误摘要（最多 20 条，过滤 Unity 内部 Search 初始化噪声），写响应后清理状态文件并 `EditorApplication.Exit(0)`；失败写 `ok=false` 响应并 exit=1；90 秒看门狗；响应字段 `runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created`；14 份桥同步且哈希一致（SHA256 前缀 `A3AD9D65082D`）
- [x] 新建探针 `examples/probes/runtime-preview`（`init` + `scaffold rollball`）：自写 `RuntimeLab/Mover.cs`（每帧按 `PositionAtFrame` 线性右移并绕 Y 旋转，运行时生成 `RuntimeMarker`）、`RuntimeErrorProbe.cs`（`Start` 输出 `Debug.LogError`）与 2 项 `RuntimePreviewTests`；真实动作生成 `Accent.mat` / `Floor.mat` / `RuntimeLab.unity`（默认 Main Camera、Directional Light、Floor、挂 `RuntimeLab.Mover` 的 Mover）与 `ErrorLab.unity`（默认对象 + 挂 `RuntimeErrorProbe` 的 ErrorCube）；最终桥复验 EditMode **9/9 通过**（`job-my07zl8w-66a9`），`RuntimeLab.unity` 第 3 帧（`job-my07zykg-a7d3`，480×270、57822 字节、18 对象、Console 0）与第 35 帧（`job-my0807ch-64ba`，56355 字节、18 对象）内容不同，`ErrorLab.unity` 第 4 帧（`job-my080fqv-403b`，320×180、26670 字节、16 对象、Console 错误 1 条 `RuntimeErrorProbe expected error`），`camera_path: NoSuchCamera` 被拒（`job-my080o4a-16c9` exit=1 且无 PNG）；场景哈希运行前后一致；T1 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.22，对真实 `Assets/Scenes/Play.unity` 复验：`job-my0813z4-1e6e`（wait 5，480×270、9877 字节、388 对象、Console 0）与 `job-my081h1h-6a22`（wait 60，`camera_path: Main Camera`，480×270、9829 字节、284 对象、Console 0）均 exit=0，`docs/validation/v0722-play-f5.png` / `v0722-play-f60.png` 内容不同，`Play.unity` 哈希不变；T12 done
- [x] 单元测试全部通过（以实际 `npm test` 输出为准）（新增第 67 项运行态预览 payload 默认/显式/负向校验、keepAlive 命令参数与环境变量、格式化、工具 schema/skill、桥关键实现、探针文件/哈希/PNG/账本守护；修复历史转义版本断言与通用字段错误文案断言）；`npm run check` 通过；14 份桥同步 `0.7.22`；文档同步；未打 release 包
- [x] 后续：已按 `docs/ROADMAP.md` 完成 V0.7.23（见下节）；无相机临时自动相机、`background_color` 与 `wait_frames=0` 尚未单独真实 Unity 截图验证；不支持键鼠/UI 输入模拟、联网、音频输出、视频录制与交互式试玩，也不替代真人试玩记录

### V0.7.23 — UI 画布与布局构建（已完成）

- [x] `lib/unity.mjs` / `lib/tools.mjs` / `lib/scaffold.mjs`：新增 `create_ui_canvas` / `add_ui_element` / `get_ui_layout`（`EDITOR_ACTIONS` 34→37，`MIN_BRIDGE_VERSION` 与 `package.json` 至 `0.7.23`）；导出 UI 类型/锚点/布局组/缩放模式常量与校验 helper，`create_ui_canvas` 默认 `Canvas`/`constant_pixel_size`/`ui_scale_factor=1`/`sort=0`/`pixelPerfect=false`/`eventSystem=true`/`save=true`，常量模式固定回传 1920×1080 / match 0.5 且拒绝显式传 `ui_reference_resolution/ui_match_width_or_height`，缩放模式拒绝 `ui_scale_factor`；`add_ui_element` 1–100 项、整批严格校验与重复路径拒绝、父级须为画布或已有/本批靠前元素、类型专属字段与布局组参数校验；`get_ui_layout` 只读并拒绝 `save`；格式化中文摘要与工具/技能 schema 同步；脚手架自动写 `com.unity.ugui: 2.7.0`
- [x] `HarnessBridge.cs` 与 15 份 asmdef：`BridgeVersion="0.7.23"`，`#if GAME_HARNESS_UGUI` 隔离 UGUI 实现并在缺包时提供 stub 报错；Canvas 创建 CanvasScaler/GraphicRaycaster/唯一 EventSystem，修复 JsonUtility 把缺失 `layout` 反序列化为非 null 空对象（归一化为 null）与 CanvasScaler 默认值；`add_ui_element` 类型空壳/panel/image/text/button、锚点/stretch、颜色、Text/Button、Horizontal/Vertical/GridLayoutGroup 整批校验一次保存；`get_ui_layout` 重建布局并采样 RectTransform 与世界/屏幕矩形；15 份桥与 asmdef 同步一致（统一 SHA256 `048006824CC04EA89EC9791D225500A85C69EEE1682DBC2A57EE2E9B7CEBFDB0`，asmdef 带 `com.unity.ugui >= 1.0.0 -> GAME_HARNESS_UGUI`）
- [x] 新建探针 `examples/probes/ui-canvas`（`init` + `scaffold rollball`）：自建 `UiLab.unity`（2 Canvas、12 RectTransform、10 个 UI 元素、唯一 EventSystem）、`UiCanvasTests` 2 项（场景重开持久化与布局矩形/网格单元格断言）与 README；真实动作创建/覆盖最终场景，实测主 Canvas 640×480、TitleBar `0,416 640×64`、SettingsButton `488,424 140×48`、TitleText `16,428 320×40`、ListPanel `24,24 320×220`、RowA/RowB `40,196/40,154 280×36`、ScaleCanvas 缩放≈0.577 下 GridPanel `501.436,11.547 127.017×80.829`、CellA/CellB 位置；EditMode `job-my097es9-4caa` 9/9 通过（RollBall 7 + 2），`get_ui_layout` `job-my09768i-c816` 只读；真实负向（整批已存在路径、批内靠后引用、缺失 Canvas）均 exit=1 且场景哈希不变；T1 done / G0 passed
- [x] 外部 RedRunner 副本更新 0.7.23，仅新增 `Assets/Validation/V0723UiScene.unity` 与 `.meta`：1 Canvas / 8 RectTransform / 唯一 EventSystem，`get_ui_layout job-my09b0n6-ab72` 实测 TopBar `0,452.287 640×27.713`、ScoreText、PauseButton、ItemList `7.698,7.698 138.564×100.074`、Slot1/Slot2 间距 4 单位；EditMode `job-my09ba19-9036` 2/2 通过；T13 done；`Play.unity` / `Creation.unity` 哈希未变
- [x] 单元测试全部通过（以实际 `npm test` 输出为准）（新增 UI 三动作默认/显式/负向/跨动作字段拒绝、类型与布局组校验、格式化、工具 schema/skill、15 份桥与 asmdef 同步、探针文件/场景哈希/T1 证据/G0/G1 守护）；`npm run check` 通过；README/ROADMAP/PLAN/WORKFLOW/MCP_SETUP/CROSS_PROJECT_VALIDATION/探针 README 同步；未打 release 包
- [ ] 后续：V0.7.23 为当前五版路线图最后一版，下一阶段工具层路线待规划；UGUI 仅覆盖基础元素与布局组，不生成美术/字体资产、不做 TextMeshPro 高级排版、动画/交互事件绑定或运行时点击交互测试，缺 `com.unity.ugui` 的旧工程需先安装包并更新桥

### V0.4 — 多模板、REA 证据闭环与软件化（进行中）

- [x] 可选模板：`grid`（2D 格子肉鸽）与 `rollball`（3D 物理探针），已有工程不覆盖
- [x] REA 6.0.0 参考 JS 分析适配器：授权确认、输出隔离、证据摘要、CLI/MCP/DSH 三入口共用
- [x] REA 探针闭环：`BEHAVIOR_SPEC.md` + 11 条验收用例通过
- [x] 跨项目与自建样本验证 `docs/CROSS_PROJECT_VALIDATION.md`（含 RollBall 同源组说明、外部 UnityPlayground 构建/编译、UnitySystemsShowcase 真实 EditMode 85/85 与 Daggerfall Mono 构建证据及依赖/网络边界）
- [x] 把第一轮试玩反馈修进 GridRun（UI/时长/升级取舍/反馈）并增加试玩记录（2/5）
- [x] 新探针验证本地最佳记录/存档并整合进 GridRun 模板
- [ ] 把 CLI/MCP 包成可双击/可安装的软件版（先做本地 Web 控制台或 Tauri 壳，核心不动）
- [ ] 一键生成 DSH / Claude / Cursor / Codex 等客户端的 MCP 配置
- [ ] 发布 npm 包与 GitHub Release
- [x] 跨项目验证：已跑通陌生开源工程 `UnityPlayground`（自动补装 `BuildGame.cs` 后构建通过）、`RoboDash`（`inspect` 诊断/REA/compile/最小夹具 EditMode 1/1/build，V0.7.3）、`RedRunner`（Unity 6 完整游戏，inspect/REA/compile/夹具 2/2/build/18 桥动作/签名账本，V0.7.11）与外部 Mono 构建 `Daggerfall Unity`；外部测试工程 `UnitySystemsShowcase`（VContainer 改本地包，测试源码未改）真实 EditMode 85/85 通过；原样 git 依赖失败、版本漂移、旧场景崩溃、二进制序列化资源与构建脚本边界见 `docs/CROSS_PROJECT_VALIDATION.md`；真实 Claude Code 2.1.337 MCP 客户端只读工具与错误路径实测（V0.7.11）
- [x] APK 只读静态清点（V0.7.2）；ASAR 已按 JS 应用识别
- [ ] 可选：更多输入形态（原生二进制/其他平台构建）；IL2CPP 不脱壳/不反编译；Unreal 已从当前范围移除，不做支持宣称

## 5. 风险与止损

| 风险 | 应对 |
| --- | --- |
| GT 730 性能有限 | 2D/轻量 3D、1280×720、关闭重后处理；先占位美术 |
| AI 写散工程（弱模型） | guided 模式：一次一个 P0、证据闭环、阶段门 |
| 强模型被规则束缚 | free 模式（用户切换）+ `game_custom_run` + 只用原语；规则仅写入 AGENTS.md 建议；`done` 仍保留可回查证据，不放宽真实性 |
| 代理伪造/夸大验证 | evidence 强制真实 job_id，工具回查 HMAC 签名、状态/退出码、日志/XML 摘要、XML 平台、时间顺序、跨任务复用与数字声明，对不上就拒；验收点名测试平台时强制对应 `unity_editmode_tests` / `unity_playmode_tests` 通过；无 XML 或 `tests === null` 判未验证；这属于防误改/防直接手写（密钥在本机），不是 OS 权限隔离，不宣称挡住能读密钥的本机攻击者；模式切换入口只在用户 CLI，靠流程约束 |
| Unity 版本/网络差异 | `scaffold` 动态读取内置 Test Framework 版本；`inspect` 在 manifest 缺失时回退 `packages-lock.json`；构建预设用 `-executeMethod`，缺 `BuildGame.cs` 时自动补装通用脚本；外部工程被更高版本编辑器打开会自动升级包并改写设置，外部 git 包依赖也可能因网络失败，必须在隔离副本/VCS 上运行、记录 diff；用同版本本地包替换依赖时须标注“依赖本地化” |
| 版权/许可 | 不复制参考游戏素材/代码；只用 CC0/许可清晰素材并记录；不做破解/绕过授权组件；Sculta 为 GPL-3.0-or-later 外部可选工具，不捆绑源码/二进制、不加入 npm 依赖，只以独立进程调用并保留许可说明 |
| REA 版本与 Windows 自检 | 本机锁定 `rea-agents@6.0.0`；6.5+/6.7+ 实测原生 DACL 自检失败，7.x 还要求更高 Node 小版本；通过 `GAME_HARNESS_REA_PACKAGE` 可覆盖并重跑探针 |