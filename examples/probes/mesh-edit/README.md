# Mesh Edit 探针（V0.7.19）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的网格资产读取、几何编辑、属性编辑、顶点编辑、非可读模型网格复制与场景引用刷新动作——`get_mesh`、`set_mesh`、`set_mesh_attributes`、`set_mesh_vertices`、`copy_mesh_to_asset`、`sync_mesh_references`——覆盖摘要/几何与属性采样读取、顶点缩放与平移、绕序反转、法线与切线重算、法线/切线/UV/顶点色整组写入与清除、顶点增删与索引重排、不可读 OBJ 复制为可读 `.asset` 与导入器恢复、碰撞体场景引用刷新、负向拒绝不落盘，以及 EditMode 测试对最终 `.asset` 网格与碰撞体场景的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/Game/MeshLab/` 下的网格由 `create_procedural_mesh` 或自建 `ProbeModel.obj` 生成/导入，只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 程序化网格夹具 | `create_procedural_mesh` 生成 `ProbeMesh.asset`（ramp，size `[2,1,1]`）与 `ProbeMeshFlip.asset`（column，size `[1,2,1]`，segments 4） | `job-mxzjlqf3-1747` exit=0（18 顶点 / 8 三角形）；`job-mxzjmay7-7b99` exit=0（40 顶点 / 16 三角形） |
| 摘要与几何读取 | `get_mesh` 读 `ProbeMesh.asset`，`include_geometry: true` | `job-mxzjmm9d-d66b` exit=0；包围盒 2×1×1、中心 `0,0.5,0`、属性 `normal, uv0`、子网格 `[0] triangles · 24 索引 / 8 三角形`；返回 18 个顶点与 8 个三角形，首个三角形 `[0,1,2]` |
| 顶点缩放与平移 | `set_mesh` 对 `ProbeMesh.asset` 传 `scale: [2,1,0.5]`、`translate: [0,0.5,0]` | `job-mxzjmxom-ddd2` exit=0；输出包围盒 4.00×1.00×0.50、中心 `0,1,0`，仍 18 顶点 / 8 三角形，属性保持 `normal, uv0`；`get_mesh` 读回 `job-mxzjq1kv-f31e` 首顶点变为 `-2,0.5,-0.25`，三角形索引未变 |
| 绕序反转与切线重算 | `set_mesh` 对 `ProbeMeshFlip.asset` 传 `flip_winding: true`、`recalculate_normals: true`、`recalculate_tangents: true` | `job-mxzjngsz-cbc7` exit=0；属性变为 `normal, tangent, uv0`；`get_mesh` 读回 `job-mxzjo462-f019` 显示首三角形由 `[0,1,2]` 反转为 `[0,2,1]`，绕序已反转 |
| 非均匀缩放 + 切线边界 | 已有切线时传 `scale: [1,1,2]` 但不传 `recalculate_tangents`；随后传 `scale: [1,1,2]`、`recalculate_tangents: true` | 前者失败 `job-mxzjns9n-0eb3` exit=1：`mesh has tangents; non-uniform scale requires recalculate_tangents: true`，且网格未变（`job-mxzjo462-f019` 包围盒仍 1×2×1）；后者 `job-mxzjobw8-342e` exit=0，包围盒变为 1×2×2、属性保持 `normal, tangent, uv0` |
| 缺失资产拒绝 | `set_mesh` 指向 `Assets/Game/MeshLab/Missing.asset` | `job-mxzjomr8-2770` exit=1：`mesh not found: Assets/Game/MeshLab/Missing.asset` |
| 属性写入与清除 | `create_procedural_mesh` 生成 `AttrMesh.asset`（ramp 1×1×1）；`set_mesh_attributes` 写入 UV、RGBA 顶点色 `[0.2,0.4,0.6,0.8]` 与切线 `[1,0,0,1]`；再写入法线 `[0,1,0]` 并 `clear_attributes:["tangent"]`；`get_mesh include_geometry` 回读；负向传 `uvs:[0,0]` 触发长度不符 | 生成 `job-mxzw2sp9-9141`；写入 `job-mxzw3lp6-4e94` exit=0（属性 `normal, tangent, uv0, color`）；改法线/清切线 `job-mxzw3xda-5735` exit=0（属性 `normal, uv0, color`）；回读 `job-mxzw45jk-60a9` 确认样本值且无切线；负向 `job-mxzw4p9q-3a1e` exit=1（`uvs length must equal 2×vertex count (36), got 2`），网格未变 |
| 顶点增删与索引重排 | `create_procedural_mesh` 生成 `VertMesh.asset`（ramp 2×1×1）；`set_mesh_vertices` 18→19 顶点（新增 `[0,2,0]` 与三角形 `[16,17,18]`）、同数只移动末顶点 `[0,2.5,0]` 且省略 `submeshes`、同数传 `submeshes` 重排首三角形为 `[0,2,1]` 并删末尾三角形；负向：19→20 不带 `submeshes`、越界索引 `[0,1,3]`、长度非 3 倍数 | 生成 `job-mxzw5vq5-b3da`；18→19 `job-mxzw69vg-4143` exit=0（`dropped_attributes: normal, uv0`，包围盒 2×2×1）；同数移动 `job-mxzw6mvw-62f9` exit=0（保留 9 三角形/无属性，包围盒 2×2.5×1）；重排并删三角形 `job-mxzw6uvd-3d5c` exit=0（8 三角形/24 索引）；负向 `job-mxzw7853-7fd8` exit=1（`changing vertex count (19 -> 20) requires submeshes...`），越界与长度错误在 Node 侧报 `INVALID_INPUT` |
| V0.7.19 非可读模型复制 | 自建 `ProbeModel.obj`（Unity 默认 `isReadable: 0`）→ `copy_mesh_to_asset` 复制到 `ModelCopy.asset`；再次复制同路径不传 `overwrite` | `job-my01ddpl-3587` exit=0：16 顶点/6 三角形、包围盒 1×1×1、`normal, tangent`、`source_was_readable=false`、`importer_restored=true`，`ProbeModel.obj.meta` 仍 `isReadable: 0`；负向 `job-my01dw09-907a` exit=1（`destination already exists`） |
| V0.7.19 复制后编辑与碰撞体刷新 | 对 `ModelCopy.asset` 传 `set_mesh scale:[2,2,2]`；创建 `ColliderScene.unity` 并 `add_object ColliderBody`（`mesh_path` + `add_collider:true`）；再 `set_mesh translate:[0,0.5,0]`，随后 `sync_mesh_references` 限定 `object_path: ColliderBody`、`mesh_path: ModelCopy.asset` | 缩放 `job-my01ejy6-ed5a`、平移 `job-my01fbmj-5566` 均 exit=0（中心 `0,1.5,0`）；创建场景 `job-my01erwz-f32d` / 对象 `job-my01ezgo-9679`；同步 `job-my01fjsk-c555` exit=0：刷新 1 个对象 / 1 MeshFilter / 1 MeshCollider / 0 SkinnedMeshRenderer，已保存场景，`unresolved_count=0` |
| EditMode 独立断言 | `preset unity_editmode_tests`：`MeshEditTests` 读取四份网格，断言顶点数、子网格、包围盒、首顶点、翻转后的首三角形、法线与切线长度及归一化；新增断言 `AttrMesh` 自定义法线/UV/颜色且无切线、`VertMesh` 19 顶点/8 三角形、属性丢弃、末顶点与索引顺序；V0.7.19 新增 `CopiedModelMeshIsReadableAndSourceImporterRestored`（源导入器/源网格非可读、复制可读且独立、16 顶点/6 三角形、法线切线、编辑后包围盒）与 `SyncedColliderSceneUsesEditedMesh`（重新打开 `ColliderScene` 校验 MeshFilter/MeshCollider 引用 `ModelCopy.asset` 与碰撞体包围盒 2×2×2/中心 `0,1.5,0`） | V0.7.14 首轮 `job-mxzjpdso-0249` 因 `subMeshCount` 拼写失败，修正后 `job-mxzjppdx-1d35` **9/9 通过**；V0.7.17 扩展后 `job-mxzw94w9-961c` **11/11 通过**（RollBall 7 + `MeshEditTests` 4）；V0.7.19 扩展后 `job-my01gr1w-3da9` **13/13 通过**（RollBall 7 + `MeshEditTests` 6），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 / T2 / T3 done、`game_gate_set` G0 passed | T1（`job-mxzjppdx-1d35` 9/9）、T2（`job-mxzw94w9-961c` 11/11）与 T3（`job-my01gr1w-3da9` 13/13）均 done，G0 passed（3 条证据）；G1–G5 保持 pending |

### 真实 Unity 暴露的 API 细节

- `Mesh.subMeshCount` 是属性名（`submeshCount` 不是 Unity 成员）；`mesh.GetSubMesh(0).topology` 可直接读取子网格拓扑。
- `set_mesh` 的 `scale` 先作用于顶点，再叠加 `translate`；既有法线在非均匀缩放时按逆缩放调整并重新归一化，实测属性仍为 `normal, uv0`。
- 已有切线的网格做非均匀缩放时，Unity 切线不会自动适配，桥在写入前直接拒绝，要求同时传 `recalculate_tangents: true`；探针验证了拒绝不落盘与传参后重算成功。
- `flip_winding` 交换每个三角形后两个索引（`[0,1,2]` → `[0,2,1]`）；同时重算法线/切线后，`Mesh` 属性列表新增 `tangent`。
- V0.7.17 实测：`Mesh.Clear()` 默认 `keepVertexLayout=true`，旧法线/UV 会以全零数据保留；必须用 `mesh.Clear(false)` 才真正丢弃顶点布局，桥已改用 `Clear(false)` 并在 `dropped_attributes` 返回旧属性名。
- `set_mesh_attributes` 清除属性通过空列表 `SetNormals/SetTangents/SetUVs/SetColors` 实现，实测能移除对应 `Mesh.HasVertexAttribute`；`colors` 接受每顶点 3 或 4 数字（3 数字自动补 alpha=1），法线/切线方向按输入归一化并校验单位长度与 `w=±1`。
- `set_mesh_vertices` 在顶点数不变且省略 `submeshes` 时保留原属性与子网格；传入 `submeshes` 时 `mesh.subMeshCount` 按新列表设置并逐个 `SetIndices`；`GetMesh include_geometry` 新增返回前 128 顶点的 `mesh_normals / mesh_tangents / mesh_uvs / mesh_colors`。
- V0.7.19 实测：Unity OBJ 导入器默认 `isReadable: 0`；`copy_mesh_to_asset` 用 `AssetDatabase.LoadAllAssetsAtPath(...).OfType<Mesh>()` 取到 1 个名为 `default` 的网格（16 顶点/6 三角形，自带 `normal` 与 `tangent` 但无 UV0），临时开启 `ModelImporter.isReadable` 后 `Object.Instantiate` 得到 16 顶点可读副本，复制后恢复 `isReadable: 0`（`.meta` 可查）。OBJ 自带切线且无 UV0，非均匀缩放会被 `set_mesh` 的切线约束拒绝，因此探针改用均匀 `[2,2,2]` 缩放。`sync_mesh_references` 对 MeshCollider 先置空 `sharedMesh` 再赋新引用，重新打开场景后碰撞体包围盒与编辑后的网格一致。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\mesh-edit --name "Mesh Edit Probe" --genre "Unity 网格资产读取与几何编辑" --core-loop "用受控编辑器动作读取与编辑 Mesh 资产并用 EditMode 测试核对" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\mesh-edit --template rollball

node bin\game-harness.mjs tool game_task_create --workspace examples\probes\mesh-edit --json '{"title":"验证网格资产读取与几何编辑（get_mesh / set_mesh）","description":"在独立 mesh-edit 探针里用真实 Unity 验证 Mesh 资产读取、顶点缩放/平移、绕序反转、法线/切线重算与负向拒绝。","acceptance":"EditMode 测试覆盖并通过网格读取与几何编辑（MeshEditTests 断言最终网格包围盒、顶点、绕序与切线，XML 平台为 EditMode）","area":"code","priority":"P0"}'

node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\mesh-edit --json '{"action":"create_procedural_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMesh.asset","shape":"ramp","size":[2,1,1]}'
node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\mesh-edit --json '{"action":"create_procedural_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMeshFlip.asset","shape":"column","size":[1,2,1],"segments":4}'
node bin\game-harness.mjs editor get_mesh --workspace examples\probes\mesh-edit --json '{"action":"get_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMesh.asset","include_geometry":true}'
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"action":"set_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMesh.asset","scale":[2,1,0.5],"translate":[0,0.5,0]}'
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"action":"set_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMeshFlip.asset","flip_winding":true,"recalculate_normals":true,"recalculate_tangents":true}'
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"action":"set_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMeshFlip.asset","scale":[1,1,2],"recalculate_tangents":true}'

# 负向拒绝示例（每条应失败且不修改网格）
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"action":"set_mesh","mesh_path":"Assets/Game/MeshLab/ProbeMeshFlip.asset","scale":[1,1,2]}'
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"action":"set_mesh","mesh_path":"Assets/Game/MeshLab/Missing.asset","translate":[0,1,0]}'

# V0.7.17 属性与顶点编辑
node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/AttrMesh.asset","shape":"ramp","size":[1,1,1]}'
node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/VertMesh.asset","shape":"ramp","size":[2,1,1]}'
node bin\game-harness.mjs editor set_mesh_attributes --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/AttrMesh.asset","uvs":[...],"colors":[...],"tangents":[...]}'
node bin\game-harness.mjs editor set_mesh_attributes --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/AttrMesh.asset","normals":[...],"clear_attributes":["tangent"]}'
node bin\game-harness.mjs editor get_mesh --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/AttrMesh.asset","include_geometry":true}'
node bin\game-harness.mjs editor set_mesh_vertices --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/VertMesh.asset","vertices":[...],"submeshes":[{"topology":"triangles","indices":[...]}]}'
node bin\game-harness.mjs editor set_mesh_vertices --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/VertMesh.asset","vertices":[...]}'

# V0.7.19 非可读模型复制与碰撞体引用刷新
node bin\game-harness.mjs editor copy_mesh_to_asset --workspace examples\probes\mesh-edit --json '{"source_path":"Assets/Game/MeshLab/ProbeModel.obj","asset_path":"Assets/Game/MeshLab/ModelCopy.asset"}'
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/ModelCopy.asset","scale":[2,2,2]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\mesh-edit --json '{"scene_path":"Assets/Game/Scenes/ColliderScene.unity","include_default_objects":true}'
node bin\game-harness.mjs editor add_object --workspace examples\probes\mesh-edit --json '{"scene_path":"Assets/Game/Scenes/ColliderScene.unity","name":"ColliderBody","mesh_path":"Assets/Game/MeshLab/ModelCopy.asset","add_collider":true}'
node bin\game-harness.mjs editor set_mesh --workspace examples\probes\mesh-edit --json '{"mesh_path":"Assets/Game/MeshLab/ModelCopy.asset","translate":[0,0.5,0]}'
node bin\game-harness.mjs editor sync_mesh_references --workspace examples\probes\mesh-edit --json '{"scene_path":"Assets/Game/Scenes/ColliderScene.unity","object_path":"ColliderBody","mesh_path":"Assets/Game/MeshLab/ModelCopy.asset"}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\mesh-edit
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\mesh-edit --json '{"id":"<editmode-job-id>","timeout_ms":240000}'
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\mesh-edit --json '{"id":"T3","status":"done","evidence":"<editmode-job-id> passed；EditMode 13/13 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\mesh-edit --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 13/13 通过"}'
```

`Assets/Game/MeshLab/` 下的 `ProbeMesh.asset`、`ProbeMeshFlip.asset`、`AttrMesh.asset`、`VertMesh.asset`、`ProbeModel.obj`、`ModelCopy.asset`、`Tests/Editor/MeshEditTests.cs`、`Assets/Game/Scenes/ColliderScene.unity` 与测试 asmdef，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，只验证 `Assets/` 下可读 `.asset` Mesh 的摘要/几何/属性读取、整体变换、属性整组写入/清除、顶点替换、非可读 OBJ 复制为可读 `.asset` 与碰撞体场景引用刷新；不是外部第三方工程验证，没有渲染画面验证（渲染预览另见 `mesh-topology-preview`）、骨骼/蒙皮、BlendShape 或动画验证。
- `get_mesh` 摘要返回顶点/三角形/子网格数与包围盒、属性列表；`include_geometry: true` 只返回前 128 个顶点、前 128 个三角形索引与前 128 个顶点的法线/切线/UV/顶点色采样，超出置 `geometry_truncated: true`，非三角形子网格也置截断标记；不可读网格读几何会报错。
- `set_mesh` 要求网格可读，只做整体顶点变换与重算：`scale` 三个分量必须 >0、`translate` 三个有限数字、先缩放后平移；`flip_winding` 仅支持全部子网格为 `Triangles` 且 `baseVertex == 0`；`recalculate_tangents` 需要 UV0 且已有法线或同时 `recalculate_normals: true`；非均匀缩放且已有切线时必须同时 `recalculate_tangents`。
- `set_mesh_attributes` 只支持 UV0、4 分量颜色、3 分量法线与 4 分量切线；数组长度必须匹配当前顶点数，法线/切线方向会被归一化（非单位输入拒绝）；`clear_attributes` 不能与同属性写入同用；不改拓扑/顶点位置。
- `set_mesh_vertices` 支持 1–65536 个顶点（最多 196608 个平铺数字）、子网格最多 16 个/索引合计最多 131072；顶点数变化时必须传 `submeshes` 且旧顶点属性全部丢弃（不保留旧 UV/颜色，需重新写入）；顶点数不变且省略 `submeshes` 时保留原子网格与属性；不支持跨调用事务回滚或 Undo，每次动作仍是独立批处理，整批校验失败不落盘。
- `copy_mesh_to_asset` 只复制单个 Mesh，不处理骨骼/BlendShape/动画片段；源模型为 `Assets/` 下 `.obj/.fbx/.glb/.gltf/.dae/.3ds/.dxf/.blend`，目标必须为新/已有 `.asset`，默认拒绝覆盖（`overwrite: true` 替换）；复制期间临时开启 `ModelImporter.isReadable` 重导入并恢复，不改源模型内容；不可读 `.asset` 源（无 ModelImporter）会报 `MESH_NOT_READABLE` 拒绝；`sync_mesh_references` 只刷新当前打开场景对象引用（可限定 `object_path` / `mesh_path`），不遍历未打开场景或预制体内部，未跟踪的无资产路径引用会跳过并计入 `unresolved_count`，不提供跨调用事务回滚。
- 不支持 UV1+、骨骼权重、BlendShape、多套顶点流、跨调用事务回滚和 Undo；`get_mesh` 摘要对不可读网格可读，但 `include_geometry: true` 与所有 `set_mesh*` 对不可读网格返回 `MESH_NOT_READABLE`（提示先 `copy_mesh_to_asset`）。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `get_mesh` / `set_mesh*` / `copy_mesh_to_asset` / `sync_mesh_references` 会在启动 Unity 前按 `BridgeVersion >= 0.7.19` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。