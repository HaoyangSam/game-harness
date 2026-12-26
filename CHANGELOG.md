# 更新日志

## 1.0.0（2026-12-26）

剥离玩具化后的工具层基线（本地基线，不打 release 包）：

- 工具层基线：40 个 MCP 工具、37 个受控编辑器动作、`game-harness setup` 组件引导（含 `--fix` 交互确认与 `--yes` 语义），CLI / MCP / 编辑器桥共用同一核心实现。
- 真实 Claude Code → MCP → 真实 Unity 完整闭环实测通过：临时 HOME + `examples/tower-slice` 完整副本，`game_tune_wave` 第 2 波 `hpScale` 1.1 → 1.3（不跳 Unity），EditMode 13/13、Windows 构建成功、截图落盘、`game_version_add` 记录第 4 版；证据见 `docs/e2e-mcp.md`。真实 `~/.claude.json` 哈希前后一致，临时目录已清理。
- 文档 / 测试 / CI 基线：154 条测试全部通过（145 条行为 + 9 条文档守护）；10 个高频 MCP 工具契约、4 个模板 README、89 个源码错误码表；`.github/workflows/ci.yml` 本地最小 YAML 解析与结构校验通过（Windows + Node 22，`npm run check` / `npm test`）。
- 收尾修正：`--help` 的 `setup` 行补充确认语义并控制在 110 列内；`grid` 模板及现行文档统一为「2D 格子肉鸽模板」，清理「回归模板 / 回归工程」旧称（archive 保持原样）。
- 版本与 19 份活工程 `HarnessBridge.cs`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 同步到 1.0.0（活桥唯一 SHA-256 `DED663DB8927B04D586EED3339AC9ADC6A62935A2C305E42D7EA64250CE5AE98`）；历史快照不变，编辑器桥 37 个动作不变；打本地 annotated tag `v1.0.0`。
- 已知边界：干净 Windows（无 Node / 无 Unity）实测本轮未做（不阻塞 1.0.0）；GitHub 远端暂未建立，CI 首次远端运行待建库后自动执行；真实 winget / Unity Hub 无头安装、Cursor / Claude Desktop 真实接入未实测；不打 release 包。

## 0.9.1（2026-12-24）

MCP 端到端验证与工具契约版本（本地基线，未打 release 包）：

- 修复 `setup` 确认语义：`--fix`（默认）在交互终端先逐项打印变更清单并询问一次 `确认执行以上 N 项变更？[y/N]`（默认 `N`），只有 `y` / `yes` 才执行；取消则不做变更并退出 2。非 TTY 且未加 `--yes` 时不做任何变更、退出 2 并输出「非交互环境需要 --yes」（`--json` 仍输出可解析 JSON）。`--yes` 跳过确认直接执行；`--check` / `--dry-run` 不询问、不执行，`--dry-run` 的计划动作带 `planned: true`。启动器向导保持逐步交互，调用执行时传 `yes: true`，不会卡在确认问句。
- 在临时 HOME 下完成真实 Claude Code（2.1.337）MCP 端到端实跑：`setup` 写入配置并幂等；headless 会话成功调用 `game_project_get`、`game_content_validate`、`game_unity_inspect`，并确认 40 个 MCP 工具加载；在 `examples/tower-slice` 临时副本上经 `game_tune_wave` 改动第 1 波出怪数量（5 → 4）且校验通过；真实 `~/.claude.json` 前后哈希一致。过程与边界记录在 `docs/e2e-mcp.md`。
- 新增 `tests/mcp.test.mjs` 协议级测试：直接 spawn `mcp` 服务，stdio 走 `initialize` → `tools/list`（40 个工具与 `tools.mjs` 对拍）→ `tools/call` 状态/初始化/内容改动；内容工具 `game_tune_wave`、`game_add_enemy`、`game_add_upgrade`、`game_add_tower` 增加可选 `skip_unity` / `skip_screenshot` 参数（默认 false，等价 CLI `--no-unity` / `--no-shot`，工具数保持 40）。
- 文档：`docs/mcp-reference.md` 增加 10 个高频工具完整契约（用途、必填/可选参数、返回关键字段、相关错误码与最小调用示例），其余 30 个保留一行摘要；4 个模板目录各加 `README.md`；`docs/troubleshooting.md` 顶部增加错误码表；`docs/cli-reference.md` 与 `docs/getting-started.md` 写明确认语义。
- 版本与 19 份活工程 `HarnessBridge.cs`、`MIN_BRIDGE_VERSION`、`SKILL_CONTENT` 同步到 0.9.1（活桥唯一 SHA-256 `91778B3A121BAC626A8305FC10F40F3295668A4D3BA4071E62870B4E7E5D0AA1`），历史快照不变，编辑器桥 37 个动作不变；`docs/verification.md` 与 README 验证状态补充真实 MCP E2E 与未验证边界。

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