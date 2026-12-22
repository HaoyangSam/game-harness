# Sculta 硬表面道具模板包

这是一组由 Game Harness 编写的声明式 [Sculta-Pipe](https://github.com/wrong-nebula/sculta) 道具脚本，作为 `game_sculta_generate` 的内置 `recipe` 使用，也可以复制出来单独修改。脚本采用 **MIT** 许可；运行脚本所需的 Sculta 本身是 **GPL-3.0-or-later** 外部工具，不随本仓库分发，Game Harness 只按需以独立进程调用用户环境里的 `sculta` 或 `npx -y sculta-3d@0.4.7`。

所有脚本遵循统一约定：

- **单位**：米（m），`1 unit = 1 m`。
- **朝向**：Sculta 默认 Z-up；每个脚本末尾用 `align(z, min, 0)` 把底面贴到 `z=0`。
- **导入 Unity**：`game_sculta_generate` 默认把 OBJ 复制到 `UnityProject/Assets/Art/Sculta/<name>.obj`；`game_unity_editor add_object` 传 `rotation: [-90, 0, 0]`、`add_collider: true` 后底面落在 `y=0` 并带 MeshCollider。
- **水密**：8 个脚本均以 `sculta-3d@0.4.7 eval --strict` 实测通过（统计见 `recipes.json` 的 `expected`）。
- **限制**：0.4.7 导出的 OBJ 不含 UV/法线，适合纯色/低模原型；需要贴图时改用 `include_glb: true` 并另配 glTF 导入，或交给 Blender 做 UV/法线。

## 内置配方

| recipe | 文件 | 实测尺寸（m，X×Y×Z） | 三角面 | 说明 |
| --- | --- | --- | --- | --- |
| `crate` | `crate.sculta` | 0.98 × 0.98 × 0.8 | 172 | 带凹陷侧板的封闭木箱 |
| `barrel` | `barrel.sculta` | 0.76 × 0.76 × 0.9 | 160 | 鼓形低模木桶（16 边 revolve） |
| `platform` | `platform.sculta` | 2.0 × 2.0 × 0.25 | 44 | 倒角方形平台/地板模块 |
| `door` | `door.sculta` | 1.0 × 0.21 × 2.0 | 108 | 带窗洞与门把手的门板（门体厚 0.12） |
| `barrier` | `barrier.sculta` | 1.6 × 0.55 × 0.56 | 160 | 横梁加双脚的路障/掩体 |
| `wall_module` | `wall_module.sculta` | 2.0 × 0.25 × 2.0 | 228 | 上下横梁加三立柱的框架墙，带两条竖向镂空槽 |
| `pipe` | `pipe.sculta` | 0.56 × 0.56 × 0.8 | 224 | 外径 0.56 / 内径 0.40 的中空管道 |
| `gear` | `gear.sculta` | 0.84 × 0.84 × 0.18 | 704 | 12 齿、中心孔 0.16 的齿轮 |

## 用法

```powershell
# 列出可用配方
node bin/game-harness.mjs sculta recipes

# 用内置配方生成：默认 name 可以省略（会取 recipe 名），也可自定义输出名
node bin/game-harness.mjs sculta Crate --recipe crate --workspace <workspace>
node bin/game-harness.mjs sculta MyDoor --recipe door --workspace <workspace>
```

或在工具调用中：

```json
{ "name": "Crate", "recipe": "crate" }
```

`recipe`、`script`、`script_path` 三者互斥。生成的 `SourceArt/Sculta/<name>.sculta` 是一份可人工继续修改的副本；修改后可以直接传 `script_path` 再次生成。参数 `name` 与 `recipe` 至少提供其一；只给 `recipe` 时输出名称等于 recipe 名。

## 改造建议

- 缩放：改脚本里的尺寸参数（如 `box(1.2, 1.2, 0.9)`），或在 Unity 里调 Transform；需要精确碰撞时优先改脚本尺寸后重新生成。
- 更换倒角：`bevel(all, 0.03, segs=1)` 的宽度控制在 0.02–0.08；过大的 `inset` 深度可能触发 Sculta 边界报错。
- 组合：`add(part | rot(90, 0, 0), at=(x, y, z))` 可以把圆柱、箱体组合进同一部件；参考 `door.sculta` 与 `barrier.sculta`。
- 记录来源：把使用到的 recipe 名、输出名和日期写进项目的 `docs/assets/ASSETS.md`。