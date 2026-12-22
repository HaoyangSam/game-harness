# Sculta Props 探针（V0.7.7）

目标：用真实外部工具 Sculta（`npx -y sculta-3d@0.4.7`）通过 Game Harness 内置的 8 个 `recipe` 生成硬表面道具，并在真实 Unity 6000.7.1f1 3D 场景中验证**生成、导入、尺寸、碰撞、批量组装与可玩构建/启动**；不是打磨游戏。基础工程沿用 RollBall 模板作为可编译、可测试夹具。V0.7.7 新增 `add_objects` 批量场景搭建验证与 `ScultaArena.unity` 可玩场景的 Windows 构建/冒烟。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 内置配方生成 | `sculta --recipe <name>`（8 个） | 全部 `--strict` 水密通过，几何统计与 `templates/sculta-props/recipes.json` 的 `expected` 一致；产物写入 `SourceArt/Sculta/` 并复制 OBJ 到 `UnityProject/Assets/Art/Sculta/` |
| 模型导入识别 | `art-inspect` | 识别 8 个模型（`barrel/barrier/crate/door/gear/pipe/platform/wall_module.obj`）与 4 个材质（3 个自建 + RollBall 自带 `RuntimeColor.mat`） |
| Unity 静态检查 | `inspect` | 错误 0 · 提醒 0；场景 3、构建场景 1/1（`ScultaArena.unity`）、材质 4、asmdef 6、脚本 9 |
| 3D 场景组装（V0.7.6） | `game_unity_editor add_object` + `get_hierarchy` | `Assets/Art/ScultaShowcase.unity` 共 18 对象；`ScultaAssembly` 下 11 个子对象，其中 `PlatformDeck` 含 4 块平台、另有 10 个道具/模块对象；14 个网格对象全部为 `[Transform, MeshFilter, MeshRenderer, MeshCollider]`（最终层级 job `job-mxytxz7v-54b3`） |
| 批量场景搭建（V0.7.7） | `editor add_objects` + `sculta-arena-kit.json` | 单次调用在 `Assets/Game/ScultaArena.unity` 创建 19 个对象（`ScultaArena` + 18 个网格道具/模块，job `job-mxyugiee-9e7f`，exit=0）；`get_hierarchy` job `job-mxyugtcc-6872` 读回 21 个对象（含 Main Camera、Directional Light），`ScultaArena` 下 18 个子对象均为 `[Transform, MeshFilter, MeshRenderer, MeshCollider]` |
| 批量预校验/失败不落盘 | `editor add_objects` 负向请求 | 首项合法 `ShouldNotExist` + 次项引用缺失网格 `Assets/Art/Sculta/missing.obj`：桥报 `objects[1].mesh asset not found`（job `job-mxyuh4zm-feb3`），场景文件中未写入 `ShouldNotExist`（计数 0） |
| 可玩场景构建与冒烟（V0.7.7） | `set_build_scenes` → `unity_build_windows` → `GameHarness.exe -rb-smoke` | `set_build_scenes` job `job-mxyui88y-9572` 将 `ScultaArena.unity` 设为唯一启用场景；`unity_build_windows` job `job-mxyuij8p-e62b` passed/exit=0（约 27.5 秒）；`-batchmode -nographics -rb-smoke` 退出 0，日志 `[GameHarness] rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing` |
| 尺寸/碰撞/组装断言 | `unity_editmode_tests` job `job-mxyuhssn-28c4` | **10/10 通过**（RollBall 原有 7 项 + `ScultaPropTests` 3 项），exit=0；含 V0.7.6 的 8 个 OBJ 导入尺寸/三角数、Showcase 场景 14 个 MeshCollider 断言，以及 V0.7.7 新增的 `ScultaArena` 批量搭建/净空断言 |
| 测试覆盖 | `ScultaPropTests` | 8 个 OBJ 导入后的包围盒尺寸与三角数逐项断言；Showcase：14 个 `MeshCollider`、14 个材质赋值、父子层级、`CrateTop` 叠放间距 0.8m、横放 `PipeLying` 底面贴平台顶面 y=0.25m；Arena：18 个网格/18 个 `MeshCollider`/18 个材质赋值、`Crate_A_Top` 叠放高差 0.8m、`Pipe_Lying` 底面 y=0、所有碰撞体不遮挡 `+X` 冒烟通道且距 6 个拾取点 >0.8m |
| 拓扑修正复验 | 旧版 `wall_module` → 框架版 | 首轮 job `job-mxytusk2-b110` 8/9 失败：旧版布尔开槽 `wall_module` Sculta 报 316 三角，但 Unity 重三角化导入为 276 三角；改为上下横梁 + 三立柱的框架脚本后，Sculta 112 顶点/228 面/228 三角/水密，Unity 导入同为 228 三角，复跑 9/9 通过 |

## 道具（8 个内置 recipe）

| recipe / OBJ | 实测尺寸（m，X×Y×Z，Sculta Z-up） | 三角 | 顶点 | 场景位置与用途 |
| --- | --- | --- | --- | --- |
| `crate` | 0.98 × 0.98 × 0.8 | 172 | 88 | `Crate` 与 `CrateTop` 叠放，验证堆叠间距 |
| `barrel` | 0.76 × 0.76 × 0.9 | 160 | 82 | `Barrel` 木桶道具 |
| `platform` | 2.0 × 2.0 × 0.25 | 44 | 24 | 4 块 `Platform_A–D` 拼成 4×4m 平台（顶面 y=0.25） |
| `door` | 1.0 × 0.21 × 2.0 | 108 | 54 | `Door` 放在左墙前，带窗洞与把手 |
| `barrier` | 1.6 × 0.55 × 0.56 | 160 | 82 | `Barrier` 路障/掩体 |
| `wall_module` | 2.0 × 0.25 × 2.0 | 228 | 112 | `WallLeft`、`WallRight` 并列成后方墙排 |
| `pipe` | 0.56 × 0.56 × 0.8 | 224 | 112 | `Pipe` 立放、`PipeLying` 横放（rotation `[0,0,0]`）验证不同摆放 |
| `gear` | 0.84 × 0.84 × 0.18 | 704 | 352 | `Gear` 平放作机械件 |

所有 OBJ 均无 UV/法线，场景只用 3 个纯色材质（`Wood` / `Stone` / `Metal`）验证材质赋值；它们只是可碰撞低模原型，不是最终贴图美术。

## 场景层级（最终读回）

`Assets/Art/ScultaShowcase.unity`（V0.7.6 逐项 `add_object` 组装）：

```text
Main Camera [Transform, Camera, AudioListener]
Directional Light [Transform, Light]
ScultaAssembly [Transform]
  PlatformDeck [Transform]
    Platform_A [Transform, MeshFilter, MeshRenderer, MeshCollider]
    Platform_B [Transform, MeshFilter, MeshRenderer, MeshCollider]
    Platform_C [Transform, MeshFilter, MeshRenderer, MeshCollider]
    Platform_D [Transform, MeshFilter, MeshRenderer, MeshCollider]
  WallLeft [Transform, MeshFilter, MeshRenderer, MeshCollider]
  WallRight [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Door [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Crate [Transform, MeshFilter, MeshRenderer, MeshCollider]
  CrateTop [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Barrel [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Barrier [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Gear [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Pipe [Transform, MeshFilter, MeshRenderer, MeshCollider]
  PipeLying [Transform, MeshFilter, MeshRenderer, MeshCollider]
```

`Assets/Game/ScultaArena.unity`（V0.7.7 用 `add_objects` 单次批量创建，21 对象）作为构建场景；`ScultaShowcase.unity` 不加入 Build Settings；RollBall 的 `Main.unity` 与模板测试保留未改。

```text
Main Camera [Transform, Camera, AudioListener]
Directional Light [Transform, Light]
ScultaArena [Transform]
  Deck_NW [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Deck_NE [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Deck_SW [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Deck_SE [Transform, MeshFilter, MeshRenderer, MeshCollider]
  NorthWall_W [Transform, MeshFilter, MeshRenderer, MeshCollider]
  NorthWall_C [Transform, MeshFilter, MeshRenderer, MeshCollider]
  NorthWall_E [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Door_North [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Barrier_W [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Barrier_E [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Pipe_Stand [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Pipe_Lying [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Gear_Floor [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Crate_A [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Crate_A_Top [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Crate_B [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Barrel_A [Transform, MeshFilter, MeshRenderer, MeshCollider]
  Barrel_B [Transform, MeshFilter, MeshRenderer, MeshCollider]
```

`ScultaArena` 的道具集中在四周边缘，中央 `+X` 冒烟通道与 6 个 RollBall 拾取点保持净空；构建出的 `GameHarness.exe -rb-smoke` 已验证采集与移动正常。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\sculta-props --name "Sculta Props Probe" --genre "3D 硬表面道具模板与组装" --core-loop "用内置 Sculta 配方生成并组装可碰撞的 3D 道具场景" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\sculta-props --template rollball
foreach ($r in @('crate','barrel','platform','door','barrier','wall_module','pipe','gear')) {
  node bin\game-harness.mjs sculta --recipe $r --workspace examples\probes\sculta-props
}
node bin\game-harness.mjs art-inspect --workspace examples\probes\sculta-props
node bin\game-harness.mjs inspect --workspace examples\probes\sculta-props
node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\sculta-props
node bin\game-harness.mjs wait <job-id> --workspace examples\probes\sculta-props
node bin\game-harness.mjs editor get_hierarchy --workspace examples\probes\sculta-props --json '{"scene_path":"Assets/Art/ScultaShowcase.unity"}'

# V0.7.7 批量搭建竞技场 + 构建/冒烟
node bin\game-harness.mjs editor create_scene --workspace examples\probes\sculta-props --json '{"action":"create_scene","scene_path":"Assets/Game/ScultaArena.unity","include_default_objects":true,"set_build_scene":false}'
$kit = Get-Content -Raw -LiteralPath "examples\probes\sculta-props\sculta-arena-kit.json"
node bin\game-harness.mjs editor add_objects --workspace examples\probes\sculta-props --json $kit
node bin\game-harness.mjs editor set_build_scenes --workspace examples\probes\sculta-props --json '{"scene_paths":["Assets/Game/ScultaArena.unity"]}'
node bin\game-harness.mjs preset unity_build_windows --workspace examples\probes\sculta-props
node bin\game-harness.mjs wait <build-job-id> --workspace examples\probes\sculta-props
& "examples\probes\sculta-props\UnityProject\Builds\Windows\GameHarness.exe" -batchmode -nographics -rb-smoke -logFile "C:\Users\admin\Documents\game-harness-validation\sculta-arena-smoke.log"
```

材质、场景对象、测试脚本与 `sculta-arena-kit.json` 已随探针提交；精确的 `add_object` 参数可按上述布局用 `game_unity_editor` 重建。仓库外构建/冒烟日志保存在 `game-harness-validation/sculta-props-probe-build.log` 与 `game-harness-validation/sculta-arena-smoke.log`（不提交）。

## 许可说明

- `templates/sculta-props/*.sculta` 与探针中生成的副本是 Game Harness 编写的模板脚本（MIT）；运行时调用的 Sculta 是 GPL-3.0-or-later 外部工具，不随本仓库分发。
- 探针中的 OBJ、PNG、场景、材质与测试脚本属于本自建样本的验证产物，不来自任何第三方游戏；OBJ 只用于本探针验证，不是可直接商用的成品素材。