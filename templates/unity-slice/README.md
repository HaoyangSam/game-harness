# grid 模板（2D 格子肉鸽回归）
2D 格子肉鸽回归工程：6×6 网格、回合制移动与 10 层流程，带独立元进度模块；规则用 C# 与只读内容 JSON 验证。
## 怎么跑
```powershell
node bin/game-harness.mjs scaffold --template grid
node bin/game-harness.mjs preset unity_editmode_tests
```
也可以先 `node bin/game-harness.mjs init` 再调用 MCP `game_unity_scaffold`（`template: "grid"`）；内容文件可通过 `game_content_validate` 做只读校验。
## 关键文件
| 类别 | 文件 |
| --- | --- |
| 内容 JSON | `Assets/Game/Resources/grid-content.json`（配套 `grid-content.schema.json`） |
| 规则 C# | `Assets/Game/Runtime/GridContent.cs`、`Assets/Game/Runtime/GridRun.cs`、`Assets/Game/Runtime/MetaProgress.cs` |
| 表现 C# | `Assets/Game/Presentation/GameBootstrap.cs`、`Assets/Game/Presentation/GridGameApp.cs` |
| 测试 | `Assets/Game/Tests/EditMode/GridContentTests.cs`、`GridRunTests.cs`、`MetaProgressTests.cs` |
| 场景与构建 | `Assets/Game/Scenes/Main.unity`、`Assets/Game/Editor/BuildGame.cs` |
## 想改玩法先看哪里
- 改网格尺寸、层数、敌人与初始配置：先看 `grid-content.json` 与 `GridContent.cs`。
- 改回合顺序、移动、碰撞、胜利/失败规则：看 `GridRun.cs`。
- 改局外成长与存档进度：看 `MetaProgress.cs` 及对应测试。
- 改方格、角色与 HUD 表现：看 `GridGameApp.cs` 与 `GameBootstrap.cs`；改完跑 `unity_editmode_tests` 与 `unity_build_windows`。