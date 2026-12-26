# 工作流

## 两种运行模式

| 模式 | 适用场景 | 行为 |
| --- | --- | --- |
| `guided`（默认） | 需要流程约束的代理 | 推进项目检查点；一次聚焦一个 P0 任务；任务与检查点依赖可回查 job 证据 |
| `free` | 强代理或需要并行探索 | 放宽任务并行与流程约束，可自由架构与扩展；任务 `done` 仍需真实可回查证据 |

模式只能由用户切换：初始化时 `game-harness init --mode <模式>`，之后使用 `game-harness mode guided|free`。`game_project_update` 不暴露 `mode`，工具报错不会引导代理切换模式。`project.json` 位于工作区，模式约束属于流程与工具侧校验，不是操作系统权限隔离。

## 推荐流程

1. **恢复上下文**：`game_project_get` 查看模式、项目检查点与任务；`game_round_brief` 读取未处理收件箱、当前版本摘要、最新试玩反馈与过期状态。
2. **确认范围**：编辑工程前先用 `game_unity_inspect` 只读检查；复杂改动前调用 `game_snapshot_create` 保存快照（内容操作会自动快照）。
3. **实施修改**：使用 `game_unity_editor`、数据文件或内容操作修改；复杂逻辑可用 `game_custom_run` 运行自定义命令。
4. **验证**：运行 `game_preset_run` 启动编译/EditMode/PlayMode/构建，使用 `game_job_wait` 获取结果，再用 `game_unity_diagnose` 解析日志与测试 XML。
5. **记录证据**：把通过任务的 `job_id` 写入任务证据，更新任务状态与项目检查点；验收文本点名 `EditMode` / `PlayMode` 时必须提供对应平台的通过证据。
6. **收尾**：`game_version_add` 写 1–3 条面向玩家的变更；处理完的收件箱用 `game_inbox_done` 标记；打开 Studio（`game-harness studio` 不带 `--workspace` 进入项目首页，也可用 `--workspace <项目目录>` 直接打开）刷新查看版本、预览与工程事实。Studio 项目内 7 页分别覆盖总览、预览、版本回退、试玩与反馈、交接指令（收件箱与复制开工指令）、构建与导出、环境与设置，详见 [studio.md](studio.md)。Studio 不调用 AI；外部 Agent 按 [connect-agent.md](connect-agent.md) 接入（MCP 或纯命令行），开工前先读 `game_round_brief` 与 `game_project_get`。

## 项目检查点（G0–G5）

| 检查点 | 名称 | 说明 |
| --- | --- | --- |
| `G0` | 环境就绪 | Unity/引擎可用，批处理命令能跑通 |
| `G1` | 首个可玩范围定义 | 只保留 1 个核心循环 + 最多 3 个机制 |
| `G2` | 核心循环可玩 | 占位美术下核心循环可运行并通过自动测试 |
| `G3` | 10 分钟切片 | 10–15 分钟完整决策循环；至少 5 次试玩记录 |
| `G4` | 内容管线 | 数据驱动内容可批量扩展，自动测试仍通过 |
| `G5` | 发布候选 | 构建、设置、存档、许可与素材记录完成 |

检查点通过需要可回查的真实任务证据；证据签名与平台校验规则见 [architecture.md](architecture.md)。

## 证据纪律

- 任务 `done` 的 `evidence` 必须带真实 `job_id`。
- 证据回查签名、状态/退出码、日志与测试 XML 摘要、XML 平台、时间顺序与跨任务复用。
- 缺测试 XML、`tests === null` 或测试平台不匹配均判未验证/失败。
- `free` 模式也不能跳过 `done` 证据要求。

## 后台任务

- `game_preset_run` / CLI `preset` 启动受控任务，CLI 立即返回 `jobId`。
- `game_job_wait` 或 `wait` 等待任务并输出日志尾部；`game_job_cancel` 或 `cancel` 终止进程树并释放启动锁。
- 启动锁只约束 harness 自身发起的引擎预设与桥任务；`game_custom_run` 直接调 Unity 不受锁约束。
- 超时任务标 `timed_out`，取消标 `cancelled`。

## 变更实践

- 优先小步修改并频繁验证；保留失败任务的日志与证据，不要通过修改断言来消除失败。
- 不提交 `Library/`、`Temp/`、`Logs/`、`Builds/` 等产物；历史快照保持原样。
- 文档与 CLI 帮助、工具描述保持专业表述，避免使用 0.8.0 清理掉的旧术语（列表见 `tests/docs.test.mjs`）。
- 默认不要求打 release 包；需要时由维护者明确发起。