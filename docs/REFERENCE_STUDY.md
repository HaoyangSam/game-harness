# 用 REA 学习一款游戏是怎么做出来的（V0.7.3 更新）

> 原则：**学结构、学设计、学验收，不抄代码和素材。** 只分析你拥有或获得合法授权的参考对象；不提供破解、去 DRM、绕过付费/会员/广告、规避授权验证、解密加密资源包或提取商业游戏资源的能力。

## 能分析什么

| 参考对象 | 识别方式 | 分析方式 | 产物 |
| --- | --- | --- | --- |
| Unity 源码工程 | `Assets/` + `ProjectSettings/` | 本地静态扫描（C# 类/命名空间/基类、模块脚本分布、设计信号、场景/预制体/资源、asmdef、包、构建场景） | `REFERENCE_STUDY.md`、`study.json` |
| Unity Mono 构建 | `*_Data/Managed/*.dll` + `UnityPlayer.dll` 等 | **REA 6.0.0** `inspect-managed-artifact` + `inspect-managed-members`（`rea-dotnet-static`）：读取 PE/CLI 元数据、用户类型、方法/字段、IL 方法体覆盖、调用边、类型方法名；过滤 Unity/System 程序集，最多 6 个用户程序集 | 上述 + `raw/*.artifact.json`、`raw/*.members.json` |
| 本地 JS / Electron 应用 | 目录或 `.asar` | **REA** `analyze-javascript-application`（已有 V0.4 能力） | `REFERENCE_STUDY.md`、`study.json`、`js/` 证据目录 |
| Android APK（V0.7.2） | `.apk` 文件 | 零依赖只读 ZIP 读取 + 轻量 Android 二进制 `AndroidManifest.xml` 解析 + 引擎指纹/版本识别 + 只读清单清点；不反编译、不脱壳、不提取素材或代码 | `REFERENCE_STUDY.md`、`study.json` |
| 其他目录 | 无以上结构 | 文件清点 | `REFERENCE_STUDY.md`（会提示未识别） |

说明：

- **Unity 编辑器构建**（`.exe` + `*_Data/Managed/Assembly-CSharp.dll`）是 Mono 后端，REA 可直接分析托管 DLL；不需要先“解包资源”。
- **Windows Unity IL2CPP 构建**（存在 `GameAssembly.dll`）是原生代码 + 打包数据，本管线**不脱壳、不反编译、不破解资源包**；只做数据文件清点并提示改用开源工程、源码授权的工程或 Mono 构建。
- **APK（V0.7.2）**支持两种常见形态：
  - **Unity IL2CPP / Mono APK**：读取 `AndroidManifest.xml` 的包名/版本/SDK/权限/启动 Activity；识别 ABI、原生库 Top 清单、资源体积；从 `libunity.so` 逐块流式扫描 Unity 版本（多个候选时选最高有效版本并报告候选）；读取 `global-metadata.dat` 魔数与元数据版本；列出 `ScriptingAssemblies.json` 的程序集名称。**仅读名字和文件头，不脱壳、不反编译、不解析方法体、不提取资源**。V0.7.10 起中央目录/条目数有上限，条目数据 64 KB 分块流式解压并硬截断输出（声明 `uncompSize=0` 的 zip-bomb 触发 `APK_ENTRY_TOO_LARGE`），按恶意输入假设设计。
  - **Cocos2d-x / 其他 APK**：识别引擎与后端（如 `libcocos2dcpp.so` → C++）、包信息、权限、ABI、资源目录与体积统计；未识别引擎时仅做压缩包/清单清点。
  - APK 报告会专门标示“架构/热更新/测试命名线索”（如 `HybridCLR`、`Hotfix`、`Assembly-CSharp`、`Test.dll`），这些只是文件命名线索，不能当作代码实现证据，仍需结合运行观察与自己的行为规格。
- 商业游戏若使用加密/自定义资源包，不提供解密或解包工具。若你拥有合法授权且是 Mono 构建，可直接指向该构建目录；否则请选开源游戏、官方示例工程或自己的构建。
- 输出目录不能在参考对象内部；不复制源码、美术、音频、关卡数据或内部命名；不输出 APK 清单里的签名/密钥等敏感值。

## 用法

```powershell
# Unity 源码工程
node bin/game-harness.mjs reference-study "D:\Refs\SomeOpenSourceUnityGame" --authorized --output-dir examples/probes/reference-unity-study/some-game

# Unity Mono 构建（Windows 目录）
node bin/game-harness.mjs reference-study "D:\Refs\SomeGame\Builds\Windows" --authorized --output-dir examples/probes/reference-unity-study/some-build

# JS 应用（走 REA JS 应用图）
node bin/game-harness.mjs reference-study "D:\Refs\some-electron-app" --authorized

# Android APK（只读静态清点，不反编译/不脱壳/不提取资源）
node bin/game-harness.mjs reference-study "D:\Refs\sample.apk" --authorized --output-dir D:\Refs\out\sample-apk-study

# 旧入口仍可用
node bin/game-harness.mjs rea-analyze examples/probes/reference-js --authorized --output-dir examples/probes/reference-js-analysis/generated
```

`--authorized` 必须显式给出，代表你确认拥有或获授权分析该对象，且只用于学习结构、行为规格与验收用例。

MCP/DSH 中对应工具：`game_reference_study({ reference, authorized: true, output_dir? })`。

## 拆解产物怎么用

1. 读 `REFERENCE_STUDY.md`：
   - Unity 工程：工程概览、程序集边界、模块分布、类与职责、设计信号；
   - Unity 构建：REA 托管证据、用户类型/方法名/字段数/调用边覆盖；
   - JS 应用：文件、依赖、导出、函数、静态未知项；
   - APK：包名/版本/SDK/权限、引擎与后端、Unity 版本/metadata 版本、ABI/原生库、资源目录与体积、脚本程序集名称线索。
2. 按报告里的 **“它是怎么做成一款游戏的：拆解清单”** 回答 9 个问题：核心循环、系统边界、内容管线、场景/预制体、表现反馈、输入/存档、数值难度、可迁移/不可迁移、最小验证切片。APK 静态清点无法回答的内容（具体规则、数值、手感）要明确标为“未知”，通过自有运行观察/黑盒测试补充，不能脑补成事实。
3. 写自己的 `BEHAVIOR_SPEC.md`：每条“输入 → 分支/规则 → 输出/数值”，标注证据来源；静态观察写“观察”，推断写“假设”。
4. 写自己的 `ACCEPTANCE_CASES.md` 与自动测试（EditMode / 黑盒），再用 `game_unity_scaffold` + 工具层做自有实现。
5. 不复制参考源码、素材、内部命名或界面；外部素材照常记录到 `docs/assets/ASSETS.md`。

## 已验收探针与外部样本

### V0.7：自建 RollBall 构建（REA 托管链路）

`examples/probes/reference-unity-study` 用 **本仓库自建的 RollBall 构建** 验证 REA 托管链路（不涉及第三方商业游戏）：

- 构建目录：119 个 DLL，过滤出 2 个用户程序集 `RollBall.Core.dll`、`RollBall.Presentation.dll`；
- `rea-dotnet-static` 两阶段全成功：用户类型 7 个、方法 57 个、调用边 422 条；
- 发现核心规则类 `RollBallRules`（18 方法/10 字段）与表现类 `RollBallGame`（23 方法/31 字段），与实际源码架构一致；
- 同一工程源码扫描：13 个类（MonoBehaviour 2、Editor 7、Test 1）、8 个脚本、2 场景、1 预制体、14 类设计信号；
- 报告输出 `REFERENCE_STUDY.md` + `study.json` + `raw/` 原始 REA 证据。

### V0.7.2：APK 静态清点（用户提供的 3 个样本，输出在仓库外）

`lib/apk.mjs` 为纯 Node 零依赖实现；3 个样本均只做只读清点，未反编译、未脱壳、未提取/复制任何资源或代码，输出目录为仓库外 `game-harness-validation/apk-study/`，不提交到本仓库。

| 样本 | 体积 / 条目 | 引擎识别 | 清点结果 |
| --- | --- | --- | --- |
| 样本 A（Cocos2d-x） | 144.2 MB / 10,218 | Cocos2d-x C++ | 包名/版本/SDK 解析成功；assets 9,342 个文件；ABI 2 组 |
| 样本 B（Unity IL2CPP） | 499.0 MB / 209 | Unity 2022.3.62f1 · IL2CPP · metadata v31 | 164 个脚本程序集名；`Phigrim.Core.dll` / `Phigrim.Test.dll` 等命名线索；assets 40 个文件约 450 MB |
| 样本 C（Unity IL2CPP） | 684.9 MB / 10,838 | Unity 2022.3.62f2 · IL2CPP · metadata v31 | 235 个脚本程序集名；`HybridCLR.Runtime.dll` / `NetFrameGame.Hotfix.dll` / `MCPForUnity.Runtime.dll` 等命名线索；assets 5,573 个文件约 448 MB；存在 `assets/ScriptsDLL` 目录与 `.lua` 资源条目 |

单元测试新增 2 项（合成 ZIP + 二进制 AXML），覆盖 Unity IL2CPP 清点、Cocos2d-x 识别、损坏清单回退警告与非法 ZIP 报错；Node 单元测试 **40/40** 通过。

补充：3 个 APK 样本只用于验证“读取容器和清单”的工程能力；报告中的程序集名、目录名只作为架构线索，并不代表可读代码，也不作为破解/绕过任何授权或广告/付费机制的依据。

### V0.7.3：RoboDash 开源工程（awesome-unity 样本，MIT）

- 对象：`Unity-Technologies/2d-gamedemo-robodash`（commit `51793174…`，根 `LICENSE.md` 为 MIT），仓库外验证副本，未复制源码/素材进本仓库。
- `reference-study --authorized` 输出 `kind=unity-project`：类 68（MonoBehaviour 26 / ScriptableObject 0）、脚本 56、场景 1、预制体 28、设计信号 15 类；报告与 `study.json` 位于 `game-harness-validation/robodash-workspace/reference-study/`。
- 同一验证副本还跑通 `inspect`（含 V0.7.3 只读诊断）、`unity_compile`、`unity_editmode_tests`（验证副本新增最小夹具 1/1）与 `unity_build_windows`；旧 2019.3 场景不能直接在 Unity 6000.7.1 的 EditMode 中打开（`TilemapCollider2D` v1 < 最低 v2，崩溃），详见 `docs/CROSS_PROJECT_VALIDATION.md` 第 4 节。

### V0.7.11：RedRunner 开源工程（MIT，Unity 6）

- 对象：`BayatGames/RedRunner`（master commit `0d96182b…`，MIT），仓库外验证副本，未复制源码/素材进本仓库。
- `reference-study --authorized` 输出 `kind=unity-project`：类 120（MonoBehaviour 36 / ScriptableObject 1）、脚本 90、场景 8、预制体 104、设计信号 17 类；报告与 `study.json` 位于 `game-harness-validation/redrunner-workspace/reference-study/`。
- 同一验证副本还跑通 `inspect`、`unity_compile`、18 个编辑器桥动作、自建 EditMode 夹具 2/2、`unity_build_windows` 与真实签名账本；该工程大量使用 Unity 二进制序列化资源，暴露静态 `inspect` 误报 0 对象/0 场景的缺陷（V0.7.11 已显式标记未解析），详见 `docs/CROSS_PROJECT_VALIDATION.md` 第 5 节。

## 限制

- REA 6.0.0 在本机 Windows LTSC 已验证；6.5+ 曾因 Windows 原生 DACL 自检失败，7.x 还要求更高 Node 小版本；可用 `GAME_HARNESS_REA_PACKAGE` 覆盖后重测。
- APK 支持边界：只读 ZIP 中央目录 + 文件头/清单级解析；对中央目录/条目数设上限、条目流式解压并截断输出、`libunity.so` 版本扫描不整段驻留内存，防 zip-bomb 与恶意尺寸声明；不支持加密条目、不反汇编 `.so`、不还原 IL2CPP 方法体、不解析资源包内容（`data.unity3d`/`resources.resource` 只记录大小）、不提取或解密任何游戏素材/代码；不能替代运行观察和行为验证。
- 托管分析只读元数据，不加载/执行目标程序；静态元数据不能替代运行验证，动态行为需用参考程序跑黑盒用例确认。
- 源码扫描是启发式（正则识别类与代码模式），用于给 AI 导航，不保证完整反编译语义；复杂项目把关键类逐个读源码验证。