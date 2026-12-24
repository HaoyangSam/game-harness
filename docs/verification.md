# 验证说明

## 0.8.0 验证范围

0.8.0 是代码清理、文档重写与工程卫生版本。本轮验证以 Node 测试与静态检查为主，真实 Unity 工程验证沿用此前记录（见归档文档与 [CROSS_PROJECT_VALIDATION.md](CROSS_PROJECT_VALIDATION.md)），本轮未重新启动 Unity 执行编译/构建/探针。

## 三态口径

所有交付与验证记录使用三种状态，禁止把未验证项写成通过：

- **已实测通过**：本轮实际执行了命令或测试并观察到成功结果，附命令、退出码、条数或路径证据。
- **已实现未实测**：代码或文档已落地，但本轮没有在目标环境（例如真实 Unity、真实 AI 客户端、干净 Windows）中执行验证。
- **未做**：本轮未实现或明确未执行的事项。

## 账本与证据回查

工作区账本位于 `.game-harness/`：`project.json`（配置、模式、项目检查点）、`tasks/`（任务与证据）、`jobs/`（后台任务记录与签名）、`snapshots/`（快照）、`playtests.json`、`versions.json`、`previews/index.json` 与 `studio/`。归档或缺失的记录不会被视为通过证据。

回查一个任务的 job 证据：

1. 从任务 `evidence` 中取 `job_id`，打开 `.game-harness/jobs/<jobId>.json`；检查 `status` 为通过、`exit_code` 为 0、任务类型与时间顺序合理。
2. 核对记录中的 `log_sha256`、`xml_sha256`、测试数快照与平台；测试 XML 必须是对应任务隔离文件 `test-results/editmode-<jobId>.xml` 或 `playmode-<jobId>.xml`。缺 XML、`tests === null` 或平台不匹配均判未验证/失败。
3. 使用工具或 CLI 复核：`game_job_status`、`game_job_log`、`game_jobs_list`、`game_unity_diagnose`、`game_task_list`，对应 CLI 为 `game-harness jobs`、`game-harness diagnose <jobId>`、`game-harness wait <jobId>`。
4. 证据验签使用 `.game-harness/jobs/` 中的 HMAC 签名与密钥 `~/.game-harness/ledger.key`（可用 `GAME_HARNESS_LEDGER_KEY_FILE` 覆盖）。签名失效、复用其它任务的 job、数字声明与记录不符或缺少通过标记时，证据校验失败；签名用于防误改与防直接手写，不是操作系统权限隔离。

### 自动检查

```powershell
npm run check
npm test
node bin/game-harness.mjs --help
node bin/game-harness.mjs tools
```

- `npm run check`：对 `lib/`、`bin/`、`launcher/`、`scripts/` 等源码做 `node --check` 语法检查，并运行模板同步检查。
- `npm test`：使用 Node 内置测试运行器执行 `tests/*.test.mjs`。0.8.0 将原单文件测试拆分为 9 个领域文件与共享 helper，并新增文档守护测试；实测 **127 条全部通过**（121 条行为测试 + 6 条文档守护测试），`npm run check` 退出码 0。
- `tests/docs.test.mjs`：检查文档中的 CLI 命令与 `game_*` 工具名都真实存在，检查 README/QUICKSTART/docs 与工具描述/Studio 页面不含已清理的旧词与已移除系统标识，并检查文档链接目标存在。

### 测试文件划分

| 文件 | 覆盖领域 |
| --- | --- |
| `tests/core.test.mjs` | 项目初始化、模式约束、任务与证据校验、试玩/版本/项目检查点核心行为、塔防 Studio 数据 |
| `tests/reference-art.test.mjs` | 参考拆解、APK 只读清点、美术管线与 Sculta 适配 |
| `tests/evidence-jobs.test.mjs` | 后台任务、日志/XML 解析、诊断、证据签名与平台校验 |
| `tests/unity-scene-assets.test.mjs` | 场景/对象/组件/材质/网格/预制体/动画/UI 动作校验、桥版本与哈希同步 |
| `tests/unity-animation-ui.test.mjs` | 动画、运行态预览、UI 画布动作与技能文本一致性 |
| `tests/content-context-sculta.test.mjs` | 内容校验、内容操作、上下文导出、模板同步 |
| `tests/snapshots-studio.test.mjs` | 快照回退、版本差异、试玩记录、Studio 页面与 API、预览索引 |
| `tests/launcher-intents.test.mjs` | 启动器清单/配置合并/向导、内容操作、CLI 与工具入口、模板探测 |
| `tests/studio-round.test.mjs` | 收件箱、round brief、AI 回合成功/部分/超时/并发/缺失 CLI、导出 zip |
| `tests/docs.test.mjs` | 文档命令/工具名/禁用词/链接守护（6 条） |

### 0.8.0 移除的测试用例

清理过程中从旧 `tests/harness.test.mjs` 删除了 15 条仅覆盖已移除系统的用例：9 条模组系统用例（`lib/modules.mjs`、`modules/`、`docs/modules.md` 已按 0.8.0 要求删除）；1 条旧愿望三档回应规则用例；3 条 Studio 阶段规则用例；1 条机器人试跑 schema/runner 用例；1 条塔防机器人试跑用例。其余用例保留并更新到无评分、无阶段、无模组的新接口。

## 已验证的既有能力

以下能力在 0.7.x 版本中已通过真实 Unity 或外部工程验证，0.8.0 未改动其实现（编辑器桥仅同步版本号、删除 BotSim 测试文件）：

- `game_unity_editor` 37 个动作的探针验证（场景/对象/组件/材质/网格/预制体/动画/预览/运行态预览/UI 画布）。
- 模板与探针的 EditMode 测试、Windows 构建与 `-gh-smoke` / `-gh-shot` 冒烟。
- 外部 MIT 工程（RoboDash、RedRunner、UnityPlayground、UnitySystemsShowcase）与 Mono 构建的参考拆解、检查、构建与桥动作复验。
- Studio 的版本、快照回退、试玩、导出 zip 与 AI 回合逻辑（由 Node 测试与历史 E2E 覆盖）。

详细历史记录保存在 `docs/archive/`：`CROSS_PROJECT_VALIDATION-v0.7.23.md`、`baseline.md`、`e2e-run.md`、`ROADMAP.md`、`studio-v0.7.23.md` 等。

## 本轮未验证

- 0.8.0 清理后未重新在真实 Unity 6000.7.1f1 中执行编译、EditMode/PlayMode 测试、Windows 构建与桥动作调用。
- 未在干净 Windows（无 Node / 无 Unity）机器上重新验证启动器引导安装。
- 未进行真人试玩、真实浏览器 E2E 与真实 AI 客户端对话复验。
- 未连接 GitHub 远端推送，未生成 release 包或 npm 发布记录。
- Unreal 支持未实现，未验证。