# 用 REA 学习一款游戏是怎么做出来的（V0.7）

> 原则：**学结构、学设计、学验收，不抄代码和素材。** 只分析你拥有或获得合法授权的参考对象；不提供破解、去 DRM、绕过付费/会员/广告、规避授权验证或解密加密资源包的能力。

## 能分析什么

| 参考对象 | 识别方式 | 分析方式 | 产物 |
| --- | --- | --- | --- |
| Unity 源码工程 | `Assets/` + `ProjectSettings/` | 本地静态扫描（C# 类/命名空间/基类、模块脚本分布、设计信号、场景/预制体/资源、asmdef、包、构建场景） | `REFERENCE_STUDY.md`、`study.json` |
| Unity Mono 构建 | `*_Data/Managed/*.dll` + `UnityPlayer.dll` 等 | **REA 6.0.0** `inspect-managed-artifact` + `inspect-managed-members`（`rea-dotnet-static`）：读取 PE/CLI 元数据、用户类型、方法/字段、IL 方法体覆盖、调用边、类型方法名；过滤 Unity/System 程序集，最多 6 个用户程序集 | 上述 + `raw/*.artifact.json`、`raw/*.members.json` |
| 本地 JS / Electron 应用 | 目录或 `.asar` | **REA** `analyze-javascript-application`（已有 V0.4 能力） | `REFERENCE_STUDY.md`、`study.json`、`js/` 证据目录 |
| 其他目录 | 无以上结构 | 文件清点 | `REFERENCE_STUDY.md`（会提示未识别） |

说明：

- **Unity 编辑器构建**（`.exe` + `*_Data/Managed/Assembly-CSharp.dll`）是 Mono 后端，REA 可直接分析托管 DLL；不需要先“解包资源”。
- **IL2CPP 构建**（存在 `GameAssembly.dll`）是原生代码 + 加密/打包数据，本管线**不脱壳、不反编译、不破解资源包**；只做数据文件清点并提示改用开源工程、源码授权的工程或 Mono 构建。
- 商业游戏若使用加密/自定义资源包，不提供解密或解包工具。若你拥有合法授权且是 Mono 构建，可直接指向该构建目录；否则请选开源游戏、官方示例工程或自己的构建。
- 输出目录不能在参考对象内部；不复制源码、美术、音频、关卡数据或内部命名。

## 用法

```powershell
# Unity 源码工程
node bin/game-harness.mjs reference-study "D:\Refs\SomeOpenSourceUnityGame" --authorized --output-dir examples/probes/reference-unity-study/some-game

# Unity Mono 构建（Windows 目录）
node bin/game-harness.mjs reference-study "D:\Refs\SomeGame\Builds\Windows" --authorized --output-dir examples/probes/reference-unity-study/some-build

# JS 应用（走 REA JS 应用图）
node bin/game-harness.mjs reference-study "D:\Refs\some-electron-app" --authorized

# 旧入口仍可用
node bin/game-harness.mjs rea-analyze examples/probes/reference-js --authorized --output-dir examples/probes/reference-js-analysis/generated
```

`--authorized` 必须显式给出，代表你确认拥有或获授权分析该对象，且只用于学习结构、行为规格与验收用例。

MCP/DSH 中对应工具：`game_reference_study({ reference, authorized: true, output_dir? })`。

## 拆解产物怎么用

1. 读 `REFERENCE_STUDY.md`：
   - Unity 工程：工程概览、程序集边界、模块分布、类与职责、设计信号；
   - Unity 构建：REA 托管证据、用户类型/方法名/字段数/调用边覆盖；
   - JS 应用：文件、依赖、导出、函数、静态未知项。
2. 按报告里的 **“它是怎么做成一款游戏的：拆解清单”** 回答 9 个问题：核心循环、系统边界、内容管线、场景/预制体、表现反馈、输入/存档、数值难度、可迁移/不可迁移、最小验证切片。
3. 写自己的 `BEHAVIOR_SPEC.md`：每条“输入 → 分支/规则 → 输出/数值”，标注证据来源；静态观察写“观察”，推断写“假设”。
4. 写自己的 `ACCEPTANCE_CASES.md` 与自动测试（EditMode / 黑盒），再用 `game_unity_scaffold` + 工具层做自有实现。
5. 不复制参考源码、素材、内部命名或界面；外部素材照常记录到 `docs/assets/ASSETS.md`。

## 已验收探针（V0.7）

`examples/probes/reference-unity-study` 用 **本仓库自建的 RollBall 构建** 验证 REA 托管链路（不涉及第三方商业游戏）：

- 构建目录：119 个 DLL，过滤出 2 个用户程序集 `RollBall.Core.dll`、`RollBall.Presentation.dll`；
- `rea-dotnet-static` 两阶段全成功：用户类型 7 个、方法 57 个、调用边 422 条；
- 发现核心规则类 `RollBallRules`（18 方法/10 字段）与表现类 `RollBallGame`（23 方法/31 字段），与实际源码架构一致；
- 同一工程源码扫描：13 个类（MonoBehaviour 2、Editor 7、Test 1）、8 个脚本、2 场景、1 预制体、14 类设计信号；
- 报告输出 `REFERENCE_STUDY.md` + `study.json` + `raw/` 原始 REA 证据。

## 限制

- REA 6.0.0 在本机 Windows LTSC 已验证；6.5+ 曾因 Windows 原生 DACL 自检失败，7.x 还要求更高 Node 小版本；可用 `GAME_HARNESS_REA_PACKAGE` 覆盖后重测。
- 托管分析只读元数据，不加载/执行目标程序；静态元数据不能替代运行验证，动态行为需用参考程序跑黑盒用例确认。
- 源码扫描是启发式（正则识别类与代码模式），用于给 AI 导航，不保证完整反编译语义；复杂项目把关键类逐个读源码验证。