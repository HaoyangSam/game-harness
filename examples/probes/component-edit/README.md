# Component Edit 探针（V0.7.9）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的组件配置能力——`get_component`、`add_component`、`set_component`、`remove_component`——以及 `add_objects` 的 `prefab_path` 批量实例化。基础工程沿用 RollBall 模板作为可编译、可测试夹具；新增的 `Assets/Game/ComponentLab/Lab.unity`、原创脚本 `ProbeTunable.cs` 与 `ComponentEditTests.cs` 只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 初始场景与材质 | `create_material` `Accent.mat`；`create_scene` `Lab.unity`；`add_objects` 创建 `Lab`（y=2）与 `Template` 立方体 | 材质 job `job-mxyxwthg-9aff`；场景 job `job-mxyxxf5u-a5e8`；`add_objects` job `job-mxyxxqij-42da` exit=0，创建 2 个对象 |
| 生成预制体 | `create_prefab` `Lab/Template` → `Marker.prefab`；`delete_object` 删除 `Lab/Template` | job `job-mxyxy1bw-7288`、`job-mxyxy996-62b1` exit=0 |
| 批量预制体实例化 | `add_objects` + `objects[].prefab_path` 一次创建 `Hero`、`Anchor`、`Props`、`Marker_A`、`Marker_B`、`Marker_C`（共 6 个对象） | job `job-mxyxykdl-1942` exit=0；`get_hierarchy` job `job-mxyxyv5r-e36d` 读回 9 个对象，`Marker_A/B/C` 均标注 `(prefab: Assets/Game/ComponentLab/Marker.prefab)` |
| 添加/读取 Rigidbody | `add_component` `Lab/Hero` `Rigidbody`；`get_component` 读回字段 | job `job-mxyxz68d-bd77`（exit=0）；`job-mxyxzel9-baf2` 返回 14 项：`m_Mass`、`m_UseGravity`、`m_IsKinematic` 等；`m_InertiaRotation`（Quaternion）、`m_IncludeLayers`/`m_ExcludeLayers`（LayerMask）标为 `unsupported` 且 `editable:false` |
| 修改内置组件字段 | `set_component` `Lab/Hero` `Rigidbody`：`m_Mass=2.5`（float）、`m_UseGravity=false`（bool）、`m_IsKinematic=true`（bool） | job `job-mxyxzppz-1c9a` exit=0 |
| 添加脚本组件并读取字段 | `add_component` `ProbeTunable`；`add_component` `SphereCollider`；`get_component` `ProbeTunable` | `job-mxyxzxw3-64c2`、`job-mxyy05v3-1aad` exit=0；首轮 `job-mxyy0dud-48fe` 暴露 `label` 被 `SerializedProperty.isArray` 误标为 array/只读（Unity 对 string 返回 isArray=true），已在桥中修正后重新验证 |
| 写入全部支持的字段类型 | `set_component` `Lab/Hero` `ProbeTunable`，12 个字段：float / int / bool / string / vector2 / vector3 / vector4 / color / enum / object（场景 Transform）/ object（`.mat` 资产）/ object（`.prefab` 资产） | job `job-mxyy0vfs-5e1f` exit=0；`get_component` 读回 job `job-mxyy1489-6dc9`：`label = hello-harness · string`、`mode = Fast`、`target = Lab/Anchor · Transform`、`accentMaterial = Assets/Game/ComponentLab/Accent.mat`、`markerPrefab = Assets/Game/ComponentLab/Marker.prefab` 等全部一致 |
| 移除组件 | `remove_component` `Lab/Hero` `SphereCollider` | job `job-mxyy1gqs-2dab` exit=0；最终 `Hero` 组件列表无 `SphereCollider` |
| 添加组件时同时配置属性 | `add_component` `Lab/Anchor` `SphereCollider`，同时传 `properties: [{ name: "m_Radius", type: "float", value: 0.4 }]` | job `job-mxyy1ohs-b802` exit=0；`get_component` job `job-mxyy1wgm-a150` 读回 `m_Radius = 0.400000006` |
| 负向拒绝 | `remove_component` `Transform`；`set_component` 用 `int` 写 `m_Mass`；`add_component` 未知类型；`add_component` `Transform` | 分别失败：`job-mxyy2ay2-462e`（`Transform cannot be added or removed`）、`job-mxyy2jbl-0016`（`properties[0] (m_Mass) is Float, not int`）、`job-mxyy2qui-4241`（`component type not found`）、`job-mxyy2ys7-cfb3`；均未保存；最终 `get_component` Rigidbody job `job-mxyy4tmw-22df` 仍读回 `m_Mass=2.5`、`m_UseGravity=false`、`m_IsKinematic=true` |
| 最终层级 | `get_hierarchy` | job `job-mxyy5201-e883` 读回 9 个对象：`Lab/Hero` 为 `[Transform, MeshFilter, BoxCollider, MeshRenderer, Rigidbody, ProbeTunable]`，`Lab/Anchor` 为 `[Transform, SphereCollider]`，`Lab/Props/Marker_A`、`Lab/Props/Marker_B`、`Lab/Marker_C` 为预制体实例 |
| 静态检查 | `inspect` | 错误 0 · 提醒 0；场景 2、预制体 1、材质 2、脚本 10、asmdef 7；构建场景 1/1（`Assets/Game/ComponentLab/Lab.unity`） |
| EditMode 测试 | `preset unity_editmode_tests` | job `job-mxyy3mnq-d058` **8/8 通过**（RollBall 原有 7 项 + `ComponentEditTests` 1 项），exit=0，result=Passed |
| Windows 构建与冒烟 | `set_build_scenes` → `preset unity_build_windows` → `GameHarness.exe -batchmode -nographics -rb-smoke` | `set_build_scenes` job `job-mxyy3bol-8316`；构建 job `job-mxyy3x79-9423` passed/exit=0（约 27 秒）；冒烟退出 0，日志 `C:\Users\admin\Documents\game-harness-validation\component-edit-smoke.log` 记录 `[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing` |
| 旧桥拒绝（V0.7.9 当时） | 用 `examples/probes/scene-edit`（旧 `HarnessBridge.cs`）调用 `get_component` | CLI 启动 Unity 前直接返回 `BRIDGE_OUTDATED`，提示用最新模板覆盖 `Assets/GameHarness/Editor/HarnessBridge.cs`；未启动任务、未改写旧工程。V0.7.10 起所有探针桥已统一同步到 0.7.10，旧桥拒绝改由单测桩覆盖 |

## 最终场景 `Assets/Game/ComponentLab/Lab.unity`（`get_hierarchy` job `job-mxyy5201-e883`）

```text
Main Camera [Transform, Camera, AudioListener]
Directional Light [Transform, Light]
Lab [Transform]                                                    local pos (0,2,0)
  Hero [Transform, MeshFilter, BoxCollider, MeshRenderer, Rigidbody, ProbeTunable]
  Anchor [Transform, SphereCollider(radius=0.4)]
  Props [Transform]                                                local pos (0,0,3)
    Marker_A [Transform, MeshFilter, BoxCollider, MeshRenderer]    prefab Marker.prefab · local pos (-1,0,0) · euler (0,30,0) · scale (0.75,0.75,0.75)
    Marker_B [Transform, MeshFilter, BoxCollider, MeshRenderer]    prefab Marker.prefab · local pos (1,0,0)
  Marker_C [Transform, MeshFilter, BoxCollider, MeshRenderer]      prefab Marker.prefab · local pos (0,1.5,0)
```

`ComponentEditTests` 读取已保存场景并断言：根对象 3 个、`Lab` y=2、`Hero` 的 `Rigidbody` 三项字段与 `ProbeTunable` 全部 12 项字段（含 `Transform` / `Accent.mat` / `Marker.prefab` 三种对象引用）、`Hero` 无 `SphereCollider` 且保留 `BoxCollider` 与材质、`Anchor` 的 `SphereCollider.radius=0.4`、`Props` 下两个预制体实例与 `Lab/Marker_C` 的连接状态/局部与世界变换、`Marker.prefab` 资产保留网格/渲染器/碰撞体/材质。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\component-edit --name "Component Edit Probe" --genre "Unity 组件字段配置与批量预制体实例化" --core-loop "用受控编辑器动作增删组件、读写序列化字段并批量实例化预制体" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\component-edit --template rollball

node bin\game-harness.mjs editor create_material --workspace examples\probes\component-edit --json '{"action":"create_material","material_path":"Assets/Game/ComponentLab/Accent.mat","color":[0.85,0.33,0.18,1]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\component-edit --json '{"action":"create_scene","scene_path":"Assets/Game/ComponentLab/Lab.unity","include_default_objects":true,"set_build_scene":false}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\component-edit --json '{"action":"add_objects","scene_path":"Assets/Game/ComponentLab/Lab.unity","objects":[{"name":"Lab","primitive":"empty","position":[0,2,0]},{"name":"Template","primitive":"cube","parent":"Lab","position":[0,0,-1],"scale":[0.5,0.5,0.5],"material_path":"Assets/Game/ComponentLab/Accent.mat"}]}'
node bin\game-harness.mjs editor create_prefab --workspace examples\probes\component-edit --json '{"action":"create_prefab","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Template","prefab_path":"Assets/Game/ComponentLab/Marker.prefab"}'
node bin\game-harness.mjs editor delete_object --workspace examples\probes\component-edit --json '{"action":"delete_object","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Template"}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\component-edit --json '{"action":"add_objects","scene_path":"Assets/Game/ComponentLab/Lab.unity","objects":[{"name":"Hero","primitive":"cube","parent":"Lab","position":[0,0,0],"material_path":"Assets/Game/ComponentLab/Accent.mat"},{"name":"Anchor","primitive":"empty","parent":"Lab","position":[2,0,0]},{"name":"Props","primitive":"empty","parent":"Lab","position":[0,0,3]},{"name":"Marker_A","prefab_path":"Assets/Game/ComponentLab/Marker.prefab","parent":"Lab/Props","position":[-1,0,0],"rotation":[0,30,0],"scale":[0.75,0.75,0.75]},{"name":"Marker_B","prefab_path":"Assets/Game/ComponentLab/Marker.prefab","parent":"Lab/Props","position":[1,0,0]},{"name":"Marker_C","prefab_path":"Assets/Game/ComponentLab/Marker.prefab","parent":"Lab","position":[0,1.5,0]}]}'

node bin\game-harness.mjs editor add_component --workspace examples\probes\component-edit --json '{"action":"add_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Hero","component_type":"Rigidbody"}'
node bin\game-harness.mjs editor set_component --workspace examples\probes\component-edit --json '{"action":"set_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Hero","component_type":"Rigidbody","properties":[{"name":"m_Mass","type":"float","value":2.5},{"name":"m_UseGravity","type":"bool","value":false},{"name":"m_IsKinematic","type":"bool","value":true}]}'
node bin\game-harness.mjs editor add_component --workspace examples\probes\component-edit --json '{"action":"add_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Hero","component_type":"ProbeTunable"}'
node bin\game-harness.mjs editor add_component --workspace examples\probes\component-edit --json '{"action":"add_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Hero","component_type":"SphereCollider"}'
node bin\game-harness.mjs editor set_component --workspace examples\probes\component-edit --json '{"action":"set_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Hero","component_type":"ProbeTunable","properties":[{"name":"speed","type":"float","value":4.5},{"name":"count","type":"int","value":7},{"name":"activeFlag","type":"bool","value":true},{"name":"label","type":"string","value":"hello-harness"},{"name":"uvOffset","type":"vector2","value":[0.25,0.75]},{"name":"offset","type":"vector3","value":[1,2,3]},{"name":"weights","type":"vector4","value":[1,2,3,4]},{"name":"tint","type":"color","value":[0.2,0.4,0.6,1]},{"name":"mode","type":"enum","value":"Fast"},{"name":"target","type":"object","value":"Lab/Anchor","component_type":"Transform"},{"name":"accentMaterial","type":"object","value":"Assets/Game/ComponentLab/Accent.mat"},{"name":"markerPrefab","type":"object","value":"Assets/Game/ComponentLab/Marker.prefab"}]}'
node bin\game-harness.mjs editor remove_component --workspace examples\probes\component-edit --json '{"action":"remove_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Hero","component_type":"SphereCollider"}'
node bin\game-harness.mjs editor add_component --workspace examples\probes\component-edit --json '{"action":"add_component","scene_path":"Assets/Game/ComponentLab/Lab.unity","object_path":"Lab/Anchor","component_type":"SphereCollider","properties":[{"name":"m_Radius","type":"float","value":0.4}]}'

node bin\game-harness.mjs editor set_build_scenes --workspace examples\probes\component-edit --json '{"action":"set_build_scenes","scene_paths":["Assets/Game/ComponentLab/Lab.unity"]}'
node bin\game-harness.mjs inspect --workspace examples\probes\component-edit
node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\component-edit
node bin\game-harness.mjs wait <editmode-job-id> --workspace examples\probes\component-edit
node bin\game-harness.mjs preset unity_build_windows --workspace examples\probes\component-edit
node bin\game-harness.mjs wait <build-job-id> --workspace examples\probes\component-edit
& "examples\probes\component-edit\UnityProject\Builds\Windows\GameHarness.exe" -batchmode -nographics -rb-smoke -logFile "C:\Users\admin\Documents\game-harness-validation\component-edit-smoke.log"
```

`Assets/Game/ComponentLab/` 下的 `ProbeTunable.cs`、`GameHarness.ComponentLab.Runtime.asmdef`、测试 asmdef、`ComponentEditTests.cs`，以及 `Accent.mat`、`Marker.prefab`、`Lab.unity` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，验证组件动作与批量预制体在真实 Unity 场景的保存、层级、预制体链接、EditMode 断言、构建与启动链路；不是外部第三方工程或完整游戏验证。
- 组件动作当前基于 `SerializedObject` / `SerializedProperty`：支持 `float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object` 的顶层序列化字段；不支持数组/列表、嵌套 struct、Quaternion、LayerMask 等复合字段（`get_component` 会标 `editable:false`），也不能直接编辑 `.prefab` 资产内部、预制体变体或跨调用回滚。复杂结构仍需编写 Editor 脚本或 `game_custom_run`。
- `object` 引用支持 `null`、场景对象路径（可配 `component_type` 指定组件）与 `Assets/` 资产路径；子资产、运行时动态对象不在支持范围。`add_component` / `set_component` 任一项校验或写入失败时整批不保存。
- `add_objects` 的 `prefab_path` 只接受已有 `.prefab` 资产，不能与 `primitive` / `mesh_path` / `material_path` / `add_collider:true` 同用；未实现 prefab 变体、嵌套覆写或资产内部覆写。
- 桥自动安装只在目标文件缺失时复制；旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用新动作会被 `assertBridgeActionSupport` 在启动 Unity 前以 `BRIDGE_OUTDATED` 拒绝，需从 `templates/rollball-3d/Assets/GameHarness/Editor/HarnessBridge.cs` 更新。
- 构建产物 `UnityProject/Builds/` 与日志 `C:\Users\admin\Documents\game-harness-validation\component-edit-smoke.log` 在仓库外忽略，不提交；探针脚本、场景与资源均为自建原创内容，不来自任何第三方游戏。