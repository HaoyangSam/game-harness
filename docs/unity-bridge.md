# Unity 编辑器桥参考

`game_unity_editor` 通过批处理模式启动 Unity，读取请求 JSON 并写回响应 JSON，提供 37 个受控动作。当前桥版本为 **0.9.0**；模板、探针与活工程示例中的 19 份 `HarnessBridge.cs` 哈希一致（SHA-256 `8E960B069C7AA068249943F570498D8891869607E2B1F7FC02D5DEA79C18B6EB`）。

## 调用方式

```powershell
node bin/game-harness.mjs editor get_hierarchy --json '{"scene_path":"Assets/Scenes/Main.unity"}'
```

MCP 调用 `game_unity_editor({ action, ...参数 })`。每次动作返回结构化结果与 job id；失败时返回错误码或 `ok: false`。启动前会检查工作区桥的 `BridgeVersion` 与动作是否存在，缺少常量、版本低于 0.9.0 或缺少动作时报 `BRIDGE_OUTDATED`，不会启动 Unity。

## 动作列表

### 工程与场景

| 动作 | 作用 |
| --- | --- |
| `project_info` | 返回 Unity 版本、工程路径、构建场景与基础设置 |
| `list_assets` | 列出 `Assets/` 下资产与类型 |
| `get_hierarchy` | 读取指定场景的对象层级、组件与变换 |
| `create_scene` | 创建新场景并保存到 `Assets/` |
| `set_build_scenes` | 设置构建场景列表 |

### 对象与预制体实例

| 动作 | 作用 |
| --- | --- |
| `add_object` / `add_objects` | 创建单个或 1–200 个对象（primitive / mesh / prefab 三选一互斥） |
| `set_object` / `delete_object` | 修改名称、局部变换、父级、激活状态；删除对象 |
| `instantiate_prefab` | 实例化已有 `.prefab` 并保留链接 |
| `create_prefab` | 把场景对象保存为预制体资产 |

### 组件

| 动作 | 作用 |
| --- | --- |
| `get_component` | 读取组件顶层序列化字段（float/int/bool/string/enum/vector/color/object） |
| `add_component` / `set_component` / `remove_component` | 增加、写入、移除组件；禁止增删 `Transform` / `RectTransform` |

### 材质与渲染器

| 动作 | 作用 |
| --- | --- |
| `get_material` / `create_material` / `set_material` | 读取 Shader 与属性；创建 `.mat`；批量写入属性或替换 keywords（单次最多 64 项） |
| `get_renderer_materials` | 读取渲染器材质槽路径与网格子网格数 |
| `assign_material` | 赋单个 `material_path` 或整组 `material_paths`（数量须等于子网格数） |

### 网格与资产管线

| 动作 | 作用 |
| --- | --- |
| `get_mesh` | 读取顶点/三角形/子网格/包围盒/属性摘要；`include_geometry` 采样前 128 顶点与三角形 |
| `set_mesh` | 缩放、平移、翻转绕序、重算法线/切线 |
| `set_mesh_attributes` | 整组写入或清除法线、切线、UV、顶点色 |
| `set_mesh_vertices` | 替换顶点并可重建子网格/索引；顶点数变化须传 `submeshes` |
| `set_mesh_topology` | 重建子网格/拓扑，可选重算法线/切线 |
| `copy_mesh_to_asset` | 把模型或 `.asset` 中的网格复制为可读 `.asset`；临时开启 `ModelImporter.isReadable` 后恢复 |
| `sync_mesh_references` | 重载场景并刷新 `MeshFilter / MeshCollider / SkinnedMeshRenderer` 引用，返回 `refreshed_paths` |
| `create_procedural_mesh` | 在工程内创建程序化网格资产 |

### 预制体与动画

| 动作 | 作用 |
| --- | --- |
| `get_prefab` | 读取 `.prefab` 层级、组件、材质槽与包围盒 |
| `edit_prefab` | 在临时 Prefab Contents 上批处理 1–100 步（增删改对象、变换、父级、组件字段、材质槽） |
| `get_animation_clip` | 读取 `.anim` 的 Transform 曲线与关键帧 |
| `set_animation_clip` | 整体创建或替换 Transform `localPosition/localRotation/localScale` 曲线 |

### 预览与 UI

| 动作 | 作用 |
| --- | --- |
| `capture_preview` | 输出场景或资产 PNG：支持自定义相机、正交、光照/环境光、透明背景与动画采样 |
| `capture_runtime_preview` | 进入真实 Play Mode，等待指定帧后截图并返回对象数、时间与 Console 错误摘要 |
| `create_ui_canvas` | 创建 Screen Space Overlay Canvas、CanvasScaler、GraphicRaycaster 与按需 EventSystem |
| `add_ui_element` | 批量添加 empty / panel / image / text / button 与锚点、文本、布局组 |
| `get_ui_layout` | 只读返回 Canvas 配置、元素层级与计算后的世界/屏幕矩形 |

## 关键约束

- **场景路径**：批处理每次新进程，对象/场景类动作应显式传 `scene_path`；`add_objects` 整批预校验，失败不保存，成功保存一次。
- **组件与材质**：基于 `SerializedObject` 顶层简单字段与 `ShaderUtil` 属性表；材质属性只支持顶层标量、颜色、向量、贴图，不含数组或实例覆写；`get_material` 最多返回 256 项并标记截断。
- **网格**：要求 `Assets/` 下可读 `.asset` 网格；不可读模型先 `copy_mesh_to_asset`，不可读网格报 `MESH_NOT_READABLE`。顶点替换上限 65536，拓扑索引上限 131072，子网格最多 16 项。属性清除或顶点数变化会返回 `dropped_attributes`。
- **预制体**：动作路径须含根对象名，禁止删除根、禁止把对象挂到自身或后代；任一步失败不落盘，全部成功后只保存一次。不处理变体或预制体 override 合并。
- **动画**：每组曲线 1–24 组、每组 1–256 帧、总 4096 帧、总 64 条标量绑定；不编辑 Animator Controller、骨骼、BlendShape 或事件轨道。
- **预览**：`capture_preview` 场景与资产二选一，临时对象用后销毁、不保存场景；场景动画采样需传 `animation_object_path`。`capture_runtime_preview` 省略 `-quit` 并以图形模式启动，写 PNG 后退出进程结束 Play Mode，不保存场景、不模拟输入，90 秒看门狗。
- **UI**：工程需安装 `com.unity.ugui`，脚本以 `GAME_HARNESS_UGUI` 条件编译；不生成美术或字体资产，不做 TextMeshPro 高级排版或运行时点击测试。
- **构建脚本**：`unity_build_windows` 缺少 `BuildWindows` 时自动补装通用 `BuildGame.cs`；构建只包含 `EditorBuildSettings` 中 enabled 且磁盘存在的场景，没有启用场景或文件缺失时直接失败。

## 旧桥升级

旧工作区不会自动升级桥文件。请用当前模板中的 `HarnessBridge.cs` 覆盖旧文件（位置：`<workspace>/UnityProject/Assets/GameHarness/Editor/HarnessBridge.cs`），随后重新运行测试确认版本与动作可用。历史快照中的旧桥保持原样，不要修改 `.game-harness/snapshots/` 内的文件。