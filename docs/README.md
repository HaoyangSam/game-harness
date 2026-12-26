# 文档索引

当前文档以 1.2.0 契约为准。

## 入门

- [../README.md](../README.md)：项目概览、获取、安装、上手、边界与许可。
- [../QUICKSTART.md](../QUICKSTART.md)：最快路径：直接运行、可选 setup 与项目创建。
- [getting-started.md](getting-started.md)：准备环境、项目初始化与接入 Agent。
- [connect-agent.md](connect-agent.md)：统一接入入口：MCP 客户端与只会跑命令的 Agent。
- [agent-quickstart.md](agent-quickstart.md)：纯命令行 Agent 的启动提示词、完整命令序列与速查表。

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
| [studio.md](studio.md) | Studio 多项目工作台：项目模型、7 个页面、安全边界、只读接入信息与 HTTP API |
| [troubleshooting.md](troubleshooting.md) | 常见问题与排查步骤 |

## 验证报告

- [verification.md](verification.md)：1.2.0 验证范围、三态口径、账本与证据回查方法、测试文件划分与未验证项。
- [e2e-mcp.md](e2e-mcp.md)：真实 Claude Code 接入 MCP 的端到端实跑记录与边界。
- [CROSS_PROJECT_VALIDATION.md](CROSS_PROJECT_VALIDATION.md)：外部开源工程与自建探针验证摘要。

## 高级主题

- [advanced/REFERENCE_STUDY.md](advanced/REFERENCE_STUDY.md)：REA 参考拆解指南与合规边界。
- [advanced/OPEN_SOURCE_REFERENCES.md](advanced/OPEN_SOURCE_REFERENCES.md)：开源参考来源、许可边界与借鉴结论。

## 旧文档去向

早期过程文档已从公开树移除，不再随仓库分发，其历史仍保留在 git 提交历史中；当前文档以上面列出的文件为准。