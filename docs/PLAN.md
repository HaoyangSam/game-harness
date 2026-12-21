# Game Harness 项目方案（V0.4 更新）

> 目标：让个人开发者用 AI 在 Unity 里完成**可验证**的开发循环，先做出一款“美术轻、玩法重”的 10–15 分钟垂直切片，再决定是否扩展。对强 AI 不设能力上限：工具是可选的执行器与证据账本。

## 1. 产品形态：一个核心，三种入口

| 入口 | 文件 | 作用 |
| --- | --- | --- |
| 软件版（CLI + MCP） | `bin/game-harness.mjs`、`lib/mcp.mjs` | 不依赖 DSH；任何能跑命令或支持 MCP 的 AI 都能用 |
| DSH 插件 | `index.mjs`、`cordis.patch.yml` | 把同一批工具 + `game-harness` 技能注册进 DeepSeek Harness |
| Unity 模板 | `templates/unity-slice/`、`templates/rollball-3d/` | 真实可编译、可测试、可构建的 2D 格子肉鸽与 3D 物理探针工程（脚手架时单选模板） |

核心 `lib/tools.mjs` 是唯一工具定义（17 个工具），三个入口都只是薄适配器。这样“怎么让更多 AI 用上”可以先通过 **MCP** 解决，不用为每个客户端重写一套。

## 2. 强 AI 不设上限的设计

- **guided / free 双模式**：默认 `guided` 保留证据与 WIP 约束；`free` 模式下证据、P0 上限、阶段门证据要求都不再抛错，AGENTS.md 明确写明“不限制架构、功能范围与任务并行”。
- **`game_custom_run` 逃生口**：不设命令白名单，可后台运行任何 command + args，仍保留 job 日志与状态。
- **`game_job_wait`**：一次拿到最终状态与日志尾部，方便 MCP/CLI 客户端。
- **工具即原语**：阶段门/任务板是账本，不会拦截文件编辑、功能数量或架构选择；强 AI 可以只用引擎执行和日志能力。
- **模板不锁死**：`game_unity_scaffold` 只创建缺失文件，不覆盖用户已有工程；可只借模板，也可完全自建。

## 3. 当前已验收（2026-12-21）

- 环境：LTSC 21H2 · Unity Hub 4.0.3 · Unity 6000.7.1f1 · Node 22.23.2 · GT 730 2GB。
- 单元测试 20/20 通过；`npm run check` 通过。
- DSH 插件在临时 0.3.0-rc.4 profile 中启动 Web 无加载错误。
- 真实 Unity 工程 `examples/first-slice/UnityProject`：V0.2 已验收 `unity_compile` / `unity_editmode_tests` 6/6 / `unity_build_windows` / 新目录从零脚手架 6/6 / CLI `game_custom_run` 与 `jobs` / MCP stdio 握手、`tools/list`、`tools/call`。
- **V0.3 已验证部分**：
  - `GridRun` 规则核心扩展为 6×6 × 5 层、两种敌人、撞敌攻击、敌人追击/攻击、清敌开出口、三选一升级、层间回复、胜负与确定性种子；
  - 新增 `Game.Presentation` 占位 UI（IMGUI，1280×720 虚拟画布，网格/血条/敌人摘要/日志/升级与胜负遮罩/键盘鼠标输入/重开）；
  - 真实 `unity_editmode_tests` **11/11 通过**，Windows 构建通过；
  - 构建产物 `GameHarness.exe -batchmode -nographics -gh-smoke` 退出码 0，日志输出 `[GameHarness] smoke-ok`；窗口模式实机截图确认 UI 渲染正常；
  - `templates/unity-slice` 已同步 V0.3，新目录从零 `init → scaffold → unity_editmode_tests` 通过 11/11。
- **试玩与多项目能力验证（2026-12-21）**：
  - GridRun 实机通关种子 `#515902`（第 5 层胜利，HP 20/22，15 击杀，50 步，约 3–4 分钟），记录 fun 2/5；问题：右栏摘要换行压住日志标题、单局偏短、加攻升级最优、反馈偏平（待修）；
  - RollBall 3D 探针 `examples/probes/roll-ball`：EditMode 7/7、Windows 构建、`-rb-smoke`、窗口渲染/移动/失败遮罩验证；已抽象为 `templates/rollball-3d`，从零脚手架复验 7/7 + 构建 + smoke 通过；
  - REA 6.0.0 参考分析探针 `examples/probes/reference-js`：证据摘要 → `BEHAVIOR_SPEC.md` → 11 条验收用例全部通过；已整合 `lib/rea.mjs`、工具 `game_rea_analyze_reference` 与 CLI `rea-analyze`；
  - 跨项目验证结论与未完成项见 `docs/CAPABILITY_MATRIX.md`。

## 4. 路线

### V0.2 — Unity 闭环与双入口（已完成）

- [x] Unity 真实工程、EditMode 测试、Windows 构建预设
- [x] 从零脚手架模板
- [x] 软件版 CLI + 零依赖 MCP 服务器
- [x] DSH 插件改为薄适配器，共用工具目录
- [x] guided / free 双模式与 `game_custom_run`

### V0.3 — 第一个真正可玩的垂直切片（代码与构建已完成，待试玩调优）

- [x] 以 `examples/first-slice` 为起点：把 `GridRun` 接到真正可玩的场景（占位 UI、输入、回合、敌人、三选一）
- [x] 关卡/内容数据化，EditMode 测试覆盖规则层（11/11）
- [x] 产出 Windows 可执行构建并通过 `-gh-smoke` 冒烟测试
- [x] 同步 `templates/unity-slice` 并从零目录验证
- [ ] 至少 5 次真实试玩记录（`docs/qa/PLAYTESTS.md`），按反馈调整 10–15 分钟节奏与难度（当前 1/5；待修 UI 重叠、时长、升级平衡与反馈）

### V0.4 — 多模板、REA 证据闭环与软件化（进行中）

- [x] 可选模板：`grid`（2D 格子肉鸽）与 `rollball`（3D 物理探针），已有工程不覆盖
- [x] REA 6.0.0 参考 JS 分析适配器：授权确认、输出隔离、证据摘要、CLI/MCP/DSH 三入口共用
- [x] REA 探针闭环：`BEHAVIOR_SPEC.md` + 11 条验收用例通过
- [x] 跨项目能力验证矩阵 `docs/CAPABILITY_MATRIX.md`
- [ ] 把试玩反馈修进 GridRun，并增加真实试玩记录
- [ ] 把 CLI/MCP 包成可双击/可安装的软件版（先做本地 Web 控制台或 Tauri 壳，核心不动）
- [ ] 一键生成 DSH / Claude / Cursor / Codex 等客户端的 MCP 配置
- [ ] 发布 npm 包与 GitHub Release
- [ ] 可选：REA 更多输入形态（原生二进制/APK/ASAR）与 Unreal 预设（仅明确需要 3D 大场景时）

## 5. 风险与止损

| 风险 | 应对 |
| --- | --- |
| GT 730 性能有限 | 2D/轻量 3D、1280×720、关闭重后处理；先占位美术 |
| AI 写散工程（弱模型） | guided 模式：一次一个 P0、证据闭环、阶段门 |
| 强模型被规则束缚 | free 模式 + `game_custom_run` + 只用原语；规则仅写入 AGENTS.md 建议 |
| Unity 版本/网络差异 | `scaffold` 动态读取内置 Test Framework 版本；构建预设用 `-executeMethod` |
| 版权/许可 | 不复制参考游戏素材/代码；只用 CC0/许可清晰素材并记录；不做破解/绕过授权组件 |
| REA 版本与 Windows 自检 | 本机锁定 `rea-agents@6.0.0`；6.5+/6.7+ 实测原生 DACL 自检失败，7.x 还要求更高 Node 小版本；通过 `GAME_HARNESS_REA_PACKAGE` 可覆盖并重跑探针 |