# 文档索引

当前文档以 1.1.0 契约为准。

## 入门

- [../README.md](../README.md)：项目概览、能力、安装、上手、边界与许可。
- [../QUICKSTART.md](../QUICKSTART.md)：通过启动器完成第一次环境准备与项目创建。
- [getting-started.md](getting-started.md)：组件引导（setup）、项目初始化与接入 AI 工具。

## 参考

| 文档 | 内容 |
| --- | --- |
| [architecture.md](architecture.md) | 模块划分、工作区数据、后台任务与证据、快照与 Studio 架构 |
| [cli-reference.md](cli-reference.md) | CLI 顶层命令、参数与错误格式 |
| [mcp-reference.md](mcp-reference.md) | MCP 启动配置、协议能力与 40 个工具的关键参数 |
| [unity-bridge.md](unity-bridge.md) | 编辑器桥 37 个动作、版本校验与关键约束 |
| [templates.md](templates.md) | survivor / tower / grid / rollball 模板与同步规则 |
| [workflow.md](workflow.md) | 模式、推荐流程、项目检查点与变更实践 |
| [content-operations.md](content-operations.md) | 内容文件、内容操作参数、校验与回滚流程 |
| [studio.md](studio.md) | Studio 多项目工作台：项目模型、7 个页面、安全边界、AI 回合与 HTTP API |
| [troubleshooting.md](troubleshooting.md) | 常见问题与排查步骤 |

## 验证报告

- [verification.md](verification.md)：1.1.0 验证范围、三态口径、账本与证据回查方法、测试文件划分与未验证项。
- [e2e-mcp.md](e2e-mcp.md)：真实 Claude Code 接入 MCP 的端到端实跑记录与边界。
- [CROSS_PROJECT_VALIDATION.md](CROSS_PROJECT_VALIDATION.md)：外部开源工程与自建探针验证摘要；完整历史记录原样归档在 `docs/archive/CROSS_PROJECT_VALIDATION-v0.7.23.md`。

## 高级主题

- [advanced/REFERENCE_STUDY.md](advanced/REFERENCE_STUDY.md)：REA 参考拆解指南与合规边界。
- [advanced/OPEN_SOURCE_REFERENCES.md](advanced/OPEN_SOURCE_REFERENCES.md)：开源参考来源、许可边界与借鉴结论。

## 旧文档去向

历史文档已移入 `docs/archive/` 原样保存（说明见 `docs/archive/README.md`），归档文件不代表当前功能，本索引不收录归档条目。旧 `README.md`、`PLAN.md`、`ROADMAP.md`、`e2e-run.md`、`tower.md`、`flagship.md`、`baseline.md`、`baseline-runs.json`、`intents.md`、`modules.md`、`sim.md`、`e2e-launcher-*.log` 与 `screenshots/e2e/` 原样归档；`CROSS_PROJECT_VALIDATION.md`、`studio.md` 已按当前能力重写并归档旧版；`ENGINE_SETUP.md`、`MCP_SETUP.md`、`WORKFLOW.md`、`ART_PIPELINE.md`、`launcher.md` 的内容已提炼进 [getting-started.md](getting-started.md)、[mcp-reference.md](mcp-reference.md)、[workflow.md](workflow.md)、[unity-bridge.md](unity-bridge.md)、[templates.md](templates.md) 与 [../QUICKSTART.md](../QUICKSTART.md)，原件归档。