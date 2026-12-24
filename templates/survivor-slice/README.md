# survivor 模板（2D 割草幸存者）
2D 俯视割草幸存者起手工程：自动攻击、波次刷怪与升级三选一；玩法数值来自内容 JSON，运行逻辑与表现分离。
## 怎么跑
```powershell
node bin/game-harness.mjs scaffold --template survivor
node bin/game-harness.mjs preset unity_editmode_tests
```
也可以先 `node bin/game-harness.mjs init` 再调用 MCP `game_unity_scaffold`（`template: "survivor"`）；修改内容后可用 `game_content_validate` 校验。
## 关键文件
| 类别 | 文件 |
| --- | --- |
| 内容 JSON | `Assets/Game/Resources/survivor-content.json`（配套 `survivor-content.schema.json`） |
| 规则 C# | `Assets/Game/Runtime/SurvivorContent.cs`、`Assets/Game/Runtime/SurvivorRun.cs` |
| 表现 C# | `Assets/Game/Presentation/SurvivorBootstrap.cs`、`Assets/Game/Presentation/SurvivorGameApp.cs` |
| 测试 | `Assets/Game/Tests/EditMode/SurvivorContentTests.cs`、`Assets/Game/Tests/EditMode/SurvivorRunTests.cs` |
| 场景与构建 | `Assets/Game/Scenes/Main.unity`、`Assets/Game/Editor/BuildGame.cs` |
## 想改玩法先看哪里
- 改武器、敌人、波次、升级数值：先看 `survivor-content.json`，字段说明和取值范围可用 `game_content_knobs` 或 `game-harness intent list` 查看。
- 改升级效果、碰撞、刷怪节奏等规则：看 `SurvivorRun.cs`；内容结构定义看 `SurvivorContent.cs`。
- 改镜头、飘字、按钮与美术呈现：看 `SurvivorGameApp.cs` 与 `SurvivorBootstrap.cs`。
- 改完先跑 `unity_editmode_tests`，再跑 `unity_build_windows` 确认可打包。