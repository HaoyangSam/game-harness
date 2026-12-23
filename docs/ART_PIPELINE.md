# 3D 美术与资源管线（V0.7.7）

> 目标：美术资源不足时也能把 3D 游戏做出来，并且不锁死路线。工具提供“检查 + 程序化低模 + 可选脚本建模 + 导入队列”，用户可随时换成自己的模型或 CC0 素材。

## 五条路线（按依赖从少到多）

| 路线 | 适用阶段 | 怎么做 | 工具 |
| --- | --- | --- | --- |
| A. 程序化低模（零外部依赖） | 原型、灰盒、功能验证、低模原型 | Editor 桥用 C# 生成 `ramp / stairs / arch / column / disc / rock` 网格资产并放进场景 | `game_unity_editor(create_procedural_mesh)` + `add_object(mesh_path)` |
| B. 用户导入 | 有自己模型或买/下载的素材 | 把 FBX/GLB 先放 `ArtIncoming/` → `game_art_inspect` 检查 → 移入 `Assets/Art/` → 记录许可 | `game_art_inspect` + `game_unity_editor(assign_material / create_prefab)` |
| C. 免费 CC0 素材包 | 需要一定完成度但预算为零 | 选风格统一的 CC0 包（Kenney / Quaternius / Poly Pizza / Poly Haven / ambientCG），先核验每个资产的许可 | `game_art_inspect` 检查尺寸；`docs/assets/ASSETS.md` 记账 |
| D. 脚本/AI 辅助建模 | 需要定制且愿意装工具 | Blender Python 脚本生成/整理模型并导出 FBX/GLB；或人工在 Blender 做 | 先安装 Blender（需要用户操作），导出后走路线 B |
| E. Sculta 硬表面低模（可选外部工具） | 没有 Blender/素材，但需要参数化箱体/齿轮/管道/建筑模块等精确硬表面低模 | 优先用 `game_sculta_generate(recipe=...)` 的 8 个内置模板，或传自定义 `.sculta` 脚本；调用用户环境中的 Sculta（原生二进制优先，否则 npx 固定版本 `sculta-3d@0.4.7`），生成 OBJ/PNG/源脚本并复制 OBJ 到 `Assets/Art/Sculta/` → `add_object` | `game_sculta_status` + `game_sculta_generate`；模板脚本 MIT、Sculta 不捆绑 |

> 路线 A 不依赖 Blender、不依赖网络、不需要任何第三方素材许可，适合先把玩法和关卡做扎实；路线 C/D/E 负责在特定缺口补道具/占位，其中 E 只做硬表面低模，不覆盖角色/绑定/动画/贴图绘制。升级到可发布美术仍需要 Blender、外部导入或 CC0 素材。

## 路线 A：程序化低模

```powershell
# 生成网格资产（底面中心为原点，y=0 贴地）
node bin/game-harness.mjs editor create_procedural_mesh --json '{"shape":"rock","name":"Rock","mesh_path":"Assets/Art/Meshes/Rock.asset","size":[1.6,1.2,1.4],"segments":1,"seed":7}'

# 创建展示场景
node bin/game-harness.mjs editor create_scene --json '{"scene_path":"Assets/Art/Showcase.unity","include_default_objects":true,"set_build_scene":false}'

# 把网格放进场景 + 材质 + 碰撞体
node bin/game-harness.mjs editor add_object --json '{"scene_path":"Assets/Art/Showcase.unity","name":"Rock","mesh_path":"Assets/Art/Meshes/Rock.asset","material_path":"Assets/Art/Materials/Moss.mat","position":[2.4,0,4.4],"rotation":[0,25,0],"add_collider":true}'
```

| shape | 说明 | 关键参数 |
| --- | --- | --- |
| `ramp` | 楔形坡道，沿 +Z 升高 | `size=[宽,高,深]` |
| `stairs` | 沿 +Z 上升的台阶，每阶独立盒体 | `size`；`segments`=阶数（默认 5，2–24） |
| `arch` | 圆拱门（两根柱 + 半圆拱环），中空可穿过 | `size` 需满足 `height > width/2`；`segments`=拱段（默认 10） |
| `column` | 多边形棱柱 | `size`；`segments`=边数（默认 8） |
| `disc` | 圆盘/圆柱平台 | `size`；`segments`=边数（默认 24） |
| `rock` | 细分的二十面体低模岩石，确定性扰动 | `size`；`segments`=细分 0–2（默认 1）；`seed` |

设计约束：

- 每个面独立顶点，`RecalculateNormals()` 得到低多边形硬边；UV 为面内 0–1，用于纯色/简单贴图占位；
- 网格保存为 `.asset`，可被多个场景/预制体复用；修改已有路径会覆盖同一 `Mesh` 资产（保留 GUID，不破坏引用）；
- `add_object(mesh_path)` 自动加 `MeshFilter` + `MeshRenderer`，`add_collider: true` 时加 `MeshCollider`；配合材质路径可立即得到可碰撞、可渲染的低模；一次摆放多个网格/模块时用 `add_objects`（1–200 项）只启动一次 Unity，整批预校验、失败不保存；
- 复杂建模（角色、绑定、动画、法线烘焙）仍应走 Blender 或外部导入，工具层不限制强模型直接写 Mesh 生成脚本。

## 路线 B：用户导入

1. **放**：把文件放入 workspace 下 `ArtIncoming/`（README 会被忽略）。
2. **查**：`node bin/game-harness.mjs art-inspect --workspace <workspace>`，看类型、贴图尺寸、超大文件、`.blend` 提醒。
3. **移**：确认无误后移动到 `UnityProject/Assets/Art/Models/`、`Textures/`、`Audio/` 等目录；Unity 会自动生成 `.meta`。
4. **配**：`game_unity_editor(create_material / add_object / add_objects / create_prefab)` 或直接写 C#/Editor 脚本配置导入设置。
5. **记**：在 `docs/assets/ASSETS.md` 记录：名称、类型、来源/作者、许可（CC0/CC-BY/购买/自制）、状态（占位/最终）、备注。

导入规格建议：

| 项目 | 建议 |
| --- | --- |
| 单位/朝向 | Unity 1 unit = 1 米；角色朝向 +Z；Blender 导出用 FBX/GLB 默认轴转换，应用缩放/旋转 |
| 模型格式 | 优先 `.fbx`、`.glb`/`.gltf`；`.obj` 无骨骼/动画；`.blend` 不可直接导入，先导出 |
| 面数（GT 730 / 原型） | 角色 2k–15k 三角、场景道具 100–3k、模块件 50–500；先看剪影再堆细节 |
| 贴图 | 原型 256–1024；最终单张不超过 2048；UI 用图集；颜色贴图 sRGB，法线/粗糙度/金属度非 sRGB |
| 材质 | 尽量共享材质球；Standard / URP Lit 都可；原型期纯色材质足够 |
| 动画 | 人形用 Humanoid，机关/道具 Generic；导入后检查 Root Motion 与循环 |
| 碰撞 | 简单物体 Box/Capsule；地形/复杂静态用 `MeshCollider`；动态刚体尽量凸包 |
| LOD/性能 | 超过 5k 三角的重复物件考虑 LOD；检查 `game_art_inspect` 的贴图预算提醒 |

## 路线 C：免费/CC0 素材方向

以下是常用来源，**下载前逐个核对许可**（CC0 无需署名；CC-BY 需署名；部分包禁止再分发原始素材）：

| 需求 | 来源示例 |
| --- | --- |
| 低模道具/角色/模块化场景 | Kenney（大量 CC0 游戏包）、Quaternius（CC0 低模角色/环境）、Poly Pizza |
| HDRI 天空、PBR 贴图 | Poly Haven（CC0 HDRI/材质/模型）、ambientCG（CC0 PBR 材质） |
| 动画 | Mixamo（需 Adobe 账号，遵守其许可）；或自建 Generic 动画 |
| 音效 | Freesound（逐条看许可，筛 CC0）；OpenGameArt |
| 字体 | Google Fonts（OFL）；使用前看是否允许嵌入 |

风格策略：美术资源匮乏时，优先 **低多边形 + 统一色板 + 强剪影 + 好灯光/后处理**，而不是混用写实与卡通素材。灰盒阶段只用纯色和几何形状验证可读性。

## 路线 D：Blender / AI 辅助

- 本机当前未检测到 Blender。需要时由用户安装后，可在 `game_custom_run` 中执行 `blender --background --python script.py` 生成并导出 FBX/GLB；工具层不自动下载安装软件。
- 脚本化建模适合：模块化墙/楼梯、参数化场景件、批量重命名/减面/导出；角色与复杂有机体仍建议人工或专门工具。
- 外部 AI 生图/生 3D 工具产生的资源同样受许可约束，必须记录来源。

## 路线 E：Sculta 硬表面脚本建模（可选外部工具）

Sculta（`wrong-nebula/sculta`，npm 包 `sculta-3d`）是面向 AI 代理的声明式 3D 硬表面/B-rep 建模工具：`box | bevel | shell | cut | ...`、语义选择器（`top`/`sides`/`vertical` 等）、布尔/倒角/细分/阵列/UV/减面，输出 OBJ/GLB/STL/STEP、四视图 PNG 与 SVG。适合在本机没有 Blender、没有外部素材时，补参数化箱体、齿轮、管道、台阶、建筑模块等精确低模；**不做有机雕刻、角色绑定、动画、着色器节点或贴图绘制**。

### 内置道具模板包（V0.7.6）

`templates/sculta-props/` 收录 8 个本项目原创的 Sculta-Pipe 脚本（**MIT** 许可）和 `recipes.json` 清单；均为米、Z-up、末尾 `align(z, min, 0)` 贴地。可用 `game_sculta_generate({ recipe: "crate" })`（`name` 可省略，默认取 recipe 名）或 CLI `sculta [name] --recipe <name>` 直接生成：

| recipe | 模板文件 | 实测尺寸（m） | 三角 | 说明 |
| --- | --- | --- | --- | --- |
| `crate` | `crate.sculta` | 0.98 × 0.98 × 0.8 | 172 | 带凹陷侧板的封闭木箱 |
| `barrel` | `barrel.sculta` | 0.76 × 0.76 × 0.9 | 160 | 16 边 revolve 鼓形木桶 |
| `platform` | `platform.sculta` | 2.0 × 2.0 × 0.25 | 44 | 倒角方形平台/地板模块 |
| `door` | `door.sculta` | 1.0 × 0.21 × 2.0 | 108 | 带窗洞与把手的门板（门体厚 0.12m） |
| `barrier` | `barrier.sculta` | 1.6 × 0.55 × 0.56 | 160 | 横梁 + 双脚路障 |
| `wall_module` | `wall_module.sculta` | 2.0 × 0.25 × 2.0 | 228 | 上下横梁 + 三立柱的框架墙，两条竖向镂空槽 |
| `pipe` | `pipe.sculta` | 0.56 × 0.56 × 0.8 | 224 | 外径 0.56 / 内径 0.40 中空管道 |
| `gear` | `gear.sculta` | 0.84 × 0.84 × 0.18 | 704 | 12 齿、中心孔直径 0.16m 齿轮 |

- 以上 8 个 recipe 均经 `npx -y sculta-3d@0.4.7 eval --strict --json` 实测水密；`recipes.json` 的 `expected` 记录尺寸、三角数和 `watertight`。
- 脚本输入：`recipe` 与 `script`、`script_path` 三选一；生成的 `SourceArt/Sculta/<name>.sculta` 可继续人工修改后再传 `script_path`（必须在当前 workspace 内、经 realpath 校验不逃逸符号链接，且只接受 `.sculta` 后缀、≤1 MB）。清单入口：`node bin/game-harness.mjs sculta recipes` 或 `templates/sculta-props/README.md`。
- 覆盖保护：同名输出（`SourceArt/Sculta/<name>.*` 与 `UnityProject/Assets/Art/Sculta/<name>.obj`）默认拒绝（`SCULTA_TARGET_EXISTS`）；显式 `overwrite: true` / CLI `--overwrite` 时先把已有目标备份为同目录 `.bak-<时间戳>`，并备份移除本次未生成的旧 PNG/GLB，报告与输出会列出备份路径。
- **Unity 实测边界**：导入 OBJ 的包围盒（Unity 局部轴仍为 Sculta 的 X/Y/Z）与 `expected.size` 一致；`add_object` 统一 `rotation:[-90,0,0]` 后 Z-up 立成 Y-up 且底面落 y=0。复合/布尔开槽脚本可能产生 n 边形，Unity 重三角化后的三角数可能与 Sculta 的 `tris` 统计不同（旧版布尔开槽 `wall_module` 316→276）；模板包把 `wall_module` 改为横梁+立柱全盒体组合后 Sculta 与 Unity 均为 228 三角，探针测试逐项校验。

### 许可边界（重要）

- Sculta 是 **GPL-3.0-or-later**；Game Harness 是 MIT。本项目**不打包、不复制、不修改、不静态/动态链接** Sculta 源码或二进制，不把 `sculta-3d` 写入 `package.json` 依赖；只把用户环境中的 Sculta 或 `npx -y sculta-3d@0.4.7` 当作**独立进程**调用，并把生成的文件写入用户工作区。
- 这比把 GPL 软件直接并进 MIT 仓库更清晰，但**不是法律意见，也不是自动免责**：若你修改 Sculta、把它与自己的程序打包分发或对外提供二进制安装包，GPL 义务可能适用于该分发；商业发布前请自行核对许可或咨询律师。项目文档和产物记录其来源；生成的 OBJ/PNG 等文件属于你的项目产物，仍建议在 `docs/assets/ASSETS.md` 记录生成方式与许可证边界。

### 推荐下载/调用方式

1. **快速使用（推荐）**：直接调用 `game_sculta_generate`。工具会检测 `SCULTA_BIN` / `sculta_bin` / PATH 中的原生二进制，并要求其 `--version` 报告固定支持版本 `0.4.7`；PATH 中不兼容会跳过并回退 `npx -y sculta-3d@0.4.7`，显式指定不兼容二进制直接报错；没有原生二进制时同样回退 npx（固定版本，首次需要联网下载到 npm 缓存；不随 Game Harness 分发）。
2. **离线/稳定使用**：从 <https://github.com/wrong-nebula/sculta/releases> 下载原生二进制 **0.4.7**，放进 PATH，或设置环境变量 `SCULTA_BIN` / 给工具传 `sculta_bin`。工具不自动安装软件，也不信任任意版本的 `sculta`。
3. **先检查状态**：`game_sculta_status`（可带 `check_version: true`）或 `node bin/game-harness.mjs sculta status`。

### 工具用法与产物

```powershell
# 检查可选工具状态（不安装）并列出 8 个内置 recipe
node bin/game-harness.mjs sculta status --workspace <workspace> --check-version
node bin/game-harness.mjs sculta recipes

# 用内置道具模板生成（省略 name 时默认取 recipe 名）
node bin/game-harness.mjs sculta --recipe crate --workspace <workspace>
node bin/game-harness.mjs sculta Crate --recipe crate --workspace <workspace>
# 或用自定义脚本生成；源脚本 + OBJ + 预览 PNG + 诊断 JSON 写入 SourceArt/Sculta/
# 同时复制 OBJ 到 UnityProject/Assets/Art/Sculta/（默认；--no-import 可关闭）
node bin/game-harness.mjs sculta Crate --workspace <workspace> --script-file crate.sculta
# 或直接调用工具：
# game_sculta_generate({ recipe: "crate", name: "Crate" })
# game_sculta_generate({ name: "Crate", script: "crate = box(1,1,0.8) | bevel(all,0.06) | flat() | align(z,min,0)" })
```

- 输出：`SourceArt/Sculta/<name>.sculta`（可人工修改的源脚本）、`<name>.obj`、`<name>.png`（四视图预览）、`<name>.sculta-report.json`（几何统计/水密/原始 Sculta JSON）；可选 `include_glb: true` 额外输出 `<name>.glb` 到源目录（不复制到 Unity，因为 Unity 默认不能直接导入 GLB）。
- Unity：`game_art_inspect` 会识别 `Assets/Art/Sculta/<name>.obj` 为模型；用 `game_unity_editor add_object` 加进场景（`add_collider: true` 可加碰撞体）。
- 硬表面脚本建议：在末尾加 `align(z, min, 0)` 让底面落在 z=0。Sculta 默认 **Z-up / 米**，实测 Unity 6000.7.1f1 对 OBJ 不做轴向烘焙（`bakeAxisConversion: 0`），`add_object` 时使用 `rotation: [-90, 0, 0]` 可把 Z-up 立成 Unity Y-up 且底面落在 y=0。
- **OBJ 限制（实测 0.4.7）**：Sculta 默认 OBJ 只有顶点和面，即使脚本加 `unwrap()`/`smooth()` 导出的 OBJ 仍没有 `vt`/`vn`（`vt=0, vn=0`），适合纯色/扁平/低模占位；需要贴图/UV/切线时用 `include_glb: true` 并在 Unity 安装 glTFast/UnityGLTF，或经 Blender 转换。
- **能力与当前验证边界**：Sculta 的声明式语法、水密/流形校验、四视图预览和 OBJ 导出在 Windows Node 22.23.2 + Unity 6000.7.1f1 上实测通过（24 顶点/26 面/44 三角箱子，`watertight=true`；`art-inspect` 识别模型，`add_object` 放入 `Showcase.unity` 并读回 `MeshFilter/MeshRenderer/MeshCollider`）；第三方评测指出其不适合替代 Blender、部分“重写 Blender”宣传夸大、npm 版 `inspect` 子命令缺失、性能基准有争议。请固定 `sculta-3d@0.4.7` 并检查 `--json` 的水密/流形结果，不把营销数字当保证。原生二进制和 npx 路线的版本、`--strict --json --out` 参数与返回字段均按 0.4.7 适配；换版本前需要同步更新适配器与测试。

## 其他资源怎么解决

| 资源 | 优先级建议 |
| --- | --- |
| 3D 模型 | 程序化低模 → Sculta 硬表面低模 → CC0 模块包 → 用户导入/Blender |
| 贴图/材质 | 纯色材质 → 程序化材质 → ambientCG/Poly Haven CC0 → 自制 |
| 动画 | 代码驱动程序动画（位移/缩放/旋转曲线）→ 简单关键帧 → Mixamo/自制 |
| 音效/音乐 | 先静音验证玩法 → CC0 音效 → 免费音乐（核验许可）→ 外包 |
| UI | Unity UGUI/IMGUI + 纯色/文字；图标可用开源图标库（核验许可） |
| 关卡/环境 | 程序化生成（噪声/网格） + 模块件拼装；`rock` 等程序化网格适合原型与低模场景 |
| 特效/光照 | 先靠材质颜色和方向光；后续加粒子、Post Processing、雾 |

## 工具与验收

- `game_art_inspect`：统计模型/程序化网格/贴图/音频/材质；读取 PNG/JPEG 尺寸与部分 `.meta` 导入参数；检查 `ArtIncoming/`；提醒尺寸/许可/缺失模型。
- `game_sculta_status` / `game_sculta_generate`：可选 Sculta 检测与硬表面低模生成（不捆绑 GPL 软件；OBJ 复制到 `Assets/Art/Sculta/`）。
- `game_unity_editor(create_procedural_mesh)`：6 种低模，返回顶点数、三角形数、包围盒。
- `game_unity_editor(add_object, mesh_path, add_collider)`：网格实例化进场景。
- `game_unity_editor(add_objects, objects[])`：一次批量创建 1–200 个对象（可含空父对象、基础几何体、网格、材质与碰撞体），按数组顺序解析父对象；整批预校验名称/父路径/网格/材质/重复路径，失败不保存、成功只保存一次并返回 `object_paths`。
- `examples/probes/art-pipeline`：6 种形状全部真实验证，7 个对象入场景并读回 `MeshFilter/MeshRenderer/MeshCollider`；EditMode 7/7、Windows 构建、`-rb-smoke` 通过。
- Sculta 集成探针（仓库外 `game-harness-validation/sculta-integration-workspace`，2026-12-22）：`game_sculta_status` 识别 `npx sculta-3d@0.4.7`；`game_sculta_generate` 生成 `Crate`（24 顶点/26 面/44 三角，水密）、`art-inspect` 识别 `Assets/Art/Sculta/Crate.obj`；Unity `add_object(rotation:[-90,0,0], add_collider:true)` 成功（`job-mxyt35q0-1058`），`get_hierarchy` 读回 `ScultaCrate [MeshFilter, MeshRenderer, MeshCollider]`（`job-mxyt42gt-1d00`）。
- **Sculta 道具模板与 3D 组装探针（V0.7.6，`examples/probes/sculta-props`）**：8 个内置 recipe 经 `npx sculta-3d@0.4.7 --strict` 真实生成（全部水密，统计与 `recipes.json` 一致）并复制到 `UnityProject/Assets/Art/Sculta/`；`art-inspect` 识别 8 个模型与 4 个材质；`inspect` 错误 0/提醒 0；`Assets/Art/ScultaShowcase.unity` 在 `ScultaAssembly/PlatformDeck` 下组装 4 块平台 + 10 个道具/模块对象（14 个网格对象均带 MeshRenderer/纯色材质/MeshCollider，含叠放木箱与横放管道），`get_hierarchy` job `job-mxytxz7v-54b3`；`unity_editmode_tests` job `job-mxytwjgq-b4b8` **9/9 通过**（7 项 RollBall + 2 项 `ScultaPropTests`：逐项断言 8 个 OBJ 在 Unity 中的导入尺寸/三角数，以及场景 14 个 MeshCollider、材质、层级、叠放间距 0.8m、横放管道底面贴平台顶面 y=0.25m）。这是自建样本验证，不是第三方外部工程验证；V0.7.6 时未做 Windows 构建，V0.7.7 已补构建与冒烟；OBJ 仍只适合纯色低模原型，详见 `examples/probes/sculta-props/README.md`。
- **批量搭建与可玩竞技场（V0.7.7，`examples/probes/sculta-props`）**：`sculta-arena-kit.json` 通过单次 `editor add_objects` 在 `Assets/Game/ScultaArena.unity` 创建 `ScultaArena` + 18 个网格对象（4 平台、3 模块墙、门、2 路障、2 管道、齿轮、3 木箱、2 木桶，全部带材质与 `MeshCollider`；job `job-mxyugiee-9e7f`）；`get_hierarchy` job `job-mxyugtcc-6872` 读回 21 对象；缺失网格的负向请求被拒且未写入（job `job-mxyuh4zm-feb3`）；EditMode job `job-mxyuhssn-28c4` **10/10 通过**；`unity_build_windows` job `job-mxyuij8p-e62b` passed，`GameHarness.exe -batchmode -nographics -rb-smoke` 退出 0（`rollball-smoke-ok moved=4.19 collected=1`）。该场景仍为 RollBall 同源自建探针，用于验证批量搭建 + 存盘 + 构建/启动闭环。