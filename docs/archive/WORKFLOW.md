# AI 开发工作流（V0.7.23）

## 先看项目模式

`game_project_get` 会显示 `guided` 或 `free`：

- **guided（默认）**：按阶段门推进，一次只做一个 P0，没有可回查的 job 证据不标 done。
- **free（强代理 / 想自由发挥）**：阶段门、范围卡、P0 上限只是可选账本，可并行任务、自由扩展、跳过流程；但任务标 `done` 仍必须引用真实通过、可由工具回查的 job 证据。
- **模式切换由用户执行 CLI**：初始化时由用户选择，之后由用户运行 `game-harness mode guided|free --workspace <dir>`。工具不提供代理改模式的入口：`game_project_update` 不含 `mode`，`game_project_init` 对非用户传 `free` 会报 `MODE_USER_ONLY`，错误文案不会教代理切 `free`。`project.json` 位于工作区，`mode_policy: "user_only"` 是流程约束和工具侧校验，不是操作系统权限隔离。

## 证据与后台任务纪律（V0.7.12）

- `evidence` 必须包含真实 `job_id`（如 `job-mxxxx-1a2b`）。job 记录由独立监管进程写入并带 HMAC-SHA256 签名（密钥默认 `~/.game-harness/ledger.key`，可用 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖），同时记录日志与测试 XML 的 SHA256。工具回查签名、`status/exit_code`、日志非空、摘要一致性、本任务测试 XML 与测试数，并核对 evidence 里的 `7/7 通过`、`passed=7`、`failed=1` 等数字，对不上就拒绝。这是防误改/防直接手写 job 的证据校验（tamper-evident），不是 OS 权限隔离；有本机文件权限且能读取密钥的人仍可重签。
- 时效与归属：job 必须晚于任务的工作基线（创建、标 `doing`、修改标题/验收/领域/优先级时刷新）或阶段门上次更新时间；一个 job 不能同时给多个任务当完成证据；任务标 `done` 时会重验全部已存证据。验收文本提到“测试 / 用例 / test”等时，标 `done` 必须包含测试 job 且本任务 XML 全部通过，不能用编译 job 顶替；若验收点名 `EditMode` 则必须有 `unity_editmode_tests`，点名 `PlayMode` 则必须有 `unity_playmode_tests`，两个平台都点名则两项都要有，只写“测试”时任一平台通过即可。
- 测试结果按 job 隔离为 `.game-harness/test-results/editmode-<jobId>.xml` 或 `playmode-<jobId>.xml`；缺本任务 XML、XML 无效、`platform` 与预设不符、`tests === null`、有失败或跳过都判“未验证/失败”，不再读共享 `editmode.xml`。旧版 XML 若不含 `platform` 属性则跳过平台一致性比对（兼容）。
- 每个 job 由独立监管进程管理，记录 `pid`、`timeout_ms` 与测试快照；`game_job_cancel` / `game-harness cancel <jobId>` 会终止进程树并释放锁；超时任务标 `timed_out`，取消任务标 `cancelled`。
- 启动锁只覆盖 harness 自己发起的引擎任务：`unity_compile / unity_editmode_tests / unity_playmode_tests / unity_build_windows / unity_open` 与编辑器桥使用同一把 `unity:<工程路径>` 锁，冲突时返回 `JOB_LOCKED` 并提示正在运行的 job/pid；`game_custom_run` 直接调用 Unity 不经过该锁。先等待或取消，再启动。
- 默认超时：`game_preset_run` 批任务与 `game_custom_run` 为 30 分钟，可用 `timeout_ms` 覆盖；`unity_open` 默认不超时。CLI 启动任务后立即返回，后台继续执行。
- 当前仅支持 Unity；Unreal 探测与预设已移除。

## Unity 工具层（先看工程，再操作，再看结构化诊断）

```text
game_unity_inspect                         ← 看版本/包/场景/预制体/材质/asmdef/构建场景 + 静态诊断（缺失脚本/未解析 GUID/结构/构建配置）
game_unity_editor(action=...)              ← 列资源、读层级、建场景/对象/材质/预制体、赋材质、读写材质/组件/网格属性、网格拓扑编辑、预制体资产读取与批处理编辑、动画片段读写与预览采样、场景/资产预览截图、Play Mode 运行态预览、UI 画布与布局构建、设构建场景
game_preset_run(unity_compile|unity_editmode_tests|unity_playmode_tests|unity_build_windows)
→ game_unity_diagnose(job_id)              ← 文件/行号/错误码、失败测试、统计与测试平台
```

批处理每次启动新 Unity 进程：`add_object` / `add_objects` / `set_object` / `delete_object` / `instantiate_prefab` / `get_component` / `add_component` / `set_component` / `remove_component` / `get_renderer_materials` / `assign_material` / `create_prefab` / `get_hierarchy` 等请显式传 `scene_path`。一次布置多件道具/关卡模块用 `add_objects`（1–200 项，父对象放在数组靠前，整批预校验、失败不保存、成功只保存一次；每项可用 `primitive` / `mesh_path` / `prefab_path` 之一，`prefab_path` 批量实例化已有 `.prefab` 并保留链接），别为每个对象各启动一次 Unity；调整已有对象用 `set_object`（只改传入的 `new_name`/`parent`/`position`/`rotation`/`scale`/`active`，空 `parent` 移到场景根），删除用 `delete_object`，复制已有预制体用 `instantiate_prefab`（保留预制体链接，缺失预制体或重复路径会拒绝）。配置组件时先用 `get_component` 按 `object_path` + `component_type`（重名组件加 `component_index`）查看准确字段名/类型/是否可编辑，再用 `add_component` / `set_component` 的 `properties` 写入（支持 float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object；object 支持场景对象路径与 `Assets/` 资产路径；任一字段失败整批不保存），用 `remove_component` 移除组件，禁止增删 `Transform`/`RectTransform`。材质先用 `get_material` 按 `material_path` 读取 shader、keywords 与属性（type 为 float / range / int / color / vector / texture，texture 的 value 为贴图 `Assets/` 路径并带 scale/offset），再用 `set_material` 按同形状 `properties` 写入（float 与 range 互通；color 接受 3 或 4 个 0–1 数字；vector 为 4 个数字；texture 的 value 为 `Assets/` 贴图路径、空串或 null 清除，可附 2 数字的 scale/offset），也可传 `keywords` 替换关键字（`[]` 清空，省略不改）；整批先校验后保存一次，失败不落盘。注意 ShaderLab 旧式 `Int` 属性实际按 float 存储，读取会返回 `float`，须按 `float` 编辑；真正整数须在 shader 中声明 `Integer`，读取返回 `int` 并由桥用 `GetInteger/SetInteger` 读写。网格先用 `get_mesh` 按 `mesh_path`（`Assets/` 下 `.asset`）读取顶点/三角形/子网格/包围盒/属性摘要，`include_geometry: true` 返回前 128 个顶点与前 128 个三角形索引并标截断；再用 `set_mesh` 做整体几何编辑：`translate`（3 数字）、`scale`（3 个正数，先缩放后平移）、`flip_winding`（仅 triangles 且 baseVertex=0，已有法线/切线同步翻转）、`recalculate_normals`、`recalculate_tangents`（需 UV0 与法线或同时重算法线；非均匀缩放且已有切线时必须同时传 `recalculate_tangents: true`）；整批预校验后一次保存，失败不落盘，不改拓扑/UV/顶点色。改顶点属性用 `set_mesh_attributes`：`normals`（平铺 xyz，单位向量）、`tangents`（平铺 xyzw，xyz 单位向量且 w=±1）、`uvs`（平铺 uv）、`colors`（平铺 RGB 或 RGBA，0–1）整组写入，数组长度必须匹配顶点数；`clear_attributes` 传 `normal / tangent / uv0 / color` 清除对应通道，且不能与同属性写入同用；至少给一项，整批校验后一次保存，失败不落盘。逐顶点增删/移动/索引重排用 `set_mesh_vertices`：`vertices` 为平铺 xyz 数组（1–65536 顶点，最多 196608 个数字）替换全部顶点；可选 `submeshes` 按新顶点数重建子网格与索引（最多 16 项，索引越界 Node 侧直接拒绝）；顶点数量变化时必须同时传 `submeshes`，桥用 `mesh.Clear(false)` 丢弃旧顶点布局并在 `dropped_attributes` 返回被清空的属性名；顶点数不变且省略 `submeshes` 时只替换位置并保留原有子网格与属性；顶点数不变时传 `submeshes` 可重排/增删三角形索引。`get_mesh include_geometry: true` 同时返回前 128 个顶点的法线/切线/UV/顶点色平铺采样。需要重建子网格/拓扑时用 `set_mesh_topology`（`mesh_path` 指向可读 `.asset`，`submeshes` 非空最多 16 项、索引合计最多 131072，每项 `{ topology, indices }`，topology 为 triangles / quads / lines / line_strip / points，索引必须是非负整数且满足长度/取模规则；不增删顶点；可选 `recalculate_normals` / `recalculate_tangents`，重算切线要求全部子网格为 triangles 且有 UV0 与法线或同时重算法线；不接受 translate/scale/flip_winding/include_geometry；整批校验失败不落盘）。模型导入的网格默认不可读：`get_mesh` 摘要可读但 `include_geometry: true` 或任何 `set_mesh*` 会报 `MESH_NOT_READABLE`；先用 `copy_mesh_to_asset` 把源模型或 `.asset` 的单个网格复制为可读 `.asset`（`source_path` → `asset_path`，可选 `mesh_name` / `mesh_index` / `overwrite` 默认拒绝覆盖；源模型不可读时临时开启 `ModelImporter.isReadable` 重导入并在复制后恢复，不修改源模型内容），编辑后用 `sync_mesh_references`（`scene_path`，可选 `object_path` / `mesh_path` / `save` 默认 true）刷新场景内 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用并返回 `refreshed_paths` 与计数。需要直观检查场景或资产时用 `capture_preview`：`scene_path`（可配 `object_path` 指定相机对象；无相机时临时创建相机与方向光，不保存场景）与 `asset_path`（支持 prefab/model、Mesh、Material 球体、Texture2D Quad；在当前活动场景创建临时对象，用后销毁、不保存场景）二选一；`output_path` 必须在 workspace 内并以 `.png` 结尾（默认 `.game-harness/previews/preview-*.png`），`width`/`height` 64–2048（场景默认 960×540、资产默认 512×512），`background_color` 3 或 4 个 0–1 数字；可选参数化取景与光照：`camera_position` + `camera_target`（成对且不能相同）配合 `camera_fov`（1–179，仅透视，不能与正交同用）、`camera_up`（非零且不平行视线）、`camera_orthographic: true` + 可选 `camera_orthographic_size`（0.01–10000，省略按包围盒自动适配），`light_direction`（非零三元）、`light_color` / `ambient_color`（3/4 个 0–1 数字）、`light_intensity`（0.01–8）、`transparent_background`（布尔，输出 RGBA PNG）；场景已有相机被覆盖后渲染完会恢复，场景已有启用灯光时传任一 `light_*` 会临时禁用原灯并添加预览主光、渲染后恢复；该动作以带图形模式启动 Unity（省略 `-nographics`），返回 `preview_path / preview_width / preview_height / preview_bytes / preview_kind / preview_asset_type / preview_transparent`（传动画采样参数时另返回 `preview_animation_applied / preview_animation_clip_path / preview_animation_object_path / preview_animation_time / preview_animation_length`）。动画片段先用 `get_animation_clip` 按 `animation_clip_path`（`Assets/` 下 `.anim`）只读读取 `animation_length / animation_frame_rate / animation_wrap_mode / animation_loop / animation_curve_count` 与 `animation_curves`（每项含 `path / property / unity_property / property_type / type / key_count / keys`，Transform 绑定为 `localPosition / localRotation / localScale`，按 path + 属性排序）；再用 `set_animation_clip` 传 `animation_clip_path` 与 `curves`（1–24 组）整体创建或替换：每组 `path` 相对采样根对象（空串或省略表示根对象，不能含 `..`、首尾斜杠或 `//`）、`property` 为 `localPosition / localRotation / localScale`，`keys` 非空且 `time` 0–3600 严格递增、`interpolation` 默认 `linear`（`constant / linear / smooth`），`localPosition` 与 `localScale` 值接受 3 数字、`localRotation` 接受 4 数字四元数 `x,y,z,w`（拒绝零向量，桥内归一化）；`loop` 默认 true（false 为 `ClampForever`），`frame_rate` 1–240 默认 30；上限每组 256 帧、总 4096 帧、总 64 条标量绑定，整批校验后一次保存、失败不落盘。预览动画用 `capture_preview` 传 `animation_clip_path` + `animation_time`（0 到片段长度，超出报错）：场景预览必须同时传 `animation_object_path`（采样根对象，场景内完整路径），资产预览目标仅限 `prefab` 或模型（`.prefab/.fbx/.obj/.glb/.gltf/.dae/.3ds/.dxf/.blend`），`animation_object_path` 相对资源根、省略即根对象；桥按 Transform 标量曲线采样姿态后渲染并在渲染后恢复目标及后代 Transform 与激活状态（资产预览销毁临时对象），不保存场景或资产。运行态预览用 `capture_runtime_preview`：`scene_path` 必填（`Assets/` 下 `.unity`），打开场景并进入真实 Play Mode，等待 `wait_frames`（0–600 整数，默认 30）帧后以图形模式截图；可选 `camera_path`（场景内相机对象路径，省略时依次 `Camera.main`、启用的场景相机、按包围盒临时创建自动相机）、`width`/`height`（64–2048，默认 960×540）、`output_path`（workspace 内 `.png`，默认 `.game-harness/previews/runtime-*.png`）、`background_color`（仅用于无相机时临时相机）；不接受 `asset_path`、`object_path`、`camera_position`、`light_*`、`transparent_background`、`animation_*` 等静态/动画预览参数。返回 `preview_path / preview_width / preview_height / preview_bytes` 与运行态快照 `runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created`；桥以 `GAME_HARNESS_BRIDGE_KEEP_ALIVE=1` 与状态文件跨域重载恢复，省略 `-quit` 并以图形模式启动，收集 Console 错误摘要（最多 20 条，过滤 Unity 内部 Search 初始化噪声），截图后进程直接退出结束 Play Mode、不保存场景；批处理不模拟键鼠/UI 点击、不录制视频，无相机自动相机、`background_color` 与 `wait_frames=0` 仅由单测覆盖、未单独真实截图验证。UI 画布与布局先用 `create_ui_canvas`（`scene_path` 必填、`name` 默认 `Canvas`；默认 Screen Space Overlay，自动加 `CanvasScaler` 与 `GraphicRaycaster`，`ui_event_system` 默认 true 且已有 EventSystem 时复用；`ui_scale_mode` 为 `constant_pixel_size`（默认，`ui_scale_factor` 0.01–100 默认 1，固定 1920×1080 match 0.5，拒绝传 `ui_reference_resolution/ui_match_width_or_height`）或 `scale_with_screen_size`（可传 `ui_reference_resolution` 与 `ui_match_width_or_height` 0–1，拒绝传 `ui_scale_factor`）；可设 `ui_sort_order`、`ui_pixel_perfect`、`save`；重复画布名会被拒绝），再用 `add_ui_element` 按 `canvas_path` 批量添加 `empty / panel / image / text / button`（1–100 项，`parent` 省略挂画布根，须为画布或已有/本批靠前的 RectTransform 元素；支持 9 点锚点预设与 `stretch`、显式 `anchor_min/anchor_max`、`pivot`、`anchored_position`、`size_delta`、颜色、`text/font_size/alignment`、按钮 `interactable` 以及 horizontal/vertical/grid 布局组与 padding/spacing/cell_size/constraint/child_alignment；整批预校验、重复路径或任一失败不保存、成功保存一次），最后用 `get_ui_layout`（`scene_path` 必填、只读拒绝 `save`）核对 Canvas/CanvasScaler/GraphicRaycaster 摘要、元素层级、锚点/偏移/rect 与强制布局重建后的 `world_corners / world_rect_* / screen_rect_*`。UI 动作要求工程已安装 `com.unity.ugui`（桥用 `GAME_HARNESS_UGUI` 条件编译，缺包时降级并报错），不生成美术/字体资产、不做 TextMeshPro 高级排版、动画/交互事件绑定或运行时点击测试。对象材质槽先用 `get_renderer_materials` 按 `object_path` 读取 `material_paths`（空串为空槽）、`material_count` 与 `mesh_submesh_count`；再用 `assign_material` 赋单个 `material_path`（写入 `sharedMaterial`，多子网格对象只改首槽）或整组 `material_paths`（非空数组最多 16 项，数量必须严格等于网格子网格数，按子网格顺序写入 `sharedMaterials`），两者不能同时传；缺材质、数量不符或路径非法会拒绝且不保存场景。预制体资产先用 `get_prefab` 按 `prefab_path`（`Assets/` 下 `.prefab`）只读读取 `prefab_hierarchy`（`path/name/depth/active/components/local_position/local_euler/local_scale/prefab`）、`prefab_material_slots`、`prefab_object_count` 与 contents 空间包围盒，不保存；再用 `edit_prefab` 传 `prefab_path` 与非空 `steps`（1–100 步，`op` 为 `add_object` / `delete_object` / `rename_object` / `set_transform` / `set_parent` / `add_component` / `set_component` / `remove_component` / `assign_material`）在同一个临时 Prefab Contents 上按顺序执行：`object_path` 须用含根对象名的完整路径（与 `get_prefab` 返回一致），不能删除根对象或把对象挂到自身/后代；`add_object` 只支持 empty/cube/sphere/capsule/cylinder/plane/quad，可带父级/局部变换/材质/碰撞体；`add_component` / `set_component` 的 `properties` 与顶层组件字段同形，`object` 引用支持 `Assets/` 资产或预制体内对象完整路径 + `component_type`，禁止增删 `Transform`/`RectTransform`；`assign_material` 单槽 `material_path` 或整组 `material_paths` 二选一；任一步失败整批不保存并卸载，全部成功后只调用一次保存并返回 `applied_count` / `modified_paths` / `saved: true` 与修改后摘要。固定动作覆盖不了的操作再用 `game_custom_run` 或直接写 Editor 脚本；工具层不限制强模型。旧工作区自带旧版 `HarnessBridge.cs` 不会被自动覆盖，调用新动作会在启动 Unity 前收到 `BRIDGE_OUTDATED`，先从 `templates/rollball-3d/Assets/GameHarness/Editor/HarnessBridge.cs` 更新（模板与探针桥哈希一致）。

`game_unity_inspect` 对 Unity 二进制序列化资源（非 `%YAML`，如 RedRunner 的场景/预制体/Build Settings）只做字节级识别并显式标记 `binary_serialized`/未解析，不会把它们当空 YAML 报“0 对象/0 场景”；需要场景层级时调用 `game_unity_editor get_hierarchy`，需要构建场景时调用 `project_info`。

## 数据内容与可选上下文（V0.7.4）

- 网格肉鸽模板的内容在 `UnityProject/Assets/Game/Resources/grid-content.json`（同目录 schema）：棋盘、规则数值、敌人缩放、楼层生成表与升级池。扩展这些内容优先改 JSON，再运行 `game_content_validate` 或 `game-harness content-validate --workspace <dir>`；校验失败 CLI 退出 1。新规则机制仍写 C# 并用 EditMode 测试。
- 需要快速了解工程现状时，可调用 `game_context_export`（或 `game-harness context-export --workspace <dir> [--stdout]`）生成 `.game-harness/context/project-context.json/.md` 紧凑快照；它只是可选只读辅助，强 AI 可直接读工程、跑命令，不受快照限制。

## guided 模式下的一次闭环

```text
game_project_get
→（新项目）game_project_init → game_unity_scaffold
→ game_engine_status（G0）
→ 可选：game_reference_study（有权分析的参考对象）→ 写自己的 BEHAVIOR_SPEC / ACCEPTANCE_CASES
→ game_unity_inspect（修改前先看工程）
→ game_art_inspect（看已有美术/导入队列/路线建议）
→ game_task_create（写清 acceptance）
→ game_task_update(status=doing)
→ 实现代码（能用 game_unity_editor 的动作优先用）
→ game_preset_run(unity_compile / unity_editmode_tests / unity_playmode_tests / unity_build_windows) 或 game_custom_run
→ game_job_status / game_job_wait / game_job_log / game_unity_diagnose
→ 需要中止：game_job_cancel(job_id)（终止进程树并释放启动锁）
→ 成功：game_task_update(evidence="job-xxxx-xxxx passed，EditMode 7/7 通过" 或 "…PlayMode 2/2 通过", status=done)  ← 工具回查 job、平台与数字
→ 失败：按结构化错误继续修；修不了：status=blocked + note 写清需要人类做什么
```

guided 规则：

- 没有真实 job id、或 job 未通过/缺本任务 XML/平台不符/数字对不上/签名或时效不符，任务不能标 `done`；验收提到测试时必须提供对应平台（EditMode/PlayMode，未点名则任一平台）的通过测试证据；
- 同时最多一个 `doing` 的 P0 任务；
- 当前 P0 没通过编译/测试前不新增机制；
- 机制上限 3 个；G3 前默认只使用占位美术。

## free 模式（强代理）

- 直接编辑文件、跑自己的 shell、调用 `game_custom_run` 都允许；`game_custom_run` 没有命令白名单，command + args 直接启动，需要 shell 时用 `cmd /c` 或 `powershell`。
- `game_preset_run` 仍然可用：`unity_compile`、`unity_editmode_tests`、`unity_playmode_tests`、`unity_build_windows`、`unity_open`；PlayMode 用 `-batchmode -nographics` 跑运行时测试，不验证渲染画面/输入；需要更自由的操作直接写代码/Editor 脚本或 `game_custom_run`。
- `game_unity_inspect` / `game_unity_editor` / `game_unity_diagnose` 也完全可用，属于可选的效率工具而非强制流程。
- 阶段门和任务板可按节奏使用；`free` 不放宽任务 `done` 的真实性要求——仍必须提供可回查的通过 job 证据。
- 模式切换由用户执行 CLI（`game-harness mode free|guided`）；工具不提供代理改模式的入口。
- 不会限制功能数量、架构选择、引擎扩展（当前实际支持的引擎为 Unity）或并行任务。

## 阶段门（guided 参考）

| 门 | 名称 | 通过条件示例 |
| --- | --- | --- |
| G0 | 环境就绪 | Unity 已找到且许可可用；guided 下 `passed` 需引用一个真实通过 job（例如用 `game_custom_run` 跑的探测命令），或由用户切到 free 后无证据通过 |
| G1 | 垂直切片定义 | GDD 写完：1 个核心循环、≤3 个机制、胜负条件；guided 下仍需引用可回查 job 证据 |
| G2 | 核心循环可玩 | 编译 + EditMode 或 PlayMode 测试 job 通过（运行时机制用 PlayMode 更有意义） |
| G3 | 10 分钟切片 | 10–15 分钟可玩；`game_playtest_add` ≥ 5 次 |
| G4 | 内容管线 | 数据驱动扩展后自动测试仍通过 |
| G5 | 发布候选 | `unity_build_windows` 构建成功、存档/设置检查、素材许可记录完成 |

> 注意：`game_gate_set` 在 guided 模式下对所有阶段门（含 G0/G1 这类非执行门）都要求已验证 job 证据，且 job 必须晚于阶段门上次更新时间；如果只是记录人工确认，可由用户切到 `free` 或先跑一个真实检查/测试 job 再引用。

## 美术与内容（V0.7 扩展）

- 默认占位优先：Cube / Sphere / 纯色 / 程序化纹理 / UI 卡片；3D 低模优先用 `game_unity_editor(action=create_procedural_mesh)` 直接生成 `ramp / stairs / arch / column / disc / rock`；
- 外部素材：先放 `ArtIncoming/` → `game_art_inspect` 检查 → 移入 `Assets/Art/...` → 记录 `docs/assets/ASSETS.md`（来源、作者、许可、状态）；
- 免费 CC0 素材（Kenney / Quaternius / Poly Haven / ambientCG）、Blender 脚本路线见 `docs/ART_PIPELINE.md`；Blender 需用户先安装；
- 硬表面低模可选 Sculta（外部 GPL-3.0-or-later 工具，不随 Game Harness 分发）：先 `game_sculta_status` 检查；原生二进制必须通过 `--version` 确认版本为适配器支持的 0.4.7（PATH 中不兼容时回退 npx；显式 `sculta_bin` 不兼容直接报错）；优先用 `game_sculta_generate(recipe=...)` 的 8 个内置模板（`crate/barrel/platform/door/barrier/wall_module/pipe/gear`，也可 `sculta recipes` 查看），或传 `script`/`script_path`（必须在 workspace 内且为 `.sculta` 后缀）自定义脚本生成 OBJ/PNG/源脚本并复制到 `Assets/Art/Sculta/`；同名目标默认拒绝覆盖，需显式 `overwrite: true`（先备份为 `.bak-<时间戳>`）；脚本用 `align(z, min, 0)` 贴地，Unity `add_object` 用 `rotation: [-90, 0, 0]`（批量布置用 `add_objects` 并在 items 里逐项写同一旋转）；OBJ 无 UV/法线，只适合纯色低模原型；先 `game_art_inspect` 确认再入场景；
- 不复制任何参考游戏的代码、素材、内部命名或界面。

## REA 参考拆解的位置（V0.7）

当你想参考某个你**有权分析**的游戏时：

```text
game_reference_study(reference, authorized=true, output_dir?)
→ 读 REFERENCE_STUDY.md 的 9 条“怎么做成一款游戏”拆解清单
→ 写自己的 BEHAVIOR_SPEC.md（观察/假设分开）与 ACCEPTANCE_CASES.md
→ 用 game_unity_scaffold / 编辑器桥 / 测试实现自己的版本
```

- 支持 Unity 源码工程、Unity Mono 构建（REA `rea-dotnet-static` 读取托管 DLL 元数据/IL 锚点/调用边）、JS 应用；
- IL2CPP 只清点、不脱壳；不提供破解、去 DRM、绕过付费/广告/授权或加密资源包解包；
- 不把参考的源码、反编译结果或素材直接放进项目；静态观察不能替代运行验证。

## 人工检查点

- 需要安装软件、登录账号、下载大文件、接受许可时，AI 必须停下来说明；
- 阶段门通过前（尤其 G3 好玩与否）由你确认。