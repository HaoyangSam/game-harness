# Reference Unity Study 探针（V0.7）

目标：验证“用 REA 真实拆解一个 Unity 游戏构建/工程，并生成可学习‘怎么做成一款游戏’的报告”。

> 合规说明：本探针分析的是本仓库自建的 `rollball` 构建（`examples/probes/tool-layer/UnityProject/Builds/Windows`）与源码工程，不使用任何第三方商业游戏、不做破解/去 DRM/加密资源包解包/复制素材。

## 已生成的报告

| 报告 | 输入类型 | 关键结果 |
| --- | --- | --- |
| `tool-layer-build/REFERENCE_STUDY.md` | Unity Mono 构建 | REA 过滤 119 个 DLL 后分析 2 个用户程序集（`RollBall.Core.dll`、`RollBall.Presentation.dll`）；7 个用户类型、57 个方法、58 个字段、422 条调用边；`RollBallRules` 18 方法/10 字段，`RollBallGame` 23 方法/31 字段 |
| `tool-layer-project/REFERENCE_STUDY.md` | Unity 源码工程 | 13 个类（MonoBehaviour 2 / Editor 7 / Test 1）、8 个脚本、2 场景、1 预制体、5 个 asmdef、14 类设计信号 |

每个目录还包含 `study.json`（结构化数据）；构建报告额外包含 `raw/*.artifact.json` 与 `raw/*.members.json`（REA `rea-dotnet-static` 原始证据）。

## 复现命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
$ws = "C:\Users\admin\Documents\game-harness\examples\probes\reference-unity-study"

# 需要先有 tool-layer 探针的 Windows 构建（gitignore 的 Builds/，本地运行 unity_build_windows 生成）
node bin/game-harness.mjs reference-study "C:\Users\admin\Documents\game-harness\examples\probes\tool-layer\UnityProject\Builds\Windows" --authorized --workspace $ws --output-dir tool-layer-build

node bin/game-harness.mjs reference-study "C:\Users\admin\Documents\game-harness\examples\probes\tool-layer\UnityProject" --authorized --workspace $ws --output-dir tool-layer-project
```

## 学到什么（下一步模板）

报告末尾自带 9 项拆解清单（核心循环、系统边界、内容管线、场景/预制体、表现反馈、输入/存档、数值难度、可迁移/不可迁移、最小验证切片）。对任意参考对象的正确使用方式是：

1. 根据报告定位关键类/方法/模块；
2. 写自己的 `BEHAVIOR_SPEC.md`（观察/假设分开）；
3. 写 `ACCEPTANCE_CASES.md` 与独立测试；
4. 用 `game_unity_scaffold` + 工具层实现自己的最小切片并验证。

不复制 reference 的源码、素材、命名或界面。