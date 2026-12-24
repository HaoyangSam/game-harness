# 故障排查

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

## 内容操作

- **报“内容操作只支持割草幸存者模板（survivor）和塔防模板（tower）”**：当前工作区没有 `survivor-content.json` 或 `tower-content.json`；`grid` 与 `rollball` 模板不支持内容操作。
- **塔防 `tune_wave` 参数被拒**：塔防只接受 `wave_index` / `enemy` / `count` / `hp_scale`，必填 `wave_index`，不接受 `at_second` 或 `speed`。
- **操作失败后文件被还原**：这是固定流水线的自动回滚；查看错误步骤与 `.game-harness/snapshots/` 中的“回退前”快照定位原因。
- **`content-validate` 拒绝数字**：`grid-content.json` 要求整数 token，拒绝 `20.0`、`3e0` 等写法与重复键。

## Studio

- **页面打不开或端口被占用**：重新运行 `game-harness studio --workspace <目录>`；可传 `--port 0` 自动分配端口，`--no-open` 不自动打开浏览器。
- **试玩按钮提示需要重新构建（409）**：回退或内容修改后构建已过期；等待自动重建完成或运行 `game-harness preset unity_build_windows` 后重试。
- **导出构建返回 409**：当前还没有打包好的 `Builds/Windows`；先构建一次再点导出。
- **“交给 AI 修改”不可用（409）**：未检测到 Claude Code 命令且未配置自定义命令；安装并登录 Claude Code，或在 `.game-harness/studio/ai.json` 配置 `command`，或设置环境变量 `GH_AI_CMD`。也可复制页面上的指令给已有 AI 工具。
- **AI 回合报“已有 AI 任务正在运行”**：同一工作区一次只允许一个回合，等待当前回合结束或超时。
- **回退后截图不见了**：回退后旧截图不再作为当前预览，属于预期行为；重新构建与截图后恢复。

## MCP 与客户端

- **客户端连不上**：在终端手动运行 `node bin/game-harness.mjs mcp --workspace <目录>`，应保持静默等待 JSON-RPC 行输入；输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 应返回一行 JSON。
- **路径含空格或中文**：JSON 配置中使用双反斜杠或正斜杠，并确保路径带引号。
- **工具名不确定**：运行 `node bin/game-harness.mjs tools` 查看全部 40 个工具名；部分客户端会加前缀（例如 `mcp__game-harness__game_project_get`）。

## 可选工具

- **Sculta 不可用**：Sculta 是可选外部工具；原生二进制须报告 0.4.7，否则需要 Node 环境支持按需运行 `npx sculta-3d@0.4.7`。未安装不影响其他功能。
- **REA 参考拆解失败**：确认对象具有合法授权并传入 `authorized: true`；REA 默认锁定 `rea-agents@6.0.0`，升级 Node 或修复环境后可设置 `GAME_HARNESS_REA_PACKAGE` 覆盖。
- **launcher 更新/修复**：`node launcher/launcher-core.mjs fix` 修复可自动补齐的目录与文件；`node launcher/launcher-core.mjs update` 仅执行快进式 git 拉取，本仓库无远端时不会更新。