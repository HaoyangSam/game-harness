# rollball 模板（3D RollBall）
3D RollBall 起手工程：物理滚动移动、拾取物收集与终点判定，带 EditMode 与 PlayMode 两类测试样例。
## 怎么跑
```powershell
node bin/game-harness.mjs scaffold --template rollball
node bin/game-harness.mjs preset unity_editmode_tests
```
也可以先 `node bin/game-harness.mjs init` 再调用 MCP `game_unity_scaffold`（`template: "rollball"`）；PlayMode 测试用 `unity_playmode_tests`，Windows 打包用 `unity_build_windows`。
## 关键文件
| 类别 | 文件 |
| --- | --- |
| 内容 JSON | 本模板没有内容 JSON；参数与关卡定义在规则 C# 中 |
| 规则 C# | `Assets/RollBall/Runtime/RollBallRules.cs` |
| 表现 C# | `Assets/RollBall/Presentation/RollBallBootstrap.cs`、`RollBallGame.cs`、`RollBallPickup.cs` |
| 测试 | `Assets/RollBall/Tests/EditMode/RollBallRulesTests.cs`、`Assets/RollBall/Tests/PlayMode/RollBallPlayModeTests.cs` |
| 场景与构建 | `Assets/Game/Scenes/Main.unity`、`Assets/Game/Editor/BuildGame.cs`、`Assets/GameHarness/Editor/HarnessBridge.cs` |
## 想改玩法先看哪里
- 改移动速度、加速度、拾取物数量与胜利条件：先看 `RollBallRules.cs`（附 EditMode 测试）。
- 改物理、碰撞、摄像机跟随与游戏流程：看 `RollBallGame.cs`、`RollBallBootstrap.cs`。
- 改拾取反馈、颜色与材质：看 `RollBallPickup.cs` 与 `RollBallMaterialBuilder.cs`（生成 `Resources/RuntimeColor.mat`）。
- 改完分别跑 `unity_editmode_tests`、`unity_playmode_tests` 与 `unity_build_windows`。