# Meta Save 探针（本地最佳记录 / 存档）

## 验证目标

验证“纯 C# 规则 + 文件存档 + Unity 运行时落盘”的能力，用于后续游戏保存历史最佳、通关次数等本地记录。

## 独立工程

- 工程：`UnityProject/`（由 `scaffold --template rollball` 生成后加入 `Assets/MetaSave`）
- 核心规则：`UnityProject/Assets/MetaSave/Runtime/MetaProgress.cs`（`noEngineReferences: true`，不依赖 UnityEngine）
- 运行时冒烟：`UnityProject/Assets/MetaSave/Presentation/MetaSaveSmoke.cs`，仅带 `-meta-smoke` 启动时运行
- 单元测试：`UnityProject/Assets/MetaSave/Tests/EditMode/MetaProgressTests.cs`

## 验证结果（2026-12-22）

- EditMode 测试：**10/10 通过**（探针自身 3 个 + 模板原有 RollBall 7 个）
- Windows 构建：通过
- 磁盘冒烟：`exit=0`，日志
  `[GameHarness] meta-smoke-ok runs=2 wins=1 bestFloor=10 bestKills=35 bestWinSteps=100 path=.../metasave-probe/meta-progress.txt`

## 规则要点

- `MetaRecord.RecordRun(victory, floor, kills, steps)` 累计 `Runs/Wins/TotalKills`，刷新 `BestFloor/BestKills/BestWinSteps`，返回是否创新纪录。
- `MetaProgressStore.Save` 先写 `.tmp`，已有文件用 `File.Replace` 覆盖并清理 `.bak`；不会留下临时文件。
- 文件缺失、未知字段、非法数字、负数都会安全降级为默认值；`wins` 不会超过 `runs`。

## 复现

```powershell
node bin/game-harness.mjs preset unity_editmode_tests --workspace examples/probes/meta-save --json '{}'
node bin/game-harness.mjs preset unity_build_windows --workspace examples/probes/meta-save --json '{}'
# 构建后运行（后台等待）：
# GameHarness.exe -batchmode -nographics -meta-smoke -logFile <log>
```

## 已整合去向

`MetaProgress.cs` 已复制到 `examples/first-slice` 与 `templates/unity-slice` 的 `Assets/Game/Runtime/`，`GridGameApp` 在结算时记录并保存 `Application.persistentDataPath/gridrun-meta.txt`，结算界面显示历史最佳与“新纪录”提示。