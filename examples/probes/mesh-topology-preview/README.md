# Mesh Topology, Preview & Renderer Materials 探针（V0.7.18）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的 `set_mesh_topology`（子网格/拓扑重建）、`capture_preview`（场景与资产预览截图）以及 V0.7.16 的 `get_renderer_materials` / `assign_material`（渲染器材质槽读写）——覆盖混合拓扑写入、全三角形重算法线/切线、越界拒绝不落盘、场景/网格/材质/纹理/无相机场景预览、双材质槽持久化、V0.7.18 的自定义相机/正交取景、预览主光/环境光/透明背景 RGBA，以及 EditMode 测试对网格资产、场景材质槽和生成 PNG 的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/Game/PreviewLab/` 下的网格、场景、贴图与材质只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 程序化网格夹具 | `create_procedural_mesh` 生成 `TopoMesh.asset`（ramp，size `[2,1,1]`）与 `TopoTangent.asset`（ramp，size `[1,1,1]`） | `job-mxzka1fh-a922` exit=0（18 顶点 / 8 三角形，包围盒 2×1×1）；`job-mxzkanq1-8826` exit=0（18 顶点 / 8 三角形，包围盒 1×1×1） |
| 混合拓扑重建 | `set_mesh_topology` 对 `TopoMesh.asset` 写入 6 个子网格：triangles ×2、quads、lines、line_strip、points，共 44 个索引 | `job-mxzkavhw-b6ca` exit=0；输出 6 子网格 / 44 索引，`triangle_count` 为 10（triangles 2+6 与 quads 2 按三角形计），属性保持 `normal, uv0`，未产生切线；各子网格包围盒符合预期 |
| 全三角形重算切线 | `set_mesh_topology` 对 `TopoTangent.asset` 写入 2 个 triangles 子网格（各 12 索引）并传 `recalculate_normals: true`、`recalculate_tangents: true` | `job-mxzkb7cl-ce01` exit=0；2 子网格 / 24 索引，属性由 `normal, uv0` 变为 `normal, tangent, uv0`，切线归一化 |
| 越界拒绝不落盘 | `set_mesh_topology` 对 `TopoMesh.asset` 传入索引 `99`（顶点数 18） | `job-mxzkbjb4-b32a` exit=1：`submeshes[0].indices[2] out of range: 99 (vertex count 18)`，网格文件未变 |
| 场景夹具与预览 | `create_scene` 创建 `PreviewScene.unity`（含默认 Camera/Light），`add_objects` 添加 `HeroCube` / `Ground` / `SmallCube`，再 `capture_preview` 传 `scene_path` | `job-mxzkbvav-b8e6`、`job-mxzkc32a-6e9e` exit=0；`job-mxzkkaw7-5ab4` exit=0，自动选中 `Main Camera`，输出 `Previews/scene.png` 960×540、96833 字节，天空/地面/方块可见 |
| 网格资产预览 | `capture_preview` 传 `asset_path: TopoMesh.asset`（背景 `[0.08,0.1,0.14]`）与 `TopoTangent.asset` | `job-mxzkkjge-69dc` exit=0，`Previews/mesh.png` 512×512、9721 字节；`job-mxzkkrfc-9be4` exit=0，`Previews/mesh-tangent.png` 512×512、10563 字节；两张均为深色背景上的斜坡网格，不再是空白图 |
| 材质资产预览与预制体预览 | `create_material` 生成 `PreviewMat.mat`（Standard，橙色），`capture_preview` 传 `asset_path`；另用 `create_prefab` 从场景 `HeroCube` 生成 `HeroCube.prefab` 并捕捉 | 材质 `job-mxzkdtm6-38c9` 创建、`job-mxzkkzdz-0a63` exit=0，`Previews/material.png` 512×512、49783 字节（带高光的橙色球体）；预制体 `job-mxzkh5ve-1566`、`job-mxzkhdm5-f433` exit=0，512×512、14655 字节（立方体可见，仅作调试输出） |
| 渲染器材质槽读写 | `create_material` 新增蓝色 `PreviewMatB.mat`；`create_scene` 创建 `SlotScene.unity`；`add_object` 用 `TopoTangent.asset` 创建 `SlotCube`；`assign_material` 传 `material_paths: [PreviewMat.mat, PreviewMatB.mat]`；`get_renderer_materials` 读回；再传单元素 `material_paths` 故意触发数量不符 | 创建 `job-mxzrobj2-9c95` / `job-mxzrp5og-e8da` / `job-mxzrpdub-ba7b` exit=0；赋值 `job-mxzrple0-de4d` exit=0 返回 2 槽；读回 `job-mxzrq0p6-0908` 两槽路径与 `mesh_submesh_count=2` 一致；负向 `job-mxzrq8p9-4518` exit=1（`material_paths count (1) must equal mesh submesh count (2)`），再次读回 `job-mxzrqgah-f934` 确认未变 |
| 材质槽场景预览 | `set_object` 将 `SlotCube` 旋转到 `[0,215,0]` 后 `capture_preview` 传 `scene_path: SlotScene.unity` | `job-mxzrsqbt-d353`、`job-mxzrsyhu-801d` exit=0，`Previews/material-slots.png` 960×540、111306 字节，同一物体正面橙色（槽 0）与侧面蓝色（槽 1）同时可见 |
| 纹理资产预览 | `capture_preview` 传 `asset_path: PreviewTexture.png`（自生成 64×64 橙/蓝棋盘 PNG，252 字节，无第三方素材） | `job-mxzrr0xm-80d8` exit=0，`Previews/texture.png` 512×512、10769 字节，完整棋盘 Quad 可见 |
| 无相机场景预览 | `create_scene` 创建空场景 `PreviewNoCamera.unity`（`include_default_objects:false`），`add_object` 放入 `LoneCube`，`capture_preview` 传 `scene_path` 且不传 `object_path` | `job-mxzrtfw6-7273` / `job-mxzrto1k-8ea4` exit=0；`job-mxzrtvsl-a396` exit=0，自动临时相机/方向光输出 `Previews/scene-nocamera.png` 960×540、17465 字节；`PreviewTests` 断言场景内未保存 Camera |
| 参数化透明资产预览 | `capture_preview` 对 `TopoMesh.asset` 传自定义 `camera_position/camera_target/camera_fov/camera_up`、`light_direction/light_color/light_intensity/ambient_color`、`background_color` 与 `transparent_background:true`，输出 `Previews/mesh-params.png` | `job-mxzxd75u-9dcd` exit=0；256×256、4572 字节、PNG colorType 6（RGBA）；像素角落 alpha=0、中心 alpha=255、采样最小/最大 alpha 为 0/255 |
| 正交透明资产预览 | `capture_preview` 对 `TopoTangent.asset` 传 `camera_orthographic:true`、`camera_orthographic_size:1.2`、自定义相机/光照与 `transparent_background:true`，输出 `Previews/mesh-ortho.png` | `job-mxzxdoh0-944f` exit=0；256×256、4857 字节、RGBA（colorType 6），角落 alpha=0、采样最大 alpha=255 |
| 场景相机与光照覆盖 | `capture_preview` 对 `SlotScene.unity` 传自定义相机/FOV/up、主光/环境光/背景覆盖且不透明，输出 `Previews/scene-params.png` | `job-mxzxdwul-aad7` exit=0；320×180、3137 字节、RGB（colorType 2），深色背景上的双色方块可见，采样像素与背景存在明显差异 |
| EditMode 独立断言 | `preset unity_editmode_tests`：`MeshTopologyTests` 读取两份网格断言子网格数量/拓扑/索引/包围盒/切线；`PreviewTests` 读取 `Previews/*.png` 断言 PNG 文件头/尺寸、`SlotScene` 持久化两槽路径、无相机场景不保存相机，以及参数化 PNG 的 RGBA 透明通道与场景非空像素 | `job-mxzxfgjr-d43c` **17/17 通过**（RollBall 原有 7 项 + 拓扑 2 + 预览 8），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T2 追加 `job-mxzxfgjr-d43c`、`game_gate_set` G0 追加证据并保持 passed | T2 done（验收含 EditMode 测试，最新证据 17/17）；T1 保留旧的 15/15 证据；G0 passed；G1–G5 保持 pending |

### 真实 Unity 暴露的实现细节

- 新建 `MeshRenderer` 在批处理同一帧内 `renderer.bounds` 可能为零；资产预览取景改为按 `MeshFilter.sharedMesh.bounds` / `SkinnedMeshRenderer.sharedMesh.bounds` / `renderer.localBounds` 的 8 个角点经 `localToWorldMatrix` 变换后累积包围盒。
- 多子网格网格必须把 `renderer.sharedMaterials` 填满到 `mesh.subMeshCount`；只赋单个 `sharedMaterial` 时，`TopoMesh.asset`（6 子网格）与 `TopoTangent.asset`（2 子网格）预览输出 4410 字节的纯背景空白图。填满材质数组后恢复正常。
- 资产预览的临时对象（实例化预制体/网格节点/球体/Quad/材质/灯光/相机）创建在当前活动场景并在 `finally` 中 `DestroyImmediate`，不保存场景；桥以带图形设备模式启动（省略 `-nographics`），因此 `capture_preview` 比普通批处理慢一些。
- `set_mesh_topology` 必须先设置 `mesh.subMeshCount` 再逐个子网格 `SetIndices(indices, topology, i, false, 0)`；`triangle_count` 对 Quads 按 `(indexCount / 4) * 2` 计，其他非 Triangles 拓扑计 0。越界校验在写入前完成，失败不落盘。
- `assign_material` 的整组 `material_paths` 在桥侧按 `mesh.subMeshCount` 校验数量，数量不符时直接失败且场景不保存；单槽 `material_path` 写入 `sharedMaterial`，多子网格对象只改首槽，整组赋值应使用 `material_paths`。
- `capture_preview` 的 Texture2D 分支会把贴图贴到临时 Quad 并用回退材质打光；无相机场景会在不保存原场景的前提下加临时 Camera 与方向光后清理，因此“无相机场景预览”不会给工程留下相机对象。
- V0.7.18 透明背景预览改用 RGBA32 纹理输出 PNG（非透明分支仍为 RGB24），响应字段 `preview_transparent` 区分；场景已有相机被参数覆盖后会在 `finally` 中恢复位姿/旋转/FOV/正交/near/far，场景已有启用灯光在传任一 `light_*` 时临时禁用并加预览主光，`ambient_color` 临时切换 Flat 环境光，渲染后恢复原状态且不保存场景。
- V0.7.18 首次真实编译暴露 `FramePreviewCamera` 正交分支与外层重复声明 `distance`（CS0136），正交分支变量改名 `orthoDistance` 后 `project_info` 通过。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\mesh-topology-preview --name "Topology Preview Probe" --genre "Unity 网格拓扑编辑与预览截图" --core-loop "用受控编辑器动作重建子网格拓扑并捕捉场景和资产预览，再用 EditMode 测试核对结果" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\mesh-topology-preview --template rollball

node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\mesh-topology-preview --json '{"action":"create_procedural_mesh","mesh_path":"Assets/Game/PreviewLab/TopoMesh.asset","shape":"ramp","size":[2,1,1]}'
node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\mesh-topology-preview --json '{"action":"create_procedural_mesh","mesh_path":"Assets/Game/PreviewLab/TopoTangent.asset","shape":"ramp","size":[1,1,1]}'
node bin\game-harness.mjs editor set_mesh_topology --workspace examples\probes\mesh-topology-preview --json '{"action":"set_mesh_topology","mesh_path":"Assets/Game/PreviewLab/TopoMesh.asset","submeshes":[{"topology":"triangles","indices":[0,1,2,0,2,3]},{"topology":"triangles","indices":[4,5,6,4,6,7,8,9,10,11,12,13,14,15,16,14,16,17]},{"topology":"quads","indices":[0,1,2,3]},{"topology":"lines","indices":[0,1,1,2,2,3,3,0]},{"topology":"line_strip","indices":[0,1,2,3]},{"topology":"points","indices":[0,4,8,12]}]}'
node bin\game-harness.mjs editor set_mesh_topology --workspace examples\probes\mesh-topology-preview --json '{"action":"set_mesh_topology","mesh_path":"Assets/Game/PreviewLab/TopoTangent.asset","submeshes":[{"topology":"triangles","indices":[0,1,2,0,2,3,4,5,6,4,6,7]},{"topology":"triangles","indices":[8,9,10,11,12,13,14,15,16,14,16,17]}],"recalculate_normals":true,"recalculate_tangents":true}'

# 负向拒绝（应失败且不修改网格）
node bin\game-harness.mjs editor set_mesh_topology --workspace examples\probes\mesh-topology-preview --json '{"action":"set_mesh_topology","mesh_path":"Assets/Game/PreviewLab/TopoMesh.asset","submeshes":[{"topology":"triangles","indices":[0,1,99]}]}'

node bin\game-harness.mjs editor create_scene --workspace examples\probes\mesh-topology-preview --json '{"action":"create_scene","scene_path":"Assets/Game/PreviewLab/PreviewScene.unity","include_default_objects":true}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\mesh-topology-preview --json '{"action":"add_objects","scene_path":"Assets/Game/PreviewLab/PreviewScene.unity","objects":[{"name":"HeroCube","primitive":"cube","position":[0,0.5,0]},{"name":"Ground","primitive":"plane","position":[0,0,0],"scale":[3,1,3]},{"name":"SmallCube","primitive":"cube","position":[1.2,0.5,0.4],"scale":[0.5,0.5,0.5]}]}'
node bin\game-harness.mjs editor create_material --workspace examples\probes\mesh-topology-preview --json '{"action":"create_material","material_path":"Assets/Game/PreviewLab/PreviewMat.mat","shader":"Standard","color":[0.9,0.35,0.2,1]}'
node bin\game-harness.mjs editor create_material --workspace examples\probes\mesh-topology-preview --json '{"action":"create_material","material_path":"Assets/Game/PreviewLab/PreviewMatB.mat","shader":"Standard","color":[0.16,0.42,0.86,1]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\mesh-topology-preview --json '{"scene_path":"Assets/Game/PreviewLab/SlotScene.unity","include_default_objects":true}'
node bin\game-harness.mjs editor add_object --workspace examples\probes\mesh-topology-preview --json '{"scene_path":"Assets/Game/PreviewLab/SlotScene.unity","name":"SlotCube","mesh_path":"Assets/Game/PreviewLab/TopoTangent.asset","material_path":"Assets/Game/PreviewLab/PreviewMat.mat","rotation":[0,215,0],"scale":[2,2,2]}'
node bin\game-harness.mjs editor assign_material --workspace examples\probes\mesh-topology-preview --json '{"scene_path":"Assets/Game/PreviewLab/SlotScene.unity","object_path":"SlotCube","material_paths":["Assets/Game/PreviewLab/PreviewMat.mat","Assets/Game/PreviewLab/PreviewMatB.mat"]}'
node bin\game-harness.mjs editor get_renderer_materials --workspace examples\probes\mesh-topology-preview --json '{"scene_path":"Assets/Game/PreviewLab/SlotScene.unity","object_path":"SlotCube"}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\mesh-topology-preview --json '{"scene_path":"Assets/Game/PreviewLab/PreviewNoCamera.unity","include_default_objects":false}'
node bin\game-harness.mjs editor add_object --workspace examples\probes\mesh-topology-preview --json '{"scene_path":"Assets/Game/PreviewLab/PreviewNoCamera.unity","name":"LoneCube","primitive":"cube","material_path":"Assets/Game/PreviewLab/PreviewMat.mat","scale":[1.5,1.5,1.5]}'

node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","scene_path":"Assets/Game/PreviewLab/SlotScene.unity","output_path":"Previews/material-slots.png"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/PreviewTexture.png","output_path":"Previews/texture.png"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","scene_path":"Assets/Game/PreviewLab/PreviewNoCamera.unity","output_path":"Previews/scene-nocamera.png"}'

node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","scene_path":"Assets/Game/PreviewLab/PreviewScene.unity","output_path":"Previews/scene.png"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/TopoMesh.asset","output_path":"Previews/mesh.png","background_color":[0.08,0.1,0.14]}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/TopoTangent.asset","output_path":"Previews/mesh-tangent.png"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/PreviewMat.mat","output_path":"Previews/material.png"}'

# V0.7.18 参数化预览（透明背景/正交取景/场景相机与光照覆盖）
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/TopoMesh.asset","output_path":"Previews/mesh-params.png","width":256,"height":256,"background_color":[0.1,0.2,0.3],"transparent_background":true,"camera_position":[1.5,1.2,-2.5],"camera_target":[0,0.5,0],"camera_fov":40,"camera_up":[0,1,0],"light_direction":[0.2,-1,0.3],"light_color":[1,0.8,0.6],"light_intensity":2.2,"ambient_color":[0.2,0.25,0.3]}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/TopoTangent.asset","output_path":"Previews/mesh-ortho.png","width":256,"height":256,"background_color":[0.1,0.2,0.3],"transparent_background":true,"camera_position":[1.5,1.2,-2.5],"camera_target":[0,0.5,0],"camera_up":[0,1,0],"camera_orthographic":true,"camera_orthographic_size":1.2,"light_direction":[0.2,-1,0.3],"light_color":[1,0.8,0.6],"light_intensity":2.2,"ambient_color":[0.2,0.25,0.3]}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","scene_path":"Assets/Game/PreviewLab/SlotScene.unity","output_path":"Previews/scene-params.png","width":320,"height":180,"background_color":[0.10,0.12,0.16],"camera_position":[0,3,-7],"camera_target":[0,0.5,0],"camera_fov":40,"camera_up":[0,1,0],"light_direction":[0.2,-1,0.3],"light_color":[1,0.8,0.6],"light_intensity":2.2,"ambient_color":[0.2,0.25,0.3]}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\mesh-topology-preview
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\mesh-topology-preview --json '{"id":"<editmode-job-id>","timeout_ms":240000}'
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\mesh-topology-preview --json '{"id":"T2","status":"done","evidence":"<editmode-job-id> passed；EditMode 17/17 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\mesh-topology-preview --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 17/17 通过"}'
```

`Assets/Game/PreviewLab/` 下的 `TopoMesh.asset`、`TopoTangent.asset`、`PreviewScene.unity`、`SlotScene.unity`、`PreviewNoCamera.unity`、`PreviewMat.mat`、`PreviewMatB.mat`、`PreviewTexture.png`、`Tests/Editor/`，探针根目录的 `Previews/*.png`，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，不是外部第三方工程或完整游戏渲染验证；只证明上述固定动作在真实 Unity 6000.7.1f1 批处理中可用。
- `set_mesh_topology` 只支持 `Assets/` 下可读 `.asset` 网格且不增删顶点；不修改顶点位置、UV、顶点色、法线/切线分量；不支持 16 个以上子网格或总计 131072 个以上索引；`recalculate_tangents` 要求全部子网格为 triangles 且有 UV0 与法线（或同时重算法线）；`set_mesh_topology` 不接受 `translate` / `scale` / `flip_winding` / `include_geometry`。
- `capture_preview` 的 `scene_path` 与 `asset_path` 必须二选一；场景预览优先使用 `object_path` 指定相机，否则 `Camera.main` 或场景内任意 Camera；无相机时临时创建相机与方向光。资产预览支持 prefab/model、Mesh、Material（球体）与 Texture2D（Quad），不支持其他资产类型；不会保存被打开或临时修改的场景。
- 预览为离屏 `RenderTexture` → `Texture2D` PNG，强制关闭 MSAA/HDR；材质资产以 Standard/URP 回退材质球近似展示，不代表真实游戏内光照；网格预览使用默认浅蓝灰回退材质，仅用于确认可读、可见与包围盒取景。
- V0.7.18 参数化预览：`camera_position` + `camera_target` 必须成对且不能相同（距离 ≥1e-5）；`camera_up` 必须配合位置/目标、非零且不平行视线（|dot| ≤ 0.999）；`camera_fov` 范围 1–179、仅透视可用（默认 35），不能与 `camera_orthographic:true` 同用；`camera_orthographic_size` 范围 0.01–10000 且需要 `camera_orthographic:true`，省略时按包围盒投影角点自动计算正交半高；`light_direction` 非零三元、`light_color` / `ambient_color` 为 3/4 个 0–1 数字、`light_intensity` 范围 0.01–8；`transparent_background` 为布尔，开启时背景 alpha=0 并输出 RGBA32 PNG（`preview_transparent:true`）。场景已有相机被覆盖后渲染完恢复；场景已有启用灯光时传任一 `light_*` 会临时禁用原灯并添加预览主光（默认方向 `(0.5,-1,0.4)`，场景默认强度 1.4、资产默认 1.5 且保留 0.6 固定补光），`ambient_color` 临时设 Flat 环境光，渲染后恢复原状态；场景已有正交相机只在 `camera_orthographic:true` 时切换正交，显式 `false` 不会强制透视；不支持序列帧/视频、天空盒或环境反射参数。
- 预览输出路径必须在当前 workspace 内且以 `.png` 结尾；尺寸范围 64–2048；场景默认 960×540，资产默认 512×512；默认输出到 `.game-harness/previews/preview-*.png`（被忽略）。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `set_mesh_topology` / `capture_preview` / `get_renderer_materials` / `assign_material` 会在启动 Unity 前按 `BridgeVersion >= 0.7.18` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。
- `assign_material` 的 `material_paths` 只支持整组替换（不支持按子网格索引单槽修改）、最多 16 项且不能赋空槽；`material_path` 与 `material_paths` 互斥；材质槽读取基于 `renderer.sharedMaterials`，不涉及实例材质或 MaterialPropertyBlock。