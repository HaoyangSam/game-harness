# Mesh Edit 探针（V0.7.14）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的网格资产读取与几何编辑动作——`get_mesh`、`set_mesh`——覆盖摘要/几何读取、顶点缩放与平移、绕序反转、法线与切线重算、负向拒绝不落盘，以及 EditMode 测试对最终 `.asset` 网格的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/Game/MeshLab/` 下的两份网格由 `create_procedural_mesh` 生成，只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 程序化网格夹具 | `create_procedural_mesh` 生成 `ProbeMesh.asset`（ramp，size `[2,1,1]`）与 `ProbeMeshFlip.asset`（column，size `[1,2,1]`，segments 4） | `job-mxzjlqf3-1747` exit=0（18 顶点 / 8 三角形）；`job-mxzjmay7-7b99` exit=0（40 顶点 / 16 三角形） |
| 摘要与几何读取 | `get_mesh` 读 `ProbeMesh.asset`，`include_geometry: true` | `job-mxzjmm9d-d66b` exit=0；包围盒 2×1×1、中心 `0,0.5,0`、属性 `normal, uv0`、子网格 `[0] triangles · 24 索引 / 8 三角形`；返回 18 个顶点与 8 个三角形，首个三角形 `[0,1,2]` |
| 顶点缩放与平移 | `set_mesh` 对 `ProbeMesh.asset` 传 `scale: [2,1,0.5]`、`translate: [0,0.5,0]` | `job-mxzjmxom-ddd2` exit=0；输出包围盒 4.00×1.00×0.50、中心 `0,1,0`，仍 18 顶点 / 8 三角形，属性保持 `normal, uv0`；`get_mesh` 读回 `job-mxzjq1kv-f31e` 首顶点变为 `-2,0.5,-0.25`，三角形索引未变 |
| 绕序反转与切线重算 | `set_mesh` 对 `ProbeMeshFlip.asset` 传 `flip_winding: true`、`recalculate_normals: true`、`recalculate_tangents: true` | `job-mxzjngsz-cbc7` exit=0；属性变为 `normal, tangent, uv0`；`get_mesh` 读回 `job-mxzjo462-f019` 显示首三角形由 `[0,1,2]` 反转为 `[0,2,1]`，绕序已反转 |
| 非均匀缩放 + 切线边界 | 已有切线时传 `scale: [1,1,2]` 但不传 `recalculate_tangents`；随后传 `scale: [1,1,2]`、`recalculate_tangents: true` | 前者失败 `job-mxzjns9n-0eb3` exit=1：`mesh has tangents; non-uniform scale requires recalculate_tangents: true`，且网格未变（`job-mxzjo462-f019` 包围盒仍 1×2×1）；后者 `job-mxzjobw8-342e` exit=0，包围盒变为 1×2×2、属性保持 `normal, tangent, uv0` |
| 缺失资产拒绝 | `set_mesh` 指向 `Assets/Game/MeshLab/Missing.asset` | `job-mxzjomr8-2770` exit=1：`mesh not found: Assets/Game/MeshLab/Missing.asset` |
| EditMode 独立断言 | `preset unity_editmode_tests` 读取两份网格，断言顶点数、子网格、包围盒、首顶点、翻转后的首三角形、法线与切线长度及归一化 | 首轮 `job-mxzjpdso-0249` 因测试误写 `Mesh.submeshCount` 编译失败（Unity API 为 `subMeshCount`）；修正后 `job-mxzjppdx-1d35` **9/9 通过**（RollBall 原有 7 项 + `MeshEditTests` 2 项），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed，均引用 `job-mxzjppdx-1d35` | T1 done（验收含 EditMode 测试），G0 passed；G1–G5 保持 pending |

### 真实 Unity 暴露的 API 细节

- `Mesh.subMeshCount` 是属性名（`submeshCount` 不是 Unity 成员）；`mesh.GetSubMesh(0).topology` 可直接读取子网格拓扑。
- `set_mesh` 的 `scale` 先作用于顶点，再叠加 `translate`；既有法线在非均匀缩放时按逆缩放调整并重新归一化，实测属性仍为 `normal, uv0`。
- 已有切线的网格做非均匀缩放时，Unity 切线不会自动适配，桥在写入前直接拒绝，要求同时传 `recalculate_tangents: true`；探针验证了拒绝不落盘与传参后重算成功。
- `flip_winding` 交换每个三角形后两个索引（`[0,1,2]` → `[0,2,1]`）；同时重算法线/切线后，`Mesh` 属性列表新增 `tangent`。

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

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\mesh-edit
node bin\game-harness.mjs wait <editmode-job-id> --workspace examples\probes\mesh-edit
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\mesh-edit --json '{"id":"T1","status":"done","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\mesh-edit --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
```

`Assets/Game/MeshLab/` 下的 `ProbeMesh.asset`、`ProbeMeshFlip.asset`、`Tests/Editor/MeshEditTests.cs` 与测试 asmdef，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，只验证 `Assets/` 下可读 `.asset` Mesh 的摘要/几何读取与整体几何变换，不是外部第三方工程或完整渲染验证；没有渲染画面、碰撞体更新、骨骼/蒙皮或动画验证。
- `get_mesh` 摘要返回顶点/三角形/子网格数与包围盒、属性列表；`include_geometry: true` 只返回前 128 个顶点与前 128 个三角形索引，超出置 `geometry_truncated: true`，非三角形子网格也置截断标记；不可读网格读几何会报错。
- `set_mesh` 要求网格可读，只做整体顶点变换与重算：`scale` 三个分量必须 >0、`translate` 三个有限数字、先缩放后平移；`flip_winding` 仅支持全部子网格为 `Triangles` 且 `baseVertex == 0`；`recalculate_tangents` 需要 UV0 且已有法线或同时 `recalculate_normals: true`；非均匀缩放且已有切线时必须同时 `recalculate_tangents`。
- `set_mesh` 不改变拓扑/子网格划分，不逐顶点/逐三角形编辑，不编辑 UV、顶点色、法线或切线分量，不支持多子网格非零 baseVertex 的绕序反转；`recalculate_normals` 按 Unity 的平滑规则整体重算，会丢失原有硬边/自定义法线语义。
- 不支持跨调用事务回滚或 Undo；每次 `set_mesh` 是独立批处理进程，先整批校验并预生成数组，通过后一次写入并保存，失败不落盘。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `get_mesh` / `set_mesh` 会在启动 Unity 前按 `BridgeVersion >= 0.7.14` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。