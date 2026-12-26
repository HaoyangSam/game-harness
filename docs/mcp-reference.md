# MCP 参考

软件版内置零依赖 MCP stdio 服务器，暴露与 DeepSeek Harness 插件相同的 40 个工具，并提供资源与提示词。所有工具都接受可选的 `workspace` 参数覆盖默认工作目录。

## 启动与配置

```powershell
node <仓库绝对路径>\bin\game-harness.mjs mcp --workspace <项目目录>
```

通用客户端配置（Claude Desktop / Claude Code / Cursor / Codex 等）：

```json
{
  "mcpServers": {
    "game-harness": {
      "command": "node",
      "args": [
        "<仓库绝对路径>\\bin\\game-harness.mjs",
        "mcp",
        "--workspace",
        "<项目目录>"
      ]
    }
  }
}
```

`--workspace` 是默认工作目录；每次调用工具时也可以传 `workspace` 覆盖。Claude Code 可使用：

```powershell
claude mcp add game-harness -- node "<仓库绝对路径>\bin\game-harness.mjs" mcp --workspace "<项目目录>"
```

连接自检：手动启动服务后应保持静默等待 JSON-RPC 行输入；输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 应得到一行 JSON 响应。

## 协议能力

- `initialize` / `tools/list` / `tools/call`：调用工具。
- `resources/list` / `resources/read`：`game-harness://skill/game-harness` 返回完整工作流说明。
- `prompts/list` / `prompts/get`：`game-harness-workflow`，可传 `goal` 参数生成带目标的引导提示。

## 高频工具契约（10 个）

以下 10 个高频工具给出完整契约：用途、参数、返回关键字段、相关错误码与最小调用示例。返回文本均以 MCP `content[0].text` 返回；错误以 `isError: true` 加 `Game Harness error [CODE]: 原因。下一步…` 返回。

### `game_project_init`

- 用途：在 workspace 初始化 Game Harness 项目配置、设计/范围/决策/素材/试玩文档、AGENTS 规则（开头含 CLI 兜底段）与 CLAUDE.md 别名（只有 `@AGENTS.md` 一行）。不会覆盖已有用户文档；已有项目重复调用幂等返回原项目。
- 必填参数：`name`（项目名称）。
- 可选参数：`workspace`；`engine`（当前仅 `unity`）；`mode`（`guided` 默认 / `free`；代理调用 `free` 会被拒绝，模式只能由用户在终端初始化或 `game-harness mode` 修改）；`genre`；`core_loop`；`art_tier`（默认 `placeholder-only`）；`target_slice_minutes`（5–30，默认 12）。
- 返回关键字段：初始化成功提示、项目摘要（项目名、引擎与模式、类型、核心循环、目标切片、检查点）、初始化文件清单（`.game-harness/project.json`、文档、`AGENTS.md` 与 `CLAUDE.md`）。
- 相关错误码：`MODE_USER_ONLY`、`INVALID_INPUT`、`CORRUPT`。
- 最小调用示例：

```json
{"name":"塔防示例","genre":"tower","core_loop":"建塔防守并抵挡波次"}
```

### `game_project_get`

- 用途：读取当前项目状态，是恢复上下文的状态查询入口（本 40 工具集中的实际状态工具名）。
- 必填参数：无。
- 可选参数：`workspace`。
- 返回关键字段：项目名、引擎与模式、类型、核心循环、切片目标与美术层级、机制上限与 P0 上限、Unity 工程路径与编辑器覆盖、项目检查点 G0–G5 及证据、任务计数与重点任务。
- 相关错误码：`NOT_FOUND`、`CORRUPT`、`MODE_POLICY_INVALID`。
- 最小调用示例：

```json
{}
```

### `game_unity_inspect`

- 用途：只读检查 Unity 工程结构与静态诊断，不启动 Unity、不修改工程；修改或构建前先调用它了解结构和断链。
- 必填参数：无。
- 可选参数：`workspace`。
- 返回关键字段：工程路径、Unity 版本、包与 Test Framework、场景/预制体/材质/脚本/asmdef 计数、场景与构建配置、编辑器桥与 BuildGame 状态、诊断摘要（错误/提醒/缺失脚本/未解析引用），以及场景与预制体对象结构摘要。
- 相关错误码：`NOT_FOUND`、`UNITY_PROJECT_MISSING`、`UNSUPPORTED_ENGINE`、`CORRUPT`。
- 最小调用示例：

```json
{}
```

### `game_unity_editor`

- 用途：通过受控编辑器批处理桥执行单个编辑器动作（37 个动作，覆盖场景、对象、组件、材质、网格、预制体、动画、UI、预览与构建场景）。只读动作不产生快照；写动作执行前自动存快照。
- 必填参数：`action`。
- 可选参数：`workspace`；以及按动作使用的 `scene_path`、`prefab_path`、`output_path`、`mesh_path`、`asset_folder`、`asset_type`、`filter`、`name`、`new_name`、`active`、`primitive`、`parent`、`objects`、`path`、`component`、`property`、`value` 等（37 个动作枚举与完整参数见 `tools/list` 返回的 `inputSchema`；常用动作如 `project_info`、`list_assets`、`get_hierarchy`、`create_scene`、`add_object`、`set_object`、`instantiate_prefab`、`add_component`、`set_component`、`set_material`、`edit_prefab`、`capture_preview`）。
- 返回关键字段：job id、任务状态与日志、动作结构化结果或预览文件信息；失败时返回桥错误码与原因。
- 相关错误码：`INVALID_ACTION`、`INVALID_INPUT`、`BRIDGE_OUTDATED`、`BRIDGE_NO_RESPONSE`、`BRIDGE_ACTION_FAILED`、`BRIDGE_SOURCE_MISSING`、`EDITOR_NOT_FOUND`、`UNITY_PROJECT_MISSING`。
- 最小调用示例：

```json
{"action":"get_hierarchy","scene_path":"Assets/Game/Scenes/Main.unity"}
```

### `game_preset_run`

- 用途：启动后台预设任务：`unity_compile`、`unity_editmode_tests`、`unity_playmode_tests`、`unity_build_windows`、`unity_open`。
- 必填参数：`preset`。
- 可选参数：`workspace`；`timeout_ms`（整数；0 表示不设超时；省略时批量任务默认 30 分钟，`unity_open` 不设超时）。
- 返回关键字段：任务 id、预设与状态、日志路径、后台运行提示；结束后用 `game_job_wait` 或 `game_unity_diagnose` 读取最终状态、测试数与诊断。
- 相关错误码：`INVALID_PRESET`、`INVALID_INPUT`、`EDITOR_NOT_FOUND`、`UNSUPPORTED_ENGINE`、`UNITY_PROJECT_MISSING`。
- 最小调用示例：

```json
{"preset":"unity_editmode_tests","timeout_ms":600000}
```

### `game_custom_run`

- 用途：在后台启动任意命令，保留日志、pid、超时与取消能力；适合没有内置预设的检查或脚本。
- 必填参数：`command`（可执行文件或命令名，例如 node、dotnet、powershell）。
- 可选参数：`workspace`；`args`（字符串数组）；`label`（任务标签）；`cwd`（相对 workspace 解析，省略为 workspace）；`env`（字符串键值对象）；`timeout_ms`（整数；0 不设超时；省略默认 30 分钟）。
- 返回关键字段：任务 id、标签、状态、日志路径与后台提示；任务记录在 `.game-harness/jobs/`。
- 相关错误码：`INVALID_INPUT`、`NOT_FOUND`、`CORRUPT`。
- 最小调用示例：

```json
{"command":"node","args":["--version"],"label":"检查 Node 版本"}
```

### `game_job_wait`

- 用途：等待后台任务结束（有上限），返回最终状态、诊断摘要与日志尾部。
- 必填参数：`id`（job id）。
- 可选参数：`workspace`；`timeout_ms`（等待上限，默认 120000，范围 1000–300000）。
- 返回关键字段：job id、状态、退出码、耗时、测试统计（若有）、诊断摘要；若等待超时仍为运行中，附等待超时提示与 `--- log tail ---` 最后 25 行日志。
- 相关错误码：`INVALID_INPUT`、`INVALID_ID`、`NOT_FOUND`、`CORRUPT`。
- 最小调用示例：

```json
{"id":"job-example-1234","timeout_ms":120000}
```

### `game_content_validate`

- 用途：按与 C# 运行时相同的规则校验 survivor / tower / grid 内容文件。
- 必填参数：无。
- 可选参数：`workspace`；`path`（绝对路径或相对 workspace；省略时自动在 Unity 工程中查找 `survivor-content.json`、`tower-content.json` 或 `grid-content.json`）。
- 返回关键字段：校验通过或失败、内容文件路径、Schema 校验状态、内容摘要（塔/敌人/波次或武器/升级等计数）以及错误条目路径与原因。
- 相关错误码：`CONTENT_FILE_MISSING`、`CONTENT_FILE_READ_FAILED`、`INVALID_INPUT`。
- 最小调用示例：

```json
{}
```

### `game_version_add`

- 用途：记录一条版本摘要（1–3 条玩家可感知的变更），自动创建快照并可关联试玩与已有快照。
- 必填参数：`title`（一句话标题）、`summary`（1–3 条字符串数组）。
- 可选参数：`workspace`；`playtest_id`（关联试玩记录 id）；`snapshot_id`（指定快照号；省略时自动创建快照）。
- 返回关键字段：第 N 版记录成功提示、玩家摘要、与上一版的差异对比、关联的快照与试玩信息。
- 相关错误码：`INVALID_INPUT`、`NOT_FOUND`、`CORRUPT`。
- 最小调用示例：

```json
{"title":"首版塔防","summary":["新增 5 波敌人","修复首波数量"]}
```

### `game_round_brief`

- 用途：生成新一轮开工输入包：未处理收件箱、版本摘要、最新试玩反馈、过期/待重建状态与建议指令。
- 必填参数：无。
- 可选参数：`workspace`；`format`（`text` 默认可读文本 / `json` 结构化 brief）。
- 返回关键字段：待处理收件箱条目、最新版本摘要、最新试玩反馈、过期或待重建状态、下一步指令列表；`format: "json"` 返回对应结构化对象。
- 相关错误码：`NOT_FOUND`、`CORRUPT`。
- 最小调用示例：

```json
{"format":"json"}
```

## 其余 30 个工具摘要

### 项目与环境

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_project_update` | 更新 Unity 编辑器路径、Unity 工程相对路径、核心循环（不含 mode） | editor_path, unity_project, core_loop |
| `game_engine_status` | 探测本机 Unity 编辑器与 Unity Hub | workspace |

### Unity、模板与构建

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_unity_scaffold` | 套用模板：survivor（默认）/ tower / grid / rollball，不覆盖已有文件 | template, editor_path |
| `game_unity_diagnose` | 解析任务日志与任务隔离的 EditMode/PlayMode XML，输出结构化诊断 | job_id |

### 美术与参考拆解

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_art_inspect` | 只读统计模型、程序化网格、贴图、音频与材质，检查导入队列并给出路线建议 | incoming_dir |
| `game_sculta_status` | 检查可选 Sculta 与内置配方：原生需报告 0.4.7，否则按需使用 npx 固定版本 | sculta_bin, check_version |
| `game_sculta_generate` | 通过独立进程调用 Sculta，按内置 recipe 或脚本生成硬表面低模 | recipe / script / script_path, name, include_glb, overwrite |
| `game_rea_analyze_reference` | 对有权分析的本地 JS 应用生成 REA 证据摘要 | reference, authorized, output_dir |
| `game_reference_study` | 拆解有权分析的参考工程/应用：Unity 源码、Mono 构建、JS 应用或 APK 只读清点 | reference, authorized, output_dir |

### 任务、检查点与证据

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_task_create` | 创建带验收标准的开发任务 | title, description, acceptance, area, priority |
| `game_task_update` | 更新任务状态/验收/备注/证据；done 必须引用真实 job 证据 | id, status, title, acceptance, note, evidence |
| `game_task_list` | 列出项目任务，可按状态过滤 | status |
| `game_gate_set` | 更新项目检查点状态（G0–G5）；通过状态需可回查证据 | id, status, evidence |

### 后台任务

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_job_status` | 读取后台任务状态、退出码与关键信息 | id |
| `game_job_log` | 读取任务日志尾部 | id, tail |
| `game_job_cancel` | 取消运行中的任务，终止进程树并释放启动锁 | id |
| `game_jobs_list` | 列出最近后台任务（默认 20 条，最多 200 条） | limit |

### 试玩、版本与快照

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_playtest_add` | 追加试玩记录到 `docs/qa/PLAYTESTS.md` 并同步结构化记录（不记录评分） | worked, confusion, next_action, minutes, bored, build, date |
| `game_playtest_record` | 记录结构化试玩到 playtests.json | minutes, stuck, bored, wish, note, build_label, seq |
| `game_version_list` | 列出所有版本摘要、快照号与关联试玩 | workspace |
| `game_snapshot_create` | 保存当前项目快照到 `.game-harness/snapshots/<seq>/` | reason, summary |
| `game_snapshot_list` | 列出所有快照 | workspace |
| `game_snapshot_restore` | 将项目文件回退到指定快照 | seq, confirm |

### 内容与上下文

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_context_export` | 导出可选项目上下文包到 `.game-harness/context/` | max_items, write |
| `game_tune_wave` | 改某一波的数量/血量倍率/速度；塔防仅支持 wave_index、enemy、count、hp_scale；可选 skip_unity / skip_screenshot | wave_index, enemy, at_second, count, hp_scale, speed, skip_unity, skip_screenshot |
| `game_add_enemy` | 给割草幸存者加新敌人并排入波次；可选 skip_unity / skip_screenshot | name, id, hp, speed, damage, spawn_interval, count, skip_unity, skip_screenshot |
| `game_add_upgrade` | 给割草幸存者升级池加新升级（8 种 kind）；可选 skip_unity / skip_screenshot | name, kind, value, description, weapon_id, id, skip_unity, skip_screenshot |
| `game_add_tower` | 给塔防加一座新塔；可选 skip_unity / skip_screenshot | name, id, cost, damage, range, cooldown, slow_factor, slow_seconds, skip_unity, skip_screenshot |
| `game_content_knobs` | 列出 survivor-content.json 字段、取值范围与默认值（39 项） | format（text / json） |

### Studio 与收件箱

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_inbox_done` | 把已处理的收件箱标为 done（追加记录，不删原始条目） | ids |

## 使用建议

- 会话开始调用 `game_project_get` 与 `game_round_brief` 恢复上下文。
- 修改工程前按需调用 `game_snapshot_create`；内容操作会自动快照。
- 写操作后运行 `game_preset_run` 对应任务，并使用 `game_job_wait` 或 `game_unity_diagnose` 获取结果。
- 任务标 `done` 前确认证据来自本任务的通过 job；证据回查方式与签名边界见 [verification.md](verification.md)。
- 复杂逻辑可用 `game_custom_run`；无命令白名单，直接启动 Unity 时不受 harness 启动锁约束。
- 内容操作默认会跑 Unity 测试、打包与截图；只想先改内容并校验时传 `skip_unity: true`（等价 CLI 的 `--no-unity`），需要时再单独跑 `game_preset_run`。

## 实测边界

- 已在 Windows 上使用 Node 22.23.2 验证 MCP stdio 协议、工具列表、只读工具与错误路径，并完成真实 Claude Code 的端到端调用；详见 [e2e-mcp.md](e2e-mcp.md)。
- 不同客户端对 MCP 的配置位置与工具名前缀不同（例如部分客户端暴露为 `mcp__game-harness__game_project_get`），以客户端实际行为为准。
- 若客户端仅支持旧式 SSE 协议，可先通过 CLI 的 `game-harness tool` 调用。