# 更新日志

## 0.9.0（2026-12-24）

组件引导版本（本地基线，未打 release 包）：

- 新增 `game-harness setup [--check] [--fix] [--dry-run] [--json] [--yes] [--workspace <dir>]`，检测并准备机器级组件（Node、Unity Hub、Unity Editor 6000.7.1f1、Unity 许可提示、AI 客户端接入与模板），默认 `--fix`；退出码 0 / 2 / 1 对应就绪 / 需人工 / 失败或参数错误。
- 新建 `lib/setup.mjs` 统一检测、计划与执行；`launcher/launcher-core.mjs` 的向导、状态与 Node 引导改为复用该实现，`GameHarnessLauncher.cmd` 的无 Node 自举逻辑保持不变。
- Node ≥ 22：复用 `runtime/manifest.json` 官方 MSI 下载与 SHA-256 校验，哈希不符立即终止且不调用安装器；Unity Hub：优先 `winget` 官方安装，否则给出官方下载链接与手动步骤；Unity Editor：有 Hub 时执行官方无头安装，changeset 取清单或 Unity 官方 Release API，查询失败转手动步骤且不拼接下载地址。
- Unity 许可只检测提示，不自动登录或绕过；AI 客户端复用现有 MCP 配置写入（改前备份、幂等），不安装客户端本体，DeepSeek Harness 只给官方插件提示；模板检查只报告缺失，不自动下载。
- 修复 P0 遗留：`playtest add/list` 移入帮助的「快照与版本」组，`round brief/done` 移入「AI 协作」组，`intent list` 描述改为按模板列出内容操作；README 与 `docs/mcp-reference.md` 的 MCP 启动命令改用仓库绝对路径占位写法。
- 文档新增组件引导流程与故障排查；`docs/getting-started.md` 重写为组件引导 → 项目初始化 → 接入 AI 工具；版本与 19 份活工程 `HarnessBridge.cs` 同步到 0.9.0，编辑器桥 37 个动作不变。

## 0.8.0（2026-12-24）

破坏性清理版本（本地基线，未打 release 包）：

- 移除机器人试跑、试玩评分与阶段徽章：删除 `lib/sim.mjs`、`lib/tower-sim.mjs`、`lib/modules.mjs`、`modules/`、模板与示例中的 BotSim 测试、`examples/*/.game-harness/sim` 与 `modules.json` 以及旧文档 `docs/modules.md`、`docs/sim.md`。
- 移除模组 CLI / 工具 / Studio 展示；模板探测迁移到 `lib/templates.mjs`。
- Studio 改为版本变更与工程事实视图（最近测试、最近构建、最新预览、可导出、当前版本）；试玩只收集文字反馈与可选的游玩分钟数。
- 版本差异、round brief 与 AI 回合提示词去除评分、机器人试跑与口语化旧词；CLI 帮助与 MCP 工具描述统一为专业表述。
- 工具数 42 → 40；编辑器桥动作保持 37 个，活工程 `HarnessBridge.cs` 统一为 0.8.0。
- 测试拆分为 9 个领域测试文件与共享 helper，并新增文档守护测试（共 127 条测试）。
- 文档重写为 `README.md`、`QUICKSTART.md`、`docs/*`；历史文档归档到 `docs/archive/`。
- 新增 GitHub Actions（Windows + Node 22）与 `CONTRIBUTING.md`。

## 0.7.x（摘要）

- **0.7.23**：UI 画布与布局动作（37 动作）；Studio 固定阶段与截图归属；机器人试跑；一键启动器与文档清理。
- **0.7.22**：Play Mode 运行态预览 `capture_runtime_preview`。
- **0.7.21**：动画片段读写与预览采样参数。
- **0.7.20**：预制体读取与批处理编辑。
- **0.7.19**：网格编辑闭环（不可读网格复制与引用刷新）。
- **0.7.18**：参数化预览（自定义相机、光照、透明背景）。
- **0.7.17**：网格属性与顶点编辑。
- **0.7.16**：渲染器材质槽读写与预览边界补齐。
- **0.7.15**：网格拓扑编辑与场景/资产预览。
- **0.7.14**：网格资产读取与几何编辑。
- **0.7.13**：材质属性读写。
- **0.7.12**：PlayMode 测试预设与按任务隔离 XML。
- **0.7.11**：外部工程验证与二进制 inspect 边界。
- **0.7.10**：证据链与任务监管；grid-content 严格校验；Sculta 与 APK 加固。
- **0.7.9**：组件字段与批量预制体。
- **0.7.8**：场景对象编辑。
- **0.7.7–0.7.5**：批量搭建、3D 程序化网格与 Sculta 道具探针。
- **0.7.4**：内容数据化与项目上下文导出。
- **0.7.3**：只读 inspect 诊断与外部工程验证。
- **0.7.2**：APK 只读清点与开源调研。