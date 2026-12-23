# Prefab Edit 探针（V0.7.20）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的预制体资产读写与批处理编辑动作——`get_prefab`、`edit_prefab`——覆盖只读层级/组件/材质槽/包围盒读取、13 步批处理（新增/删除/改名/局部变换/父级/组件字段增删改/单槽与整组材质赋值）、失败批处理与删根拒绝且不落盘、失败后重新读取未被污染，以及 EditMode 测试对最终 `Gate.prefab` 与其实例化结果的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/PrefabLab/` 下的两个材质、`Lab.unity` 与 `Gate.prefab` 均由真实编辑器动作生成，只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 夹具生成 | `create_material` 生成 `Accent.mat` / `Dark.mat`；`create_scene` 生成 `Lab.unity`；`add_objects` 创建 `Gate`（empty）+ `Gate/Body`（cube，`Accent.mat`）+ `Gate/Trim`（sphere，`Dark.mat`）；`create_prefab` 导出 `Gate.prefab`；`delete_object` 从场景移除 `Gate` | `job-my05jx1m-4b0a` / `job-my05kkt8-7e42` / `job-my05ktth-9135` / `job-my05l21i-1f36` / `job-my05lf4p-7e1d` / `job-my05lna4-2313` 全部 exit=0 |
| 只读读取 | `get_prefab` 传 `prefab_path: Assets/PrefabLab/Gate.prefab` | `job-my05luu0-d2f3` exit=0：3 个对象、2 个材质槽对象；Body 为 `[Transform, MeshFilter, BoxCollider, MeshRenderer]`、Trim 为 `[Transform, MeshFilter, SphereCollider, MeshRenderer]`；包围盒中心 `0,1.275,0`、尺寸 `1.2×2.55×0.5`；`saved=false`，文件未改动（编辑前 SHA256 `56A5EF3E4DA4307E89B743876949B2DDE21DD521EECE7F223B22BDFF1B43C79C`） |
| 13 步批处理编辑 | `edit_prefab` 传 `prefab_path` + 13 步：add `Mount`(empty, y2.8) → add `Banner`(cube, `Dark`) → add `Temp` → delete `Temp` → rename `Trim`→`Finial` → `set_transform` `Body`（pos `0,1.2,0`、scale `1.5,2,0.5`）→ `set_parent` `Banner`→`Mount` → `set_transform` `Banner`（pos `0,0.3,0`）→ `add_component` `Finial` `Rigidbody`（`m_Mass=2.5`、`m_UseGravity=false`）→ `set_component` `m_Mass=3.25` → `remove_component` `SphereCollider` → `assign_material` `Banner` `material_paths:[Accent.mat]` → `assign_material` `Finial` `material_path:Dark.mat` | `job-my05mb5q-9ed1` exit=0：5 个对象（`Gate`、`Body`、`Finial`、`Mount`、`Mount/Banner`）、3 个材质槽对象；`Finial` 组件 `[Transform, MeshFilter, MeshRenderer, Rigidbody]`；`Banner` 在 `Mount` 下且局部位置 `0,0.3,0`；包围盒中心 `0,1.7,0`、尺寸 `1.5×3×0.5`；`applied_count=13`、`saved=true`，`modified_paths` 按步骤列出 13 项；编辑后 SHA256 `0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F` |
| 批处理中途失败不落盘 | `edit_prefab` 先 rename `Gate/Body`→`BodyMutated`、delete `Gate/Mount/Banner`，第 3 步 `set_transform Gate/Missing` | `job-my05mou3-0b36` exit=1：`steps[2] object not found: Gate/Missing (use the full prefab path including the root object name, as returned by get_prefab)`；前后 `Gate.prefab` SHA256 均为 `0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F` |
| 删根拒绝不落盘 | `edit_prefab` 单步 `delete_object Gate` | `job-my05mws3-f2ac` exit=1：`steps[0] cannot delete the prefab root object`；文件 SHA256 仍为 `0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F` |
| 失败后复读 | 两次失败后再 `get_prefab` | `job-my05n4bl-d88d` exit=0：仍 5 个对象/3 个材质槽对象，`Body` 未改名、`Mount/Banner` 仍存在、包围盒仍 `1.5×3×0.5` |
| EditMode 独立断言 | `preset unity_editmode_tests`：`PrefabEditTests` 两项——`GatePrefabStructureMatchesBatchEdits`（5 Transform、Trim/Temp/Banner/BodyMutated/Missing 不存在、Body/Finial/Mount/Banner 的变换/组件/材质槽、Rigidbody 最终 mass 3.25 且 useGravity=false、SphereCollider 已移除）与 `EditedPrefabInstantiatesWithExpectedComponents`（空场景实例化后复核同一结构，Banner 世界位置 `(0,3.1,0)`） | `job-my05nvz2-c127` **9/9 通过**（RollBall 7 + `PrefabEditTests` 2），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed | T1 与 G0 均以 `job-my05nvz2-c127` 回查通过；G1–G5 保持 pending |

### 真实 Unity 暴露的 API 细节

- `get_prefab` 与 `edit_prefab` 都通过 `PrefabUtility.LoadPrefabContents(prefabPath)` 在临时 contents 空间工作，并在 `finally` 调用 `UnloadPrefabContents(root)`；只有 `edit_prefab` 全部步骤成功后才调用一次 `PrefabUtility.SaveAsPrefabAsset(root, prefabPath)`，随后 `AssetDatabase.SaveAssets()` / `Refresh()`。
- 对象路径统一是**含根对象名的完整路径**（如 `Gate/Body`、`Gate/Mount/Banner`，与 `get_prefab` 返回的 `prefab_hierarchy[].path` 一致）；批处理中间步骤新增/改名/重挂后的对象用新路径继续引用。
- `JsonUtility` 对省略的 `material_paths` 反序列化为 `null`，显式 `[]` 为非 null 空数组；桥按 `materialPaths != null` 区分整组模式与单槽模式，并复用 `ApplyRendererMaterialAssignment` 做数量/子网格校验。
- 预制体内部的 `object` 引用通过给 `ApplyComponentProperties` 传入 `default(Scene)` 与 `objectRoot=root`，由 `ResolveObjectReferenceValue` 在预制体 contents 根下按路径解析，并可用 `component_type` 取子组件。
- 包围盒在 contents 空间用 `TryGetObjectRendererBounds` 汇总，示例中 Trim 球体 z 半径 0.25 使初始包围盒 z 尺寸为 0.5。
- 失败批处理在 `ApplyPrefabStep` 抛出后由 `EditPrefab` 的 `finally` 卸载临时内容，不会执行到 `SaveAsPrefabAsset`；因此前两步的 rename/delete 不会写入磁盘。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\prefab-edit --name "Prefab Edit Probe" --genre "Unity 预制体资产读写与批处理编辑" --core-loop "用受控编辑器动作读取并批处理修改预制体资产内部对象、组件与材质槽" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\prefab-edit --template rollball

node bin\game-harness.mjs tool game_task_create --workspace examples\probes\prefab-edit --json '{"title":"验证预制体资产读写与批处理编辑（get_prefab / edit_prefab）","description":"在独立 prefab-edit 探针里用真实 Unity 验证预制体读取、批处理编辑增删改名变换父级组件字段材质槽、失败不落盘与 EditMode 断言。","acceptance":"EditMode 测试覆盖并通过预制体结构、组件字段、材质与失败不落盘断言（PrefabEditTests，XML 平台为 EditMode）","area":"code","priority":"P0"}'

node bin\game-harness.mjs editor create_material --workspace examples\probes\prefab-edit --json '{"material_path":"Assets/PrefabLab/Accent.mat","color":[0.85,0.45,0.2,1]}'
node bin\game-harness.mjs editor create_material --workspace examples\probes\prefab-edit --json '{"material_path":"Assets/PrefabLab/Dark.mat","color":[0.15,0.18,0.25,1]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\prefab-edit --json '{"scene_path":"Assets/PrefabLab/Lab.unity","include_default_objects":true}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\prefab-edit --json '{"scene_path":"Assets/PrefabLab/Lab.unity","objects":[{"name":"Gate","primitive":"empty"},{"name":"Body","primitive":"cube","parent":"Gate","position":[0,1,0],"scale":[1.2,2,0.4],"material_path":"Assets/PrefabLab/Accent.mat"},{"name":"Trim","primitive":"sphere","parent":"Gate","position":[0,2.3,0],"scale":[0.5,0.5,0.5],"material_path":"Assets/PrefabLab/Dark.mat"}]}'
node bin\game-harness.mjs editor create_prefab --workspace examples\probes\prefab-edit --json '{"scene_path":"Assets/PrefabLab/Lab.unity","object_path":"Gate","prefab_path":"Assets/PrefabLab/Gate.prefab"}'
node bin\game-harness.mjs editor delete_object --workspace examples\probes\prefab-edit --json '{"scene_path":"Assets/PrefabLab/Lab.unity","object_path":"Gate"}'
node bin\game-harness.mjs editor get_prefab --workspace examples\probes\prefab-edit --json '{"prefab_path":"Assets/PrefabLab/Gate.prefab"}'

node bin\game-harness.mjs editor edit_prefab --workspace examples\probes\prefab-edit --json '{"prefab_path":"Assets/PrefabLab/Gate.prefab","steps":[{"op":"add_object","name":"Mount","primitive":"empty","parent":"Gate","position":[0,2.8,0]},{"op":"add_object","name":"Banner","primitive":"cube","parent":"Gate","position":[0,0,0.3],"scale":[0.6,0.2,0.1],"material_path":"Assets/PrefabLab/Dark.mat"},{"op":"add_object","name":"Temp","primitive":"empty","parent":"Gate"},{"op":"delete_object","object_path":"Gate/Temp"},{"op":"rename_object","object_path":"Gate/Trim","new_name":"Finial"},{"op":"set_transform","object_path":"Gate/Body","position":[0,1.2,0],"scale":[1.5,2,0.5]},{"op":"set_parent","object_path":"Gate/Banner","parent":"Gate/Mount"},{"op":"set_transform","object_path":"Gate/Mount/Banner","position":[0,0.3,0]},{"op":"add_component","object_path":"Gate/Finial","component_type":"Rigidbody","properties":[{"name":"m_Mass","type":"float","value":2.5},{"name":"m_UseGravity","type":"bool","value":false}]},{"op":"set_component","object_path":"Gate/Finial","component_type":"Rigidbody","properties":[{"name":"m_Mass","type":"float","value":3.25}]},{"op":"remove_component","object_path":"Gate/Finial","component_type":"SphereCollider"},{"op":"assign_material","object_path":"Gate/Mount/Banner","material_paths":["Assets/PrefabLab/Accent.mat"]},{"op":"assign_material","object_path":"Gate/Finial","material_path":"Assets/PrefabLab/Dark.mat"}]}'

# 负向拒绝示例（每条应失败且不修改 Gate.prefab）
node bin\game-harness.mjs editor edit_prefab --workspace examples\probes\prefab-edit --json '{"prefab_path":"Assets/PrefabLab/Gate.prefab","steps":[{"op":"rename_object","object_path":"Gate/Body","new_name":"BodyMutated"},{"op":"delete_object","object_path":"Gate/Mount/Banner"},{"op":"set_transform","object_path":"Gate/Missing","position":[0,0,1]}]}'
node bin\game-harness.mjs editor edit_prefab --workspace examples\probes\prefab-edit --json '{"prefab_path":"Assets/PrefabLab/Gate.prefab","steps":[{"op":"delete_object","object_path":"Gate"}]}'
node bin\game-harness.mjs editor get_prefab --workspace examples\probes\prefab-edit --json '{"prefab_path":"Assets/PrefabLab/Gate.prefab"}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\prefab-edit
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\prefab-edit --json '{"id":"<editmode-job-id>","timeout_ms":240000}'
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\prefab-edit --json '{"id":"T1","status":"done","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\prefab-edit --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
```

`Assets/PrefabLab/` 下的 `Accent.mat`、`Dark.mat`、`Lab.unity`、`Gate.prefab`、`Tests/Editor/PrefabEditTests.cs` 与测试 asmdef，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，只验证 `Assets/` 下 `.prefab` 资产的读取与受控批处理编辑；不是外部第三方工程验证，也不验证预制体变体、override 合并、预制体阶段（Prefab Stage）UI 或脚本组件内部逻辑。
- `get_prefab` 只读、不保存，不修改预制体或场景；返回的 `prefab_hierarchy` 每项含 `path/name/depth/active/components/local_position/local_euler/local_scale/prefab`（仅嵌套预制体实例根填 `prefab` 资产路径），包围盒为 contents 空间，不等同于实例化后的世界空间包围盒。
- `edit_prefab` 的 `steps` 为 1–100 步，支持 `add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material` 九种 `op`；只允许各 `op` 白名单字段；`object_path` 须包含根对象名，禁止删除或重挂根对象、禁止把对象挂到自身或后代；`add_object` 只支持 empty 与 cube/sphere/capsule/cylinder/plane/quad 基础几何体，不支持新增嵌套 prefab 实例或自定义 Mesh；组件属性仍是顶层简单字段与 `object` 引用（支持 `Assets/` 资产或预制体内对象完整路径 + `component_type`），不支持数组/嵌套 struct，禁止增删 `Transform`/`RectTransform`。
- 批处理步骤在同一个临时 Prefab Contents 上顺序执行，任一步抛错即整批不保存并卸载；全部成功只保存一次并返回 `applied_count / modified_paths / saved: true` 与修改后的 `get_prefab` 同构摘要。不提供跨调用事务回滚、Undo，失败 job 仅用于证明“失败不落盘”，不作为完成证据。
- `create_prefab_variant` 是路线图可选项，本版未实现，留到后续确有需求时再评估。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `get_prefab` / `edit_prefab` 会在启动 Unity 前按 `BridgeVersion >= 0.7.20` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。