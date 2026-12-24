# MCP 参考

软件版内置零依赖 MCP stdio 服务器，暴露与 DeepSeek Harness 插件相同的 40 个工具，并提供资源与提示词。所有工具都接受可选的 `workspace` 参数覆盖默认工作目录。

## 启动与配置

```powershell
node "C:\Users\admin\Documents\game-harness\bin\game-harness.mjs" mcp --workspace "D:\MyGame"
```

通用客户端配置（Claude Desktop / Claude Code / Cursor / Codex 等）：

```json
{
  "mcpServers": {
    "game-harness": {
      "command": "node",
      "args": [
        "C:\\Users\\admin\\Documents\\game-harness\\bin\\game-harness.mjs",
        "mcp",
        "--workspace",
        "D:\\MyGame"
      ]
    }
  }
}
```

`--workspace` 是默认工作目录；每次调用工具时也可以传 `workspace` 覆盖。Claude Code 可使用：

```powershell
claude mcp add game-harness -- node "C:\Users\admin\Documents\game-harness\bin\game-harness.mjs" mcp --workspace "D:\MyGame"
```

连接自检：手动启动服务后应保持静默等待 JSON-RPC 行输入；输入 `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}` 应得到一行 JSON 响应。

## 协议能力

- `initialize` / `tools/list` / `tools/call`：调用工具。
- `resources/list` / `resources/read`：`game-harness://skill/game-harness` 返回完整工作流说明。
- `prompts/list` / `prompts/get`：`game-harness-workflow`，可传 `goal` 参数生成带目标的引导提示。

## 工具列表（40 个）

### 项目与环境

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_project_init` | 初始化项目配置、设计/范围/决策/素材/试玩文档与 AGENTS 规则 | name, genre, core_loop, target_slice_minutes, mode |
| `game_project_get` | 读取项目状态：模式、范围卡、项目检查点、任务计数与重点任务 | workspace |
| `game_project_update` | 更新 Unity 编辑器路径、Unity 工程相对路径、核心循环（不含 mode） | editor_path, unity_project, core_loop |
| `game_engine_status` | 探测本机 Unity 编辑器与 Unity Hub | workspace |

### Unity、模板与构建

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_unity_scaffold` | 套用模板：survivor（默认）/ tower / grid / rollball，不覆盖已有文件 | template, editor_path |
| `game_unity_inspect` | 只读检查 Unity 工程结构并给出静态诊断，不启动 Unity | workspace |
| `game_unity_editor` | 受控编辑器桥（37 动作），校验并执行单个动作 | action + 动作参数（scene_path、prefab_path、output_path 等） |
| `game_unity_diagnose` | 解析任务日志与任务隔离的 EditMode/PlayMode XML，输出结构化诊断 | job_id |
| `game_preset_run` | 启动后台任务：编译、EditMode/PlayMode 测试、Windows 构建、打开 Unity | preset, timeout_ms |
| `game_custom_run` | 在后台启动任意命令，保留日志、pid、超时与取消能力 | command, args, cwd, env, timeout_ms |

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
| `game_job_wait` | 等待任务结束（最长 300 秒）并返回最终状态与日志尾部 | id, timeout_ms |
| `game_job_log` | 读取任务日志尾部 | id, tail |
| `game_job_cancel` | 取消运行中的任务，终止进程树并释放启动锁 | id |
| `game_jobs_list` | 列出最近后台任务（默认 20 条，最多 200 条） | limit |

### 试玩、版本与快照

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_playtest_add` | 追加试玩记录到 `docs/qa/PLAYTESTS.md` 并同步结构化记录（不记录评分） | worked, confusion, next_action, minutes, bored, build, date |
| `game_playtest_record` | 记录结构化试玩到 playtests.json | minutes, stuck, bored, wish, note, build_label, seq |
| `game_version_add` | 写版本摘要（1–3 条变更），自动快照并关联试玩 | title, summary, playtest_id, snapshot_id |
| `game_version_list` | 列出所有版本摘要、快照号与关联试玩 | workspace |
| `game_snapshot_create` | 保存当前项目快照到 `.game-harness/snapshots/<seq>/` | reason, summary |
| `game_snapshot_list` | 列出所有快照 | workspace |
| `game_snapshot_restore` | 将项目文件回退到指定快照 | seq, confirm |

### 内容与上下文

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_content_validate` | 校验 survivor / tower / grid 内容文件，与 C# 运行时同规则 | path |
| `game_context_export` | 导出可选项目上下文包到 `.game-harness/context/` | max_items, write |
| `game_tune_wave` | 改某一波的数量/血量倍率/速度；塔防仅支持 wave_index、enemy、count、hp_scale | wave_index, enemy, at_second, count, hp_scale, speed |
| `game_add_enemy` | 给割草幸存者加新敌人并排入波次 | name, id, hp, speed, damage, spawn_interval, count |
| `game_add_upgrade` | 给割草幸存者升级池加新升级（8 种 kind） | name, kind, value, description, weapon_id, id |
| `game_add_tower` | 给塔防加一座新塔 | name, id, cost, damage, range, cooldown, slow_factor, slow_seconds |
| `game_content_knobs` | 列出 survivor-content.json 字段、取值范围与默认值（39 项） | format（text / json） |

### Studio 与收件箱

| 工具 | 一句话说明 | 关键参数 |
| --- | --- | --- |
| `game_round_brief` | 读取开工输入包：未处理收件箱、版本摘要、最新试玩反馈、过期状态与指令 | format（text / json） |
| `game_inbox_done` | 把已处理的收件箱标为 done（追加记录，不删原始条目） | ids |

## 使用建议

- 会话开始调用 `game_project_get` 与 `game_round_brief` 恢复上下文。
- 修改工程前按需调用 `game_snapshot_create`；内容操作会自动快照。
- 写操作后运行 `game_preset_run` 对应任务，并使用 `game_job_wait` 或 `game_unity_diagnose` 获取结果。
- 任务标 `done` 前确认证据来自本任务的通过 job；证据回查方式与签名边界见 [verification.md](verification.md)。
- 复杂逻辑可用 `game_custom_run`；无命令白名单，直接启动 Unity 时不受 harness 启动锁约束。

## 实测边界

- 已在 Windows 上使用 Node 22.23.2 验证 MCP stdio 协议、工具列表、只读工具与错误路径。
- 不同客户端对 MCP 的配置位置与工具名前缀不同（例如部分客户端暴露为 `mcp__game-harness__game_project_get`），以客户端实际行为为准。
- 若客户端仅支持旧式 SSE 协议，可先通过 CLI 的 `game-harness tool` 调用。