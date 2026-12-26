# 工程模板

模板位于 `templates/`，均可编译、测试与构建。`game_unity_scaffold` 或 CLI `game-harness scaffold` 把模板复制到工作区的 `UnityProject/`，不覆盖已有文件。

| 模板 | 名称 | 玩法与内容文件 |
| --- | --- | --- |
| `survivor`（默认） | 2D 割草幸存者起手模板 | 自动攻击 + 波次 + 升级三选一；内容 `Assets/Game/Resources/survivor-content.json` |
| `tower` | 2D 塔防起手模板 | 俯视网格 + 固定路径 + 3 种塔 + 5 波；内容 `Assets/Game/Resources/tower-content.json` |
| `grid` | 2D 格子肉鸽模板 | 6×6 网格、10 层回合制；内容 `Assets/Game/Resources/grid-content.json` |
| `rollball` | 3D RollBall 模板 | 3D 物理收集与移动，含 EditMode / PlayMode 测试样例 |

各模板的上手说明（是什么、怎么跑、关键文件表）：[survivor-slice](../templates/survivor-slice/README.md)、[tower-slice](../templates/tower-slice/README.md)、[unity-slice](../templates/unity-slice/README.md)、[rollball-3d](../templates/rollball-3d/README.md)。

## 选择模板

```powershell
node bin/game-harness.mjs scaffold --template survivor
node bin/game-harness.mjs scaffold --template tower
node bin/game-harness.mjs init --name "我的塔防" --genre tower --core-loop "建塔防守"
```

`game_unity_scaffold` 支持相同模板；`lib/templates.mjs` 根据工程内容与 `project.json` 自动识别工作区模板。`scaffold` 也可传 `--editor-path <Unity.exe>` 记录编辑器路径。

## 模板内容

- `Assets/GameHarness/Editor/HarnessBridge.cs`：1.0.0 编辑器桥（37 动作），与全部探针/示例活工程副本哈希一致。
- `Assets/GameHarness/Editor/BuildGame.cs`：Windows 构建脚本，只构建 enabled 且存在的场景，输出到 `Builds/Windows/GameHarness.exe`。
- 各模板的规则代码与 EditMode 测试；`rollball` 另带 PlayMode 示例。
- `survivor` 与 `tower` 内容数据文件支持内容校验与内容操作；`grid` 作为 2D 格子肉鸽模板保留只读内容校验与 `context-export` 摘要。

## 示例项目

- `examples/survivor-slice/`：割草幸存者活工程示例，包含版本、快照、试玩、截图索引与 Studio 数据；历史快照保持原样，其桥版本可能低于 1.0.0。
- `examples/tower-slice/`：塔防活工程示例。
- `examples/first-slice/`：GridRun 格子肉鸽示例与账本。
- `examples/probes/*`：各能力探针工程，含编辑器桥副本与对应 EditMode/PlayMode 用例。

## 模板同步规则

- 修改 `HarnessBridge.cs` 时必须同步 4 个模板、13 个探针与 2 个活工程示例（共 19 份），并同步 `lib/unity.mjs` 的 `MIN_BRIDGE_VERSION` 与测试。
- 修改 `BuildGame.cs` 时同步全部模板与示例副本；测试会核对哈希一致。
- 不要修改 `.game-harness/snapshots/` 内的历史文件；测试同步检查会排除历史快照。
- 同一 `UnityProject` 不要混用多个模板的启动逻辑。