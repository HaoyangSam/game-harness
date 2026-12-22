# Sculta Props 探针（V0.7.6）

目标：用真实外部工具 Sculta（`npx -y sculta-3d@0.4.7`）通过 Game Harness 内置的 8 个 `recipe` 生成硬表面道具，并在真实 Unity 6000.7.1f1 3D 场景中验证**生成、导入、尺寸、碰撞与组装**；不是打磨游戏。基础工程沿用 RollBall 模板作为可编译、可测试夹具。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 内置配方生成 | `sculta --recipe <name>`（8 个） | 全部 `--strict` 水密通过，几何统计与 `templates/sculta-props/recipes.json` 的 `expected` 一致；产物写入 `SourceArt/Sculta/` 并复制 OBJ 到 `UnityProject/Assets/Art/Sculta/` |
| 模型导入识别 | `art-inspect` | 识别 8 个模型（`barrel/barrier/crate/door/gear/pipe/platform/wall_module.obj`）与 4 个材质（3 个自建 + RollBall 自带 `RuntimeColor.mat`） |
| Unity 静态检查 | `inspect` | 错误 0 · 提醒 0（仅默认“未启用 Build Settings 场景”提醒）；场景 2、材质 4、asmdef 6、脚本 9 |
| 3D 场景组装 | `game_unity_editor add_object` + `get_hierarchy` | `Assets/Art/ScultaShowcase.unity` 共 18 对象；`ScultaAssembly` 下 11 个子对象，其中 `PlatformDeck` 含 4 块平台、另有 10 个道具/模块对象；14 个网格对象全部为 `[Transform, MeshFilter, MeshRenderer, MeshCollider]`（最终层级 job `job-mxytxz7v-54b3`） |
| 尺寸/碰撞/组装断言 | `unity_editmode_tests` job `job-mxytwjgq-b4b8` | **9/9 通过**（RollBall 原有 7 项 + `GameHarness.Sculta.Tests.ScultaPropTests` 2 项），exit=0 |
| 测试覆盖 | `ScultaPropTests` | 8 个 OBJ 导入后的包围盒尺寸与三角数逐项断言；场景 14 个 `MeshCollider`、14 个材质赋值、父子层级、`CrateTop` 叠放间距 0.8m、横放 `PipeLying` 底面贴平台顶面 y=0.25m |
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

场景未加入 Build Settings；RollBall 的 `Main.unity` 与模板测试保留未改。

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
node bin\game-harness.mjs editor get_hierarchy --workspace examples\probes\sculta-props --json '{"action":"get_hierarchy","scene_path":"Assets/Art/ScultaShowcase.unity"}'
```

材质、场景对象与测试脚本已随探针提交；精确的 `add_object` 参数可按上述布局用 `game_unity_editor` 重建。仓库外构建日志保存在 `game-harness-validation/sculta-props-probe-build.log`（不提交）。

## 许可说明

- `templates/sculta-props/*.sculta` 与探针中生成的副本是 Game Harness 编写的模板脚本（MIT）；运行时调用的 Sculta 是 GPL-3.0-or-later 外部工具，不随本仓库分发。
- 探针中的 OBJ、PNG、场景、材质与测试脚本属于本自建样本的验证产物，不来自任何第三方游戏；OBJ 只用于本探针验证，不是可直接商用的成品素材。