# tower 模板（2D 塔防）
2D 俯视网格塔防起手工程：固定路径、3 种塔、3 种敌人与 5 波；塔防内容由 JSON 驱动，规则与表现分离。
## 怎么跑
```powershell
node bin/game-harness.mjs scaffold --template tower
node bin/game-harness.mjs preset unity_editmode_tests
```
也可以先 `node bin/game-harness.mjs init` 再调用 MCP `game_unity_scaffold`（`template: "tower"`）；内容改动可用 `game_content_validate` 校验，`game_tune_wave` / `game_add_tower` 可直接操作内容。
## 关键文件
| 类别 | 文件 |
| --- | --- |
| 内容 JSON | `Assets/Game/Resources/tower-content.json`（配套 `tower-content.schema.json`） |
| 规则 C# | `Assets/Game/Runtime/TowerContent.cs`、`Assets/Game/Runtime/TowerRun.cs` |
| 表现 C# | `Assets/Game/Presentation/TowerBootstrap.cs`、`Assets/Game/Presentation/TowerGameApp.cs` |
| 测试 | `Assets/Game/Tests/EditMode/TowerContentTests.cs`、`Assets/Game/Tests/EditMode/TowerRunTests.cs` |
| 场景与构建 | `Assets/Game/Scenes/Main.unity`、`Assets/Game/Editor/BuildGame.cs` |
## 想改玩法先看哪里
- 改塔属性、敌人、波次与数量：先看 `tower-content.json`；支持的操作见 `game-harness intent list`。
- 改建塔、寻敌、开火、行走与胜负规则：看 `TowerRun.cs`；内容字段定义看 `TowerContent.cs`。
- 改网格、路径、血条、飘字等呈现：看 `TowerGameApp.cs` 与 `TowerBootstrap.cs`。
- 改完先跑 `unity_editmode_tests`，再跑 `unity_build_windows` 确认可打包。