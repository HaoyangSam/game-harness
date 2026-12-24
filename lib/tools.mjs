/**
 * Canonical Game Harness tool catalog.
 * Adapters: DSH plugin (index.mjs), MCP stdio server (lib/mcp.mjs), CLI (bin/game-harness.mjs).
 * Handlers throw GameHarnessError; adapters turn errors into readable text / MCP isError.
 */
import fs from 'node:fs'
import {
  GATES,
  TASK_STATUSES,
  TASK_AREAS,
  PRIORITIES,
  GATE_STATUSES,
  PROJECT_MODES,
  GameHarnessError,
  resolveWorkspace,
  initProject,
  readProject,
  updateProject,
  setGate,
  createTask,
  updateTask,
  listTasks,
  addPlaytest,
  summarizeProject,
} from './harness.mjs'
import { PRESETS, detectEngines, formatEngineStatus, buildPresetCommand, unityProjectPath } from './engines.mjs'
import { startJob, cancelJob, readJob, readJobLog, formatJob, waitForJob, listJobs } from './jobs.mjs'
import { scaffoldUnityProject, SCAFFOLD_TEMPLATES } from './scaffold.mjs'
import { analyzeJsReference } from './rea.mjs'
import { studyReference } from './reference.mjs'
import { inspectArtAssets, formatArtInspection } from './assets.mjs'
import { getScultaStatus, formatScultaStatus, generateWithSculta, formatScultaResult, listScultaRecipes } from './sculta.mjs'

function scultaRecipeHint() {
  try {
    return listScultaRecipes().map(recipe => `${recipe.name}（${recipe.label || recipe.name}）`).join('、')
  } catch { /* tool schema should stay importable even if templates are damaged */ }
  return 'crate、barrel、platform、door、barrier、wall_module、pipe、gear'
}
import { EDITOR_ACTIONS, PROCEDURAL_MESH_SHAPES, MESH_TOPOLOGIES, MESH_ATTRIBUTE_NAMES, PREFAB_STEP_OPS, ANIMATION_PROPERTY_TYPES, ANIMATION_INTERPOLATIONS, UI_ELEMENT_TYPES, UI_ANCHOR_PRESETS, UI_ALIGNMENTS, UI_LAYOUT_TYPES, UI_LAYOUT_CONSTRAINTS, UI_SCALE_MODES, inspectUnityProject, formatInspection, runUnityEditorAction, formatEditorResult, ensureUnityBuildScript } from './unity.mjs'
import { diagnoseUnityJob, formatDiagnosis } from './unity-diagnostics.mjs'
import { resolveContentPath, resolveContentSchemaPath, validateGridContentFile, formatContentValidation } from './content.mjs'
import { exportProjectContext, formatContextExport } from './context.mjs'
import { createSnapshot, listSnapshots, restoreSnapshot, autoSnapshot, formatSnapshotList, formatSnapshotRecord } from './snapshots.mjs'
import { recordPlaytest, addVersion, listVersions, diffVersions, formatVersion } from './playtests.mjs'
import { resolveSurvivorContentPath, resolveSurvivorContentSchemaPath, validateSurvivorContentFile, formatSurvivorContentValidation, formatSurvivorKnobs } from './survivor-content.mjs'
import { resolveTowerContentPath, resolveTowerContentSchemaPath, validateTowerContentFile, formatTowerContentValidation } from './tower-content.mjs'
import { INTENT_VERBS, TOWER_INTENT_VERBS, runIntent } from './intents.mjs'
import { runSimulation } from './sim.mjs'
import { runTowerSimulation } from './tower-sim.mjs'
import { buildRoundBrief, formatRoundBrief } from './round.mjs'
import { markInboxDone } from './inbox.mjs'

/** 只读的编辑器桥动作：不触发自动快照；其余动作执行前先自动留一份快照。 */
const READ_ONLY_EDITOR_ACTIONS = new Set([
  'project_info', 'list_assets', 'get_hierarchy', 'get_component', 'get_material', 'get_mesh',
  'get_prefab', 'get_animation_clip', 'get_renderer_materials', 'get_ui_layout',
  'capture_preview', 'capture_runtime_preview',
])

const WORKSPACE_PROP = {
  type: 'string',
  description: '项目绝对路径；省略时使用调用方的默认工作目录（DSH 会话 cwd / MCP 启动目录 / CLI 当前目录）。',
}

function workspaceOf(args, ctx) {
  return args && typeof args.workspace === 'string' && args.workspace.trim()
    ? args.workspace.trim()
    : (ctx?.defaultWorkspace || process.cwd())
}

function withWorkspace(args, ctx) {
  const raw = args && typeof args === 'object' ? args : {}
  return { ...raw, workspace: workspaceOf(raw, ctx) }
}

function formatTask(task) {
  const lines = [`${task.id} [${task.priority}/${task.status}] (${task.area}) ${task.title}`]
  if (task.description) lines.push(`  描述: ${task.description}`)
  if (task.acceptance) lines.push(`  验收: ${task.acceptance}`)
  if (task.evidence.length) {
    lines.push(`  证据: ${task.evidence.map(e => {
      const proof = e.verified?.checks?.length
        ? ` [已验证 ${e.verified.checks.map(c => `${c.job_id} ${c.status} exit=${c.exit_code}${c.tests ? ` ${c.tests.passed}/${c.tests.total} tests` : ''}`).join('; ')}]`
        : (e.verified ? '' : ' [旧证据未验证]')
      return `${e.text}${proof}`
    }).join(' | ')}`)
  }
  if (task.notes.length) lines.push(`  备注: ${task.notes.map(n => n.text).join(' | ')}`)
  return lines.join('\n')
}

export const SKILL_CONTENT = `# Game Harness：用可验证闭环开发 Unity 游戏

当用户要求开发、修改、测试或规划游戏项目时使用本技能。核心原则：**先读状态，再按项目模式决定节奏。工具是账本与执行器，不是能力上限。**

## 先看模式

调用 \`game_project_get\` 后看返回的“模式”：

- **guided（默认，适合弱/中型代理）**：按阶段门推进，一次只做一个 P0，没有已验证的 job 证据不标 done。
- **free（适合强代理）**：阶段门、范围卡、P0 上限只是可选建议；可并行任务、自由扩展架构与功能、跳过流程。工具不提供代理切换模式的入口（\`game_project_init\` 对非用户调用 free 会拒绝，\`game_project_update\` 不接受 mode）；请用户运行 \`game-harness mode guided|free\`。注意 \`project.json\` 仍在工作区，\`mode_policy: user_only\` 只是流程约束与工具侧校验，不是操作系统权限隔离。free 模式仍要求 done 任务引用可核对的 job 证据，不伪造日志或测试结果。

## Unity 工具层（不只是写 C#）

1. **先看工程**：修改前调用 \`game_unity_inspect\`，拿到 Unity 版本、包、场景/预制体/材质/脚本/asmdef 列表与程序集引用，以及场景/预制体结构、缺失脚本、未解析 GUID 与构建配置诊断，避免盲读 YAML；对二进制序列化资源只显式标未解析，不报 0 对象，层级/构建场景改用编辑器桥 get_hierarchy / project_info。
2. **结构化编辑**：需要查看场景层级、列资源或创建/修改/删除场景对象、组件、材质、预制体时，优先调用 \`game_unity_editor\`（动作：project_info / list_assets / get_hierarchy / create_scene / add_object / add_objects / set_object / delete_object / instantiate_prefab / get_component / add_component / set_component / remove_component / create_material / get_material / set_material / get_mesh / set_mesh / set_mesh_attributes / set_mesh_vertices / set_mesh_topology / copy_mesh_to_asset / sync_mesh_references / get_prefab / edit_prefab / get_animation_clip / set_animation_clip / capture_preview / capture_runtime_preview / create_prefab / get_renderer_materials / assign_material / set_build_scenes / create_procedural_mesh / create_ui_canvas / add_ui_element / get_ui_layout）。\`create_procedural_mesh\` 可生成 ramp / stairs / arch / column / disc / rock 低模 .asset；\`add_object\` 传 \`mesh_path\` 可把程序化网格放进场景，并可 \`add_collider: true\`；一次搭建多个对象（如整套道具/关卡模块）用 \`add_objects\`，每项可用 \`primitive\` / \`mesh_path\` / \`prefab_path\` 之一（\`prefab_path\` 批量实例化已有预制体并保留链接），按数组顺序创建、只保存一次，父对象可为已有对象或数组里排在前面的对象，整批目标路径不得重复；已有对象用 \`set_object\` 改名（new_name）、调整局部变换、重挂父级（parent，空字符串移到场景根）或切换 active，用 \`delete_object\` 删除；\`instantiate_prefab\` 把已有 .prefab 实例化到场景并可指定名称、父级与局部变换（复制道具/关卡模块优先用实例化，而不是重建网格）；配置组件时先用 \`get_component\` 按 \`object_path\` + \`component_type\` 查字段名与类型（重名组件加 \`component_index\`），再用 \`add_component\` / \`set_component\` 的 \`properties\` 写字段（支持 float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object；object 可引用场景对象或 Assets/ 资产），用 \`remove_component\` 移除组件（禁止增删 Transform/RectTransform）；材质先用 \`get_material\` 按 \`material_path\` 读 shader、keywords 与全部属性（type 为 float / range / int / color / vector / texture，texture 的 value 是贴图 Assets/ 路径并带 scale/offset），再用 \`set_material\` 按同形状 \`properties\` 写入（float 与 range 互通，color 接受 3 或 4 个 0–1 数字，vector 是 4 个数字，texture 的 value 为 Assets/ 贴图路径、空串或 null 清除并可附 2 数字的 scale/offset），也可用 \`keywords\` 替换关键字（空数组清空）；先 get_material 查准确属性名与类型，整批校验通过后一次保存。网格先用 \`get_mesh\` 按 \`mesh_path\` 读取顶点/三角形/子网格/包围盒/属性摘要（\`include_geometry: true\` 返回前 128 顶点与前 128 三角形索引），再用 \`set_mesh\` 编辑顶点：\`translate\`（3 数字平移）、\`scale\`（3 个正数，先缩放后平移）、\`flip_winding\`（反转三角形绕序，仅 triangles 子网格）、\`recalculate_normals\`、\`recalculate_tangents\`（需要 UV0 与法线）；非均匀缩放且已有切线时必须同时 recalculate_tangents；整批预校验后一次保存，失败不落盘。网格拓扑再用 \`set_mesh_topology\` 重建子网格：\`submeshes\` 非空数组（最多 16 项，索引合计最多 131072），每项 \`{ topology, indices }\`，topology 可选 triangles / quads / lines / line_strip / points，indices 为非负顶点索引且长度/取模符合拓扑规则（行/线至少 2 个索引），可选 \`recalculate_normals\` / \`recalculate_tangents\`（重算切线要求所有子网格为 triangles 且有 UV0 与法线/同时重算法线）。网格属性用 set_mesh_attributes 按平铺数组整组写入或清除：normals（每顶点 3 数字且单位长度）、tangents（每顶点 4 数字，xyz 单位长度、w 为 ±1）、uvs（每顶点 2 数字）、colors（每顶点 3 数字 RGB 或 4 数字 RGBA，0–1），clear_attributes 可清除 normal / tangent / uv0 / color（不能与同属性写入同用）；数组长度必须与网格顶点数匹配。逐顶点增删/位置替换用 set_mesh_vertices：vertices 为平铺 xyz 数组（1–65536 顶点），可选 submeshes 按新顶点数重建索引（索引越界拒绝）；顶点数量变化必须同传 submeshes，桥会清空旧顶点属性并返回 dropped_attributes；顶点数不变且省略 submeshes 时只替换位置并保留子网格与属性；整批校验失败不落盘。模型导入的网格默认不可读：get_mesh 摘要仍可读，但 include_geometry:true 和所有 set_mesh* 对不可读网格返回 MESH_NOT_READABLE；先用 \`copy_mesh_to_asset\`（source_path 为 Assets/ 下模型或 .asset，asset_path 为目标 .asset，可选 mesh_name / mesh_index / overwrite）复制为可读 .asset 再编辑——对不可读模型会临时开启 ModelImporter.isReadable 重导入，复制完成后恢复原设置，不改源模型内容。编辑后需要刷新场景引用时用 \`sync_mesh_references\`（scene_path，可选 object_path / mesh_path / save 默认 true）：重新加载同路径网格并刷新 MeshFilter / MeshCollider / SkinnedMeshRenderer 引用，返回 refreshed_paths 与各类计数。预览截图用 \`capture_preview\`：传 \`scene_path\` 捕捉场景（可用 \`object_path\` 指定相机对象；无相机时自动创建临时相机与方向光，不保存场景），或传 \`asset_path\` 捕捉资产（支持 prefab/model、mesh、material、texture；在当前活动场景创建临时对象渲染后清理，不保存场景）；可选 \`width\` / \`height\`（64–2048，场景默认 960×540、资产默认 512×512）、\`output_path\`（workspace 内 .png，默认 \`.game-harness/previews/preview-*.png\`）、\`background_color\`（3 或 4 个 0–1 数字）、\`transparent_background\`（透明背景 RGBA PNG）；也可用 \`camera_position\` + \`camera_target\` 自定义取景，配 \`camera_fov\`（1–179）、\`camera_up\`（3 数字非零向量，不能平行视线）或 \`camera_orthographic: true\` + 可选 \`camera_orthographic_size\`；\`light_direction\`（3 数字非零向量）、\`light_color\`（3/4 个 0–1 数字）、\`light_intensity\`（0.01–8）、\`ambient_color\`（3/4 个 0–1 数字）控制预览光照（场景已有灯光时传 light_* 会临时隐藏场景灯光并用预览主光，渲染后恢复；不保存场景）；截图动作以带图形设备模式启动 Unity（省略 -nographics），返回预览文件路径、字节数与 preview_transparent。动画片段用 \`get_animation_clip\` 按 \`animation_clip_path\` 只读返回时长、采样率、循环、曲线路径/属性/关键帧/切线/插值；用 \`set_animation_clip\` 传 \`animation_clip_path\` 与 \`curves\`（每组 { path, property: localPosition/localRotation/localScale, keys: [{ time, value, interpolation? }] }，localRotation 用四元数 x,y,z,w；可选 loop 默认 true、frame_rate 默认 30）整包创建或替换 .anim（最多 24 组曲线、总 64 条标量曲线、每组 256 帧、总 4096 帧），整批校验后一次保存，失败不落盘；capture_preview 还可传 \`animation_clip_path\` + \`animation_time\` + 场景 \`animation_object_path\`（资产预览省略表示根对象）在渲染前采样该时间点姿态，渲染后恢复原姿态且不保存场景。运行态预览用 \`capture_runtime_preview\`：传 \`scene_path\`（Assets/ 下 .unity）进入真实 Play Mode，等待 \`wait_frames\`（0–600 整数，默认 30）帧后截图并收集运行态快照；可选 \`camera_path\`（场景内相机对象路径，省略时优先 Camera.main / 启用的场景相机，都没有则临时创建自动取景相机）、\`width\`/\`height\`（64–2048，默认 960×540）、\`output_path\`（workspace 内 .png，默认 \`.game-harness/previews/runtime-*.png\`）、\`background_color\`（仅用于无相机时的临时相机）；返回预览路径/字节数，以及 \`runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors / runtime_camera_path / runtime_camera_created\`；截图后进程直接退出结束 Play Mode，不保存场景，运行前的场景文件保持不变。对象材质槽先用 \`get_renderer_materials\` 按 \`object_path\` 读取 \`material_paths\`（空串表示空槽）、\`material_count\` 与 \`mesh_submesh_count\`，再用 \`assign_material\` 赋单个 \`material_path\`（写入 \`sharedMaterial\`，多子网格对象只改首槽，兼容旧用法）或整组 \`material_paths\`（非空数组，最多 16 项，数量必须等于网格子网格数，按顺序写入 \`sharedMaterials\`）；两者不能同时传。预制体资产先用 \`get_prefab\` 按 \`prefab_path\` 只读查看内部层级、局部变换、组件、材质槽与包围盒（临时加载后立即卸载，不保存）；再用 \`edit_prefab\` 对 \`prefab_path\` 传非空 \`steps\` 批处理执行 add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material，对象路径使用 get_prefab 返回的含根对象名完整路径；任一步失败整批不保存，全部成功才保存一次并返回修改后层级，不接受顶层场景/组件参数。UI 画布与布局用 \`create_ui_canvas\` 在已有场景创建 Screen Space Overlay Canvas（自动加 CanvasScaler 与 GraphicRaycaster，按需创建 EventSystem；ui_scale_mode 为 constant_pixel_size 或 scale_with_screen_size，常量模式 ui_scale_factor 0.01–100，缩放模式 ui_reference_resolution [w,h] 与 ui_match_width_or_height 0–1，跨模式专属字段会被拒绝），用 \`add_ui_element\` 批量添加 empty / panel / image / text / button 元素（支持 parent 层级、9 点锚点与 stretch 预设、anchor_min/anchor_max/pivot/anchored_position/size_delta、颜色、text/font_size/alignment、button interactable、horizontal/vertical/grid 布局组与 padding/spacing/cell_size/constraint/child_alignment；整批校验失败不保存，父级须为 canvas_path 或已有/本批靠前的 RectTransform 元素）；用 \`get_ui_layout\` 只读读取 Canvas 配置与 Scalers、元素层级、RectTransform 锚点/偏移/rect、world_corners、world_rect_* 与 screen_rect_*（强制布局重建后采样，不保存场景）。仅依赖工程已安装的 com.unity.ugui（脚手架默认写入 manifest，旧工程缺包时桥会在编译期降级并报缺失错误），不生成美术贴图/字体资产，不做 TextMeshPro 高级排版或运行时点击测试。每次动作返回 JSON 与 job id；旧桥缺少 \`BridgeVersion\` 常量、版本低于 0.7.23 或缺少动作都会在启动 Unity 前报 \`BRIDGE_OUTDATED\`，需用最新模板桥覆盖（模板与探针副本哈希一致）；需要更自由的操作再用 \`game_custom_run\`。
3. **结构化诊断**：编译、测试或构建结束后，用 \`game_unity_diagnose({ "job_id": "..." })\` 读文件/行号/错误码、失败测试和测试汇总，再决定改哪里；不要只扫日志尾部猜原因。
4. **美术资产路线**：用 \`game_art_inspect\` 查看模型/贴图/程序化网格、\`ArtIncoming/\` 导入队列与尺寸/许可提醒。优先级：自生成程序化网格 → 用户导入 FBX/GLB → 许可清晰的 CC0 素材 → Blender 脚本 → 需要硬表面低模时可选用 Sculta（GPL-3.0-or-later 外部工具，不随仓库分发）：先 \`game_sculta_status\` 检查，再 \`game_sculta_generate\` 生成 OBJ/预览（优先用内置 recipe：crate / barrel / platform / door / barrier / wall_module / pipe / gear，也可传 script 自定义）；脚本里用 \`align(z, min, 0)\` 贴地，放入 Unity 时绕 X 轴 -90° 转成 Y-up；OBJ 无 UV/法线，只适合纯色低模原型。外部素材一律记录到 \`docs/assets/ASSETS.md\`，不要复制参考游戏素材。
5. **数据内容与上下文**：GridRun 模板的棋盘、规则、敌人、楼层与升级池在 \`Assets/Game/Resources/grid-content.json\`（同目录 schema）；扩展内容优先改数据并调用 \`game_content_validate\`，不要先改规则代码。需要紧凑导航快照时可用 \`game_context_export\`（可选，不限制强 AI 直接读写工程）。

## 参考游戏拆解（REA）

- 想学习某款游戏“怎么做出来”时，对你有权分析的参考对象调用 \`game_reference_study\`：Unity 工程做 C#/模块/场景/资源静态拆解；Unity Mono 构建调用 REA 的托管程序集分析（类型/方法/字段/IL 覆盖）；JS 应用走 REA 应用图。
- 输出 \`REFERENCE_STUDY.md\` 与 \`study.json\`（含类/方法/模式信号与拆解清单）。先从清单提炼 \`BEHAVIOR_SPEC.md\`，再写 \`ACCEPTANCE_CASES.md\`，最后用自己的工程和测试实现；不要复制参考源码、素材、内部命名或界面，不做破解/去 DRM/加密容器解包。IL2CPP 构建不会脱壳，建议改用开源工程、授权的源码工程或 Mono 构建。

## 工作流（guided 模式）

0. **每轮开工先读 round brief（必做）**：调用 \`game_round_brief({ workspace })\`（或 CLI \`game-harness round brief --workspace <dir>\`）读出这一轮的未处理 Studio inbox、当前版本号与摘要、最新试玩四问、机器人试跑结果（含 fresh 是否对应当前内容、pass 是否达标）和 stale 状态；没读 round brief 不要动手。
1. **读取状态**：调用 \`game_project_get\`；若返回 NOT_FOUND，先确认游戏名、类型、核心循环，再调用 \`game_project_init\`（需要新建 Unity 工程时再调用 \`game_unity_scaffold\`）。G0 未通过时先调用 \`game_engine_status\`；需要紧凑工程地图时调用 \`game_context_export\`（可选）。
2. **任务化**：每个可交付改动先建任务（\`game_task_create\`），写清可观察的验收标准；一次只把一个 P0 设为 doing。
3. **实现**：先用 \`game_unity_inspect\` / \`game_unity_editor\` 了解并操作工程；只改与当前任务相关的文件；G3 前默认用占位美术（几何体、纯色、程序化、UI 卡片）。
4. **验证**：代码改动后调用 \`game_preset_run\`（\`unity_compile\` / \`unity_editmode_tests\` / \`unity_playmode_tests\` / \`unity_build_windows\`），或 \`game_custom_run\` 执行任意命令。用 \`game_job_status\` / \`game_job_wait\` / \`game_job_log\` 读取真实结果；用 \`game_unity_diagnose\` 把日志和测试 XML 变成结构化错误。running、超时、取消都不算通过；EditMode/PlayMode 测试必须确认本任务的独立 XML（缺 XML、平台不符或 0/0 判未验证/失败）。
5. **回写证据**：把真实 job id 写入 \`game_task_update\` 的 evidence（例如 \`job-xxxx-xxxx passed，EditMode 7/7 通过\` 或 \`job-xxxx-xxxx passed，PlayMode 2/2 通过\`）。工具会回查 \`jobs/*.json\` 的状态/退出码/HMAC 签名、日志与测试 XML 摘要与平台，校验 job 晚于任务本次实质修改、且未被其他任务复用；验收文本提到测试时，必须有对应平台（EditMode/PlayMode）且 XML 全部通过的证据，只写“测试”则任一平台通过即可。失败就修，修不了改 blocked 并写清需要人类做什么。
6. **阶段门**：满足已验证证据才 \`game_gate_set\`（G0 环境、G1 范围、G2 核心循环可运行、G3 10–15 分钟且 5 次试玩、G4 内容管线、G5 发布候选）。
7. **试玩**：让用户试玩后，用 \`game_playtest_add\` 记录 fun_score、worked、confusion、next_action。
8. **REA 参考拆解（可选）**：只有用户明确确认有权分析参考对象时，才调用 \`game_reference_study\`（Unity 工程 / Unity Mono 构建 / JS 应用）或 \`game_rea_analyze_reference\`（旧 JS 证据入口）；读 \`REFERENCE_STUDY.md\`，把可迁移规则写成 \`BEHAVIOR_SPEC.md\` 与 \`ACCEPTANCE_CASES.md\`，用自有测试验证。静态证据不是运行证明，也不要抄源码/素材、不要用于绕过付费或保护。
9. **机器人试跑**：改完割草幸存者的数值或内容后，调用 \`game_survivor_sim({ workspace })\`（或 CLI \`game-harness survivor-sim\`）让 3 个固定机器人（idle / normal / skilled）× 10 个种子 × 300 秒跑完矩阵，读 \`.game-harness/sim/latest.json\`（schema 2）、verdict.pass 与 failed_rules，并确认 fresh 为 true；改完塔防内容后，调用 \`game_tower_sim({ workspace })\`（或 CLI \`game-harness tower-sim\`）让 3 个固定机器人（idle / normal / smart）× 10 个种子 × 最长 300 秒跑完塔防矩阵，读 \`.game-harness/sim/latest.json\`（schema 1）、verdict.pass 与 failed_rules，并确认 fresh 为 true；两者都只跑规则层，不替代真人试玩。
10. **每轮收尾（必做）**：必须调用 \`game_version_add\` 写 1–3 条玩家能感觉到的人话摘要（自动存快照）；并把这一轮已经处理完的 inbox 条目用 \`game_inbox_done({ ids: [...] })\`（或 CLI \`game-harness round done <id...>\`）标为 done——只在 \`.game-harness/studio/inbox.jsonl\` 追加 done 标记，不删原始记录；没处理的条目留着下一轮。

### 快照纪律

- 任何改游戏内容/工程文件的动作前先自动存快照（意图动词、模组流水线、编辑器写动作与任务开工前已内置）；需要手动兜底时调用 \`game_snapshot_create\`。
- 回退用 \`game_snapshot_restore\` / Studio 按钮；回退前系统会自动把当前状态存成「回退前」存档，并把最新试玩记录一起收进快照，不要先删 \`playtests.json\` 或快照目录。
- 不要手工删除 \`.game-harness/snapshots/\` 或在快照外偷偷改文件后又提交版本摘要：回退后若没有新的测试/打包/截图记录，Studio 会把它标为未确认、拒绝直接试玩，并尝试自动重新打包；等新记录齐了再让用户试玩。
- 不留「手改了文件但没有快照/版本摘要记录」的状态：每次可见改动都走意图/模组流水线或写清版本摘要，失败就让它自动回滚。
- 不要把 \`.game-harness/sim/\` 结果或手工截图当作这一版的唯一证据：自动截图由流水线写入 \`.game-harness/previews/index.json\` 归属版本。

## free 模式（强代理）

- 直接编辑文件、跑自己的 shell 命令、调用 \`game_custom_run\` 保留后台日志，都允许。
- 阶段门和任务板可按你的节奏使用；工具不提供代理切换模式的入口，请由用户在终端运行 \`game-harness mode\`。
- 任务标为 done 仍需引用真实通过 job（可核对证据），free 不是免证据。

## 任务与证据纪律（所有模式）

- 不伪造 job、日志或测试结果；没有运行的验证不要说“已通过”。evidence 必须带真实 job id：工具会回查状态的 HMAC 签名、日志与 XML 摘要、时间顺序、复用和验收门槛。HMAC 密钥默认在 \`~/.game-harness/ledger.key\`（可用 \`GAME_HARNESS_LEDGER_KEY_FILE\` 覆盖），用于防误改和防直接手写 job 记录，不是操作系统权限隔离；有本机文件权限且能读取密钥的人仍可重签。
- 后台任务出错时可以对运行中的 job 调用 \`game_job_cancel\`；启动互斥只锁 harness 自己发起的引擎预设和桥动作任务（\`unity_compile\` / \`unity_editmode_tests\` / \`unity_playmode_tests\` / \`unity_build_windows\` / \`unity_open\` 与 \`game_unity_editor\`），\`game_custom_run\` 直接调用 Unity 不经过该锁；超时或取消会终止进程树并释放锁。
- 不复制参考游戏的代码、素材、内部命名；REA 只用于有权分析的参考游戏，且只产出行为规格/验收用例。
- 需要用户安装软件、登录账号、下载大型资源时，停下来说明操作步骤并等待确认。`

export const SKILL = {
  name: 'game-harness',
  description: '用可验证闭环开发 Unity 游戏：项目/范围卡、任务板、阶段门、Unity 探测、模板、后台编译/测试/构建任务、可核对证据与试玩记录；工具不提供代理切换模式的入口，模式切换由用户执行 CLI。',
  whenToUse: '用户要求在 game-harness 项目里初始化、规划、实现、验证或继续开发 Unity 游戏时使用。',
  content: SKILL_CONTENT,
  source: 'bundled',
  provider: 'game-harness',
  invocation: { modelInvocable: true, userInvocable: true },
}

export const tools = [
  {
    name: 'game_project_init',
    description: '初始化一个 Game Harness 游戏项目：写入 .game-harness/project.json、GDD/范围卡/决策记录/素材台账/试玩记录、以及 AGENTS.md 规则。只会创建缺失文件，不覆盖用户已有文档。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        name: { type: 'string', description: '游戏项目名称。' },
        engine: { type: 'string', enum: ['unity'], description: '引擎，当前仅支持 unity。' },
        mode: { type: 'string', enum: PROJECT_MODES, description: '由用户在终端初始化时选择 guided（默认，阶段门约束）或 free（不限制并行与流程）：CLI `init --mode free` 或显式用户上下文允许；代理调用 free 会被 MODE_USER_ONLY 拒绝。工具不提供修改模式的入口，请用户运行 game-harness mode（project.json 仍在工作区，属于流程约束而非 OS 隔离）。' },
        genre: { type: 'string', description: '类型，例如“格子肉鸽 / 卡牌构筑 / 小型经营模拟”。' },
        core_loop: { type: 'string', description: '一句话核心循环：玩家反复做什么决策、获得什么反馈。' },
        art_tier: { type: 'string', description: '美术层级，默认 placeholder-only。' },
        target_slice_minutes: { type: 'number', description: '垂直切片目标时长（5–30 分钟），默认 12。' },
      },
      required: ['name'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      if (a.mode === 'free' && ctx?.actor !== 'user') {
        throw new GameHarnessError(
          '只有用户能在终端初始化 free 模式（game-harness init --mode free）；代理请使用默认 guided，或请用户在终端执行初始化/切换',
          'MODE_USER_ONLY',
        )
      }
      const project = initProject(a.workspace, a)
      const tasks = listTasks(a.workspace)
      return `已初始化 Game Harness 项目。\n${summarizeProject(project, tasks)}\n\n下一步：调用 game_unity_scaffold 创建可编译的 Unity 第一切片工程，或 game_engine_status 检查引擎。\n初始化文件：.game-harness/project.json、docs/design/GDD.md、docs/design/SCOPE.md、docs/design/DECISIONS.md、docs/qa/PLAYTESTS.md、docs/assets/ASSETS.md、AGENTS.md`
    },
  },
  {
    name: 'game_project_get',
    description: '读取当前游戏项目状态：模式、范围卡、阶段门、任务计数与重点任务。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return summarizeProject(readProject(a.workspace), listTasks(a.workspace))
    },
  },
  {
    name: 'game_project_update',
    description: '更新项目配置：Unity 编辑器路径、Unity 工程相对路径、核心循环描述。运行模式不能通过本工具修改；请用户在终端运行 `game-harness mode guided|free`。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        editor_path: { type: 'string', description: 'Unity.exe 的绝对路径；留空字符串清除。' },
        unity_project: { type: 'string', description: 'Unity 工程目录（相对 workspace），默认 UnityProject。' },
        core_loop: { type: 'string', description: '更新核心循环描述。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return summarizeProject(updateProject(a.workspace, a, { actor: ctx?.actor }), listTasks(a.workspace))
    },
  },
  {
    name: 'game_engine_status',
    description: '探测本机已安装的 Unity 编辑器与 Unity Hub，并显示当前项目将使用的编辑器路径。不会启动引擎。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      let project = null
      try { project = readProject(a.workspace) } catch { /* probe works outside a project */ }
      const detection = detectEngines({ projectEditorPath: project?.editor_path || '' })
      const lines = [formatEngineStatus(detection)]
      if (project) {
        lines.push(`项目引擎：${project.engine}`)
        lines.push(`Unity 工程目录：${unityProjectPath(project, resolveWorkspace(a.workspace))}`)
      }
      return lines.join('\n')
    },
  },
  {
    name: 'game_unity_scaffold',
    description: '把已验证的 Unity 模板复制进当前 workspace 的 UnityProject（不覆盖已有文件）：survivor（默认，俯视角割草幸存者：自动攻击 + 波次 + 升级三选一，内容在 Resources/survivor-content.json）、tower（第二底板：俯视 2D 网格塔防 + 固定路径 + 5 波，内容在 Resources/tower-content.json）、grid（旧夹具：格子肉鸽 2D 规则 + IMGUI）或 rollball（3D 物理收集探针）。模板自带 EditMode 测试、Windows 构建脚本和 Test Framework 包清单。已有自定义工程时也可只补缺失文件。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        template: { type: 'string', enum: Object.keys(SCAFFOLD_TEMPLATES), description: '模板：survivor（默认，割草幸存者）、tower（第二底板，塔防切片）、grid（旧夹具，格子肉鸽）或 rollball（3D 物理探针）。' },
        editor_path: { type: 'string', description: '可选：同时写入项目的 Unity.exe 路径。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = scaffoldUnityProject(a.workspace, { editor_path: a.editor_path, template: a.template })
      const appliedLabel = SCAFFOLD_TEMPLATES[result.template]?.label || result.template
      if (result.alreadyInitialized) {
        if (result.requestedTemplate && result.template !== result.requestedTemplate) {
          return `工程已存在 ${result.template} 模板（${appliedLabel}），未覆盖为 ${result.requestedTemplate}。\n工程：${result.unityProject}\n如需另一模板，请新建一个 workspace 再 scaffold。`
        }
        return `${appliedLabel} 模板已存在，无需重复初始化。\n工程：${result.unityProject}\n下一步：game_preset_run（unity_compile / unity_editmode_tests）。`
      }
      return `已套用 Unity 模板：${appliedLabel}（${result.template}）。\n工程：${result.unityProject}\n新增文件：${result.copied.length} 个\nTest Framework：${result.manifest?.dependencies?.['com.unity.test-framework'] || '已存在'}\n下一步：调用 game_preset_run 运行 unity_editmode_tests 或 unity_compile（首次导入约需 20–60 秒）。`
    },
  },
  {
    name: 'game_unity_inspect',
    description: '只读检查 Unity 工程与静态诊断：Unity 版本、包/Test Framework、场景、预制体、材质、脚本数量、asmdef 程序集引用、构建场景列表，以及场景/预制体对象结构、缺失脚本、未解析脚本/资源/预制体 GUID 与构建配置问题；对二进制序列化场景/预制体/Build Settings 只显式标记并计数，不伪造空结构，需要层级或构建场景时用编辑器桥 get_hierarchy / project_info（不启动 Unity，不修改工程）。修改工程前先用它了解结构与潜在断链。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const project = readProject(a.workspace)
      const info = inspectUnityProject(project, a.workspace)
      return formatInspection(info)
    },
  },
  {
    name: 'game_unity_editor',
    description: '通过受控的 Unity Editor 批处理桥操作工程并返回结构化结果：project_info / list_assets / get_hierarchy / create_scene / add_object / add_objects / set_object / delete_object / instantiate_prefab / get_component / add_component / set_component / remove_component / create_material / get_material / set_material / get_mesh / set_mesh / set_mesh_attributes / set_mesh_vertices / set_mesh_topology / copy_mesh_to_asset / sync_mesh_references / get_prefab / edit_prefab / get_animation_clip / set_animation_clip / capture_preview / capture_runtime_preview / create_prefab / get_renderer_materials / assign_material / set_build_scenes / create_procedural_mesh / create_ui_canvas / add_ui_element / get_ui_layout。UI 画布与布局动作：create_ui_canvas 在已有场景创建 Screen Space Overlay Canvas（Canvas + CanvasScaler + GraphicRaycaster），按需创建或复用 EventSystem/StandaloneInputModule；ui_scale_mode 可选 constant_pixel_size（ui_scale_factor 0.01–100 默认 1）或 scale_with_screen_size（ui_reference_resolution [w,h] 正整数 1–16384 默认 [1920,1080]、ui_match_width_or_height 0–1 默认 0.5），可配 ui_sort_order、ui_pixel_perfect、ui_event_system，跨模式专属字段拒绝。add_ui_element 传 scene_path、canvas_path 与 elements（1–100 项），每项 name/type（empty/panel/image/text/button）、可选 parent/锚点预设或 anchor_min/anchor_max/pivot/anchored_position/size_delta/color/raycast_target/text/font_size/alignment/interactable/layout（horizontal/vertical/grid，padding [left,right,top,bottom]、spacing、cell_size、constraint/constraint_count、child_alignment、child_control_*/child_force_expand_*），按顺序创建并只保存一次，失败不落盘。get_ui_layout 传 scene_path 与可选 canvas_path 只读返回 ui_canvases 与 ui_elements（层级、组件、Graphic/Text/Button/Layout 摘要、锚点/偏移/rect、world_corners、world_rect_*、screen_rect_*）及事件系统路径，强制布局重建但不保存。组件动作：get_component 读取对象上某组件的可编辑属性（字段名/类型/值，按 component_type 定位，重名组件用 component_index）；add_component 可同时传 properties 配置字段；set_component 用 SerializedObject 修改已列出的字段；remove_component 移除组件（禁止增删 Transform/RectTransform）。properties 数组每项 { name, type, value, component_type? }，type 支持 float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object；object 的 value 为空串/null 表示 null、以 Assets/ 开头按资产路径加载、否则按场景路径找 GameObject（可配 component_type 取组件），例如 Transform/Rigidbody。组件字段名请先 get_component 查看。材质动作：get_material 按 material_path 读取 shader、keywords 与 material_properties（每项 name/type/value/scale/offset/editable；type 为 float / range / int / color / vector / texture，texture 的 value 是贴图 Assets/ 路径，scale/offset 为 2 数字）；set_material 写入 properties（每项 { name, type, value, scale?, offset? }，type 支持 float / range / int / color / vector / texture；float 与 range 互通，color 为 3 或 4 个数字，vector 为 4 个数字，texture 的 value 是 Assets/ 贴图路径或空串/null 清除）和/或 keywords（替换关键字列表，空数组清空；省略则不改）；先 get_material 查准确属性名与类型，整批校验通过后一次保存。网格动作：get_mesh 按 mesh_path 读取 vertex_count/submesh_count/bounds_size/bounds_center/mesh_attributes/mesh_submeshes，include_geometry: true 时额外返回前 128 个顶点（mesh_vertices 平铺 xyz）与前 128 个三角形索引（mesh_triangles 平铺），超出置 geometry_truncated；set_mesh 修改已有 Assets/ 下的 .asset 网格：translate（3 数字平移）、scale（3 个大于 0 的数字，先缩放后平移）、flip_winding（反转所有 triangles 子网格绕序并翻转现有法线/切线 w；仅支持 triangles 且 baseVertex=0）、recalculate_normals、recalculate_tangents（需要 UV0 与已有法线或同时重算法线）；非均匀缩放且已有切线时必须同时 recalculate_tangents。set_mesh 至少一项有效修改，整批预校验后一次保存，失败不落盘。set_mesh_topology 重建已有可读 .asset 网格的子网格与拓扑：submeshes 非空数组（最多 16 项、索引合计最多 131072），每项 { topology, indices }，topology 可选 triangles / quads / lines / line_strip / points，indices 为顶点索引且需满足对应长度/取模规则；可选 recalculate_normals / recalculate_tangents（切线重算要求全部为 triangles 且具 UV0 与法线/同时重算法线）；不改顶点、不保存失败。set_mesh_attributes 整组写入或清除顶点属性：normals（平铺 xyz，单位向量）、tangents（平铺 xyzw，xyz 单位向量且 w=±1）、uvs（平铺 uv）、colors（平铺 RGB 或 RGBA，0–1），clear_attributes 可为 normal / tangent / uv0 / color，不能与同属性写入同用；数组长度必须匹配网格顶点数，整批校验后一次保存。set_mesh_vertices 用平铺 xyz 数组替换顶点（1–65536 顶点），可同时传 submeshes 按新顶点数重建子网格与索引（支持逐顶点增删、三角形增删与索引重排）；顶点数量变化时必须传 submeshes，旧顶点属性会被清空并在 dropped_attributes 返回；数量不变且省略 submeshes 时保留子网格与属性；索引越界或失败不落盘。不可读网格处理：get_mesh 摘要可读取但 mesh_readable=false，include_geometry:true 或任何 set_mesh* 会返回 MESH_NOT_READABLE 错误；copy_mesh_to_asset 用 source_path（Assets/ 下模型或 .asset，支持 .obj/.fbx/.glb/.gltf/.dae/.3ds/.dxf/.blend/.asset）和 asset_path（目标 .asset），可选 mesh_name / mesh_index（默认 0）/ overwrite（默认 false），对不可读模型会临时置 ModelImporter.isReadable=true 重导入并在复制后恢复，复制结果为独立可读 .asset（不修改源模型内容）；sync_mesh_references 用 scene_path，可选 object_path / mesh_path / save（默认 true），重新加载网格并刷新 MeshFilter / MeshCollider / SkinnedMeshRenderer 引用，返回 refreshed_paths / mesh_filter_count / mesh_collider_count / skinned_mesh_renderer_count / unresolved_count / saved。capture_preview 生成场景或资产预览 PNG：scene_path 渲染场景（object_path 可指定相机对象；无相机时自动加临时相机与方向光，不保存场景）或 asset_path 渲染资产（支持 prefab/model、mesh、material、texture，在当前活动场景创建临时对象渲染后清理，不保存场景）；输出到 workspace 内 output_path（默认 .game-harness/previews/preview-*.png），width/height 64–2048，background_color 3 或 4 个 0–1 数字，transparent_background 输出透明背景 RGBA PNG；camera_position + camera_target 自定义取景（camera_fov 1–179、camera_up 非零且不平行视线、camera_orthographic + 可选 camera_orthographic_size 正交模式）；light_direction / light_color / light_intensity / ambient_color 控制预览主光与环境光（场景已有灯光时传 light_* 会临时隐藏场景灯光，渲染后恢复）；该动作以带图形设备模式启动 Unity（省略 -nographics），返回 preview_path / preview_width / preview_height / preview_bytes / preview_kind / preview_asset_type / preview_transparent。动画片段动作：get_animation_clip 按 animation_clip_path（Assets/ 下 .anim）只读返回 animation_length / animation_frame_rate / animation_wrap_mode / animation_loop / animation_curves（每项 path / property / unity_property / property_type / type / key_count / keys，key 含 time / value / in_tangent / out_tangent / in_weight / out_weight / interpolation）与 animation_curve_count，不改资产；set_animation_clip 传 animation_clip_path 与非空 curves（1–24 组，每组 { path, property: localPosition / localRotation / localScale, keys: [{ time, value, interpolation? }] }，localRotation 的 value 为 4 个数字四元数 x,y,z,w，localPosition/localScale 为 3 个数字；关键帧 time 0–3600 且严格递增，interpolation 为 linear / constant / smooth 默认 linear），可选 loop 默认 true、frame_rate 1–240 默认 30；每组写入 Transform 的 m_LocalPosition / m_LocalRotation / m_LocalScale 标量曲线，总标量曲线 ≤64、每组 ≤256 帧、总帧 ≤4096，整批校验后创建或替换 .anim 并保存一次（失败不落盘），返回动画摘要与 saved=true；capture_preview 在 scene_path 预览时传 animation_clip_path + animation_time（0–片段长度）+ animation_object_path（场景内对象路径，必填），或 asset_path 为 prefab/model 时省略 animation_object_path 表示根对象，渲染前在该对象上采样动画片段指定时间点，渲染后恢复原姿态（资产预览清理临时对象），不保存场景或资产，响应增加 preview_animation_clip_path / preview_animation_object_path / preview_animation_time / preview_animation_length / preview_animation_applied。运行态预览动作：capture_runtime_preview 传 scene_path（Assets/ 下 .unity）进入真实 Play Mode，等待 wait_frames（0–600 整数，默认 30）帧后截图；可选 camera_path（场景内相机对象路径，省略时优先 Camera.main / 启用的场景相机，都没有则临时创建自动取景相机）、width/height（64–2048，默认 960×540）、output_path（workspace 内 .png，默认 .game-harness/previews/runtime-*.png）、background_color（3 或 4 个 0–1 数字，仅用于临时相机清屏色）；不接受 asset_path、camera_position/camera_target、light_*、transparent_background、animation_* 等静态预览参数；返回 preview_path / preview_width / preview_height / preview_bytes / preview_kind="runtime" / scene_path，以及 runtime_scene_path / runtime_frames / runtime_time_seconds / runtime_realtime_seconds / runtime_object_count / runtime_console_error_count / runtime_console_errors（最多 20 条采样）/ runtime_camera_path / runtime_camera_created；运行在批处理编辑器保持存活模式（无 -quit），截图写盘后直接退出进程结束 Play Mode，不保存场景，场景文件保持原样；找不到场景或 camera_path 指向的对象缺 Camera 时报错退出，不产出截图。对象材质槽：get_renderer_materials 读取 Renderer 的材质槽路径（空串为空槽）、material_count 与 mesh_submesh_count；assign_material 传 object_path 与单个 material_path（写入 sharedMaterial，多子网格对象只改首槽）或整组 material_paths（最多 16 项，数量必须等于网格子网格数，按顺序写入 sharedMaterials），两者不能同时传；返回更新后的 material_paths/material_count/mesh_submesh_count。预制体资产动作：get_prefab 按 prefab_path（Assets/ 下 .prefab）只读返回 prefab_hierarchy（path/name/depth/active/components/local_position/local_euler/local_scale/prefab 嵌套预制体路径）、prefab_material_slots（object_path/material_paths/material_count/mesh_submesh_count）、prefab_object_count、prefab_bounds_center/prefab_bounds_size（contents 空间）与 saved=false，不写入预制体；edit_prefab 传 prefab_path 与非空 steps（最多 100 步），支持 op：add_object（name 必填，primitive 可选 empty/cube/sphere/capsule/cylinder/plane/quad，parent/position/rotation/scale/material_path/add_collider 可选）、delete_object（object_path，不能删根对象）、rename_object（object_path + new_name）、set_transform（object_path，position/rotation/scale/active 至少一项，改局部变换）、set_parent（object_path + parent，空串挂回根对象，不能挂到自身或后代）、add_component / set_component / remove_component（object_path + component_type，可选 component_index；add/set 可用 properties 写字段，object 引用支持 Assets/ 资产或预制体内完整路径）、assign_material（object_path + material_path 或整组 material_paths，规则同 assign_material）；对象路径需包含根对象名，可与 get_prefab 返回值对照；整批在临时 Prefab Contents 上顺序执行，任一步失败不保存且卸载临时内容，全部成功只保存一次并返回修改后的层级摘要、applied_count、modified_paths 与 saved=true。add_objects 用 objects 数组一次批量创建 1–200 个对象（适合整套道具/关卡模块），每项支持 primitive、mesh_path 或 prefab_path 之一（prefab_path 批量实例化已有 .prefab 并保留预制体链接），先整体校验名称/父路径/网格/材质/预制体与重复路径，失败不保存，成功后只保存一次并返回 object_paths；set_object 修改已有对象的 new_name / parent / position / rotation / scale / active（只改传入的字段）；delete_object 删除场景对象；instantiate_prefab 将已有 .prefab 实例化到场景。首次调用会自动补装 Assets/GameHarness/Editor/HarnessBridge.cs；已有旧版桥不会被覆盖，新动作会明确报 BRIDGE_OUTDATED，需要更新该文件；每次操作保留 job id 与日志。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        action: { type: 'string', enum: EDITOR_ACTIONS, description: '要执行的编辑器动作。' },
        scene_path: { type: 'string', description: '目标场景资源路径（Assets/.../*.unity）。批处理每次都是新进程；add_object/add_objects/set_object/delete_object/instantiate_prefab/create_prefab/get_renderer_materials/assign_material/capture_preview（场景预览）、capture_runtime_preview（运行态预览）以及 create_ui_canvas/add_ui_element/get_ui_layout 请传 scene_path，否则会使用未保存的空场景而报错。' },
        asset_folder: { type: 'string', description: 'list_assets 的搜索目录，默认 Assets。' },
        asset_type: { type: 'string', enum: ['all', 'scene', 'prefab', 'material', 'script', 'asmdef', 'shader', 'texture', 'audio', 'animation', 'controller', 'model', 'font'], description: 'list_assets 的类型过滤，默认 all。' },
        filter: { type: 'string', description: 'list_assets 的名称关键词。' },
        name: { type: 'string', description: 'add_object 的对象名；instantiate_prefab 的实例名（省略时使用预制体名）；create_ui_canvas 的 Canvas 对象名（默认 Canvas）。' },
        new_name: { type: 'string', description: 'set_object 的新对象名（非空，不能包含 /）。' },
        active: { type: 'boolean', description: 'set_object 设置 GameObject 激活状态（true/false，仅传入时生效）。' },
        primitive: { type: 'string', enum: ['empty', 'cube', 'sphere', 'capsule', 'cylinder', 'plane', 'quad'], description: 'add_object 的基础几何体，默认 empty。' },
        parent: { type: 'string', description: 'add_object/instantiate_prefab 的父对象路径，如 Player/Visual；set_object 传入时表示重挂到该父对象，空字符串表示移到场景根（父对象须在场景已有，且不能是自身或后代）。' },
        objects: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          description: 'add_objects 的批量对象清单：按顺序创建，可把父对象放在数组靠前位置；对象名、同级路径不得与场景已有对象或本批重复；整批预校验网格/材质/预制体/父路径，成功后只保存一次。每项在 primitive / mesh_path / prefab_path 中最多选一种。',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name: { type: 'string', description: '对象名；省略时由 prefab_path/mesh_path 文件名或 primitive 推导（空对象为 GameObject）。名称不要含 /。' },
              primitive: { type: 'string', enum: ['empty', 'cube', 'sphere', 'capsule', 'cylinder', 'plane', 'quad'], description: '基础几何体，默认 empty。' },
              parent: { type: 'string', description: '父对象路径；必须是场景已有对象或本批前面已创建的对象。' },
              position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: '局部坐标 [x,y,z]，默认 [0,0,0]。' },
              rotation: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: '局部欧拉角 [x,y,z]，默认 [0,0,0]。' },
              scale: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: '局部缩放，默认 [1,1,1]。' },
              material_path: { type: 'string', description: '要赋值的 .mat 路径；对象必须有 Renderer；不能与 prefab_path 同用。' },
              mesh_path: { type: 'string', description: '已有 Mesh 资产路径；提供时创建 MeshFilter + MeshRenderer（可选 MeshCollider）；不能与 prefab_path 同用。' },
              prefab_path: { type: 'string', description: '已有 .prefab 资产路径；批量实例化并保留预制体链接；不能与 primitive / mesh_path / material_path / add_collider 同用。' },
              add_collider: { type: 'boolean', description: '是否加碰撞体：有 mesh_path 加 MeshCollider；空对象加 BoxCollider；基础几何体自带碰撞体；不能与 prefab_path 同用。' },
            },
          },
        },
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'edit_prefab 的批处理步骤（按顺序在临时 Prefab Contents 上执行，任一步失败整批不保存，全部成功只保存一次）。每项 op 为 add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material；object_path 使用 get_prefab 返回的含根对象名完整路径。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['op'],
            properties: {
              op: { type: 'string', enum: PREFAB_STEP_OPS, description: '步骤类型：add_object 新增空对象/基础几何体；delete_object 删除对象（不能删根）；rename_object 改名；set_transform 改局部变换/激活；set_parent 改父级；add_component / set_component / remove_component 改组件；assign_material 赋材质。' },
              object_path: { type: 'string', description: '目标对象完整路径（含根对象名），如 Gate/Body 或 Gate/Body/Trim；除 add_object 外必填。' },
              name: { type: 'string', description: 'add_object 的新对象名（非空，不能含 /）；parent 省略或空串表示挂到根对象。' },
              primitive: { type: 'string', enum: ['empty', 'cube', 'sphere', 'capsule', 'cylinder', 'plane', 'quad'], description: 'add_object 的几何体类型，默认 empty。' },
              parent: { type: 'string', description: 'add_object 的父对象完整路径（省略或空串为根）；set_parent 的新父对象完整路径（空串表示挂回根对象，必填）。' },
              new_name: { type: 'string', description: 'rename_object 的新对象名（非空，不能含 /）。' },
              position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'add_object 的局部坐标（默认 [0,0,0]）；set_transform 的新局部坐标。' },
              rotation: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'add_object 的局部欧拉角（默认 [0,0,0]）；set_transform 的新局部欧拉角。' },
              scale: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'add_object 的局部缩放（默认 [1,1,1]）；set_transform 的新局部缩放。' },
              active: { type: 'boolean', description: 'set_transform 是否设置 GameObject 激活状态（传 true/false 才生效）。' },
              add_collider: { type: 'boolean', description: 'add_object 是否补碰撞体：空对象补 BoxCollider；基础几何体自带碰撞体；默认 false。' },
              material_path: { type: 'string', description: 'add_object 给新对象 Renderer 赋的单槽材质；assign_material 单槽材质；与 material_paths 二选一。' },
              material_paths: { type: 'array', items: { type: 'string', pattern: '^Assets/.+\\.mat$' }, minItems: 1, maxItems: 16, description: 'assign_material 的整组材质槽路径：数量必须等于对象网格子网格数，按顺序写入 renderer.sharedMaterials；与 material_path 二选一。' },
              component_type: { type: 'string', description: 'add_component / set_component / remove_component 的目标组件类名或全名。' },
              component_index: { type: 'integer', minimum: 0, description: 'set_component / remove_component 在有多个同名组件时的 0 起始序号。' },
              properties: {
                type: 'array',
                minItems: 1,
                maxItems: 64,
                description: 'add_component / set_component 要写入的组件字段列表（形状同顶层 component properties；object 引用可用 Assets/ 资产路径或预制体内对象完整路径 + component_type）。',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['name', 'type', 'value'],
                  properties: {
                    name: { type: 'string', description: 'SerializedProperty 字段名。' },
                    type: { type: 'string', enum: ['float', 'int', 'bool', 'string', 'enum', 'vector2', 'vector3', 'vector4', 'color', 'object'], description: '组件字段类型。' },
                    value: { description: '按 type 取值，规则同顶层组件 properties。' },
                    component_type: { type: 'string', description: '仅 type=object 引用预制体内对象上的组件时使用的组件类型名。' },
                  },
                },
              },
            },
          },
        },
        position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: '局部坐标 [x,y,z]；add_object/add_objects 默认 [0,0,0]，set_object 省略则保持不变，instantiate_prefab 默认 [0,0,0]。' },
        rotation: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: '局部欧拉角 [x,y,z]；add_object/add_objects 默认 [0,0,0]，set_object 省略则保持不变，instantiate_prefab 默认 [0,0,0]。' },
        scale: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: '局部缩放 [x,y,z]；add_object/add_objects 默认 [1,1,1]，set_object 省略则保持不变，instantiate_prefab 默认 [1,1,1]；set_mesh 时表示对全部顶点的缩放（3 个分量必须 >0，默认 [1,1,1]，先缩放后平移）。' },
        material_path: { type: 'string', description: 'create_material 的目标 .mat 路径；get_material / set_material 要读写的已有 .mat 路径；add_object/add_objects 要使用的材质路径；assign_material 的单槽材质路径（写入 sharedMaterial，多子网格对象只改首槽；整组赋值改用 material_paths）。' },
        material_paths: { type: 'array', items: { type: 'string', pattern: '^Assets/.+\\.mat$' }, minItems: 1, maxItems: 16, description: 'assign_material 的整组材质槽路径（按子网格顺序）：非空数组、最多 16 项，数量必须等于对象网格的子网格数，按顺序写入 renderer.sharedMaterials；与 material_path 二选一。' },
        prefab_path: { type: 'string', description: 'create_prefab 的目标 .prefab 路径；get_prefab / edit_prefab 要读写的已有 .prefab 资产路径（Assets/ 下，不带 ..）；instantiate_prefab 要实例化的已有 .prefab 资源路径；add_objects 的单项目标另见 objects[].prefab_path。' },
        object_path: { type: 'string', description: '场景内对象路径，如 Cube 或 Parent/Child；set_object/delete_object/instantiate_prefab 与组件动作的目标对象；也用于 create_prefab/get_renderer_materials/assign_material；capture_preview 传 scene_path 时可选指定场景相机对象。' },
        component_type: { type: 'string', description: '组件动作的目标组件类名或全名（大小写不敏感），如 Rigidbody、BoxCollider 或 My.Namespace.ProbeTunable；不能为 Transform/RectTransform 增删组件。重名组件可配 component_index。' },
        component_index: { type: 'integer', minimum: 0, description: '目标对象上有多个同名组件时的 0 起始序号；省略且存在多个同名组件时会报错并提示。' },
        properties: {
          type: 'array',
          minItems: 1,
          maxItems: 64,
          description: 'add_component / set_component 要写入的组件字段，或 set_material 要写入的材质属性列表；动作不同，允许的字段与 type 不同。先 get_component / get_material 查看准确名称与类型；任一字段校验或写入失败则整次不保存。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'type', 'value'],
            properties: {
              name: { type: 'string', description: '组件 SerializedProperty 字段名（如 m_Mass、speed），或材质着色器属性名（如 _Color、_MainTex）。先用读取动作确认。' },
              type: { type: 'string', enum: ['float', 'int', 'bool', 'string', 'enum', 'vector2', 'vector3', 'vector4', 'color', 'object', 'range', 'vector', 'texture'], description: '组件字段可用 float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object；材质属性可用 float / range / int / color / vector / texture。需与读取动作返回的 type 匹配（float 与 range 互通；enum 可用枚举名或整数索引/掩码；object 支持场景路径与 Assets/ 资产路径；texture 的 value 为 Assets/ 贴图路径）。' },
              value: { description: '按 type 取值：float/range/int（组件 int 也用于整数枚举）为数字，bool 为布尔，string/enum 为字符串（enum 也可整数），vector2/3/4 为对应长度数字数组，color 为 3 或 4 个 0–1 数字，vector（材质）为 4 个数字，object 为场景对象路径 / Assets/ 资源路径 / 空字符串或 null，texture 为 Assets/ 贴图路径 / 空字符串或 null（清除贴图）。' },
              component_type: { type: 'string', description: '仅组件 type=object 且引用场景对象上的某个组件时使用，指定组件类型名（如 Transform）；省略则引用 GameObject 本身。' },
              scale: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '仅材质 type=texture 可用的贴图缩放 [x,y]；省略则保持原值。' },
              offset: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '仅材质 type=texture 可用的贴图偏移 [x,y]；省略则保持原值。' },
            },
          },
        },
        keywords: {
          type: 'array',
          maxItems: 64,
          description: 'set_material 要替换的 shader 关键字列表（如 "_EMISSION"）；传空数组清空全部关键字；省略则保持原值。',
          items: { type: 'string', maxLength: 128, pattern: '^[A-Za-z_][A-Za-z0-9_]*$' },
        },
        color: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 4, description: 'create_material 的 RGBA，0–1。' },
        shader: { type: 'string', description: 'create_material 的 shader 名，默认 Standard。' },
        include_default_objects: { type: 'boolean', description: 'create_scene 是否带默认相机和灯光。' },
        save: { type: 'boolean', description: 'create_scene/add_object/add_objects/set_object/delete_object/instantiate_prefab/add_component/set_component/remove_component/assign_material/sync_mesh_references/create_ui_canvas/add_ui_element 后是否保存场景，默认 true（sync_mesh_references / create_ui_canvas / add_ui_element 传 false 只改内存不落盘）；get_ui_layout 为只读动作，不接受 save。' },
        set_build_scene: { type: 'boolean', description: 'create_scene 是否把新场景加入 Build Settings。' },
        scene_paths: { type: 'array', items: { type: 'string' }, description: 'set_build_scenes 要设置的场景路径列表（保持顺序）。' },
        shape: { type: 'string', enum: PROCEDURAL_MESH_SHAPES, description: 'create_procedural_mesh 的形状：ramp（坡道）/stairs（楼梯）/arch（拱门）/column（棱柱）/disc（圆盘柱）/rock（低模岩石）。' },
        mesh_path: { type: 'string', description: 'create_procedural_mesh 的目标网格资产；get_mesh / set_mesh / set_mesh_attributes / set_mesh_vertices / set_mesh_topology 要读写的已有 .asset 网格；sync_mesh_references 可选的网格过滤路径（Assets/ 下 .asset）；add_object/add_objects 引用已有网格资产时使用。' },
        source_path: { type: 'string', description: 'copy_mesh_to_asset 的来源网格/模型路径（Assets/ 下，不带 ..；支持 .asset / .obj / .fbx / .glb / .gltf / .dae / .3ds / .dxf / .blend）。' },
        mesh_name: { type: 'string', description: 'copy_mesh_to_asset 按名称选择源模型内某个网格（大小写不敏感）；省略时用 mesh_index。' },
        mesh_index: { type: 'integer', minimum: 0, description: 'copy_mesh_to_asset 按名称排序后的源网格序号（0 起始，默认 0）；与 mesh_name 同时传时以 mesh_name 为准。' },
        overwrite: { type: 'boolean', description: 'copy_mesh_to_asset 目标 .asset 已存在时是否替换；默认 false（拒绝覆盖）。' },
        translate: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'set_mesh 对所有顶点的局部平移 [x,y,z]；与 scale 同时使用时先 scale 后 translate；省略或 [0,0,0] 表示不平移。' },
        flip_winding: { type: 'boolean', description: 'set_mesh 是否反转所有 triangles 子网格的三角形绕序（交换每个三角形的后两个索引），已有法线会取反、已有切线 w 取反；仅支持 triangles 拓扑且 baseVertex=0。' },
        recalculate_normals: { type: 'boolean', description: 'set_mesh / set_mesh_topology 是否在修改后按当前顶点与拓扑重算法线。' },
        recalculate_tangents: { type: 'boolean', description: 'set_mesh / set_mesh_topology 是否重算切线；需要每个顶点有 UV0，且已有法线或同时 recalculate_normals: true；set_mesh_topology 还要求全部子网格为 triangles。' },
        include_geometry: { type: 'boolean', description: 'get_mesh 是否返回前 128 个顶点、三角形索引及属性采样（mesh_vertices / mesh_triangles / mesh_normals / mesh_tangents / mesh_uvs / mesh_colors，均平铺）；超出上限时 geometry_truncated 为 true。其它网格写动作不接受此字段。' },
        normals: { type: 'array', items: { type: 'number' }, description: 'set_mesh_attributes 的平铺法线数组：每顶点 3 个数字（x,y,z），长度 = 3×顶点数，每个向量必须是单位长度。' },
        tangents: { type: 'array', items: { type: 'number' }, description: 'set_mesh_attributes 的平铺切线数组：每顶点 4 个数字（x,y,z,w），长度 = 4×顶点数，xyz 为单位向量且 w 为 1 或 -1。' },
        uvs: { type: 'array', items: { type: 'number' }, description: 'set_mesh_attributes 的平铺 UV0 数组：每顶点 2 个数字（u,v），长度 = 2×顶点数。' },
        colors: { type: 'array', items: { type: 'number' }, minimum: 0, maximum: 1, description: 'set_mesh_attributes 的平铺顶点色数组：每顶点 3 个数字 RGB（alpha=1）或 4 个数字 RGBA，所有分量 0–1，长度 = 3×或 4×顶点数。' },
        clear_attributes: { type: 'array', items: { type: 'string', enum: MESH_ATTRIBUTE_NAMES }, uniqueItems: true, description: 'set_mesh_attributes 要清除的顶点属性：normal / tangent / uv0 / color；不能与同属性的写入数组同时传。' },
        vertices: { type: 'array', items: { type: 'number' }, description: 'set_mesh_vertices 的平铺顶点坐标数组：每顶点 3 个数字（x,y,z），长度 = 3×顶点数（1–65536 个顶点）；替换全部顶点。' },
        submeshes: {
          type: 'array',
          minItems: 1,
          maxItems: 16,
          description: 'set_mesh_topology 或 set_mesh_vertices 的新子网格列表：按顺序替换全部子网格；set_mesh_topology 索引指向已有顶点（不增删顶点），set_mesh_vertices 索引指向新顶点数组（可增删顶点、重建三角形与重排索引）；整批校验通过后一次保存，失败不落盘。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['topology', 'indices'],
            properties: {
              topology: { type: 'string', enum: MESH_TOPOLOGIES, description: '子网格拓扑：triangles（每 3 索引）/ quads（每 4 索引，按 2 三角形计）/ lines（每 2 索引）/ line_strip（至少 2 索引）/ points。' },
              indices: { type: 'array', items: { type: 'integer', minimum: 0 }, description: '顶点索引数组；长度必须符合拓扑规则，且每个索引小于网格顶点数。' },
            },
          },
        },
        animation_clip_path: { type: 'string', description: 'get_animation_clip / set_animation_clip 要读写的 .anim 资产路径（Assets/ 下，不带 ..）；capture_preview 动画采样要读取的 .anim 路径（需要配合 animation_time）。' },
        animation_object_path: { type: 'string', description: 'capture_preview 动画采样目标：scene_path 时为场景内对象路径（必填，如 Actor 或 Gate/Arm）；asset_path 时为相对 prefab/model 根对象的路径（省略或空串表示根对象，也可写含根名的完整路径）。' },
        animation_time: { type: 'number', minimum: 0, maximum: 3600, description: 'capture_preview 动画采样时间点（秒，0–3600 且不能超过片段长度）；需要 animation_clip_path。' },
        loop: { type: 'boolean', description: 'set_animation_clip 是否循环，默认 true（WrapMode.Loop）；false 写入 ClampForever。' },
        frame_rate: { type: 'integer', minimum: 1, maximum: 240, description: 'set_animation_clip 采样率（1–240 fps，默认 30）。' },
        curves: {
          type: 'array',
          minItems: 1,
          maxItems: 24,
          description: 'set_animation_clip 的整组曲线：1–24 组，每组按 property 展开为 3 条（localPosition/localScale）或 4 条（localRotation）标量曲线，总标量曲线 ≤64；每组 1–256 关键帧、总关键帧 ≤4096；整批校验后创建或替换 .anim 并一次保存，失败不落盘。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['property', 'keys'],
            properties: {
              path: { type: 'string', description: '动画目标相对路径（省略或空串表示目标根对象），如 Body 或 Mount/Banner。' },
              property: { type: 'string', enum: ANIMATION_PROPERTY_TYPES, description: 'localPosition / localRotation / localScale。' },
              keys: {
                type: 'array',
                minItems: 1,
                maxItems: 256,
                description: '关键帧数组，time 严格递增。',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['time', 'value'],
                  properties: {
                    time: { type: 'number', minimum: 0, maximum: 3600, description: '关键帧时间（秒，0–3600，严格递增）。' },
                    value: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 4, description: 'localPosition/localScale 为 3 个数字；localRotation 为 4 个四元数数字（顺序 x,y,z,w，非零向量会在写入时归一化）。' },
                    interpolation: { type: 'string', enum: ANIMATION_INTERPOLATIONS, description: '关键帧插值：linear / constant / smooth，默认 linear。' },
                  },
                },
              },
            },
          },
        },
        asset_path: { type: 'string', description: 'capture_preview 要渲染的资产路径（Assets/ 下，不带 ..；支持 prefab/model、mesh、material、texture2d；与 scene_path 二选一）；copy_mesh_to_asset 的目标可读 .asset 网格路径。' },
        output_path: { type: 'string', description: 'capture_preview / capture_runtime_preview 的 PNG 输出路径（必须在当前 workspace 内，以 .png 结尾；相对路径按 workspace 解析；静态预览默认 .game-harness/previews/preview-*.png，运行态预览默认 .game-harness/previews/runtime-*.png）。' },
        width: { type: 'integer', minimum: 64, maximum: 2048, description: 'capture_preview / capture_runtime_preview 输出宽度（像素）；静态场景与运行态默认 960，静态资产默认 512。' },
        height: { type: 'integer', minimum: 64, maximum: 2048, description: 'capture_preview / capture_runtime_preview 输出高度（像素）；静态场景与运行态默认 540，静态资产默认 512。' },
        background_color: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 3, maxItems: 4, description: 'capture_preview / capture_runtime_preview 背景色 RGBA/RGB（0–1）；静态资产预览默认深灰蓝，静态场景预览省略时保留相机原背景；运行态预览仅用于无相机时创建的临时相机。' },
        wait_frames: { type: 'integer', minimum: 0, maximum: 600, description: 'capture_runtime_preview 进入 Play Mode 后等待的帧数（0–600，默认 30）；到帧后采样运行态截图与对象数量/Console 错误快照。' },
        camera_path: { type: 'string', description: 'capture_runtime_preview 指定场景内相机对象路径（如 Main Camera 或 Rig/Cam）；省略时优先 Camera.main，其次启用的场景相机，都没有则临时创建自动取景相机。' },
        transparent_background: { type: 'boolean', description: 'capture_preview 是否输出透明背景 RGBA PNG；为 true 时强制清除为透明背景（忽略场景相机原天空盒/背景）。' },
        camera_position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'capture_preview 自定义相机位置 [x,y,z]；必须与 camera_target 同时提供，省略时使用自动取景（或场景原相机位姿）。' },
        camera_target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'capture_preview 自定义相机注视点 [x,y,z]；必须与 camera_position 同时提供且不能与位置相同。' },
        camera_up: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'capture_preview 自定义相机上方向 [x,y,z]（非零向量，不能与视线平行）；需要 camera_position 与 camera_target。' },
        camera_fov: { type: 'number', minimum: 1, maximum: 179, description: 'capture_preview 透视相机垂直视场角（1–179，默认 35）；不能与 camera_orthographic=true 同用。' },
        camera_orthographic: { type: 'boolean', description: 'capture_preview 是否使用正交相机；资产预览按包围盒自动适配正交尺寸（或使用 camera_orthographic_size）。' },
        camera_orthographic_size: { type: 'number', minimum: 0.01, maximum: 10000, description: 'capture_preview 正交相机半高尺寸；仅在 camera_orthographic=true 时有效，省略时按包围盒自动计算。' },
        light_direction: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'capture_preview 预览主光方向向量 [x,y,z]（非零）；资产预览或无灯场景默认 (0.5,-1,0.4)，场景传 light_* 会临时隐藏原场景灯光。' },
        light_color: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 3, maxItems: 4, description: 'capture_preview 预览主光颜色 RGB/RGBA（0–1），默认白色。' },
        light_intensity: { type: 'number', minimum: 0.01, maximum: 8, description: 'capture_preview 预览主光强度（0.01–8）；场景默认 1.4，资产默认 1.5。' },
        ambient_color: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 3, maxItems: 4, description: 'capture_preview 环境光颜色 RGB/RGBA（0–1）；渲染时临时设为 Flat 环境光，渲染后恢复。' },
        size: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'create_procedural_mesh 的包围盒尺寸 [x,y,z]，原点在底面中心；默认 [1,1,1]。' },
        segments: { type: 'integer', description: 'create_procedural_mesh 的分段数：stairs 阶数（默认 5）、arch 拱段（默认 10）、column/disc 边数（8/24）、rock 细分 0–2（默认 1）。' },
        seed: { type: 'integer', description: 'rock 的确定性随机种子，默认 1。' },
        add_collider: { type: 'boolean', description: 'add_object/add_objects 单项是否加碰撞体：有 mesh_path 加 MeshCollider；其他空对象加 BoxCollider；基础几何体自带碰撞体。' },
        canvas_path: { type: 'string', description: 'add_ui_element 的目标 Canvas 对象路径（如 Canvas 或 HUD/Canvas）；get_ui_layout 可选的 Canvas 路径过滤，省略返回场景全部 Canvas。' },
        ui_sort_order: { type: 'integer', minimum: -32768, maximum: 32767, description: 'create_ui_canvas 的 Canvas.sortingOrder，默认 0。' },
        ui_pixel_perfect: { type: 'boolean', description: 'create_ui_canvas 是否开启 Canvas.pixelPerfect，默认 false。' },
        ui_event_system: { type: 'boolean', description: 'create_ui_canvas 是否确保场景存在 EventSystem + StandaloneInputModule，默认 true（已有 EventSystem 时复用，不重复创建）。' },
        ui_scale_mode: { type: 'string', enum: UI_SCALE_MODES, description: 'create_ui_canvas 的 CanvasScaler 缩放模式：constant_pixel_size（默认）或 scale_with_screen_size。' },
        ui_scale_factor: { type: 'number', minimum: 0.01, maximum: 100, description: 'constant_pixel_size 模式的 CanvasScaler.scaleFactor（0.01–100，默认 1）；scale_with_screen_size 模式不接受此字段。' },
        ui_reference_resolution: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 16384 }, minItems: 2, maxItems: 2, description: 'scale_with_screen_size 模式的参考分辨率 [w,h]（正整数 1–16384，默认 [1920,1080]）；constant_pixel_size 模式不接受。' },
        ui_match_width_or_height: { type: 'number', minimum: 0, maximum: 1, description: 'scale_with_screen_size 模式的 CanvasScaler.matchWidthOrHeight（0–1，默认 0.5）；constant_pixel_size 模式不接受。' },
        elements: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description: 'add_ui_element 的批量 UI 元素清单：按顺序创建，父级可为 canvas_path、场景中已有元素或本批靠前的元素；整批校验失败不保存，只保存一次；同名路径不得与已有或本批重复。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'type'],
            properties: {
              name: { type: 'string', minLength: 1, maxLength: 128, description: 'UI 对象名（非空，不能包含 / 或 \\，也不能是 . 或 ..）。' },
              type: { type: 'string', enum: UI_ELEMENT_TYPES, description: 'empty（仅 RectTransform）/ panel（Image）/ image（Image）/ text（Text + 内置字体）/ button（Image + Button，targetGraphic 为自身 Image）。' },
              parent: { type: 'string', description: '父对象完整路径；省略或空串挂到 canvas_path，否则必须位于 canvas_path 下且是已有或本批靠前的 RectTransform。' },
              anchor_preset: { type: 'string', enum: UI_ANCHOR_PRESETS, description: '9 点锚点预设或 stretch（拉伸铺满），默认 middle_center；center 可作 middle_center 别名。' },
              anchor_min: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 2, maxItems: 2, description: '自定义 anchorMin [x,y]（0–1），覆盖预设；必须不大于 anchor_max。' },
              anchor_max: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 2, maxItems: 2, description: '自定义 anchorMax [x,y]（0–1），覆盖预设；必须不小于 anchor_min。' },
              pivot: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 2, maxItems: 2, description: 'pivot [x,y]（0–1）；省略时使用锚点预设对应 pivot，stretch 为 [0.5,0.5]。' },
              anchored_position: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'anchoredPosition [x,y]，默认 [0,0]。' },
              size_delta: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'sizeDelta [w,h]；省略时 stretch 或任一轴跨锚点为 [0,0]，否则 [100,100]。' },
              color: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 3, maxItems: 4, description: 'Graphic 颜色 RGB/RGBA（0–1，默认白色）；仅 panel/image/text/button 支持。' },
              raycast_target: { type: 'boolean', description: 'Graphic.raycastTarget；仅带 Graphic 的元素支持，text 默认 false、panel/image/button 默认 true。' },
              text: { type: 'string', maxLength: 2000, description: 'text 元素的显示文本，默认 "Text"；仅 text 支持。' },
              font_size: { type: 'integer', minimum: 1, maximum: 512, description: 'text 元素字号（1–512，默认 24）；仅 text 支持。' },
              alignment: { type: 'string', enum: UI_ALIGNMENTS, description: 'text 元素的 TextAnchor 对齐方式，默认 middle_center；仅 text 支持。' },
              interactable: { type: 'boolean', description: 'button 元素的 Button.interactable，默认 true；仅 button 支持。' },
              layout: {
                type: 'object',
                additionalProperties: false,
                required: ['type'],
                description: '可选布局组：horizontal / vertical / grid；padding 顺序 [left,right,top,bottom]，horizontal/vertical 的 spacing 为单个数字，grid 的 spacing 为 [x,y]、cell_size 为 [w,h]。',
                properties: {
                  type: { type: 'string', enum: UI_LAYOUT_TYPES, description: '布局组类型：horizontal / vertical / grid。' },
                  padding: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 4096 }, minItems: 4, maxItems: 4, description: '内边距 [left,right,top,bottom]（非负整数，默认全 0）。' },
                  spacing: { oneOf: [{ type: 'number', minimum: 0, maximum: 10000 }, { type: 'array', items: { type: 'number', minimum: 0, maximum: 10000 }, minItems: 2, maxItems: 2 }], description: 'horizontal/vertical 为单个间距数字；grid 为 [x,y] 两数字间距。' },
                  cell_size: { type: 'array', items: { type: 'number', minimum: 0.01, maximum: 100000 }, minItems: 2, maxItems: 2, description: '仅 grid：单元格 [w,h]（默认 [100,100]）。' },
                  child_alignment: { type: 'string', enum: UI_ALIGNMENTS, description: '子元素对齐方式，默认 upper_left。' },
                  constraint: { type: 'string', enum: UI_LAYOUT_CONSTRAINTS, description: '仅 grid：约束模式 flexible / fixed_column_count / fixed_row_count，默认 flexible。' },
                  constraint_count: { type: 'integer', minimum: 1, maximum: 100, description: '仅 grid：固定行列数（1–100，默认 2）。' },
                  child_control_width: { type: 'boolean', description: '仅 horizontal/vertical：LayoutGroup.childControlWidth，默认 false。' },
                  child_control_height: { type: 'boolean', description: '仅 horizontal/vertical：LayoutGroup.childControlHeight，默认 false。' },
                  child_force_expand_width: { type: 'boolean', description: '仅 horizontal/vertical：LayoutGroup.childForceExpandWidth，默认 false。' },
                  child_force_expand_height: { type: 'boolean', description: '仅 horizontal/vertical：LayoutGroup.childForceExpandHeight，默认 false。' },
                },
              },
            },
          },
        },        timeout_ms: { type: 'integer', description: '等待编辑器进程的上限毫秒，默认 180000，最大 300000。' },
      },
      required: ['action'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const project = readProject(a.workspace)
      // 写项目的动作执行前自动留一份快照（只读动作不触发）。
      if (!READ_ONLY_EDITOR_ACTIONS.has(a.action)) {
        autoSnapshot(a.workspace, { reason: `tool:game_unity_editor:${a.action}`, summary: `游戏编辑器动作 ${a.action} 执行前的自动快照` })
      }
      const result = await runUnityEditorAction(project, a.workspace, a, { timeout_ms: a.timeout_ms })
      return formatEditorResult(result)
    },
  },
  {
    name: 'game_unity_diagnose',
    description: '读取 Unity 后台任务日志和本次 EditMode/PlayMode 测试 XML，输出结构化诊断：编译错误的文件/行号/错误码、失败测试及堆栈顶部、测试通过/失败统计、测试平台校验与构建错误信号。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        job_id: { type: 'string', description: '要诊断的 job id；省略时诊断最近一个后台任务。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const diag = diagnoseUnityJob(a.workspace, a.job_id)
      return formatDiagnosis(diag)
    },
  },
  {
    name: 'game_art_inspect',
    description: '只读检查美术资产管线：Unity 工程里的模型/程序化网格/贴图（含尺寸与导入预算）/音频/材质数量，以及 ArtIncoming/ 待导入目录、类型支持、超大文件、许可台账提醒，并给出程序化网格、用户导入、CC0、Blender 与 Sculta 路线建议。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        incoming_dir: { type: 'string', description: '用户导入目录，相对 workspace，默认 ArtIncoming。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return formatArtInspection(inspectArtAssets({ workspace: a.workspace, incoming_dir: a.incoming_dir }))
    },
  },
  {
    name: 'game_sculta_status',
    description: '检查可选的外部 3D 硬表面低模生成器 Sculta 是否可用：原生二进制（SCULTA_BIN / sculta_bin / PATH）必须通过 --version 报告固定支持版本 0.4.7，否则不使用（PATH 中不兼容时会回退 npx；显式指定的不兼容二进制直接报错）；没有兼容原生二进制时检查 Node 自带的 npx（按需运行固定版本 sculta-3d@0.4.7）。Sculta 为 GPL-3.0-or-later；Game Harness 只推荐下载并在运行时作为独立进程调用，不安装、不捆绑、不复制其源码或二进制。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        sculta_bin: { type: 'string', description: '可选：原生 sculta 可执行文件的绝对路径（或 .js/.mjs shim）。省略时读 SCULTA_BIN 环境变量、PATH 中的 sculta，或回退 npx。' },
        check_version: { type: 'boolean', description: '是否额外运行 --version 并核对输出；原生二进制在检测阶段已强制核对 0.4.7。默认 false（首次通过 npx 可能联网下载）。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const status = await getScultaStatus({
        workspace: a.workspace,
        sculta_bin: a.sculta_bin,
        check_version: a.check_version === true,
      })
      return formatScultaStatus(status)
    },
  },
  {
    name: 'game_sculta_generate',
    description: `可选：调用外部 Sculta（GPL-3.0-or-later，独立进程，不随 Game Harness 分发）由声明式 Sculta-Pipe 脚本生成硬表面低模。内置硬表面道具配方（recipe，模板脚本 MIT）：${scultaRecipeHint()}；也可传 script / script_path 自定义。默认通过 npx -y sculta-3d@0.4.7（或用户原生 sculta 二进制）执行 eval --strict --json；校验水密/几何统计后写出源脚本、OBJ、预览 PNG、诊断 JSON 到 SourceArt/Sculta，并复制 OBJ 到 UnityProject/Assets/Art/Sculta（可关闭）。OBJ 不含 UV/法线，只适合纯色/低模原型；默认 Z-up，脚本用 align(z, min, 0) 贴地，放进 Unity 时旋转 X=-90°。`,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        name: { type: 'string', description: '输出名称：1–64 位字母/数字/下划线/连字符，以字母或数字开头，例如 Crate；只传 recipe 时可省略，默认取 recipe 名。' },
        recipe: { type: 'string', description: `内置道具配方：${scultaRecipeHint()}；与 script、script_path 三选一。尺寸见 templates/sculta-props/README.md。` },
        script: { type: 'string', description: 'Sculta-Pipe 脚本内容，与 recipe、script_path 三选一。' },
        script_path: { type: 'string', description: '已有 .sculta 脚本路径（必须在当前 workspace 内，允许相对路径或 workspace 内的绝对路径；只接受 .sculta 后缀），与 recipe、script 三选一。' },
        source_dir: { type: 'string', description: '源文件和预览输出目录，相对 workspace；默认 SourceArt/Sculta。' },
        strict: { type: 'boolean', description: '是否传 --strict（默认 true，要求水密/流形校验通过）。' },
        preview: { type: 'boolean', description: '是否渲染四视图预览 PNG（默认 true）。' },
        include_glb: { type: 'boolean', description: '是否额外输出 GLB 到 SourceArt（默认 false；Unity 默认不能直接导入 GLB，需 glTFast）。' },
        import_to_unity: { type: 'boolean', description: '是否把 OBJ 复制到 UnityProject/Assets/Art/Sculta；默认 true（找不到 Unity 工程时仅提醒）。' },
        overwrite: { type: 'boolean', description: '是否允许覆盖同名既有产物（SourceArt/Sculta 与 Unity Assets/Art/Sculta）；默认 false，存在目标时拒绝并列出文件；显式 true 时先备份为同目录 .bak-<时间戳> 再写入，并备份移除本次未生成的旧预览/GLB。' },
        sculta_bin: { type: 'string', description: '可选：原生 sculta 可执行文件路径（或 .js/.mjs shim），必须报告版本 0.4.7；省略时自动检测（不兼容的 PATH 二进制会回退 npx）。' },
        timeout_ms: { type: 'integer', description: '生成超时毫秒，默认 120000，最大 300000。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = await generateWithSculta({
        workspace: a.workspace,
        name: a.name,
        recipe: a.recipe,
        script: a.script,
        script_path: a.script_path,
        source_dir: a.source_dir,
        strict: a.strict,
        preview: a.preview,
        include_glb: a.include_glb,
        import_to_unity: a.import_to_unity,
        overwrite: a.overwrite,
        sculta_bin: a.sculta_bin,
        timeout_ms: a.timeout_ms,
      })
      return formatScultaResult(result)
    },
  },
  {
    name: 'game_rea_analyze_reference',
    description: '用 REA 静态分析一个你拥有合法授权的本地 JavaScript 应用目录（或 .asar 文件），生成 evidence.json、summary.json、rea-summary.md（文件清单、模块依赖、函数源位置、静态未知项与局限），供 AI 写行为规格与验收用例。默认使用 rea-agents@6.0.0（适配本机 Node 22.23.2）。不复制参考源码/素材，不用于绕过付费、会员、广告或 DRM。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        reference: { type: 'string', description: '有合法分析授权的本地 JS 应用目录（相对 workspace 或绝对路径）或 .asar 文件。' },
        authorized: { type: 'boolean', description: '必须显式为 true：确认你拥有分析该参考程序的合法授权，且只用于提炼行为规格与验收用例。' },
        output_dir: { type: 'string', description: '可选输出目录（相对 workspace 或绝对路径），不能在参考程序目录内部；默认 .game-harness/rea/<名称>。' },
        timeout_ms: { type: 'integer', description: 'REA 分析超时毫秒，默认 180000，最大 600000。' },
      },
      required: ['reference', 'authorized'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = await analyzeJsReference({
        workspace: a.workspace,
        reference: a.reference,
        authorized: a.authorized === true,
        output_dir: a.output_dir,
        timeout_ms: a.timeout_ms,
      })
      const d = result.digest
      return [
        `REA 证据摘要已生成：${d.subject.name || a.reference}`,
        `输出目录：${result.outputDir}`,
        `证据：${result.evidencePath}`,
        `摘要：${result.markdownPath}`,
        `REA 包：${d.rea_package}；证据 provider：${d.provider.id || '未知'} v${d.provider.version || '?'}`,
        `函数 ${d.stats.functions} 个；模块依赖 ${d.dependencies.length} 条；静态未知项 ${d.stats.static_unknowns} 条`,
        '下一步：阅读 rea-summary.md，把行为规则写入 docs/rea/BEHAVIOR_SPEC.md 与 ACCEPTANCE_CASES.md，并用自有测试验证；不要复制参考源码或素材。',
      ].join('\n')
    },
  },
  {
    name: 'game_reference_study',
    description: '拆解一个你有合法授权的参考游戏/应用，回答“它是怎么做出来的”：Unity 工程 → C# 类/模块/场景/资源/设计信号静态拆解；Unity Mono 构建 → 调用 REA 6.0.0 inspect-managed-artifact/members 产出托管程序集类型/方法/字段证据；JS 应用 → REA 应用图；APK → 只读容器/AndroidManifest/引擎指纹（Unity IL2CPP/Mono、Cocos2d-x 等）/程序集名称/资源体积清点。生成 REFERENCE_STUDY.md 与 study.json（含拆解清单），用于写自己的 BEHAVIOR_SPEC 与验收用例。不复制源码/素材，不做破解、去 DRM、加密容器解包或资源提取；IL2CPP 不脱壳、不反编译。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        reference: { type: 'string', description: '有合法分析授权的参考对象目录/文件（相对 workspace 或绝对路径）：Unity 工程目录、Unity Mono 构建目录、本地 JS 应用目录/.asar，或 .apk 文件（只做静态清点，不反编译/不脱壳）。' },
        authorized: { type: 'boolean', description: '必须显式为 true：确认你拥有/获授权分析该参考对象，且只用于学习结构、提炼行为规格与验收用例。' },
        output_dir: { type: 'string', description: '可选输出目录（相对 workspace 或绝对路径），不能在参考对象内部；默认 .game-harness/reference/<名称>。' },
        timeout_ms: { type: 'integer', description: '单个 REA 命令超时毫秒，默认 180000，最大 600000。' },
      },
      required: ['reference', 'authorized'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = await studyReference({
        workspace: a.workspace,
        reference: a.reference,
        authorized: a.authorized === true,
        output_dir: a.output_dir,
        timeout_ms: a.timeout_ms,
      })
      const s = result.study
      const lines = [
        `参考拆解已生成：${s.subject_name}（${s.kind}）`,
        `输出目录：${result.outputDir}`,
        `拆解报告：${result.markdownPath}`,
        `结构化数据：${result.studyPath}`,
      ]
      if (s.kind === 'unity-project') {
        lines.push(`类 ${s.source.class_summary.total} 个（MonoBehaviour ${s.source.class_summary.monobehaviours} / ScriptableObject ${s.source.class_summary.scriptableobjects}）；脚本 ${s.source.counts.scripts}；场景 ${s.source.counts.scenes}；预制体 ${s.source.counts.prefabs}；设计信号 ${s.source.patterns.length} 类`)
      } else if (s.kind === 'unity-build') {
        const ok = s.build.assemblies.filter(x => x.status === 'ok')
        const types = ok.reduce((sum, x) => sum + (x.members?.user_types_count || 0), 0)
        const methods = ok.reduce((sum, x) => sum + (x.members?.methods || 0), 0)
        lines.push(`REA 托管分析：${ok.length}/${s.build.assemblies.length} 个程序集成功；用户类型 ${types} 个；方法 ${methods} 个${s.build.il2cpp ? '；检测到 IL2CPP（未脱壳）' : ''}`)
        if (result.rawDir) lines.push(`原始 REA 证据：${result.rawDir}`)
      } else if (s.kind === 'javascript-app') {
        lines.push(`函数 ${s.js.stats.functions} 个；依赖 ${s.js.dependencies.length} 条；静态未知项 ${s.js.stats.static_unknowns} 条`)
      } else if (s.kind === 'apk') {
        const a = s.apk
        const e = a.engine
        lines.push(`APK 静态清点：${e.name}${e.backend ? `（${e.backend}）` : ''}${e.unity_version ? ` · Unity ${e.unity_version}` : ''}${e.metadata_version ? ` · IL2CPP 元数据 v${e.metadata_version}` : ''}`)
        lines.push(`包名 ${a.android.package_name || '未知'}；程序集 ${a.script_assemblies.count} 个；assets ${a.assets.file_count} 个文件约 ${(a.assets.total_bytes / 1048576).toFixed(1)} MB；解压总量约 ${(a.zip.total_uncompressed_bytes / 1048576).toFixed(1)} MB`)
        lines.push('说明：APK 仅做只读静态清点；不反编译、不脱壳、不提取或复制素材/代码，不绕过付费/广告/授权/DRM。')
      }
      if (s.warnings?.length) lines.push(`提醒：${s.warnings.slice(0, 4).join('；')}`)
      lines.push('下一步：按 REFERENCE_STUDY.md 的拆解清单写自己的 BEHAVIOR_SPEC.md 与 ACCEPTANCE_CASES.md，再用自有工程和测试实现；不要复制参考源码、素材或内部命名。')
      return lines.join('\n')
    },
  },
  {
    name: 'game_task_create',
    description: '创建一个带验收标准的开发任务。guided 模式下一次只把一个 P0 设为 doing。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        title: { type: 'string', description: '任务标题。' },
        description: { type: 'string', description: '任务说明（改哪里、为什么）。' },
        acceptance: { type: 'string', description: '可观察的验收标准（测试断言/行为/日志）。' },
        area: { type: 'string', enum: TASK_AREAS, description: '任务领域，默认 code。' },
        priority: { type: 'string', enum: PRIORITIES, description: '优先级，默认 P1。' },
      },
      required: ['title'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return `已创建任务。\n${formatTask(createTask(a.workspace, a))}`
    },
  },
  {
    name: 'game_task_update',
    description: '更新任务状态/验收/备注/证据。标为 done 前必须提供已验证的 evidence：包含真实 job id，由工具回查 jobs/*.json 的签名、状态/退出码、日志与测试 XML 摘要，校验时效与复用；验收文本提到 EditMode/PlayMode 时必须有对应平台且 XML 全部通过的测试证据，只写测试则任一平台通过即可（free 模式同样要求）。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: '任务 ID，例如 T1。' },
        status: { type: 'string', enum: TASK_STATUSES, description: '任务状态。' },
        title: { type: 'string' },
        acceptance: { type: 'string' },
        area: { type: 'string', enum: TASK_AREAS },
        priority: { type: 'string', enum: PRIORITIES },
        note: { type: 'string', description: '追加备注；guided 模式下 blocked 时必填。' },
        evidence: { type: 'string', description: '追加已验证证据，必须包含真实 job id（格式 job-xxxx-xxxx），例如 "job-xxxx-xxxx passed；EditMode 7/7 通过" 或 "job-xxxx-xxxx passed；PlayMode 2/2 通过"；需通过签名、时效、复用与测试 XML 回查，验收指定的测试平台缺证据会被拒绝。' },
      },
      required: ['id'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      // AI 一轮动手的信号：任务开始（status → doing）前自动留一份快照。
      if (a.status === 'doing') {
        autoSnapshot(a.workspace, { reason: `task:start:${a.id}`, summary: `开始任务 ${a.id} 之前的自动快照` })
      }
      return `任务已更新。\n${formatTask(updateTask(a.workspace, a.id, a))}`
    },
  },
  {
    name: 'game_task_list',
    description: '列出项目任务，可按状态过滤。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        status: { type: 'string', enum: TASK_STATUSES, description: '可选状态过滤。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const tasks = listTasks(a.workspace, a.status)
      if (tasks.length === 0) return a.status ? `没有 ${a.status} 状态的任务。` : '当前没有任务。'
      return tasks.map(formatTask).join('\n\n')
    },
  },
  {
    name: 'game_gate_set',
    description: '更新阶段门状态（G0–G5）。guided 模式下设为 passed 需要已验证的 evidence（含真实 job id 且通过回查）；free 模式可省略证据，但一旦提供 evidence 同样会回查。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', enum: GATES.map(g => g.id), description: '阶段门 ID，例如 G0。' },
        status: { type: 'string', enum: GATE_STATUSES, description: '阶段门状态。' },
        evidence: { type: 'string', description: '证据说明，必须包含真实 job id（如 job-xxxx-xxxx）；工具回查签名、状态/退出码、日志/测试 XML 摘要与时效，不符即拒。' },
      },
      required: ['id', 'status'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return summarizeProject(setGate(a.workspace, a.id, a.status, a.evidence), listTasks(a.workspace))
    },
  },
  {
    name: 'game_preset_run',
    description: '启动受控的 Unity 后台任务预设：unity_compile、unity_editmode_tests、unity_playmode_tests、unity_build_windows、unity_open。启动互斥只锁 harness 自己发起的引擎预设/桥任务，game_custom_run 直接调 Unity 不受该锁约束；返回 job id 后用 game_job_status / game_job_wait / game_job_log 查看真实结果。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        preset: { type: 'string', enum: PRESETS, description: '要运行的预设。' },
        timeout_ms: { type: 'integer', description: '任务超时毫秒，超时终止进程树并标为 timed_out；0 表示不设超时；省略时批量任务默认 30 分钟，unity_open 不设超时。' },
      },
      required: ['preset'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const project = readProject(a.workspace)
      if (a.preset === 'unity_build_windows') {
        ensureUnityBuildScript(project, resolveWorkspace(a.workspace))
      }
      const spec = buildPresetCommand(project, resolveWorkspace(a.workspace), a.preset)
      if (a.timeout_ms !== undefined) {
        if (!Number.isFinite(Number(a.timeout_ms)) || Number(a.timeout_ms) < 0) {
          throw Object.assign(new Error('timeout_ms 必须是非负整数'), { code: 'INVALID_INPUT' })
        }
        spec.timeout_ms = Number(a.timeout_ms)
      } else if (spec.timeout_ms === undefined && a.preset !== 'unity_open') {
        spec.timeout_ms = 30 * 60 * 1000
      }
      const job = startJob(a.workspace, spec)
      return `${formatJob(job)}\n\n任务已在后台启动。稍后调用 game_job_status 或 game_job_wait 读取真实结果；可用 game_job_cancel 取消。`
    },
  },
  {
    name: 'game_custom_run',
    description: '强代理/自定义流程的逃生口：在后台启动任意命令（不设白名单），保留 job 日志、pid、超时与取消能力。command 直接启动，不经过 shell；需要 shell 时可用 cmd /c 或 powershell。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        command: { type: 'string', description: '可执行文件或命令，例如 node、dotnet、powershell。' },
        args: { type: 'array', items: { type: 'string' }, description: '传给命令的参数数组。' },
        label: { type: 'string', description: '任务标签。' },
        cwd: { type: 'string', description: '工作目录；相对路径按 workspace 解析；省略为 workspace。' },
        env: { type: 'object', additionalProperties: { type: 'string' }, description: '附加环境变量。' },
        timeout_ms: { type: 'integer', description: '任务超时毫秒，超时终止进程树并标为 timed_out；0 表示不设超时；省略默认 30 分钟。' },
      },
      required: ['command'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      readProject(a.workspace)
      const cwd = a.cwd ? pathResolve(a.workspace, a.cwd) : a.workspace
      let timeoutMs = 30 * 60 * 1000
      if (a.timeout_ms !== undefined) {
        if (!Number.isFinite(Number(a.timeout_ms)) || Number(a.timeout_ms) < 0) {
          throw Object.assign(new Error('timeout_ms 必须是非负整数'), { code: 'INVALID_INPUT' })
        }
        timeoutMs = Number(a.timeout_ms)
      }
      const job = startJob(a.workspace, {
        preset: 'custom',
        label: a.label || '自定义命令',
        command: a.command,
        args: a.args || [],
        cwd,
        env: a.env || {},
        timeout_ms: timeoutMs,
      })
      return `${formatJob(job)}\n\n自定义命令已在后台启动。用 game_job_status / game_job_wait / game_job_log 查看结果；可用 game_job_cancel 取消。`
    },
  },
  {
    name: 'game_job_status',
    description: '读取一个后台任务的状态、退出码与关键信息。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: 'job id。' },
      },
      required: ['id'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return formatJob(readJob(a.workspace, a.id))
    },
  },
  {
    name: 'game_job_wait',
    description: '等待一个后台任务结束（最长 300 秒），返回最终状态和日志尾部；比反复轮询 status 更适合 MCP/CLI。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: 'job id。' },
        timeout_ms: { type: 'integer', description: '等待上限，默认 120000，最大 300000。' },
      },
      required: ['id'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const timeout = Math.max(1000, Math.min(Number(a.timeout_ms) || 120000, 300000))
      const job = await waitForJob(a.workspace, a.id, { timeoutMs: timeout, intervalMs: 250 })
      const note = job.status === 'running' ? '\n\n仍在运行（等待超时）；可再次调用 game_job_wait 或 game_job_status。' : ''
      return `${formatJob(job)}${note}\n\n--- log tail ---\n${readJobLog(a.workspace, a.id, 25) || '（日志为空）'}`
    },
  },
  {
    name: 'game_job_log',
    description: '读取一个后台任务日志的尾部内容。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: 'job id。' },
        tail: { type: 'integer', description: '读取最后多少行，默认 80，最大 500。' },
      },
      required: ['id'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const job = readJob(a.workspace, a.id)
      const log = readJobLog(a.workspace, a.id, a.tail ?? 80)
      return `${formatJob(job)}\n\n--- log tail ---\n${log || '（日志为空）'}`
    },
  },
  {
    name: 'game_job_cancel',
    description: '取消一个正在运行的后台任务：写入取消请求、终止进程树并释放 Unity 启动锁；任务状态变为 cancelled。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: 'job id。' },
      },
      required: ['id'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const job = await cancelJob(a.workspace, a.id)
      const note = job.status === 'running'
        ? '\n\n取消请求已发送，但进程尚未退出；可再次调用 game_job_cancel 或查看 game_job_status。'
        : (job.status === 'cancelled' ? '\n\n任务已取消。' : `\n\n任务当前状态为 ${job.status}，无需取消。`)
      return `${formatJob(job)}${note}`
    },
  },
  {
    name: 'game_jobs_list',
    description: '列出最近的后台任务（默认 20 条，最多 200 条），用于恢复上下文或查看历史验证记录。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        limit: { type: 'integer', description: '返回条数，默认 20。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const jobs = listJobs(a.workspace, a.limit ?? 20)
      if (jobs.length === 0) return '还没有后台任务。'
      return jobs.map(job => `${job.id} · ${job.status}${job.exit_code === null || job.exit_code === undefined ? '' : ` (exit=${job.exit_code})`} · ${job.preset} · ${job.label} · pid=${job.pid || '-'} · ${job.started_at}`).join('\n')
    },
  },
  {
    name: 'game_playtest_add',
    description: '追加一条试玩记录到 docs/qa/PLAYTESTS.md（G3 需要至少 5 条），并同步写入结构化记录 .game-harness/playtests.json。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        fun_score: { type: 'integer', description: '好玩程度 1–5。' },
        build: { type: 'string', description: '构建/版本标识。' },
        job_id: { type: 'string', description: '相关 job id（可选）。' },
        worked: { type: 'string', description: '玩得下去的部分。' },
        confusion: { type: 'string', description: '困惑/卡住的地方。' },
        next_action: { type: 'string', description: '下一步修改动作。' },
        minutes: { type: 'number', description: '可选：这次玩了多久（分钟）。' },
        bored: { type: 'string', description: '可选：哪里无聊或太难。' },
        date: { type: 'string', description: '日期 YYYY-MM-DD，默认今天。' },
      },
      required: ['fun_score'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = addPlaytest(a.workspace, a)
      return `已记录试玩（fun ${result.fun_score}/5，${result.playtest.id}）。\n文件：${result.file}${result.entry}`
    },
  },
  {
    name: 'game_playtest_record',
    description: '记一条结构化试玩（studio 四问格式）到 .game-harness/playtests.json：{fun 1–5, minutes, stuck 哪里卡住, bored 哪里无聊或太难, wish 最想改的一件事, note, build_label, seq 对应版本号}。不传 seq 时默认对应当前最新版本并回填该版本的 playtest_id。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        fun: { type: 'integer', description: '好玩吗？1–5。' },
        minutes: { type: 'number', description: '这次玩了多久（分钟，0–600）。' },
        stuck: { type: 'string', description: '哪里卡住了。' },
        bored: { type: 'string', description: '哪里无聊或太难。' },
        wish: { type: 'string', description: '最想改的一件事。' },
        note: { type: 'string', description: '补充备注。' },
        build_label: { type: 'string', description: '构建/版本标识（人话），默认“第 N 版”。' },
        seq: { type: 'integer', description: '对应版本号（可选）。' },
      },
      required: ['fun'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const input = { ...a }
      if (!input.build_label && input.seq !== undefined) input.build_label = `第 ${input.seq} 版`
      const record = recordPlaytest(a.workspace, input)
      return `已记录试玩 ${record.id}（第 ${record.seq} 版 · 好玩 ${record.fun}/5）。`
    },
  },
  {
    name: 'game_version_add',
    description: '写一条版本摘要（AI 每轮收尾必须写 1–3 条“玩家能感觉到”的变更）：{title, summary: 1–3 条人话}。自动创建对应快照并把 snapshot_id 记进 .game-harness/versions.json，返回第几版、快照号，以及和上一版的 diff。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        title: { type: 'string', description: '这一版的一句话标题（人话）。' },
        summary: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3, description: '1–3 条玩家能感觉到的变更，例如“怪物更凶了，第 2 关开始会有两只重甲兽”。' },
        playtest_id: { type: 'string', description: '可选：关联的试玩记录 id。' },
        snapshot_id: { type: 'integer', description: '可选：手动指定快照号；省略时自动创建快照。' },
      },
      required: ['title', 'summary'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const version = await addVersion(a.workspace, { title: a.title, summary: a.summary, playtest_id: a.playtest_id, snapshot_id: a.snapshot_id })
      const diff = diffVersions(a.workspace, version.seq)
      const snapNote = version.auto_snapshot ? `已自动存为第 ${version.snapshot_id} 版快照` : `关联快照 ${version.snapshot_id}`
      return `已记录第 ${version.seq} 版「${version.title}」· ${snapNote}\n${version.summary.map(line => `  · ${line}`).join('\n')}${diff ? `\n\n与上一版对比：\n${diff.text}` : ''}`
    },
  },
  {
    name: 'game_version_list',
    description: '列出所有版本摘要（第几版、标题、1–3 条变更、快照号、关联试玩）。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const versions = listVersions(a.workspace)
      if (!versions.length) return '还没有版本记录。'
      return versions.map(formatVersion).join('\n')
    },
  },
  {
    name: 'game_content_validate',
    description: '校验数据驱动的内容文件：割草幸存者 survivor-content.json、塔防切片 tower-content.json 或 GridRun（回归夹具）grid-content.json。不传 path 时自动找工程里的内容文件（存在多个就都校验）；传 path 时按文件内容自动识别。校验字段、范围、引用、重复键与跨字段约束，对应同目录 *.schema.json；规则与模板里的 C# 解析器一致，通过后改 JSON 就能改玩法数值、不用改规则代码。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        path: { type: 'string', description: '可选内容文件路径（绝对路径或相对 workspace）；省略时自动找 Unity 工程里的 survivor-content.json / tower-content.json / grid-content.json。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const options = a.path ? { path: a.path } : {}
      const sniffTower = (file) => {
        try {
          const data = JSON.parse(fs.readFileSync(file, 'utf8'))
          return data && typeof data === 'object' && !Array.isArray(data) && data.map && Array.isArray(data.map.waypoints) && Array.isArray(data.towers)
        } catch { return /tower-content/i.test(path.basename(file)) }
      }
      const sniffSurvivor = (file) => {
        try {
          const data = JSON.parse(fs.readFileSync(file, 'utf8'))
          return data && typeof data === 'object' && !Array.isArray(data) && (Array.isArray(data.waves) || Array.isArray(data.weapons)) && !Array.isArray(data.floors) && !data.map
        } catch { return /survivor-content/i.test(path.basename(file)) }
      }
      if (a.path) {
        const file = resolveContentPath(a.workspace, options)
        if (sniffTower(file)) {
          const schema = resolveTowerContentSchemaPath(a.workspace, options)
          return formatTowerContentValidation(validateTowerContentFile(file), { file, schema: fs.existsSync(schema) ? schema : undefined })
        }
        if (sniffSurvivor(file)) {
          const schema = resolveSurvivorContentSchemaPath(a.workspace, options)
          return formatSurvivorContentValidation(validateSurvivorContentFile(file), { file, schema: fs.existsSync(schema) ? schema : undefined })
        }
        const schema = resolveContentSchemaPath(a.workspace, options)
        return formatContentValidation(validateGridContentFile(file), { file, schema: fs.existsSync(schema) ? schema : undefined })
      }
      const gridFile = resolveContentPath(a.workspace, {})
      const survivorFile = resolveSurvivorContentPath(a.workspace, {})
      const towerFile = resolveTowerContentPath(a.workspace, {})
      const gridExists = fs.existsSync(gridFile)
      const survivorExists = fs.existsSync(survivorFile)
      const towerExists = fs.existsSync(towerFile)
      if (!gridExists && !survivorExists && !towerExists) {
        throw new GameHarnessError(`没有找到内容文件：${gridFile}、${survivorFile} 或 ${towerFile}（可以用 path 指定）`, 'CONTENT_FILE_MISSING')
      }
      const reports = []
      if (gridExists) {
        const schema = resolveContentSchemaPath(a.workspace, {})
        reports.push(formatContentValidation(validateGridContentFile(gridFile), { file: gridFile, schema: fs.existsSync(schema) ? schema : undefined }))
      }
      if (survivorExists) {
        const schema = resolveSurvivorContentSchemaPath(a.workspace, {})
        reports.push(formatSurvivorContentValidation(validateSurvivorContentFile(survivorFile), { file: survivorFile, schema: fs.existsSync(schema) ? schema : undefined }))
      }
      if (towerExists) {
        const schema = resolveTowerContentSchemaPath(a.workspace, {})
        reports.push(formatTowerContentValidation(validateTowerContentFile(towerFile), { file: towerFile, schema: fs.existsSync(schema) ? schema : undefined }))
      }
      return reports.join('\n\n')
    },
  },
  {
    name: 'game_context_export',
    description: '可选导出紧凑项目上下文包（.game-harness/context/project-context.json 与 .md）：项目/阶段门/任务、Unity inspect 摘要、grid-content 摘要、最近 job、文档清单与下一步建议。只读采集，方便强 AI 快速导航；它不限制强 AI 直接读写工程或调用其他工具（write=false 时只返回 Markdown 不落盘）。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        max_items: { type: 'integer', description: '每类列表最多展示条数，1–100，默认 20。' },
        write: { type: 'boolean', description: '是否写入 .game-harness/context/；默认 true，false 只返回 Markdown 快照。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = exportProjectContext(a.workspace, { max_items: a.max_items, write: a.write !== false })
      if (!result.written) return result.markdown
      return formatContextExport(result)
    },
  },
  {
    name: 'game_snapshot_create',
    description: '给当前项目存一份快照（存档）：把项目源与账本复制到 .game-harness/snapshots/<seq>/，不包含 Library/Temp/Logs/Builds/node_modules 等大目录。返回版本号、文件数、大小与摘要。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        reason: { type: 'string', description: '快照原因，例如 ai-round / 改数值前 / 手动。' },
        summary: { type: 'string', description: '一句话说明这一版是什么。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const record = createSnapshot(a.workspace, { reason: a.reason || 'manual', summary: a.summary || '' })
      return formatSnapshotRecord(record)
    },
  },
  {
    name: 'game_snapshot_list',
    description: '列出项目所有快照（版本存档）：版本号、时间、原因、说明、文件数、大小、摘要。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return formatSnapshotList(listSnapshots(a.workspace))
    },
  },
  {
    name: 'game_snapshot_restore',
    description: '把项目文件回退到某一版快照。必须显式传 confirm: true 才会执行；回退前会自动给当前状态另存一份“回退前”快照。目标快照缺失或摘要不一致时报错并保持当前项目不变。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        seq: { type: 'integer', description: '要回退到的快照版本号。' },
        confirm: { type: 'boolean', description: '显式确认：只有 true 才会真的覆盖当前项目文件。' },
      },
      required: ['seq', 'confirm'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      if (a.confirm !== true) {
        throw new GameHarnessError('回退快照会覆盖当前项目文件；请显式传 confirm: true 确认后再执行', 'CONFIRM_REQUIRED')
      }
      const result = restoreSnapshot(a.workspace, a.seq)
      return `已回退到第 ${result.restored.seq} 版快照（${result.restored.file_count} 个文件，摘要 ${result.digest.slice(0, 12)}… 校验一致）。\n回退前的状态已自动存为第 ${result.before.seq} 版，随时可以再退回去。`
    },
  },
  {
    name: 'game_tune_wave',
    description: INTENT_VERBS.tune_wave.description + ' 塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP, ...INTENT_VERBS.tune_wave.inputSchema.properties },
      required: INTENT_VERBS.tune_wave.inputSchema.required,
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const { workspace: _workspace, ...rest } = a
      return (await runIntent(a.workspace, 'tune_wave', rest, {})).text
    },
  },
  {
    name: 'game_add_tower',
    description: TOWER_INTENT_VERBS.add_tower.description,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP, ...TOWER_INTENT_VERBS.add_tower.inputSchema.properties },
      required: TOWER_INTENT_VERBS.add_tower.inputSchema.required,
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const { workspace: _workspace, ...rest } = a
      return (await runIntent(a.workspace, 'add_tower', rest, {})).text
    },
  },
  {
    name: 'game_add_enemy',
    description: INTENT_VERBS.add_enemy.description,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP, ...INTENT_VERBS.add_enemy.inputSchema.properties },
      required: INTENT_VERBS.add_enemy.inputSchema.required,
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const { workspace: _workspace, ...rest } = a
      return (await runIntent(a.workspace, 'add_enemy', rest, {})).text
    },
  },
  {
    name: 'game_add_upgrade',
    description: INTENT_VERBS.add_upgrade.description,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP, ...INTENT_VERBS.add_upgrade.inputSchema.properties },
      required: INTENT_VERBS.add_upgrade.inputSchema.required,
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const { workspace: _workspace, ...rest } = a
      return (await runIntent(a.workspace, 'add_upgrade', rest, {})).text
    },
  },
  {
    name: 'game_content_knobs',
    description: '打印割草幸存者（新旗舰）的「人话旋钮表」：每个玩家说法（中文字段名）→ survivor-content.json 里的数据字段 → 可调范围 → 默认值（共 39 个旋钮：场地/玩家/武器/敌人/波次/升级）。想改玩法数值但不知道动哪个字段时先看它；改数据优先用意图动词 game_tune_wave / game_add_enemy / game_add_upgrade（自动快照+校验+测试+打包+失败回滚），或直接改 JSON 后调 game_content_validate。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        format: { type: 'string', enum: ['text', 'json'], description: 'text（默认）：Markdown 表格；json：结构化条目（label / path / range / defaultValue / note）。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      return formatSurvivorKnobs({ json: a.format === 'json' })
    },
  },
  {
    name: 'game_round_brief',
    description: '读这一轮开工输入包（v4 闭环入口）：未处理的 Studio inbox 条目、当前版本号与摘要、最新试玩四问、机器人试跑结果（含 pass 与 fresh）、stale 状态，以及可直接粘贴给 AI 的指令。每轮开工先调用它；收尾必须调 game_version_add 并使用 game_inbox_done 把已处理 inbox 标为 done（不删原始记录）。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        format: { type: 'string', enum: ['text', 'json'], description: 'text（默认）返回人话输入包；json 返回结构化 brief。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const brief = buildRoundBrief(a.workspace)
      return a.format === 'json' ? JSON.stringify(brief, null, 2) : formatRoundBrief(brief)
    },
  },
  {
    name: 'game_inbox_done',
    description: '把已处理完的 Studio inbox 条目标为 done：只在 .game-harness/studio/inbox.jsonl 末尾追加 done 标记，不删除原始记录。收尾时必须把这一轮处理过的条目都标掉，未处理的留着下一轮。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 100, description: '要标为 done 的 inbox 编号，例如 ["ib-1","ib-2"]。' },
      },
      required: ['ids'],
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = markInboxDone(a.workspace, a.ids)
      const marked = result.marked.length ? result.marked.join(', ') : '无新标记'
      const already = result.already_done.length ? '（之前已标过：' + result.already_done.join(', ') + '）' : ''
      return '已标为 done：' + marked + already + ' · 还剩 ' + result.pending_count + ' 条未处理；原始记录没有删除。'
    },
  },
  {
    name: 'game_survivor_sim',
    description: '让 3 个固定策略机器人（idle 不走位 / normal 只躲最近敌人 / skilled 绕圈走位）× 10 个固定种子（1..10）× 300 秒跑完割草幸存者矩阵（不打开窗口、不依赖桌面），结果写到 .game-harness/sim/latest.json（schema 2：bots、wave_survival、verdict、content_hash、results_hash）。门槛：idle 死亡中位 20–90 秒；normal 胜率 0.2–0.8 且中位 ≥120 秒；skilled 胜率 ≥0.6；不达标逐条写 failed_rules，同一内容重跑 results_hash 一致。改完数值或加完内容后想知道「这一版达不达标」时用它。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        timeout_ms: { type: 'number', description: '超时毫秒数，默认 600000（10 分钟）。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = await runSimulation(a.workspace, { timeout_ms: a.timeout_ms })
      if (!result.ok) {
        const error = new Error(result.text)
        error.code = 'SIM_FAILED'
        throw error
      }
      return result.text
    },
  },
  {
    name: 'game_tower_sim',
    description: '让 3 个固定策略塔防机器人（idle 不建塔 / normal 买得起就选最便宜的塔按行优先建 / smart 按伤害/冷却/造价选塔并选覆盖路径格最多的格子）× 10 个固定种子（1..10）× 最长 300 秒游戏时间跑完塔防矩阵（不打开窗口、不依赖桌面、只跑纯规则层 TowerRun），结果写到 .game-harness/sim/latest.json（schema 1：template、seeds、max_seconds、bots、verdict、content_hash、source_hash、results_hash）。门槛：idle 必须 0 胜；smart 胜率 ≥0.8；normal 胜率 < smart 胜率；不达标逐条写 failed_rules，同一内容+同一源码重跑 results_hash 一致。改完塔防内容后想知道「这一版达不达标」时用它。',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        timeout_ms: { type: 'number', description: '超时毫秒数，默认 600000（10 分钟）。' },
      },
    },
    async handler(args, ctx) {
      const a = withWorkspace(args, ctx)
      const result = await runTowerSimulation(a.workspace, { timeout_ms: a.timeout_ms })
      if (!result.ok) {
        const error = new Error(result.text)
        error.code = 'SIM_FAILED'
        throw error
      }
      return result.text
    },
  },
]

// Lazy import to avoid shadowing the local path helper name.
import path from 'node:path'
function pathResolve(workspace, target) {
  return path.resolve(resolveWorkspace(workspace), target)
}

export const TOOL_MAP = new Map(tools.map(tool => [tool.name, tool]))

export async function callTool(name, args = {}, ctx = {}) {
  const tool = TOOL_MAP.get(name)
  if (!tool) {
    const error = new Error(`未知工具：${name}。可用工具：${tools.map(t => t.name).join(', ')}`)
    error.code = 'UNKNOWN_TOOL'
    throw error
  }
  return tool.handler(args, ctx)
}

export function listMcpTools() {
  return tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }))
}