# 跨项目验证摘要

本文件汇总 v0.7.x 阶段使用外部开源工程与自建样本验证 Unity 工具层的结果。完整逐条记录（命令、job id、哈希、失败与修复过程）保存在 [archive/CROSS_PROJECT_VALIDATION-v0.7.23.md](archive/CROSS_PROJECT_VALIDATION-v0.7.23.md)，该归档文件保留原样。

## 外部工程

| 工程 | 许可 | 验证内容 | 主要边界 |
| --- | --- | --- | --- |
| `Unity-Technologies/2d-gamedemo-robodash` | MIT | 只读 `inspect`、REA 参考拆解、编译、仓库外新增最小 EditMode 用例（1/1）、Windows 构建 | 原工程无测试；旧 2019.3 场景在 Unity 6000.7.1 打开会因 `TilemapCollider2D` 版本崩溃；仅验证只读与构建链路 |
| `UnityPlayground` | MIT | `inspect`、REA、编译、桥调用、构建；缺失构建脚本时自动补装 `BuildGame.cs` | 0/0 测试被明确判为未验证/失败，不冒充通过 |
| `UnitySystemsShowcase` | MIT | 将 VContainer 改为同版本本地包后运行 EditMode 测试 85/85 | 测试源码未改动；仅验证测试链路与依赖兼容 |
| `Daggerfall Unity` | 开源 | 外部 Mono 构建的 REA 6/6 程序集分析 | 仅静态程序集证据，不执行游戏 |
| `RedRunner`（BayatGames，Unity 6） | MIT | `inspect`、REA、编译、仓库外最小 EditMode 用例、Windows 构建、桥动作持续复验（从早期 18 动作到 37 动作）、签名账本 T1–T13 | 二进制序列化资源由静态 inspect 显式标记未解析；不复制其源码/素材进本仓库 |

## 自建探针与回归样本

- `examples/probes/*`：分别覆盖场景编辑、组件字段、材质读写、网格读取/几何/拓扑/属性/顶点、不可读网格复制与引用刷新、预制体编辑、动画片段与预览采样、参数化预览、运行态预览、UI 画布、PlayMode 测试、REA 参考拆解等能力。每个探针带 EditMode / PlayMode 测试与 `HarnessBridge.cs` 副本。
- `examples/first-slice`（GridRun）：格子肉鸽回归模板与真实签名账本，用于验证内容校验、构建、冒烟与任务证据。
- `examples/survivor-slice`、`examples/tower-slice`：割草幸存者与塔防活工程示例，验证内容操作、版本/试玩、快照回退、Studio 状态、预览归属与导出 zip。历史快照保留原样，其桥版本可能低于当前版本。

## 关键结论与边界

- `game_unity_inspect` 对二进制序列化场景/预制体/Build Settings 只显式标记与计数，不伪造空结构；需要层级或构建场景时使用编辑器桥 `get_hierarchy` / `project_info`。
- 任务证据必须来自本任务真实通过的 job；缺测试 XML、`tests === null`、平台不匹配或跨任务复用均判失败。证据签名用于防误改与防直接手写，不是操作系统权限隔离。
- 编辑器桥是 37 个固定动作，不是通用 C# 执行沙盒；复杂逻辑通过 `game_custom_run` 或直接修改工程实现。
- APK 仅只读清点，不反编译、不脱壳、不提取资源；REA 只分析拥有合法授权的对象。
- 这些验证覆盖了工具层与多类工程，但不等于对所有 Unity 工程的泛化保证；新工程仍应先只读检查并记录实际边界。