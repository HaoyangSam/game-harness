# Game Harness 下一阶段路线图（V0.7.19 – V0.7.23）

> 当前进度：V0.7.23 已完成（2026-12-23），V0.7.19–V0.7.23 五版路线图全部收口。本路线图只规划**工具层能力**，不围绕某一款示例游戏打磨；每版都必须经过“自建探针真实 Unity 验证 → 外部 RedRunner 验证副本复验（适用时）→ 单元测试 → 文档 → Git 提交”，默认不打 release 包，不复制第三方源码/素材。

## 总览

| 版本 | 主题 | 新增/扩展能力 | 解决的问题 |
| --- | --- | --- | --- |
| V0.7.19 | 网格编辑闭环 | `copy_mesh_to_asset`、`sync_mesh_references`、明确的 `MESH_NOT_READABLE` | 导入模型默认不可读，无法编辑；改完网格后碰撞体/引用需要显式刷新 |
| V0.7.20 | 预制体资产编辑 | `get_prefab`、`edit_prefab`（批处理，一次保存） | 目前只能实例化预制体或从场景创建，不能直接读写 `.prefab` 内部 |
| V0.7.21 | 动画片段与预览采样 | `get_animation_clip`、`set_animation_clip`、`capture_preview` 动画采样参数 | 没有受控的动画片段编辑与静态动画姿态预览 |
| V0.7.22 | Play Mode 运行态验证 | `capture_runtime_preview`（进入 Play Mode、等待帧、截图与状态快照） | 目前预览是编辑态静态画面，运行态表现只能靠测试日志/人工试玩 |
| V0.7.23 | UI 画布与布局 | `create_ui_canvas`、`add_ui_element`、`get_ui_layout` | 组件动作能改字段，但搭建常见 UI 层级与检查布局仍要手写 Editor 脚本 |

## 通用验收门槛

每一版都遵守同一套门槛，不再逐条重复：

1. **先在独立能力探针里用真实 Unity 跑通**，记录可回查 job 与 EditMode/PlayMode 证据；示例游戏不作为主线。
2. **外部验证只在仓库外副本进行**：`C:\Users\admin\Documents\game-harness-validation\redrunner-workspace`；只改桥、验证资产/场景/账本，不改 RedRunner 业务源码与上游场景；结论注明是验证副本夹具证据。
3. **失败路径也要验证**：非法输入、缺失资产、越界、旧桥版本等必须在 Node 侧或桥侧被拒，并确认不落盘/不保存场景。
4. **版本同步**：`package.json`、`lib/unity.mjs` `MIN_BRIDGE_VERSION`、模板与全部探针/外部副本的 `HarnessBridge.cs` 同步，桥文件哈希一致。
5. **测试与检查**：全量 `npm test` 通过、`npm run check` 通过；新增能力有正向、负向、格式化、schema、桥实现断言的单测。
6. **文档同步**：README、PLAN、WORKFLOW、CROSS_PROJECT_VALIDATION、MCP_SETUP、对应探针 README 更新到当前版本。
7. **明确边界**：不把未运行的层（如真实输入、联网、其他平台）写成已通过；不主动打 release 包。

## V0.7.19 网格编辑闭环（已完成）

**目标**：让导入模型和网格资产进入同一条可验证编辑链路，并保证编辑后场景中的引用/碰撞体能被显式刷新。

**范围**
- 明确不可读错误：`get_mesh` 读取摘要时允许返回 `mesh_readable:false`；请求几何（`include_geometry:true`）或任何 `set_mesh*` 动作对不可读网格返回 `MESH_NOT_READABLE`，提示改用复制动作。
- 新增 `copy_mesh_to_asset`：从 `Assets/` 下的模型（`.obj/.fbx/.glb/.gltf` 等）或 `.asset` 网格中复制一个 Mesh 到新的可读 `.asset`（可选 `mesh_name` / `mesh_index`，默认拒绝覆盖已有目标，`overwrite:true` 才替换）。对不可读模型：临时把 `ModelImporter.isReadable` 设为 `true` 并重导入，复制完成后恢复原设置；不修改上游模型内容。
- 新增 `sync_mesh_references`：按 `scene_path`（可选 `object_path` / `mesh_path` 过滤）扫描场景内 `MeshFilter / MeshCollider / SkinnedMeshRenderer`，从 AssetDatabase 重新取同一网格并刷新碰撞体/网格引用，返回刷新对象列表与碰撞体计数；成功才保存场景。
- 探针：`examples/probes/mesh-edit` 新增自建 `ProbeModel.obj`（非可读模型）、`ModelCopy.asset`、`ColliderScene.unity`；真实 Unity 验证不可读拒绝、复制后编辑、刷新引用、EditMode 断言。
- 外部复验：RedRunner 验证副本更新桥并用自建 OBJ/复制网格/新验证场景跑通，记录 T9。

**验收**
- 真实 Unity EditMode 全绿（新增至少 2 项断言），证据回填探针账本；RedRunner 验证副本核心 job 全部 `exit=0`。
- 单测覆盖新动作 payload 正负向、格式化、schema、桥关键实现与探针账本守护。

**边界**
- 复制动作只处理单个 Mesh，不处理骨骼/BlendShape/动画片段；不把 ModelImporter 保持为可读。
- 刷新动作只作用于当前打开的场景对象，不遍历所有未打开场景或预制体资产内部引用；不提供跨调用事务回滚。

## V0.7.20 预制体资产读写与批处理编辑（已完成）

**目标**：补齐预制体资产本身的读取与修改，不再只能“实例化”或“从场景创建”。

**范围**
- `get_prefab`：通过 `PrefabUtility.LoadPrefabContents` 读取 `.prefab` 内部层级、组件、材质槽与包围盒（只读，必须 `UnloadPrefabContents` 不保存）。
- `edit_prefab`：在临时 Prefab Contents 上批处理执行新增/删除/改名/变换/父级/组件字段/材质赋值的结构化步骤；整批校验失败不保存，成功只保存一次；返回修改后的层级摘要。
- 可选 `create_prefab_variant`：如实时验证可行则加入从已有预制体创建变体的能力；不可行则明确留到后续，不硬凑。
- 探针：新增 `prefab-edit` 自建探针，覆盖嵌套对象、组件字段、材质槽、失败不落盘；RedRunner 外部副本复验。

**验收**：真实 Unity EditMode 全绿；预制体文件修改前后可回查；单测与文档齐全。

**边界**：不支持预制体覆写（override）合并、预制体阶段 UI、数组/嵌套 struct 字段、脚本组件内部逻辑执行；不替代通用 Editor 脚本。

**完成结果（2026-12-23）**：
- 新增 `get_prefab` / `edit_prefab`（动作数 31，桥 `0.7.20`）；`edit_prefab` 支持 9 种 `op`（add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material），最多 100 步，整批失败不落盘、全部成功只保存一次。
- 自建探针 `examples/probes/prefab-edit`：`Gate.prefab` 初始 3 对象 → 13 步批处理编辑为 5 对象/3 材质槽对象；失败批处理与删根均 `exit=1` 且 `Gate.prefab` SHA256 前后一致；EditMode **9/9 通过**（`job-my05nvz2-c127`），T1 done / G0 passed。
- 外部 RedRunner 验证副本更新 0.7.20，复验 `V0720Gate.prefab` 读取（`job-my05ptly-3316`）、13 步编辑（`job-my05qdl7-1342`）、失败不落盘复查（`job-my05r9tv-4530`）与透明预览 `docs/validation/v0720-prefab.png`（`job-my05s9ir-6bbe`）均 exit=0，T10 done。
- 单元测试全部通过（以实际 `npm test` 输出为准）、`npm run check` 通过；12 份仓库内桥与 `package.json` 同步 `0.7.20`；文档同步；未打 release 包。
- 取舍：`create_prefab_variant` 是路线图可选项，本版不硬凑，留到确有需求时再评估；预制体 override 合并、预制体阶段 UI、数组/嵌套 struct 与 UI 画布仍不在本版能力内。

## V0.7.21 动画片段与预览采样（已完成）

**目标**：让 AI 能创建/读取简单动画片段，并在静态预览里查看指定时间点的姿态。

**范围**
- `get_animation_clip`：读取 `.anim` 的曲线路径、属性类型、关键帧时间/值/切线/插值、循环与采样率。
- `set_animation_clip`（或 `create_animation_clip`）：写入 `localPosition / localRotation / localScale` 曲线与关键帧，限制曲线数量/关键帧数量，整批校验后一次保存。
- `capture_preview` 扩展可选 `animation_clip_path` / `animation_object_path` / `animation_time`：渲染前在临时对象上采样动画片段，渲染后恢复原姿态，不保存场景。
- 探针：新增动画探针验证曲线读写、关键帧断言、两个时间点预览像素/姿态差异；外部副本复验。

**验收**：真实 Unity EditMode 全绿；动画采样不污染场景；单测覆盖曲线格式、范围与负向输入。

**边界**：不编辑 Animator Controller 状态机、不处理人形骨骼/BlendShape/事件轨道/时间轴，不支持序列帧或视频；复杂状态机仍需脚本或后续版本。

**完成结果（2026-12-23）**：
- 新增 `get_animation_clip` / `set_animation_clip`（动作数 33，桥 `0.7.21`），`capture_preview` 扩展 `animation_clip_path / animation_object_path / animation_time` 动画采样参数。`set_animation_clip` 仅支持 Transform 的 `localPosition / localRotation / localScale` 标量曲线，限制 24 组曲线 / 每曲线 256 帧 / 总 4096 帧 / 总 64 条标量绑定，整批校验后一次保存、失败不落盘；采样结果由 `SampleTransformAnimation` 按绑定路径直接评估 Transform 曲线（不依赖 `AnimationClip.SampleAnimation` 在批次编辑态的隐式行为），场景对象采样后恢复全部后代 Transform 姿态与 activeSelf，资产预览仅允许 prefab/model、渲染后销毁临时对象，均不保存场景/资产。
- 自建探针 `examples/probes/animation-clip`：真实动作创建 `Lift.anim`（SHA256 `8D5F1D0D…`，10 条标量曲线 / 6 关键帧 / 1 秒 / 30fps / Loop）与 `Actor.prefab`；场景 t=0/1 预览 `Previews/scene-t0.png` 5084 字节、`scene-t1.png` 6201 字节，两图内容不同且 t0 仍为恢复后的静止姿态；透明资产预览 `actor-t0.png` 5410 字节、`actor-t1.png` 8095 字节（RGBA）内容不同；负向时间越界、缺失目标、非法曲线均被拒且不落盘。EditMode `job-my06ufv5-3666` **9/9 通过**（RollBall 7 + `AnimationClipTests` 2），T1 done / G0 passed。
- 外部 RedRunner 验证副本更新 0.7.21，复验 `V0721Lift.anim` 读取（`job-my06t9ts-7e02`）、场景动画采样（`job-my06tirq-1bf1`）与透明资产动画预览（`job-my06tsd7-411b`）均 exit=0，预览在 `docs/validation/v0721-scene-t0.png`、`v0721-scene-t1.png`、`v0721-actor.png`；T11 done。
- 单元测试全部通过（以实际 `npm test` 输出为准）、`npm run check` 通过；13 份仓库内桥（2 模板 + 11 探针）与 `package.json` 同步 `0.7.21`；文档同步；未打 release 包。
- 边界与取舍：只处理 Transform 标量曲线，不评估 Animator Controller 状态/脚本属性绑定、骨骼/BlendShape/事件轨道；`smooth`（ClampedAuto）在真实 Unity 中两关键帧切线读回为 0，采样按曲线求值（中点平滑过渡），不承诺复杂曲线的自动切线重建；未做 Animator 集成。

## V0.7.22 Play Mode 运行态验证（已完成）

**目标**：把预览从“编辑态静态截图”扩展到“进入 Play Mode 运行若干帧后的运行态截图与状态快照”。

**范围**
- 新增 `capture_runtime_preview`：以带图形模式启动 Unity，打开场景并进入 Play Mode，等待指定帧数，可选相机路径，输出 PNG；同时返回场景路径、运行帧数、采样到的对象数量/时间、Console 错误摘要；退出 Play Mode 并清理，不保存场景。
- 边界：批处理模式下不模拟键盘/鼠标输入，不覆盖 UI 点击、联网、音频输出；先做技术验证，若 batchmode Play Mode 截图不稳定则以 PlayMode 测试夹具内的 `ScreenCapture` 作为降级路径并如实写明。
- 探针：用球体/移动方块探针验证不同等待帧截图存在可见差异，运行后场景文件不变；RedRunner 验证副本复验可运行场景截图。

**验收**：真实 Unity 运行态 job `exit=0` 且 PNG 可读；退出后无残留 Play Mode 状态；证据回填账本。

**边界**：不是交互式试玩机器人，不替代真人试玩记录；Play Mode 退出时日志噪声需区分；不支持视频录制。

**完成结果（2026-12-23）**：
- 新增 `capture_runtime_preview`（动作数 34，桥 `0.7.22`）：`scene_path` 必传，`wait_frames` 0–600 默认 30，`width`/`height` 64–2048 默认 960×540，`output_path` 默认 `.game-harness/previews/runtime-*.png`，可选 `camera_path` 与 `background_color`（仅无相机临时相机）；返回 `runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created`。桥通过 `GAME_HARNESS_BRIDGE_KEEP_ALIVE=1` 与状态文件跨域重载恢复，省略 `-quit`、保留图形设备进入真实 Play Mode，截图与采样后写响应并 `EditorApplication.Exit(0)` 结束进程，不保存场景；失败 `ok=false` + exit=1，90 秒看门狗，Console 错误摘要最多 20 条并过滤 Unity 内部 Search 初始化噪声。
- 自建探针 `examples/probes/runtime-preview`：`RuntimeLab.unity` 第 3 帧 `Previews/runtime-f3.png`（480×270、57822 字节、18 对象、Console 0）与第 35 帧 `runtime-f35.png`（56355 字节、18 对象）画面内容不同；`ErrorLab.unity` 第 4 帧 `error-runtime.png`（320×180、26670 字节、16 对象、Console 错误 1 条 `RuntimeErrorProbe expected error`）；缺失 `camera_path` 被拒 exit=1 且不生成 PNG；`RuntimeLab.unity` 运行前后哈希一致。EditMode `job-my07zl8w-66a9` **9/9 通过**（RollBall 7 + `RuntimePreviewTests` 2），T1 done / G0 passed。
- 外部 RedRunner 验证副本更新 0.7.22，对真实 `Assets/Scenes/Play.unity` 复验：`job-my0813z4-1e6e` 等待 5 帧（480×270、9877 字节、388 对象、Console 0）、`job-my081h1h-6a22` 等待 60 帧并显式 `Main Camera`（480×270、9829 字节、284 对象、Console 0）均 exit=0，`docs/validation/v0722-play-f5.png` 与 `v0722-play-f60.png` 画面不同，`Play.unity` 哈希不变，T12 done。
- 单元测试全部通过（以实际 `npm test` 输出为准）、`npm run check` 通过；14 份仓库内桥（2 模板 + 12 探针）与 `package.json` 同步 `0.7.22`；文档同步；未打 release 包。
- 边界与取舍：批处理模式不模拟键鼠/UI 点击、联网或音频输出，不录制视频，不替代真人试玩；Play Mode 退出日志仍含 Unity 自身内存/UDS 噪声，工具只用 Job 状态、exit code、响应与场景快照判断；无相机临时自动相机、`background_color` 与 `wait_frames=0` 分支仅由 Node 单测覆盖，未单独做真实 Unity 截图验证（探针与 RedRunner 场景均有 Main Camera）；RedRunner 的 `Time.time` 为 0 属其自身时间设置，`runtime_time_seconds` 按差值采样。

## V0.7.23 UI 画布与布局构建（已完成）

**目标**：为常见游戏 HUD/菜单提供受控的 UI 搭建与布局检查，不要求 AI 手写 UGUI 层级细节。

**范围**
- `create_ui_canvas`：创建 Canvas（Screen Space Overlay）+ CanvasScaler + GraphicRaycaster，并按需创建 EventSystem。
- `add_ui_element`：添加 Panel/Image/Text/Button 等基础元素，支持锚点预设、pivot、anchoredPosition、sizeDelta、颜色、文本、字号、父子层级与简单布局组；整批校验失败不保存。
- `get_ui_layout`：只读返回 Canvas 与元素层级、RectTransform 锚点/偏移、计算后的世界/屏幕矩形、组件摘要，用于核对布局。
- 探针：使用 `com.unity.ugui` 的自建 UI 场景验证创建、层级、布局数值与持久化；外部副本复验（若 RedRunner 的 UGUI 包版本可用）。

**验收**：真实 Unity EditMode 全绿；布局数值与预期一致；单测覆盖 UI 参数与负向输入。

**边界**：只支持 UGUI 基础元素，不生成美术贴图/字体资产、不处理 TextMeshPro 高级排版、不做运行时交互点击测试；依赖工程已安装 `com.unity.ugui`。

**完成结果（2026-12-23）**：
- 新增 `create_ui_canvas` / `add_ui_element` / `get_ui_layout`（动作数 37，桥 `0.7.23`）：`create_ui_canvas` 创建 Screen Space Overlay Canvas + CanvasScaler + GraphicRaycaster 并按需创建唯一 EventSystem，支持 `constant_pixel_size`（`ui_scale_factor` 0.01–100）与 `scale_with_screen_size`（`ui_reference_resolution` + `ui_match_width_or_height`）两种缩放模式并拒绝跨模式字段；`add_ui_element` 批量添加 empty/panel/image/text/button（1–100 项，整批校验失败不保存，父级须为画布或已有/本批靠前元素），支持锚点预设/显式锚点、stretch、pivot/anchored_position/size_delta、颜色、文本/字号/对齐、按钮 `interactable` 与 horizontal/vertical/grid 布局组；`get_ui_layout` 只读重建布局并返回 Canvas 配置、元素 RectTransform 数值、`world_corners`、世界/屏幕矩形，拒绝 `save`。
- 新探针 `examples/probes/ui-canvas`：自建 `UiLab.unity`（2 Canvas、10 个 UI 元素、唯一 EventSystem）与 `UiCanvasTests` 2 项（重开场景层级/组件持久化、布局矩形与网格单元格位置），真实 EditMode `job-my097es9-4caa` **9/9 通过**（RollBall 7 + `UiCanvasTests` 2），`get_ui_layout` `job-my09768i-c816` 实测 640×480 屏幕下主 Canvas、TitleBar、SettingsButton、ListPanel/RowA/RowB、ScaleCanvas/GridPanel/CellA/CellB 位置；整批重复路径、批内前置引用、缺失 Canvas、重复 Canvas 与非法参数均被拒且场景哈希不变；T1 done / G0 passed。
- 外部 RedRunner 验证副本更新 `0.7.23` 并复验 `Assets/Validation/V0723UiScene.unity`：1 Canvas / 8 RectTransform / 唯一 EventSystem，布局 `job-my09b0n6-ab72` 实测 TopBar/ScoreText/PauseButton/ItemList/Slot1/Slot2 位置与 4 单位间距，EditMode 2/2 `job-my09ba19-9036`，T13 done；`Play.unity` 与 `Creation.unity` 哈希未变。
- 单测全量 **68/68 通过**、`npm run check` 通过；模板与探针共 15 份 `HarnessBridge.cs` + asmdef 同步 `0.7.23` 与 `GAME_HARNESS_UGUI` 条件编译（统一 SHA256 `048006824CC04EA89EC9791D225500A85C69EEE1682DBC2A57EE2E9B7CEBFDB0`），脚手架自动写 `com.unity.ugui: 2.7.0`；文档同步；未打 release 包。
- 边界与取舍：只覆盖 UGUI 基础元素与布局组，不生成美术贴图/字体资产，不做 TextMeshPro 高级排版、动画/交互事件绑定或运行时点击测试；依赖工程已安装 `com.unity.ugui`，旧桥缺包时以 `GAME_HARNESS_UGUI` 降级并报错；缩放模式相关字段由 Node 与桥双侧校验，GridPanel 锚点与 anchored_position 仍需按画布尺寸设置（否则可能落在画布外）。

## 依赖与推进顺序

1. V0.7.19 → V0.7.20：都围绕资产层，先补网格闭环，再补预制体资产编辑，避免预制体编辑遇到不可读网格/引用刷新问题。
2. V0.7.21 依赖 V0.7.18 预览管线与 V0.7.20 的预制体读取思路，但可独立用场景对象验证。
3. V0.7.22 依赖 V0.7.18–V0.7.21 的预览/动画能力；若 batchmode 运行态截图受 Unity 限制，按降级路径收口。
4. V0.7.23 最后做，依赖组件读写与场景保存能力，用来补齐常见游戏 UI 搭建。

> 路线图是滚动计划：每版完成后在 `docs/PLAN.md` 记录实际验证结果与偏差；若某版在真实 Unity 中暴露不可接受的限制，优先缩小范围并如实写边界，不把未验证能力写进已完成。