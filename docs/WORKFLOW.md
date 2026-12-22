# AI 开发工作流（V0.7）

## 先看项目模式

`game_project_get` 会显示 `guided` 或 `free`：

- **guided（默认）**：按阶段门推进，一次只做一个 P0，没有 job 证据不标 done。
- **free（强代理 / 想自由发挥）**：阶段门、范围卡、P0 上限只是可选账本，可并行任务、自由扩展、跳过流程。需要自由时调用 `game_project_update({ "mode": "free" })`。

## Unity 工具层（先看工程，再操作，再看结构化诊断）

```text
game_unity_inspect                         ← 看版本/包/场景/预制体/材质/asmdef/构建场景
game_unity_editor(action=...)              ← 列资源、读层级、建场景/对象/材质/预制体、赋材质、设构建场景
game_preset_run(unity_compile|unity_editmode_tests|unity_build_windows)
→ game_unity_diagnose(job_id)              ← 文件/行号/错误码、失败测试、统计
```

批处理每次启动新 Unity 进程：`add_object` / `assign_material` / `create_prefab` / `get_hierarchy` 等请显式传 `scene_path`。固定动作覆盖不了的操作再用 `game_custom_run` 或直接写 Editor 脚本；工具层不限制强模型。

## guided 模式下的一次闭环

```text
game_project_get
→（新项目）game_project_init → game_unity_scaffold
→ game_engine_status（G0）
→ 可选：game_reference_study（有权分析的参考对象）→ 写自己的 BEHAVIOR_SPEC / ACCEPTANCE_CASES
→ game_unity_inspect（修改前先看工程）
→ game_art_inspect（看已有美术/导入队列/路线建议）
→ game_task_create（写清 acceptance）
→ game_task_update(status=doing)
→ 实现代码（能用 game_unity_editor 的动作优先用）
→ game_preset_run(unity_compile / unity_editmode_tests / unity_build_windows) 或 game_custom_run
→ game_job_status / game_job_wait / game_job_log / game_unity_diagnose
→ 成功：game_task_update(evidence="job-xxx passed ...", status=done)
→ 失败：按结构化错误继续修；修不了：status=blocked + note 写清需要人类做什么
```

guided 规则：

- 没有 job id 和日志结论，任务不能标 `done`；
- 同时最多一个 `doing` 的 P0 任务；
- 当前 P0 没通过编译/测试前不新增机制；
- 机制上限 3 个；G3 前默认只使用占位美术。

## free 模式（强代理）

- 直接编辑文件、跑自己的 shell、调用 `game_custom_run` 都允许；`game_custom_run` 没有命令白名单，command + args 直接启动，需要 shell 时用 `cmd /c` 或 `powershell`。
- `game_preset_run` 仍然可用：`unity_compile`、`unity_editmode_tests`、`unity_build_windows`、`unity_open`；需要更自由的操作直接写代码/Editor 脚本或 `game_custom_run`。
- `game_unity_inspect` / `game_unity_editor` / `game_unity_diagnose` 也完全可用，属于可选的效率工具而非强制流程。
- 阶段门/任务板/证据都是可选记录；`game_job_wait` 一次拿最终状态和日志尾部。
- 不会限制功能数量、架构选择、引擎扩展或并行任务。

## 阶段门（guided 参考）

| 门 | 名称 | 通过条件示例 |
| --- | --- | --- |
| G0 | 环境就绪 | `game_engine_status` 找到 Unity；许可可用 |
| G1 | 垂直切片定义 | GDD 写完：1 个核心循环、≤3 个机制、胜负条件 |
| G2 | 核心循环可玩 | 编译 + EditMode 测试 job 通过 |
| G3 | 10 分钟切片 | 10–15 分钟可玩；`game_playtest_add` ≥ 5 次 |
| G4 | 内容管线 | 数据驱动扩展后自动测试仍通过 |
| G5 | 发布候选 | `unity_build_windows` 构建成功、存档/设置检查、素材许可记录完成 |

## 美术与内容（V0.7 扩展）

- 默认占位优先：Cube / Sphere / 纯色 / 程序化纹理 / UI 卡片；3D 低模优先用 `game_unity_editor(action=create_procedural_mesh)` 直接生成 `ramp / stairs / arch / column / disc / rock`；
- 外部素材：先放 `ArtIncoming/` → `game_art_inspect` 检查 → 移入 `Assets/Art/...` → 记录 `docs/assets/ASSETS.md`（来源、作者、许可、状态）；
- 免费 CC0 素材（Kenney / Quaternius / Poly Haven / ambientCG）与 Blender 脚本路线见 `docs/ART_PIPELINE.md`；Blender 需用户先安装；
- 不复制任何参考游戏的代码、素材、内部命名或界面。

## REA 参考拆解的位置（V0.7）

当你想参考某个你**有权分析**的游戏时：

```text
game_reference_study(reference, authorized=true, output_dir?)
→ 读 REFERENCE_STUDY.md 的 9 条“怎么做成一款游戏”拆解清单
→ 写自己的 BEHAVIOR_SPEC.md（观察/假设分开）与 ACCEPTANCE_CASES.md
→ 用 game_unity_scaffold / 编辑器桥 / 测试实现自己的版本
```

- 支持 Unity 源码工程、Unity Mono 构建（REA `rea-dotnet-static` 读取托管 DLL 元数据/IL 锚点/调用边）、JS 应用；
- IL2CPP 只清点、不脱壳；不提供破解、去 DRM、绕过付费/广告/授权或加密资源包解包；
- 不把参考的源码、反编译结果或素材直接放进项目；静态观察不能替代运行验证。

## 人工检查点

- 需要安装软件、登录账号、下载大文件、接受许可时，AI 必须停下来说明；
- 阶段门通过前（尤其 G3 好玩与否）由你确认。