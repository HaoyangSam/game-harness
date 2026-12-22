# 素材台账

> G3 通过前只用占位素材（几何体、纯色、程序化、UI 卡片）。使用任何外部素材前先记录来源与许可。

| 名称 | 类型 | 来源 / 作者 | 许可 | 状态（占位/最终） | 备注 |
| --- | --- | --- | --- | --- | --- |
| placeholder_cube | 3D/2D | 本机生成 | 自有 | 占位 | 默认方块 |
| crate.obj | 3D 低模 | 本机生成：Game Harness 内置 Sculta 模板 `crate`（`SourceArt/Sculta/crate.sculta`，外部 `sculta-3d@0.4.7` 执行） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 0.98×0.98×0.8m，88 顶点/172 三角，水密；无 UV/法线 |
| barrel.obj | 3D 低模 | 本机生成：内置模板 `barrel`（`SourceArt/Sculta/barrel.sculta`） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 0.76×0.76×0.9m，82 顶点/160 三角，水密；无 UV/法线 |
| platform.obj | 3D 低模 | 本机生成：内置模板 `platform`（`SourceArt/Sculta/platform.sculta`） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 2.0×2.0×0.25m，24 顶点/44 三角，水密；无 UV/法线 |
| door.obj | 3D 低模 | 本机生成：内置模板 `door`（`SourceArt/Sculta/door.sculta`） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 1.0×0.21×2.0m（门体厚 0.12m），54 顶点/108 三角，水密；无 UV/法线 |
| barrier.obj | 3D 低模 | 本机生成：内置模板 `barrier`（`SourceArt/Sculta/barrier.sculta`） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 1.6×0.55×0.56m，82 顶点/160 三角，水密；无 UV/法线 |
| wall_module.obj | 3D 低模 | 本机生成：内置模板 `wall_module`（`SourceArt/Sculta/wall_module.sculta`，横梁+三立柱框架版） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 2.0×0.25×2.0m，112 顶点/228 三角，水密；无 UV/法线 |
| pipe.obj | 3D 低模 | 本机生成：内置模板 `pipe`（`SourceArt/Sculta/pipe.sculta`） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 0.56×0.56×0.8m，112 顶点/224 三角，水密；无 UV/法线 |
| gear.obj | 3D 低模 | 本机生成：内置模板 `gear`（`SourceArt/Sculta/gear.sculta`） | 模板脚本 MIT；生成物自有；Sculta 外部工具 GPL-3.0-or-later 未随仓库分发 | 占位 | 实测 0.84×0.84×0.18m，352 顶点/704 三角，水密；无 UV/法线 |
| Wood.mat | 材质 | 本机生成（`game_unity_editor create_material`，棕色 RGBA 0.55/0.33/0.16/1） | 自有 | 占位 | 纯色 Standard 材质，分配给木箱/木桶/门/叠放箱 |
| Stone.mat | 材质 | 本机生成（`game_unity_editor create_material`，灰色 RGBA 0.48/0.50/0.52/1） | 自有 | 占位 | 纯色 Standard 材质，分配给平台/模块墙 |
| Metal.mat | 材质 | 本机生成（`game_unity_editor create_material`，蓝灰 RGBA 0.36/0.46/0.58/1） | 自有 | 占位 | 纯色 Standard 材质，分配给路障/齿轮/管道 |

场景（本机生成，自建探针）：`Assets/Art/ScultaShowcase.unity`（V0.7.6，14 个网格道具）与 `Assets/Game/ScultaArena.unity`（V0.7.7，`add_objects` 一次批量创建 18 个网格道具 + 空父对象 `ScultaArena`，设为唯一 Build Settings 场景并完成 Windows 构建/`-rb-smoke`）。两个场景只复用上表自有 OBJ/材质，不引入第三方游戏素材。