# Scene Edit 探针（V0.7.8）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的三个对象编辑动作——`set_object`、`delete_object`、`instantiate_prefab`——在真实场景与构建链路里可用；不是打磨某款游戏。基础工程沿用 RollBall 模板作为可编译、可测试夹具，新增的 `Assets/Game/EditLab.unity` 与 `Marker.prefab` 是纯验证产物。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 初始场景与材质 | `create_material` `Accent.mat`；`create_scene` `EditLab.unity`；`add_objects` + `scene-edit-kit.json` | 材质 job `job-mxyv5zjv-f523`；场景 job `job-mxyv6jqi-1ff4`；`add_objects` job `job-mxyv6wy4-ab55` 一次创建 6 个对象：`EditLab`、`Target`、`Target/Child`、`Group`、`DeleteMe`、`Template`，exit=0 |
| 改名 / 变换 / 失活 | `set_object` `EditLab/Target` → `new_name: Hero`、`position:[1,2,3]`、`rotation:[0,90,0]`、`scale:[2,2,2]`、`active:false` | job `job-mxyv78b1-070c` exit=0，返回 `EditLab/Hero`；随后 `get_hierarchy` job `job-mxyv7fuq-4833` 读回 8 个对象，`EditLab/Hero (inactive)`，原 `Child` 路径变为 `EditLab/Hero/Child` 保持父子关系 |
| 循环挂父被拒 | `set_object` `EditLab/Hero` → `parent:"EditLab/Hero/Child"` | job `job-mxyv7sj2-6786` 失败：`cannot parent an object to itself or its descendant`，未保存非法层级 |
| 重挂父级 + 改名 | `set_object` `EditLab/Hero/Child` → `parent:"EditLab/Group"`、`new_name:"MovedChild"` | job `job-mxyv8bxs-dbcb` exit=0，返回 `EditLab/Group/MovedChild`；局部坐标 `[0,1,0]` 与缩放保持 |
| 重新激活 | `set_object` `EditLab/Hero` → `active:true` | job `job-mxyv8k2r-2141` exit=0 |
| 预制体创建 | `create_prefab` `EditLab/Template` → `Assets/Game/EditLab/Marker.prefab` | job `job-mxyv8rmz-c0e2` exit=0，`Marker.prefab` 保留立方体网格、`BoxCollider`、`MeshRenderer` 与 `Accent` 材质 |
| 预制体实例化 | `instantiate_prefab` `Marker_A`（Group 下，position `[2,0,0]`、rotation `[0,45,0]`、scale `[0.5,0.5,0.5]`）；`Marker_B`（EditLab 下，position `[0,0,-2]`，其余默认） | job `job-mxyv9403-815d` → `EditLab/Group/Marker_A`；job `job-mxyv9bys-6792` → `EditLab/Marker_B`；层级读回均标注 `(prefab: Assets/Game/EditLab/Marker.prefab)` |
| 空 parent 移到场景根 | `set_object` `EditLab/Marker_B` → `parent:""` | job `job-mxyv9jj0-19da` exit=0，返回 `Marker_B`（场景根），局部坐标保持 `[0,0,-2]` |
| 删除对象 | `delete_object` `EditLab/Template`；`delete_object` `EditLab/DeleteMe` | job `job-mxyv9r29-f56c` 与 `job-mxyv9yt3-d533` 均 exit=0；最终层级没有 `Template`/`DeleteMe` |
| 缺失目标与重复路径被拒 | `set_object` 把对象挂到自身后代；`delete_object` `EditLab/NoSuchObject`；`instantiate_prefab` 缺失 `Missing.prefab`；`instantiate_prefab` 重复 `EditLab/Group/Marker_A` | 分别失败：`cannot parent an object to itself or its descendant`（`job-mxyv7sj2-6786`）；`object not found: EditLab/NoSuchObject`（`job-mxyv80oc-3dd3`）；`prefab asset not found: Assets/Game/EditLab/Missing.prefab`（`job-mxyvajhh-2227`）；`target object path already exists: EditLab/Group/Marker_A`（`job-mxyvarf1-6508`），未生成 `Ghost` 或重复实例 |
| 冒烟通道净空调整 | `set_object` `EditLab/Group` → `position:[0,2,0]` | job `job-mxyvcexv-9468` exit=0；把 Group 抬到 y=2，避免实例化道具挡住 RollBall `-rb-smoke` 的 +X 移动路径；最终层级 job `job-mxyvg205-04e7` 读回 8 个对象 |
| 静态检查 | `inspect` | 错误 0 · 提醒 0；场景 2、预制体 1、材质 2、脚本 9、asmdef 6；构建场景 1/1（`Assets/Game/EditLab.unity`） |
| EditMode 测试 | `preset unity_editmode_tests` | 最终 job `job-mxyvd9gq-959b` **8/8 通过**（RollBall 原有 7 项 + `SceneEditTests` 1 项）；XML 中 `EditedSceneReflectsSetObjectReparentDeleteAndPrefabInstances` 为 Passed。说明：调整 Group 后首次复跑 `job-mxyvcuci-6df1` 7/8 失败，是新增测试把 `Marker_A` 世界 y 误写成 3（实际 Group y=2 + local y=0 = 2），修正断言后通过，不是桥错误 |
| Windows 构建与冒烟 | `set_build_scenes` → `preset unity_build_windows` → `GameHarness.exe -batchmode -nographics -rb-smoke` | `set_build_scenes` job `job-mxyvbfaf-c32d`；构建 job `job-mxyvdkzc-8149` passed/exit=0（约 27.8 秒）；冒烟退出 0，日志 `C:\Users\admin\Documents\game-harness-validation\scene-edit-smoke.log` 记录 `[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing` |

## 最终场景 `Assets/Game/EditLab.unity`（`get_hierarchy` job `job-mxyvg205-04e7`）

```text
Main Camera [Transform, Camera, AudioListener]
Directional Light [Transform, Light]
EditLab [Transform]
  Hero [Transform, MeshFilter, BoxCollider, MeshRenderer]        local pos (1,2,3) · euler (0,90,0) · scale (2,2,2) · active=true
  Group [Transform]                                              local pos (0,2,0)
    MovedChild [Transform, MeshFilter, BoxCollider, MeshRenderer]    local pos (0,1,0) · scale (0.5,0.5,0.5)
    Marker_A [Transform, MeshFilter, BoxCollider, MeshRenderer]      prefab Marker.prefab · local pos (2,0,0) · euler (0,45,0) · scale (0.5,0.5,0.5)
Marker_B [Transform, MeshFilter, BoxCollider, MeshRenderer]      prefab Marker.prefab · root · local pos (0,0,-2) · scale (1,1,1)
```

`SceneEditTests` 读取已保存场景并断言：根对象数量、`Hero` 的局部变换与激活状态、`Child → MovedChild` 的重挂结果、`Template`/`DeleteMe` 已删除、`Marker_A`/`Marker_B` 是 `PrefabInstanceStatus.Connected` 的预制体实例、位置/旋转/缩放与 `Accent` 材质/`BoxCollider` 保留、以及被拒绝的缺失预制体没有留下 `Ghost`。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\scene-edit --name "Scene Edit Probe" --genre "Unity 场景对象编辑与预制体实例化" --core-loop "用受控编辑器动作改名、调整变换、重挂父级、切换激活、删除对象并实例化预制体" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\scene-edit --template rollball

node bin\game-harness.mjs editor create_material --workspace examples\probes\scene-edit --json '{"action":"create_material","material_path":"Assets/Game/EditLab/Accent.mat","color":[0.85,0.33,0.18,1]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\scene-edit --json '{"action":"create_scene","scene_path":"Assets/Game/EditLab.unity","include_default_objects":true,"set_build_scene":false}'
$kit = Get-Content -Raw -LiteralPath "examples\probes\scene-edit\scene-edit-kit.json"
node bin\game-harness.mjs editor add_objects --workspace examples\probes\scene-edit --json $kit

node bin\game-harness.mjs editor set_object --workspace examples\probes\scene-edit --json '{"action":"set_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Target","new_name":"Hero","position":[1,2,3],"rotation":[0,90,0],"scale":[2,2,2],"active":false}'
node bin\game-harness.mjs editor set_object --workspace examples\probes\scene-edit --json '{"action":"set_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Hero/Child","parent":"EditLab/Group","new_name":"MovedChild"}'
node bin\game-harness.mjs editor set_object --workspace examples\probes\scene-edit --json '{"action":"set_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Hero","active":true}'
node bin\game-harness.mjs editor create_prefab --workspace examples\probes\scene-edit --json '{"action":"create_prefab","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Template","prefab_path":"Assets/Game/EditLab/Marker.prefab"}'
node bin\game-harness.mjs editor instantiate_prefab --workspace examples\probes\scene-edit --json '{"action":"instantiate_prefab","scene_path":"Assets/Game/EditLab.unity","prefab_path":"Assets/Game/EditLab/Marker.prefab","name":"Marker_A","parent":"EditLab/Group","position":[2,0,0],"rotation":[0,45,0],"scale":[0.5,0.5,0.5]}'
node bin\game-harness.mjs editor instantiate_prefab --workspace examples\probes\scene-edit --json '{"action":"instantiate_prefab","scene_path":"Assets/Game/EditLab.unity","prefab_path":"Assets/Game/EditLab/Marker.prefab","name":"Marker_B","parent":"EditLab","position":[0,0,-2]}'
node bin\game-harness.mjs editor set_object --workspace examples\probes\scene-edit --json '{"action":"set_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Marker_B","parent":""}'
node bin\game-harness.mjs editor delete_object --workspace examples\probes\scene-edit --json '{"action":"delete_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Template"}'
node bin\game-harness.mjs editor delete_object --workspace examples\probes\scene-edit --json '{"action":"delete_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/DeleteMe"}'
node bin\game-harness.mjs editor set_object --workspace examples\probes\scene-edit --json '{"action":"set_object","scene_path":"Assets/Game/EditLab.unity","object_path":"EditLab/Group","position":[0,2,0]}'
node bin\game-harness.mjs editor get_hierarchy --workspace examples\probes\scene-edit --json '{"action":"get_hierarchy","scene_path":"Assets/Game/EditLab.unity"}'

node bin\game-harness.mjs editor set_build_scenes --workspace examples\probes\scene-edit --json '{"action":"set_build_scenes","scene_paths":["Assets/Game/EditLab.unity"]}'
node bin\game-harness.mjs inspect --workspace examples\probes\scene-edit
node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\scene-edit
node bin\game-harness.mjs wait <editmode-job-id> --workspace examples\probes\scene-edit
node bin\game-harness.mjs preset unity_build_windows --workspace examples\probes\scene-edit
node bin\game-harness.mjs wait <build-job-id> --workspace examples\probes\scene-edit
& "examples\probes\scene-edit\UnityProject\Builds\Windows\GameHarness.exe" -batchmode -nographics -rb-smoke -logFile "C:\Users\admin\Documents\game-harness-validation\scene-edit-smoke.log"
```

`Assets/Game/EditLab/` 下的 `Accent.mat`、`Marker.prefab`、测试 asmdef 与 `SceneEditTests.cs`、`scene-edit-kit.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，只验证编辑动作在真实 Unity 场景的保存、层级、预制体链接、构建与启动链路；不是外部第三方工程或完整游戏验证。
- 当前动作仍窄：`set_object` 只改场景对象的名称、局部变换、父级与激活状态，不添加/移除组件、不改材质/网格/组件字段，也不编辑 `.prefab` 资产内部；批量编辑与跨调用事务回滚尚未实现。
- 桥自动安装只在目标文件缺失时复制。旧工作区（例如 V0.7.7 之前的探针）里已有的 `HarnessBridge.cs` 不会被覆盖；要使用新动作，请从 `templates/rollball-3d/Assets/GameHarness/Editor/HarnessBridge.cs` 更新该文件后重试。
- 构建产物 `UnityProject/Builds/` 与日志 `C:\Users\admin\Documents\game-harness-validation\scene-edit-smoke.log` 在仓库外忽略，不提交；探针脚本与资源为自建原创内容，不来自任何第三方游戏。