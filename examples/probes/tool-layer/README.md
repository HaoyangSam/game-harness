# Tool Layer 探针（Unity 工具层）

## 验证目标

不围绕某一款游戏打磨，而是在一个独立工程里验证“让任意模型操作 Unity 的工具层”：

1. `game_unity_inspect`：只读扫描 Unity 版本、包、场景/预制体/材质/脚本/asmdef 与构建场景；
2. `game_unity_editor`：通过受控的 `HarnessBridge` 在 Unity 批处理里创建材质、场景、基础对象、父子层级、赋材质、生成预制体、列出资源、读取层级和设置 Build Settings 场景；
3. `game_unity_diagnose`：把编译日志和 EditMode XML 解析成文件/行号/错误码、失败测试与统计；
4. MCP/resources/prompts：让非 DSH 客户端也能拿到同一套工具与工作流说明。

## 独立工程

- 工程：`UnityProject/`（`scaffold --template rollball` 生成，带 `Assets/GameHarness/Editor/HarnessBridge.cs`）
- 桥接源码：`UnityProject/Assets/GameHarness/Editor/HarnessBridge.cs`（模板中的同一份）
- 生成出来的工具测试资源：
  - `Assets/ToolDemo/ToolDemo.unity`（Stage / Cube / Sphere + 默认相机灯光）
  - `Assets/ToolDemo/Resources/Accent.mat`、`Assets/ToolDemo/Alt.mat`
  - `Assets/ToolDemo/Prefabs/Cube.prefab`

## 验证结果（2026-12-22）

- `inspector` 在 scaffold 后读出 6000.7.1f1、Test Framework 1.9.0、5 个 asmdef、桥已安装；
- 编辑器桥 9 类动作共 12 次成功调用（project_info、create_material ×2、create_scene、add_object ×3、assign_material、create_prefab、list_assets、get_hierarchy、set_build_scenes），层级读出 5 个对象与组件；另验证了 1 次漏传 `scene_path` 时返回可读错误；
- EditMode 测试：**7/7 通过**，诊断输出 `EditMode 测试：7/7 通过 · result=Passed`；
- Windows 构建通过；构建后 `-rb-smoke` 退出 0：`rollball-smoke-ok moved=4.19 collected=1 pickups=6 hp=3/3 time=44.4 state=Playing`；
- 临时写入 `Broken.cs` 后跑 `unity_compile`：诊断准确返回 `Assets\ToolDemo\Broken.cs(5,9) [CS0103] The name 'Console' does not exist in the current context`；删除后重新编译通过。

## 复现要点

```powershell
node bin/game-harness.mjs inspect --workspace examples/probes/tool-layer
node bin/game-harness.mjs editor get_hierarchy --workspace examples/probes/tool-layer --json '{"scene_path":"Assets/ToolDemo/ToolDemo.unity"}'
node bin/game-harness.mjs diagnose --workspace examples/probes/tool-layer
```

批处理每次都是新的 Unity 进程：`add_object` / `assign_material` / `create_prefab` / `get_hierarchy` 请传 `scene_path`，否则会落到未保存的空场景。