# 真实 MCP 客户端端到端验证（Claude Code）

本记录是 v0.9.1（及 v1.0.0 前完整闭环）在本机实跑的真实 Claude Code 接入记录，不是模拟。所有 Claude Code 会话都在临时 HOME 下运行；真实 `C:\Users\admin\.claude.json` 未改动，运行前后 SHA-256 一致。

## 环境与隔离

- 时间：2026-12-24 22:14–22:17（UTC+9，本机时间）。
- 仓库：`C:\Users\admin\Documents\game-harness`，Node v22.23.2。
- Claude Code 版本：2.1.337；`claude` 位于 `C:\Users\admin\AppData\Roaming\npm\claude.cmd`。
- 临时沙箱：`C:\Users\admin\AppData\Local\Temp\gh-p2-e2e-20261224-1`，内含临时 `home\`、`workspace\` 与塔防副本 `tower-copy\`。
- 隔离方式：每个子进程注入 `USERPROFILE=<沙箱>\home`、`HOME=<沙箱>\home`、`APPDATA=<沙箱>\home\AppData\Roaming`、`LOCALAPPDATA=<沙箱>\home\AppData\Local`；Claude Code 读取的是临时 `.claude.json`，不是真实用户配置。
- 真实 `C:\Users\admin\.claude.json` SHA-256（开始、各步骤后、清理后均为）：`0DDE3B12ECB32A8891B848CCFDA2F8DF7340525E0B9CDD743483ABFAB93C2876`。该真实配置原本已有 `mcpServers.game-harness`（指向 `examples\survivor-slice`），全程没有读写或覆盖它。
- 说明：环境预先设置了模型相关环境变量；stderr 出现非致命提示 `[claude-code:unrecognized_model] {"model":"deepseek-flash[1m]","query_source":"sdk"}`，不影响命令退出码与工具调用。
- 说明：当前 40 个 MCP 工具里没有单独的“状态”命名工具；状态查询工具是 `game_project_get`，因此本次端到端使用 `game_project_get` 验证状态读取。

## 步骤 0：准备临时项目

命令（临时 HOME 环境变量已注入）：

```powershell
node bin/game-harness.mjs init --workspace <沙箱>\workspace --name "MCP E2E 塔防" --genre tower --core-loop "建塔防守"
node bin/game-harness.mjs scaffold --workspace <沙箱>\workspace --template tower
```

结果：两条命令退出码均为 0；scaffold 新增 17 个文件，Test Framework 1.9.0。

## 步骤 1：临时 HOME 下写入并复核 MCP 配置

命令：

```powershell
node bin/game-harness.mjs setup --fix --yes --json --workspace <沙箱>\workspace
node bin/game-harness.mjs setup --fix --yes --json --workspace <沙箱>\workspace
```

第 1 次（22:14:03）：退出码 2（`ok=false`，唯一 manual 项为本机既有的 `unity_license: manual`：未检测到 `C:\ProgramData\Unity\Unity_lic.ulf`，不是失败；其余项均 ok/skipped/fixed）。关键在于 `ai_claude_code` 状态为 `fixed`：

> `已写入 MCP 配置：C:\Users\admin\AppData\Local\Temp\gh-p2-e2e-20261224-1\home\.claude.json（改前备份：...\.claude.json.bak-2026-12-24T13-17-13-723Z）`

写入的条目：`mcpServers.game-harness = { command: "node", args: ["C:\\Users\\admin\\Documents\\game-harness\\bin\\game-harness.mjs", "mcp", "--workspace", "<沙箱>\\workspace"] }`。第 1 次后临时配置 SHA-256：`C268E673658916ED4069A1CAB79CB9E0E5680329CB4C8C2910B60C8E7FB95B70`。

第 2 次（22:14:03.556）：退出码仍为 2（同一 `unity_license: manual`）；`ai_claude_code` 为 `ok`，detail 为 `MCP 配置已是最新：<沙箱>\home\.claude.json`；临时配置 SHA-256 未变，未新增备份。幂等成立。

## 步骤 2：Claude Code 读到配置

命令：`claude mcp list`（临时 HOME，工作目录为仓库/临时工作区）。

实际输出：

```text
Checking MCP server health…

game-harness: node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs mcp --workspace C:\Users\admin\AppData\Local\Temp\gh-p2-e2e-20261224-1\workspace - - Not checked (folder not trusted; run `claude` here)
```

限制如实记录：`claude mcp list` 在临时 HOME + 非交互环境下认为工作文件夹未受信任，只显示 `Not checked`（在临时 `.claude.json` 的 `projects` 下写入 `hasTrustDialogAccepted` 等字段后重跑仍相同；只改过临时配置，未触碰真实配置）。因此用下面的等价证据证明 Claude Code 实际加载了 MCP：真实 headless 会话的 `system/init` 事件返回 `mcp_servers=[{"name":"game-harness","status":"connected","source":"user"}]`，工具总数为 67，其中来自 `game-harness` MCP 的工具为 40 个（其余为 Claude Code 内置工具），工具名形如 `mcp__game-harness__game_project_get`。

## 步骤 3：真实 headless 会话调用 MCP 工具

命令（临时 HOME，cwd 为临时工作区；prompt 经 stdin 传入）：

```text
claude -p --output-format stream-json --verbose --max-turns 10 \
  --allowedTools mcp__game-harness__game_project_get mcp__game-harness__game_content_validate mcp__game-harness__game_unity_inspect
```

prompt 要求只通过 game-harness MCP 调用上述三个工具，并用中文总结。

结果：开始 `2026-12-24T22:15:06.469+09:00`，runner 记录 startedAt `2026-12-24T13:15:06.576Z`、endedAt `2026-12-24T13:15:10.707Z`，耗时 4132 ms，退出码 0，未超时，`is_error=false`，`num_turns=5`。

关键调用与结果片段（均来自真实 `tool_result`，非人工补写）：

- `system/init`：`mcp_servers` 中 `game-harness` 为 `connected`；工具列表含 40 个 `mcp__game-harness__*`。
- `mcp__game-harness__game_project_get`：返回项目 `MCP E2E 塔防（unity · guided 模式）`、类型 `tower`、核心循环 `建塔防守`、切片 12 分钟、G0–G5 为 pending、任务 0。
- `mcp__game-harness__game_content_validate`：返回 `内容校验：通过`，文件 `tower-content.json`，`id=tower-default`，`schemaVersion=1`，地图 12x8、6 路径点、19 路径格，3 塔（箭塔/炮台/冰塔），3 敌人（哥布林/狼骑/石巨人），5 波共 37 敌人。
- `mcp__game-harness__game_unity_inspect`：返回 `Unity 6000.7.1f1`、包 10、Test Framework 1.9.0、场景 1 / 预制体 0 / 材质 0 / 脚本 8 / asmdef 5、构建启用场景 1/1、缺失 0、`BuildGame.cs` 已安装且包含 `BuildWindows`、编辑器桥已安装、诊断 0 错误 / 0 提醒 / 0 缺失脚本 / 0 未解析、`Main.unity` 含 1 个对象根 `GameHarness Placeholder Scene`。

最终结果事件：`subtype=success`，`is_error=false`，模型总结三工具均调用成功。

## 步骤 4：真实 Claude Code 在塔防副本上做内容改动

准备：将 `examples\tower-slice` 完整复制到 `%TEMP%\...\tower-copy`（robocopy 退出码 1，表示有文件复制；4993 个文件，584.4 MB），未改动仓库里的示例。随后在临时 HOME 下重新运行 setup，把临时 `.claude.json` 的 `--workspace` 指向 `tower-copy`（`ai_claude_code=fixed`，生成备份；真实配置哈希仍为 `0DDE3B12...2876`）。

命令（临时 HOME，cwd 为 `tower-copy`）：

```text
claude -p --output-format stream-json --verbose --max-turns 12 \
  --allowedTools mcp__game-harness__game_tune_wave
```

prompt：要求只通过 `game_tune_wave` 把第 1 波出怪数量改为 4（`wave_index=1, count=4`），并传 `skip_unity=true`、`skip_screenshot=true` 只做内容改动与校验、跳过 Unity 重打包和截图。

结果：开始 `2026-12-24T22:17:24.636+09:00`，runner 记录 startedAt `2026-12-24T13:17:24.752Z`、endedAt `2026-12-24T13:17:29.498Z`，耗时 4746 ms，退出码 0，未超时，`is_error=false`，`num_turns=3`。

真实调用：

```text
TOOL_USE mcp__game-harness__game_tune_wave
  {"workspace":"C:\\Users\\admin\\AppData\\Local\\Temp\\gh-p2-e2e-20261224-1\\tower-copy","wave_index":1,"count":4,"skip_unity":true,"skip_screenshot":true}
```

真实工具返回原文：

```text
完成 · tune_wave（改一波敌人）
  · 第 1 波（哥布林 ×5）：哥布林数量 5 → 4
  [OK] 读内容：读到 4 座塔、3 种敌人、5 波、36 个敌人
  [OK] 改前快照：已存为第 9 版快照（82 个文件）
  [OK] 改内容：第 1 波（哥布林 ×5）：哥布林数量 5 → 4
  [OK] 内容校验：内容校验通过（4 塔 / 3 敌人 / 5 波 / 35 个敌人）
  [-] EditMode 测试：（跳过）按参数跳过了 Unity 测试与打包（只改内容并校验通过）
  [-] Windows 打包：（跳过）按参数跳过
  [-] 截图：（跳过）按参数跳过截图
  只改了内容并校验通过（按参数跳过了 Unity 测试/打包）；重新打开游戏前先自己跑一次测试和打包。
```

落盘核对：仓库原 `examples\tower-slice\UnityProject\Assets\Game\Resources\tower-content.json` 第 1 波为 `grunt` 数量 5；副本同文件第 1 波为 `grunt` 数量 4，其余 5 波/4 塔结构不变；副本 `.game-harness\snapshots\0009` 已生成。

**验证边界：只验证到真实 Claude Code 经 MCP 调用 `game_tune_wave` 成功、内容已改动且内容校验通过；按参数跳过了 Unity EditMode 测试、Windows 打包与截图，未做 Unity 重打包，不能据此宣称 Unity 侧已验证。**

实现说明：为支持上述「只改内容、不跑满 Unity」的 MCP 调用，`game_tune_wave`、`game_add_enemy`、`game_add_upgrade`、`game_add_tower` 新增可选参数 `skip_unity`、`skip_screenshot`（默认 `false`，等价于 CLI 的 `--no-unity` / `--no-shot`），不改变原有默认行为与 40 个工具数量。

## 步骤 5：清理与复核

- 所有运行都是同步等待结束的（三组 headless 命令退出码均为 0，无残留后台 Claude Code 会话）；清理时检查并结束可能残留的临时 node MCP 子进程。
- 删除临时沙箱 `gh-p2-e2e-20261224-1`、临时 runner 脚本与临时探针目录；不删除仓库示例与真实用户配置。
- 清理后复核真实 `C:\Users\admin\.claude.json` 的 SHA-256：`0DDE3B12ECB32A8891B848CCFDA2F8DF7340525E0B9CDD743483ABFAB93C2876`，与运行前完全一致（本次未对真实配置执行恢复，因为全程使用临时 HOME，真实文件未被触碰）。

## 真实 AI → Unity 完整闭环（v1.0.0 前）

本节记录 2026-12-24 在本机（UTC+9）用真实 Claude Code 2.1.337 经 game-harness MCP 驱动真实 Unity 6000.7.1f1 完成「改内容 → EditMode 测试 → Windows 构建 → 截图 → 版本记录」的完整闭环。操作对象是 `examples/tower-slice` 复制到 `%TEMP%` 的完整临时副本（含 `Library`，4993 个文件，584.4 MB），仓库 `examples/` 未被改动。实跑时仓库版本为 **0.9.1**（随后仅做 1.0.0 版本号与桥版本字符串同步）。

### 环境与隔离

- 临时沙箱：`C:\Users\admin\AppData\Local\Temp\gh-p3-e2e-20261224-1`，内含临时 `home\` 与副本 `tower-copy\`。
- 子进程环境：`USERPROFILE` / `HOME` 指向沙箱 `home`，`APPDATA` 指向 `home\AppData\Roaming`，`LOCALAPPDATA` 指向 `home\AppData\Local`；真实 `C:\Users\admin\.claude.json` 不在任何写入路径中。
- MCP 配置由 `node bin/game-harness.mjs setup --fix --yes --json --workspace <沙箱>\tower-copy` 在临时 HOME 下写入：`ai_claude_code: fixed`，之后再次运行为 `ok`（MCP 配置已是最新，未重写）。临时 `.claude.json` 运行后 SHA-256：`5B86ACABBB4FCF321EA99FD14509C1D33E36A07663B1D56CDBD07A41C6B7C1A3`。
- 真实 `C:\Users\admin\.claude.json` SHA-256：运行前 `0DDE3B12ECB32A8891B848CCFDA2F8DF7340525E0B9CDD743483ABFAB93C2876`，运行后与清理后均为同一值。
- Claude Code 调用参数：`-p --output-format stream-json --verbose --max-turns 10 --allowedTools mcp__game-harness__game_tune_wave mcp__game-harness__game_version_add`，cwd 为副本，单次调用超时 12 分钟，`MCP_TOOL_TIMEOUT=660000`，prompt 经 stdin 传入。工具参数明确不传 `skip_unity` / `skip_screenshot`。

### 第一次尝试失败记录（环境隔离导致，非工具层缺陷）

- 时间：`2026-12-24T13:52:44.022Z` – `13:52:53.318Z`（耗时 9296 ms），Claude 退出码 0，`is_error=false`。
- 真实 `tool_use`：`mcp__game-harness__game_tune_wave`，参数 `{"workspace":"...\\tower-copy","wave_index":2,"hp_scale":1.3}`，未传 skip 参数。
- 结果：`EditMode 测试：job-my1mfuma-219f failed · 没有测试汇总`，流水线自动回滚，未进入构建/截图/`game_version_add`。
- `job-my1mfuma-219f`（`unity_editmode_tests`）：`status=failed`、`exit_code=198`、`tests=null`、无结果 XML，起止 `13:52:46.790Z` – `13:52:50.634Z`。日志尾部：
  ```text
  [Licensing::Client] Error: Code 404 while processing request (status: Found 0 entitlement groups and 0 free entitlements matching requested entitlement ids)
  No valid Unity Editor license found. Please activate your license.
  [ExitDontLaunchBugReporter] Exiting without the bug reporter. Application will exit with return code 198
  ```
- 根因：沙箱把 `LOCALAPPDATA` 重定向到了临时 HOME，而本机已激活的 Unity Personal 许可位于真实用户目录 `C:\Users\admin\AppData\Local\Unity\licenses\UnityEntitlementLicense.xml`；Unity Licensing Client 在临时 profile 下找不到任何 entitlement，属于测试沙箱隔离方式问题，不是工具层 bug。
- 修正：不改写/不绕过许可，只把本机已有的 `Unity\licenses` 与 `Unity\config` 复制到沙箱临时 `LOCALAPPDATA\Unity` 下（仍是同一份既有许可，仍在临时 HOME/副本内运行），并从仓库重新复制干净副本后重试一次。重试前 `setup` 返回 `ai_claude_code: ok`。

### 重试实跑结果（完整通过）

重试时间：runner startedAt `2026-12-24T13:55:57.084Z`、endedAt `2026-12-24T13:57:49.682Z`，耗时 **112,598 ms**，Claude 退出码 **0**，未超时，`is_error=false`，`num_turns=4`；`system/init` 显示 `mcp_servers=[{"name":"game-harness","status":"connected","source":"user"}]`，MCP 工具 40 个。stderr 仍有非致命提示 `[claude-code:unrecognized_model] {"model":"deepseek-flash[1m]","query_source":"sdk"}`。整套闭环（含第一次失败与重试）从开始到结束约 5 分钟，低于 15 分钟上限。

真实 `tool_use` 原文：

```text
TOOL_USE ToolSearch
  {"query":"select:mcp__game-harness__game_tune_wave,mcp__game-harness__game_version_add","max_results":5}

TOOL_USE mcp__game-harness__game_tune_wave
  {"workspace":"C:\\Users\\admin\\AppData\\Local\\Temp\\gh-p3-e2e-20261224-1\\tower-copy","wave_index":2,"hp_scale":1.3}

TOOL_USE mcp__game-harness__game_version_add
  {"workspace":"C:\\Users\\admin\\AppData\\Local\\Temp\\gh-p3-e2e-20261224-1\\tower-copy","title":"第 4 版：第 2 波敌人更硬","summary":["第 2 波敌人血量倍率从 1.1 提到 1.3，压力更大","其余波次、塔和敌人保持原样"]}
```

`game_tune_wave` 真实工具返回原文：

```text
完成 · tune_wave（改一波敌人）
  · 第 2 波：血量倍率 1.1 → 1.3
  [OK] 读内容：读到 4 座塔、3 种敌人、5 波、36 个敌人
  [OK] 改前快照：已存为第 9 版快照（82 个文件）
  [OK] 改内容：第 2 波：血量倍率 1.1 → 1.3
  [OK] 内容校验：内容校验通过（4 塔 / 3 敌人 / 5 波 / 36 个敌人）
  [OK] EditMode 测试：job-my1mjz9v-6adf passed · 13/13 通过，失败 0
  [OK] Windows 打包：job-my1ml4h8-5ced passed · 已生成 GameHarness.exe
  [OK] 截图：截图已存到 .game-harness/previews/tower-tune_wave-2026-12-24T13-57-41-845Z.png（52 KB，塔防战斗画面自动截取）
这一版已经写进内容文件；重新打包/重开游戏就能看到。
```

`game_version_add` 真实工具返回原文：

```text
已记录第 4 版「第 4 版：第 2 波敌人更硬」· 已自动存为第 10 版快照
  · 第 2 波敌人血量倍率从 1.1 提到 1.3，压力更大
  · 其余波次、塔和敌人保持原样

与上一版对比：
第 3 版 → 第 4 版「第 4 版：第 2 波敌人更硬」
新增：第 2 波敌人血量倍率从 1.1 提到 1.3，压力更大；其余波次、塔和敌人保持原样
去掉：新增 4 号塔激光塔（伤害 14 · 射程 3 · 冷却 0.7 秒 · 造价 60 金币），其余内容不变，机器人试跑仍全部通过
```

（`去掉` 行是版本摘要文本 diff 对第 3 版未再提及条目的展示，不是内容回退；内容文件与快照核对见下。）

关键落盘核对：

| 项 | 证据 |
| --- | --- |
| 改内容 | 副本 `UnityProject/Assets/Game/Resources/tower-content.json` 第 2 波 `hpScale` 由 1.1 改为 1.3；快照 9 `改前：tune_wave`（82 文件），快照 10 `version:4`（82 文件） |
| EditMode job | `job-my1mjz9v-6adf`，`unity_editmode_tests`，`status=passed`，`exit_code=0`，`13:55:59Z` – `13:56:52Z`（53,235 ms），`tests={platform:"EditMode", passed:13, total:13, failed:0}`；结果 XML `editmode-job-my1mjz9v-6adf.xml` 的 `test-run` 为 `testcasecount=13 result=Passed total=13 passed=13 failed=0`；日志含 `Test run completed. Exiting with code 0 (Ok). Run completed.` |
| Windows 构建 job | `job-my1ml4h8-5ced`，`unity_build_windows`，`status=passed`，`exit_code=0`，`13:56:52Z` – `13:57:41Z`（48,880 ms）；日志含 `[GameHarness] Windows build succeeded: ...\tower-copy\UnityProject\Builds\Windows\GameHarness.exe (96879588 bytes)` 与 `Exiting batchmode successfully now!`；`GameHarness.exe` 575,488 字节，SHA-256 `01575A907FE777A17AB07BB4403CD90720405B7CB839AD0B1FBD5854E83D88B5` |
| 截图 | `.game-harness/previews/tower-tune_wave-2026-12-24T13-57-41-845Z.png`，53,024 字节（52 KB），SHA-256 `74099583D1AF10A024EC8A6F85912B2180472FEA1EC555084A4B41F400C40D5D`；`previews/index.json` 记录 `version_seq=4, snapshot_seq=9, created_at=2026-12-24T13:57:47.337Z` |
| 版本记录 | `versions.json` 新增第 4 版：`snapshot_id=10`、`title=第 4 版：第 2 波敌人更硬`、2 条摘要、`created_at=2026-12-24T13:57:48.411Z` |
| 清理与保护 | 无残留 Unity/Node MCP 进程；沙箱与临时 runner/prompt 已删除，`%TEMP%\gh-p*` 残留 0；真实 `C:\Users\admin\.claude.json` 哈希前后一致；仓库 `git status --short` 为空，`examples/` 未改动 |

**结论：真实 Claude Code → MCP → 真实 Unity 桥/EditMode 测试/Windows 构建/截图/版本记录整链在 0.9.1 桥版本上已实测通过。**

## 不依赖 Claude Code 的协议级测试

`tests/mcp.test.mjs` 直接 spawn `node bin/game-harness.mjs mcp --workspace <临时空目录>`，通过 stdio 发送 JSON-RPC：`initialize` → `tools/list`（断言 40 个工具名与顺序与 `lib/tools.mjs` 一致，且每个工具的 `inputSchema.required` 一致）→ 空工作区 `tools/call game_project_get` 断言返回 `isError` 与 `NOT_FOUND` 错误文本 → `game_project_init` → `game_project_get` 成功并校验项目名与检查点字段。该测试不依赖 Claude Code、不启动 Unity、不写真实用户配置。

## 结论

| 项 | 状态 | 证据 |
| --- | --- | --- |
| 临时 HOME 下写入 Claude Code MCP 配置并幂等 | 已验证 | 步骤 1 两次 JSON：`fixed` → `ok`，配置哈希不变 |
| Claude Code 实际加载 MCP 服务 | 已验证（等价证据） | `system/init` 显示 `game-harness` 为 `connected`，40 个 MCP 工具；`claude mcp list` 因临时目录未受信任只显示 `Not checked` |
| 真实 headless 会话调用状态/校验/检查工具 | 已验证 | 步骤 3 三次真实 `tool_result` 成功，耗时 4132 ms，退出码 0 |
| 真实 headless 会话经 MCP 改内容 | 已验证（仅内容与校验） | 步骤 4 `game_tune_wave` 成功，第 1 波数量 5 → 4，校验通过；跳过 Unity 测试/打包/截图 |
| Unity 重打包、EditMode、Windows 构建、截图与版本记录（真实闭环） | 已验证 | 见「真实 AI → Unity 完整闭环（v1.0.0 前）」：`game_tune_wave` 13/13 EditMode 通过、Windows 构建成功、截图落盘、`game_version_add` 记录第 4 版；Claude 退出码 0，耗时 112,598 ms |
| 干净 Windows、真实 winget/Hub 无头安装、Cursor/Claude Desktop | 未实测 | 本机不装卸 Unity 做测试；见 `verification.md` |
| 真实 `~/.claude.json` 未被改动 | 已验证 | 运行前、运行后、清理后 SHA-256 均为 `0DDE3B12...2876` |