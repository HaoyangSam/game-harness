# Animation Clip 探针（V0.7.21）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的动画片段读写与预览采样能力——`get_animation_clip`、`set_animation_clip` 及 `capture_preview` 的 `animation_clip_path / animation_object_path / animation_time`——覆盖 Transform 关键帧曲线写入与读回、场景动画姿态采样与渲染后恢复、透明预制体资产动画预览、超长采样时间与缺失目标对象的负向拒绝，以及 EditMode 测试对 `Lift.anim` 曲线与 `Actor.prefab` 结构的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/AnimLab/` 下的材质、场景、动画片段与预制体均由真实编辑器动作生成，只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 夹具生成 | `create_material` 生成 `Accent.mat` / `Dark.mat`；`create_scene` 生成 `Lab.unity`（无默认对象）；`add_objects` 创建 `Actor`（empty）+ `Cube`（cube，y=0.5，scale 0.8，`Accent.mat`）+ `Arm`（cube，pos 0.8/0.5/0，scale 1.6/0.2/0.2，`Dark.mat`） | `job-my06ewud-7186` / `job-my06f4sr-6d0a` / `job-my06fcdp-5c07` / `job-my06fo8i-e504` 全部 exit=0 |
| 写入动画片段 | `set_animation_clip` 写 `Assets/AnimLab/Lift.anim`：3 组曲线（根 `localPosition` 线性 0→1.5y、根 `localScale` smooth 1→1.4、`Arm` `localRotation` 线性 0→绕 Y 90°）、`loop=true`、`frame_rate=30` | 初次用 `Actor` / `Actor/Arm` 路径写入 `job-my06fzvd-fde9` 后采样无效，修正为相对采样根的 `""` 与 `"Arm"` 覆盖写入 `job-my06hf6x-18f3` exit=0：10 条标量曲线 / 6 关键帧 / 1 秒 / 30fps / Loop；SHA256 `8D5F1D0DF3ED42EBCFD5ADEB75DFAAD7E966BB499BFFA22325082E616853F511` |
| 读取动画片段 | `get_animation_clip` 传 `animation_clip_path: Assets/AnimLab/Lift.anim` | `job-my06hn52-e137` exit=0：返回 10 条标量曲线（根 3 位置 + 3 缩放、`Arm` 4 旋转），按 path + 属性排序，关键帧含 `time/value/interpolation`；只读，不改 `Lift.anim` |
| 场景动画采样 t=0/t=1 | `capture_preview` 传 `scene_path: Assets/AnimLab/Lab.unity`、`animation_clip_path`、`animation_object_path: Actor`、`animation_time: 0` / `1`，自定义相机 `[4.2,3,-5.4]` → 目标 `[0,1.4,0]`、FOV 35、`light_direction [0.5,-1,0.4]`、320×320、`background_color [0.12,0.14,0.18,1]` | `job-my06v0ch-77d0`（t=0，`Previews/scene-t0.png` 5084 字节、RGB colorType 2）与 `job-my06us09-c0ae`（t=1，`Previews/scene-t1.png` 6201 字节）均 exit=0 且内容不同：t=0 保持静止姿态，t=1 显示 Actor 上移 + 放大 + Arm 旋转且完整可见，证明采样后姿态已恢复且场景未保存 |
| 透明资产动画预览 | `capture_preview` 传 `asset_path: Assets/AnimLab/Actor.prefab`、`transparent_background: true`、同套相机/主光、`animation_clip_path`、`animation_time: 0` / `1`，省略 `animation_object_path` 表示资源根 | `Previews/actor-t0.png` 5410 字节、`Previews/actor-t1.png` 8095 字节（`job-my06v8hn-ba36` exit=0），均为 320×320 RGBA colorType 6 且内容不同；临时预制体实例渲染后销毁，不保存场景 |
| 负向：采样时间越界 | `capture_preview` 场景 `animation_time: 2`（片段长度 1） | `job-my06nsin-e23b` exit=1：`animation_time 2 exceeds clip length 1` |
| 负向：缺失采样目标 | `capture_preview` 场景 `animation_object_path: MissingTarget` | `job-my06o0vk-a494` exit=1：`animation target object not found` |
| 负向：输入校验 | Node 侧省略场景 `animation_object_path`、关键帧时间重复/非递增、`localRotation` 零四元数、空 `curves` 等 | 返回 `INVALID_INPUT`，不启动 Unity 且不生成/改动 `.anim` |
| EditMode 独立断言 | `preset unity_editmode_tests`：`AnimationClipTests` 两项——`LiftClipHasExpectedTransformCurves`（1 秒/30fps/Loop、10 条标量绑定、位置 y 0→1.5 中点 0.75、缩放 1→1.4 且 smooth 中点 1.2、旋转 y 0→0.7071068）与 `ActorPrefabMatchesAnimationRig`（Actor/Cube/Arm 层级、局部变换与 Accent/Dark 材质槽） | `job-my06ufv5-3666` **9/9 通过**（RollBall 7 + `AnimationClipTests` 2），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed | T1 与 G0 均以 `job-my06ufv5-3666`、`job-my06us09-c0ae`、`job-my06v0ch-77d0`、`job-my06v8hn-ba36` 回查通过；G1–G5 保持 pending |

### 真实 Unity 暴露的 API 细节

- **动画曲线路径相对采样根对象**：`AnimationUtility.GetCurveBindings` 返回的 `binding.path` 是相对 `SampleTransformAnimation` 传入目标对象的路径。场景采样根是 `animation_object_path: "Actor"`，所以 clip 根对象曲线 path 必须是 `""`、子对象是 `"Arm"`；最初写成 `"Actor"` / `"Actor/Arm"` 时找不到对应 Transform，t=0 与 t=1 预览字节完全相同。
- **`AnimationClip.SampleAnimation` 在编辑器批处理中未生效**：修正 path 后 `SampleAnimation(target, time)` 仍未把姿态写入场景对象，两次预览仍无差异。桥内改为 `SampleTransformAnimation(GameObject target, AnimationClip clip, float time)`：按 `AnimationUtility.GetCurveBindings` 读取 `m_LocalPosition.* / m_LocalRotation.* / m_LocalScale.*` 标量曲线，用 `curve.Evaluate(time)` 计算后写入相对路径对应 Transform（旋转四元数归一化）。
- **采样后恢复姿态**：场景预览在采样前用 `AnimationPoseBackup` 记录目标及全部后代的局部位置/旋转/缩放/`activeSelf`，渲染后恢复，因此 t=0 预览仍是原始静止姿态；资产预览创建临时实例，采样渲染后直接销毁，不保存场景或资产。
- **预览取景**：初版相机 `[3.4,2.4,-4.2]` 目标 `[0,1.1,0]` 在 t=1 时裁切了上移放大的物体；最终改为相机 `position [4.2,3.0,-5.4]`、`target [0,1.4,0]`、`fov 35`，t=1 的 Actor 与旋转后的 Arm 完整可见。
- **`smooth` 两关键帧的切线**：用 `ClampedAuto` 写入后从 Unity 读回两关键帧切线为 0，但 `curve.Evaluate(0.5)` 仍为 1.2（缩放中点），采样与 EditMode 断言均按实际求值结果验证；不承诺复杂曲线自动切线重建。
- **仅 Transform 标量曲线**：`set_animation_clip` 只写 `m_LocalPosition / m_LocalRotation / m_LocalScale`，采样只评估这些绑定；Animator Controller、脚本属性、骨骼/BlendShape/事件轨道不参与。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\animation-clip --name "Animation Clip Probe" --genre "Unity 动画片段读写与预览采样" --core-loop "用受控编辑器动作创建/读取简单 Transform 动画片段，并在预览中采样指定时间点姿态" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\animation-clip --template rollball

node bin\game-harness.mjs tool game_task_create --workspace examples\probes\animation-clip --json '{"title":"新建 animation-clip 探针并真实 Unity 验证 V0.7.21","description":"在独立探针工程中通过真实编辑器动作搭建 Actor 动画夹具、读写 Lift.anim、采样场景与预制体预览，并补 EditMode 数据测试。","acceptance":"AnimationClipTests 及探针 EditMode 测试全部通过，且在 t=0/t=1 产出内容不同的场景预览与透明资产预览 PNG","area":"code","priority":"P0"}'

node bin\game-harness.mjs editor create_material --workspace examples\probes\animation-clip --json '{"material_path":"Assets/AnimLab/Accent.mat","color":[0.85,0.45,0.2,1]}'
node bin\game-harness.mjs editor create_material --workspace examples\probes\animation-clip --json '{"material_path":"Assets/AnimLab/Dark.mat","color":[0.15,0.18,0.25,1]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","include_default_objects":false,"save":true}'
node bin\game-harness.mjs editor add_objects --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","save":true,"objects":[{"name":"Actor","primitive":"empty"},{"name":"Cube","primitive":"cube","parent":"Actor","material_path":"Assets/AnimLab/Accent.mat","position":[0,0.5,0],"scale":[0.8,0.8,0.8]},{"name":"Arm","primitive":"cube","parent":"Actor","material_path":"Assets/AnimLab/Dark.mat","position":[0.8,0.5,0],"scale":[1.6,0.2,0.2]}]}'

node bin\game-harness.mjs editor set_animation_clip --workspace examples\probes\animation-clip --json '{"animation_clip_path":"Assets/AnimLab/Lift.anim","loop":true,"frame_rate":30,"curves":[{"path":"","property":"localPosition","keys":[{"time":0,"value":[0,0,0],"interpolation":"linear"},{"time":1,"value":[0,1.5,0],"interpolation":"linear"}]},{"path":"","property":"localScale","keys":[{"time":0,"value":[1,1,1],"interpolation":"smooth"},{"time":1,"value":[1.4,1.4,1.4],"interpolation":"smooth"}]},{"path":"Arm","property":"localRotation","keys":[{"time":0,"value":[0,0,0,1],"interpolation":"linear"},{"time":1,"value":[0,0.7071068,0,0.7071068],"interpolation":"linear"}]}]}'
node bin\game-harness.mjs editor get_animation_clip --workspace examples\probes\animation-clip --json '{"animation_clip_path":"Assets/AnimLab/Lift.anim"}'

node bin\game-harness.mjs editor create_prefab --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","prefab_path":"Assets/AnimLab/Actor.prefab","object_path":"Actor"}'

node bin\game-harness.mjs editor capture_preview --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","output_path":"Previews/scene-t0.png","width":320,"height":320,"background_color":[0.12,0.14,0.18,1],"camera_position":[4.2,3,-5.4],"camera_target":[0,1.4,0],"camera_fov":35,"light_direction":[0.5,-1,0.4],"animation_clip_path":"Assets/AnimLab/Lift.anim","animation_time":0,"animation_object_path":"Actor"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","output_path":"Previews/scene-t1.png","width":320,"height":320,"background_color":[0.12,0.14,0.18,1],"camera_position":[4.2,3,-5.4],"camera_target":[0,1.4,0],"camera_fov":35,"light_direction":[0.5,-1,0.4],"animation_clip_path":"Assets/AnimLab/Lift.anim","animation_time":1,"animation_object_path":"Actor"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\animation-clip --json '{"asset_path":"Assets/AnimLab/Actor.prefab","output_path":"Previews/actor-t0.png","width":320,"height":320,"camera_position":[4.2,3,-5.4],"camera_target":[0,1.4,0],"camera_fov":35,"light_direction":[0.5,-1,0.4],"transparent_background":true,"animation_clip_path":"Assets/AnimLab/Lift.anim","animation_time":0}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\animation-clip --json '{"asset_path":"Assets/AnimLab/Actor.prefab","output_path":"Previews/actor-t1.png","width":320,"height":320,"camera_position":[4.2,3,-5.4],"camera_target":[0,1.4,0],"camera_fov":35,"light_direction":[0.5,-1,0.4],"transparent_background":true,"animation_clip_path":"Assets/AnimLab/Lift.anim","animation_time":1}'

# 负向拒绝示例（采样时间超过片段长度 / 目标对象不存在，均应失败且不保存）
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","output_path":"Previews/neg-time.png","width":128,"height":128,"animation_clip_path":"Assets/AnimLab/Lift.anim","animation_time":2,"animation_object_path":"Actor"}'
node bin\game-harness.mjs editor capture_preview --workspace examples\probes\animation-clip --json '{"scene_path":"Assets/AnimLab/Lab.unity","output_path":"Previews/neg-target.png","width":128,"height":128,"animation_clip_path":"Assets/AnimLab/Lift.anim","animation_time":0,"animation_object_path":"MissingTarget"}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\animation-clip
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\animation-clip --json '{"id":"<editmode-job-id>","timeout_ms":240000}'
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\animation-clip --json '{"id":"T1","status":"done","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\animation-clip --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
```

`Assets/AnimLab/` 下的 `Accent.mat`、`Dark.mat`、`Lab.unity`、`Lift.anim`、`Actor.prefab`、`Tests/Editor/AnimationClipTests.cs` 与测试 asmdef、`Previews/` 四张 PNG，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，只验证 `Assets/` 下 `.anim` 的读写与场景/资产预览的 Transform 动画采样；不是外部第三方工程验证，也不验证 Animator Controller 状态机、动画状态切换、脚本属性绑定、骨骼/BlendShape/事件轨道或运行时 Animator 播放。
- `get_animation_clip` 只读、不保存；只返回可编辑的 Transform 标量曲线，按 path + 属性排序，读取的 `path` 是相对采样根对象的路径（根对象为空串）。
- `set_animation_clip` 整体创建或替换目标 `.anim`（1–24 组 `curves`，每组 1–256 关键帧、time 0–3600 严格递增、`interpolation` 为 `constant/linear/smooth`；总帧数 ≤4096、总标量绑定 ≤64；`localRotation` 接受 4 分量四元数且拒绝零向量、写前归一化）；整批校验后一次保存，失败不落盘；不保留未传入的旧曲线，也不创建 Animator Controller 或场景 Animator 组件。
- `capture_preview` 动画采样要求 `animation_clip_path` 与 `animation_time` 同时传，`animation_time` 必须在 `[0, clip.length]` 内；场景预览必须传 `animation_object_path`（场景内完整相对路径），资产预览仅支持 `prefab` 与模型文件（`.prefab/.fbx/.obj/.glb/.gltf/.dae/.3ds/.dxf/.blend`），目标路径相对资源根、省略表示根对象。采样仅应用 Transform 曲线并在渲染后恢复（场景）或销毁临时对象（资产），不保存场景/资产；不驱动脚本、碰撞体、事件或其他组件状态。
- `smooth` 两关键帧在真实 Unity 中读回切线为 0（ClampedAuto），但 `Evaluate` 中点仍为 1.2；探针只断言该实际表现，不承诺复杂曲线自动切线重建或速度连续。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `get_animation_clip` / `set_animation_clip` 或带动画参数的 `capture_preview` 会在启动 Unity 前按 `BridgeVersion >= 0.7.21` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。