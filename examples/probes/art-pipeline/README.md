# Art Pipeline 探针（V0.7）

目标：验证“不依赖外部建模软件，也能给 3D 游戏提供可用低模和美术管线”的工具层能力，而不是打磨一款游戏。基础玩法沿用 `rollball` 模板作为可编译/可测试夹具。

## 验证内容

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 美术资产检查 | `game_art_inspect` / CLI `art-inspect` | 初始报告 0 模型/0 程序化网格；生成后识别 6 个 `Assets/Art/Meshes/*.asset` 程序化网格 |
| 程序化低模 | `game_unity_editor(action=create_procedural_mesh)` | 6 种形状全部生成并返回顶点/三角形/包围盒 |
| 网格进场景 | `game_unity_editor(action=add_object, mesh_path, add_collider)` | 7 个网格对象（含 `Column/ColumnTop` 父子层级）进入 `Assets/Art/Showcase.unity`，带 MeshFilter/MeshRenderer/MeshCollider |
| 编辑器编译与测试 | `unity_editmode_tests` job `job-mxy0oa9u-bf3b` | **7/7 通过**，exit=0 |
| Windows 构建 | `unity_build_windows` job `job-mxy0oovy-6153` | passed，exit=0（约 28 秒） |
| 构建冒烟 | `GameHarness.exe -batchmode -nographics -rb-smoke` | exit=0，`[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing` |

## 生成的程序化网格

| 形状 | 参数 | 结果 |
| --- | --- | --- |
| `ramp` 坡道 | size `[3,1.2,4]` | 18 顶点 / 8 三角形，包围盒 3.00×1.20×4.00 |
| `stairs` 楼梯 | size `[2.4,2,3]`，5 阶 | 100 顶点 / 50 三角形，包围盒 2.40×2.00×3.00 |
| `arch` 拱门 | size `[3,3.6,0.8]`，12 段 | 224 顶点 / 112 三角形，包围盒 3.00×3.60×0.80 |
| `column` 棱柱 | size `[0.8,3,0.8]`，8 边 | 80 顶点 / 32 三角形，包围盒 0.80×3.00×0.80 |
| `disc` 圆盘台 | size `[3,0.3,3]`，24 边 | 240 顶点 / 96 三角形，包围盒 3.00×0.30×3.00 |
| `rock` 低模岩石 | size `[1.6,1.2,1.4]`，细分 1，seed 7 | 240 顶点 / 80 三角形，包围盒 1.60×1.20×1.40 |

所有形状原点在底面中心（y=0 贴地）；每个面独立顶点以获得清晰低多边形硬边。

## 展示场景读回

`Assets/Art/Showcase.unity`（9 个对象，`get_hierarchy` job `job-mxy0mqkw-e3d0`）：

```text
Main Camera [Transform, Camera, AudioListener]
Directional Light [Transform, Light]
Ramp [Transform, MeshFilter, MeshRenderer, MeshCollider]
Stairs [Transform, MeshFilter, MeshRenderer, MeshCollider]
Arch [Transform, MeshFilter, MeshRenderer, MeshCollider]
Column [Transform, MeshFilter, MeshRenderer, MeshCollider]
  ColumnTop [Transform, MeshFilter, MeshRenderer, MeshCollider]
Platform [Transform, MeshFilter, MeshRenderer, MeshCollider]
Rock [Transform, MeshFilter, MeshRenderer, MeshCollider]
```

场景未加入 Build Settings，因此 `rollball` 构建与冒烟测试不受影响。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\art-pipeline --name "Art Pipeline Probe" --genre "3D 程序化美术管线" --core-loop "不用外部建模软件生成低模并接入场景" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\art-pipeline --template rollball
node bin\game-harness.mjs art-inspect --workspace examples\probes\art-pipeline
node bin\game-harness.mjs editor create_procedural_mesh --workspace examples\probes\art-pipeline --json '{"shape":"ramp","name":"Ramp","mesh_path":"Assets/Art/Meshes/Ramp.asset","size":[3,1.2,4]}'
node bin\game-harness.mjs editor create_scene --workspace examples\probes\art-pipeline --json '{"scene_path":"Assets/Art/Showcase.unity","include_default_objects":true,"set_build_scene":false}'
node bin\game-harness.mjs editor add_object --workspace examples\probes\art-pipeline --json '{"scene_path":"Assets/Art/Showcase.unity","name":"Ramp","mesh_path":"Assets/Art/Meshes/Ramp.asset","material_path":"Assets/Art/Materials/Stone.mat","add_collider":true}'
node bin\game-harness.mjs editor get_hierarchy --workspace examples\probes\art-pipeline --json '{"scene_path":"Assets/Art/Showcase.unity"}'
```

`ArtIncoming/` 为用户导入队列示例目录；目前只放 README，不放任何外部素材。