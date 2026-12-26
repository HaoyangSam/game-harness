# 故障排查

## 错误码表

以下错误码汇总自 `lib/`、`bin/`、`launcher/` 中实际抛出的错误（`GameHarnessError` 的 `code`、`evidenceError` / `apkError` / `fail` 等），未编造未使用的代码。错误统一呈现为 `Game Harness error [CODE]: 原因。下一步…`。

| 错误码 | 含义 | 下一步 |
| --- | --- | --- |
| `GAME_HARNESS_ERROR` | 没有更具体错误码的默认错误 | 阅读错误正文；必要时重试并保留日志 |
| `INVALID_INPUT` | 参数缺失、格式或取值不合法 | 按错误提示修正参数，对照 `--help` 或工具 `inputSchema` |
| `NOT_FOUND` | 找不到项目、任务、快照或参考资源 | 确认 `workspace`、id 与路径；先列出现有资源再重试 |
| `CORRUPT` | 项目或数据文件损坏、格式无效 | 检查 `.game-harness` 下相关 JSON，用备份或快照恢复 |
| `CONFIRM_REQUIRED` | 破坏性操作未显式确认 | 确认目标后传入 `confirm: true` 再执行 |
| `INVALID_ACTION` | 编辑器桥动作名不在支持列表 | 使用 `game_unity_editor` 的 37 个动作枚举 |
| `INVALID_PRESET` | 未知 Unity 预设名 | 使用 `unity_compile`、`unity_editmode_tests`、`unity_playmode_tests`、`unity_build_windows`、`unity_open` |
| `INVALID_ID` | job id 格式无效 | 传入启动结果或任务列表中的真实 job id |
| `INVALID_JOB` | 任务记录或参数无效 | 检查 `.game-harness/jobs/<id>.json`，重新启动任务 |
| `JOB_LOCKED` | 同一工作区已有任务持有 Unity 启动锁 | 等待当前任务结束或取消后再启动新任务 |
| `UNKNOWN_COMMAND` | CLI 未知命令 | 运行 `game-harness --help` 查看命令列表 |
| `UNKNOWN_FLAG` | CLI 未知参数 | 对照 `--help` 与命令用法修正参数 |
| `UNKNOWN_TOOL` | 未知工具名 | 运行 `game-harness tools` 查看 40 个工具名 |
| `SETUP_FAILED` | `setup` 执行中存在失败动作 | 查看报告中 `failed` 项与详情，修复后重跑 `setup --check` |
| `TEMPLATE_MISSING` | 模板目录或文件缺失 | 恢复完整模板文件或重新获取完整仓库 |
| `INVALID_TEMPLATE` | 模板名无效 | 使用 `survivor`、`tower`、`grid` 或 `rollball` |
| `UNSUPPORTED_ENGINE` | 引擎类型不是当前支持的 `unity` | 检查 `project.json` 的 `engine`，当前仅支持 Unity |
| `UNITY_PROJECT_MISSING` | workspace 中没有可用 Unity 工程 | 先运行 `game_unity_scaffold`，或确认 `UnityProject` 路径 |
| `EDITOR_NOT_FOUND` | 找不到匹配版本的 Unity 编辑器 | 安装 Unity 6000.7.1f1，或用 `--editor-path` / `game_project_update` 指定路径 |
| `BRIDGE_OUTDATED` | 工程内编辑器桥版本低于最低要求 | 用当前模板的 `Assets/GameHarness/Editor/HarnessBridge.cs` 覆盖旧桥后重试 |
| `BRIDGE_NO_RESPONSE` | 编辑器桥未返回结果或超时 | 确认 Unity 可启动、工程未被占用，查看 job 日志后重试 |
| `BRIDGE_ACTION_FAILED` | 编辑器桥执行动作失败 | 查看日志与返回原因，修正场景路径、对象或参数后重试 |
| `BRIDGE_SOURCE_MISSING` | 缺少 `HarnessBridge.cs` 源文件 | 从模板或示例的 `Assets/GameHarness/Editor/` 补齐桥文件 |
| `BUILD_HELPER_CONFLICT` | 工程内 `BuildGame.cs` 与预期版本冲突 | 同步当前模板的 `Assets/Game/Editor/BuildGame.cs` |
| `BUILD_HELPER_SOURCE_MISSING` | 缺少 `BuildGame.cs` 构建脚本源 | 从模板补齐 `BuildGame.cs` 或重新套用模板 |
| `MODE_USER_ONLY` | 工具或代理尝试修改模式（例如把模式设为 `free`） | 让用户在终端运行 `game-harness mode` 或初始化时选择，不要由代理切换 |
| `MODE_POLICY_INVALID` | `project.json` 中模式值无效 | 由用户通过 `game-harness mode` 改回合法的 `guided` / `free` |
| `WIP_LIMIT` | 并行中的任务数达到当前模式上限 | 等待已有任务完成并收尾后再新增任务 |
| `NOTE_REQUIRED` | 更新任务或检查点时缺少必要备注 | 按提示补充 `note` 等说明字段 |
| `EVIDENCE_REQUIRED` | 标记通过或完成时缺少证据 | 提供真实通过 job 的证据，不要留空 |
| `EVIDENCE_JOB_REQUIRED` | 证据中没有有效 job id | 在 evidence 中引用形如 `job-xxxx-xxxx` 的真实 job id |
| `EVIDENCE_JOB_REUSED` | 同一 job 证据已被其他任务或检查点复用 | 重新运行对应任务，生成新的通过 job 再引用 |
| `EVIDENCE_TESTS_REQUIRED` | 通过证据缺少测试结果或测试数 | 运行带测试的预设并附上真实测试数的证据 |
| `EVIDENCE_JOB_NOT_FOUND` | 找不到证据引用的 job | 确认 workspace 与 job id，查看 `.game-harness/jobs/` |
| `EVIDENCE_JOB_CORRUPT` | job 记录不可读或 id 不一致 | 不要手改 job JSON；重新运行任务生成记录 |
| `EVIDENCE_JOB_UNSIGNED` | job 记录缺少账本签名或来自旧版本 | 用当前版本重新运行任务获取签名 |
| `EVIDENCE_JOB_SIGNATURE_INVALID` | job 签名不匹配（可能被改动或伪造） | 不要手改任务记录；重新运行任务 |
| `EVIDENCE_JOB_STALE` | 引用的 job 早于要求的时效基准 | 重新运行任务后再引用 |
| `EVIDENCE_JOB_NOT_PASSED` | 引用的 job 状态不是 `passed` | 等任务成功，或修复失败原因后重跑 |
| `EVIDENCE_JOB_EXIT_NONZERO` | 引用的 job `exit_code` 不是 0 | 查看日志修错并重新运行 |
| `EVIDENCE_LOG_MISSING` | job 缺少日志文件 | 重新运行任务生成日志 |
| `EVIDENCE_LOG_EMPTY` | job 日志为空 | 重新运行任务并确认命令有输出 |
| `EVIDENCE_LOG_UNVERIFIED` | job 缺少 `log_sha256` 摘要 | 用当前版本重新运行任务 |
| `EVIDENCE_LOG_MODIFIED` | 日志与任务记录中的摘要不一致 | 不要修改日志；重新运行任务 |
| `EVIDENCE_TESTS_MISSING` | 测试任务缺少本任务的测试 XML | 重跑对应测试预设并确认生成 `test-results` 下 XML |
| `EVIDENCE_TESTS_UNVERIFIED` | 缺少测试 XML 摘要，无法核对 | 用当前版本重跑测试 |
| `EVIDENCE_TESTS_MODIFIED` | 测试 XML 与摘要不一致 | 不要修改 XML；重新运行测试 |
| `EVIDENCE_TESTS_CORRUPT` | 测试 XML 无法解析 | 重新运行测试，确认 XML 完整生成 |
| `EVIDENCE_TESTS_PLATFORM_MISMATCH` | 测试 XML 平台与预期任务平台不符 | 使用对应的 EditMode 或 PlayMode 预设重新生成 |
| `EVIDENCE_TESTS_NOT_PASSED` | 测试 XML 不是全部通过 | 修复失败测试后重跑 |
| `EVIDENCE_TESTS_MISMATCH` | job 记录测试数与测试 XML 不一致 | 不要手改记录；重新运行任务生成一致结果 |
| `EVIDENCE_CLAIM_MISMATCH` | evidence 声明与 job 记录不一致 | 改为真实结果与真实 job id，不要夸大 |
| `EVIDENCE_CLAIM_NO_TESTS` | evidence 声称测试通过但 job 无测试数 | 使用带测试的预设并附真实测试数，或删去不实声明 |
| `INBOX_EMPTY` | 收件箱为空 | 无需处理，有新的试玩反馈后再读取 |
| `INBOX_ID_REQUIRED` | 标记收件箱完成时没有给 id | 传入要标记的 `ids` 数组 |
| `INBOX_NOT_FOUND` | 找不到指定收件箱条目 | 用 `game_round_brief` 查看现有条目 id 再重试 |
| `INBOX_TOO_LONG` | 收件箱文本超过长度限制 | 精简文本后重试 |
| `SNAPSHOT_INDEX_CORRUPT` | 快照索引损坏或格式无效 | 用备份恢复或重建索引，不要删除历史快照目录 |
| `SNAPSHOT_DIR_CONFLICT` | 快照目录存在但索引里没有记录 | 核对目录并在索引中修复记录，保留历史快照 |
| `SNAPSHOT_CORRUPT` | 快照目录丢失或摘要不一致 | 不要用该快照回退；从其他快照或备份恢复 |
| `SNAPSHOT_NOT_FOUND` | 找不到指定快照号 | 用 `game-harness snapshot list` 查看现有快照号 |
| `SNAPSHOT_RESTORE_MISMATCH` | 回退后摘要校验不一致 | 停止继续覆盖，检查快照完整性，必要时用回退前快照恢复 |
| `VERSION_NOT_FOUND` | 找不到指定版本记录 | 用 `game-harness version list` 查看已有版本号 |
| `CONTENT_FILE_MISSING` | 没找到内容 JSON 文件 | 确认模板包含内容文件，或传入正确的 `path` / `workspace` |
| `CONTENT_FILE_READ_FAILED` | 内容文件无法读取 | 检查文件是否存在、编码与权限后重试 |
| `AUTHORIZATION_REQUIRED` | 未确认对参考对象具有合法授权 | 确认有权分析后传入 `authorized: true` |
| `INVALID_REFERENCE` | 参考对象参数无效 | 核对 `reference` 路径与工具参数 |
| `REFERENCE_NOT_FOUND` | 参考程序或工程不存在 | 核对路径并确认文件存在 |
| `OUTPUT_INSIDE_REFERENCE` | 输出目录位于参考对象内部 | 将 `output_dir` 指到参考对象之外 |
| `INVALID_REA_EVIDENCE` | REA 证据格式或内容无效 | 按提示重跑分析，或清理无效证据文件 |
| `REA_UNAVAILABLE` | 可选的 REA 未安装或无法启动 | 安装 REA 或配置 `GAME_HARNESS_REA_PACKAGE`，也可跳过此可选功能 |
| `REA_TIMEOUT` | REA 分析超时 | 提高 `timeout_ms` 或缩小 `source-path` 范围后重试 |
| `REA_ANALYSIS_FAILED` | REA 分析进程失败（退出码非 0） | 查看详情与日志，修正参考对象或环境后重试 |
| `SCULTA_RECIPES_UNAVAILABLE` | 内置 Sculta 配方清单无法读取或无效 | 恢复仓库内置配方文件或更新到完整仓库版本 |
| `SCULTA_UNAVAILABLE` | 可选的 Sculta 不可用（版本或启动失败） | 安装原生 0.4.7 或确保 npx 可用联网，也可跳过此可选功能 |
| `SCULTA_TARGET_EXISTS` | 目标输出文件已存在且未允许覆盖 | 换输出路径或传入 `overwrite: true` |
| `SCULTA_TIMEOUT` | Sculta 生成超时 | 提高 `timeout_ms` 后重试 |
| `SCULTA_FAILED` | Sculta 生成失败、无几何部件或未写出有效 OBJ | 查看详情，修正 recipe / script 后重试 |
| `APK_NOT_FOUND` | APK 文件不存在 | 核对 APK 路径 |
| `APK_NOT_FILE` | 传入路径不是文件 | 传入 APK 文件而不是目录 |
| `APK_TRUNCATED` | APK 读取越界或意外结束（文件截断） | 重新导出或下载完整 APK |
| `APK_INVALID_ZIP` | 不是有效的 APK/ZIP，或中央目录损坏 | 确认文件是完整 APK |
| `APK_LIMIT_EXCEEDED` | 中央目录或条目数超过安全上限 | 确认 APK 来源可信，避免解析异常超大包 |
| `APK_ENCRYPTED_ENTRY` | APK 条目已加密，工具不解密 | 使用未加密的 APK，或先自行解密再分析 |
| `APK_CORRUPT_ENTRY` | APK 条目头、大小字段或偏移无效 | APK 结构损坏，重新导出或下载 |
| `APK_UNSUPPORTED_COMPRESSION` | ZIP 条目压缩方式不受支持 | 使用标准 deflate 或 store 压缩的 APK |
| `APK_ENTRY_TOO_LARGE` | 解压后的条目超过上限 | 调高允许上限（若调用参数支持）或换更小的 APK |
| `EXPORT_NO_BUILD` | 还没有打包好的 `Builds/Windows` | 先运行 `unity_build_windows` 再导出 |

## 运行测试与检查

- **`node --test tests/` 报 Cannot find module**：Windows 下 Node 22 把目录参数当模块路径；项目已使用 `node --test "tests/*.test.mjs"`（`npm test`），请使用 `npm test` 或带引号的 glob。
- **`npm run check` 报模板同步失败**：确认修改 `HarnessBridge.cs` 后同步了 4 个模板、13 个探针与 2 个活工程示例，且版本号与 `lib/unity.mjs` 的 `MIN_BRIDGE_VERSION` 一致；不要修改 `.game-harness/snapshots/` 中的历史文件。
- **PowerShell 传 JSON 参数失败**：JSON 用单引号包裹，内部双引号按 JSON 规则书写；例如 `--json '{"wave_index":1,"count":2}'`。也可改用 `game-harness tool <工具名>` 从 stdin 读取 JSON。

## Unity 与环境

- **`doctor` 找不到 Unity**：确认安装的是 **Unity 6000.7.1f1**，默认路径为 `C:\Program Files\Unity\Hub\Editor\6000.7.1f1\Editor\Unity.exe`，或独立安装目录；也可运行 `game-harness doctor --fix` 修复可自动处理项，并用 `game_project_update` / `--editor-path` 写入自定义路径。
- **Unity 无法启动或许可报错**：在 Unity Hub 登录账号并激活 Personal 许可；确认没有其他 Unity 实例占用同一工程的启动锁。
- **桥版本过旧（`BRIDGE_OUTDATED`）**：用当前模板的 `Assets/GameHarness/Editor/HarnessBridge.cs` 覆盖工作区中的旧文件；历史快照保持原样。
- **构建失败提示没有启用场景**：先调用 `game_unity_editor` 的 `set_build_scenes` 设置 enabled 且磁盘存在的场景；`unity_build_windows` 不再自动发现场景或创建占位场景。
- **`tests === null` 或测试平台不匹配**：确认对应预设生成了 `test-results/editmode-<jobId>.xml` 或 `playmode-<jobId>.xml`；缺 XML 与平台不符都会判未验证/失败，不能复用旧 job。

## 组件引导（setup）

- **`setup` 找不到 winget**：`winget` 不可用时 `setup` 不会下载第三方安装器，而是输出官方 Unity Hub 下载链接与手动步骤。打开 `https://unity.com/download` 安装 Unity Hub 后重新运行 `game-harness setup --check`。
- **Unity Hub 无头安装失败**：`"<Unity Hub.exe>" -- --headless install --version 6000.7.1f1 --changeset <changeset>` 可能因未登录、网络波动或 Hub 版本过旧而失败。先打开 Unity Hub 登录 Unity 账号并更新 Hub，再重试 `setup`；也可在 Installs → Install Editor 手动安装 6000.7.1f1。如果清单与 Unity 官方 Release API 都拿不到 changeset，`setup` 会直接转为手动步骤，不会拼接下载地址。
- **许可未激活**：`setup` 只检测许可证文件，不自动登录或绕过许可。打开 Unity Hub 登录 Unity 账号，在 许可/Licenses 页激活免费的 Personal 许可，再运行 `game-harness setup --check`。
- **没有外网/下载失败**：`setup` 需要访问 Node 官方站点、Unity 官方 Release API、winget 源或 Unity Hub 在线安装。断网时使用 `--dry-run` 查看将要执行的动作，联网后重跑；也不要在未校验 SHA-256 的情况下安装来源不明的安装包（`setup` 在哈希不符时会终止且不调用安装器）。
- **`setup --check` 退出码为 2**：表示还有需要人工处理的项（例如许可未激活或 DSH 插件接入提示）；查看表格后的「还需你手动」与「下一步」。退出码 `1` 表示有失败动作或参数错误。
- **`setup` 在交互终端询问确认**：默认 `--fix` 会先逐项列出将执行的变更清单，并问一次 `确认执行以上 N 项变更？[y/N]`（默认 `N`）；输入 `y` / `yes` 才执行。取消不做任何变更并退出 2。脚本、CI 或非 TTY 环境需加 `--yes`，否则不做变更并退出 2 输出「非交互环境需要 --yes」；`--check` / `--dry-run` 不询问也不执行。

## 内容操作

- **报“内容操作只支持割草幸存者模板（survivor）和塔防模板（tower）”**：当前工作区没有 `survivor-content.json` 或 `tower-content.json`；`grid` 与 `rollball` 模板不支持内容操作。
- **塔防 `tune_wave` 参数被拒**：塔防只接受 `wave_index` / `enemy` / `count` / `hp_scale`，必填 `wave_index`，不接受 `at_second` 或 `speed`。
- **操作失败后文件被还原**：这是固定流水线的自动回滚；查看错误步骤与 `.game-harness/snapshots/` 中的“回退前”快照定位原因。
- **`content-validate` 拒绝数字**：`grid-content.json` 要求整数 token，拒绝 `20.0`、`3e0` 等写法与重复键。

## Studio

- **页面打不开或端口被占用**：重新运行 `game-harness studio --workspace <目录>`；可传 `--port 0` 自动分配端口，`--no-open` 不自动打开浏览器。
- **试玩按钮提示需要重新构建（409）**：回退或内容修改后构建已过期；等待自动重建完成或运行 `game-harness preset unity_build_windows` 后重试。
- **导出构建返回 409**：当前还没有打包好的 `Builds/Windows`；先构建一次再点导出。
- **Studio 里找不到运行 AI 的按钮**：Studio 不调用任何 AI、不保存 AI 命令，也不提供回合历史；在「交接指令」页写修改意见（只进收件箱）并复制开工指令，交给外部 Agent 执行。Agent 接入用 `node bin/game-harness.mjs connect --workspace <目录>` 输出的 MCP 片段/提示词或 CLI 提示词与命令，见 [connect-agent.md](connect-agent.md)。
- **旧 AI 路由返回 404**：`POST /api/round/run`、`GET /api/rounds`、`POST /api/settings/ai`、`POST /api/settings/ai/test`、`POST /api/ai/bind` 已删除；自动写入客户端配置由终端 `game-harness setup` 负责。
- **`game-harness connect` 报 `NOT_FOUND`**：`--workspace` 指向的目录不存在或缺少 `.game-harness/project.json`；先 `init`/`scaffold` 或检查路径。
- **回退后截图不见了**：回退后旧截图不再作为当前预览，属于预期行为；重新构建与截图后恢复。

## MCP 与客户端

- **客户端连不上**：在终端手动运行 `node bin/game-harness.mjs mcp --workspace <目录>`，应保持静默等待 JSON-RPC 行输入；输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 应返回一行 JSON。
- **路径含空格或中文**：JSON 配置中使用双反斜杠或正斜杠，并确保路径带引号。
- **工具名不确定**：运行 `node bin/game-harness.mjs tools` 查看全部 40 个工具名；部分客户端会加前缀（例如 `mcp__game-harness__game_project_get`）。

## 可选工具

- **Sculta 不可用**：Sculta 是可选外部工具；原生二进制须报告 0.4.7，否则需要 Node 环境支持按需运行 `npx sculta-3d@0.4.7`。未安装不影响其他功能。
- **REA 参考拆解失败**：确认对象具有合法授权并传入 `authorized: true`；REA 默认锁定 `rea-agents@6.0.0`，升级 Node 或修复环境后可设置 `GAME_HARNESS_REA_PACKAGE` 覆盖。
- **launcher 更新/修复**：`node launcher/launcher-core.mjs fix` 修复可自动补齐的目录与文件；`node launcher/launcher-core.mjs update` 仅执行快进式 git 拉取，本仓库无远端时不会更新。