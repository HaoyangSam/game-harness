# Mesh Topology & Preview 探针（V0.7.15）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的两个新动作——`set_mesh_topology`（子网格/拓扑重建）与 `capture_preview`（场景与资产预览截图）——覆盖混合拓扑写入、全三角形重算法线/切线、越界拒绝不落盘、场景预览、网格资产预览、材质资产预览，以及 EditMode 测试对网格资产和生成 PNG 的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/Game/PreviewLab/` 下的网格、场景与材质只用于验证工具层能力，不是打磨某款游戏。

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
| EditMode 独立断言 | `preset unity_editmode_tests`：`MeshTopologyTests` 读取两份网格断言子网格数量/拓扑/索引/包围盒/切线；`PreviewTests` 读取 `Previews/*.png` 断言 PNG 文件头、尺寸与字节数下限 | `job-mxzklkwd-8392` **12/12 通过**（RollBall 原有 7 项 + 新增 5 项：拓扑 2 + 预览 3），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed，均引用 `job-mxzklkwd-8392` | T1 done（验收含 EditMode 测试），G0 passed；G1–G5 保持 pending |

### 真实 Unity 暴露的实现细节

- 新建 `MeshRenderer` 在批处理同一帧内 `renderer.bounds` 可能为零；资产预览取景改为按 `MeshFilter.sharedMesh.bounds` / `SkinnedMeshRenderer.sharedMesh.bounds` / `renderer.localBounds` 的 8 个角点经 `localToWorldMatrix` 变换后累积包围盒。
- 多子网格网格必须把 `renderer.sharedMaterials` 填满到 `mesh.subMeshCount`；只赋单个 `sharedMaterial` 时，`TopoMesh.asset`（6 子网格）与 `TopoTangent.asset`（2 子网格）预览输出 4410 字节的纯背景空白图。填满材质数组后恢复正常。
- 资产预览的临时对象（实例化预制体/网格节点/球体/Quad/材质/灯光/相机）创建在当前活动场景并在 `finally` 中 `DestroyImmediate`，不保存场景；桥以带图形设备模式启动（省略 `-nographics`），因此 `capture_preview` 比普通批处理慢一些。
- `set_mesh_topology` 必须先设置 `mesh.subMeshCount` 再逐个子网格 `SetIndices(indices, topology, i, false, 0)`；`triangle_count` 对 Quads 按 `(indexCount / 4) * 2` 计，其他非 Triangles 拓扑计 0。越界校验在写入前完成，失败不落盘。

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

node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","scene_path":"Assets/Game/PreviewLab/PreviewScene.unity","output_path":"Previews/scene.png"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/TopoMesh.asset","output_path":"Previews/mesh.png","background_color":[0.08,0.1,0.14]}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/TopoTangent.asset","output_path":"Previews/mesh-tangent.png"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\mesh-topology-preview --json '{"action":"capture_preview","asset_path":"Assets/Game/PreviewLab/PreviewMat.mat","output_path":"Previews/material.png"}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\mesh-topology-preview
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\mesh-topology-preview --json '{"id":"<editmode-job-id>","timeout_ms":240000}'
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\mesh-topology-preview --json '{"id":"T1","status":"done","evidence":"<editmode-job-id> passed；EditMode 12/12 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\mesh-topology-preview --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 12/12 通过"}'
```

`Assets/Game/PreviewLab/` 下的 `TopoMesh.asset`、`TopoTangent.asset`、`PreviewScene.unity`、`PreviewMat.mat`、`Tests/Editor/`，探针根目录的 `Previews/*.png`，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，不是外部第三方工程或完整游戏渲染验证；只证明上述固定动作在真实 Unity 6000.7.1f1 批处理中可用。
- `set_mesh_topology` 只支持 `Assets/` 下可读 `.asset` 网格且不增删顶点；不修改顶点位置、UV、顶点色、法线/切线分量；不支持 16 个以上子网格或总计 131072 个以上索引；`recalculate_tangents` 要求全部子网格为 triangles 且有 UV0 与法线（或同时重算法线）；`set_mesh_topology` 不接受 `translate` / `scale` / `flip_winding` / `include_geometry`。
- `capture_preview` 的 `scene_path` 与 `asset_path` 必须二选一；场景预览优先使用 `object_path` 指定相机，否则 `Camera.main` 或场景内任意 Camera；无相机时临时创建相机与方向光。资产预览支持 prefab/model、Mesh、Material（球体）与 Texture2D（Quad），不支持其他资产类型；不会保存被打开或临时修改的场景。
- 预览为离屏 `RenderTexture` → `Texture2D` PNG，强制关闭 MSAA/HDR；材质资产以 Standard/URP 回退材质球近似展示，不代表真实游戏内光照；网格预览使用默认浅蓝灰回退材质，仅用于确认可读、可见与包围盒取景。
- 预览输出路径必须在当前 workspace 内且以 `.png` 结尾；尺寸范围 64–2048；场景默认 960×540，资产默认 512×512；默认输出到 `.game-harness/previews/preview-*.png`（被忽略）。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `set_mesh_topology` / `capture_preview` 会在启动 Unity 前按 `BridgeVersion >= 0.7.15` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。