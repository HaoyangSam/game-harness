# Material Edit 探针（V0.7.13）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的材质属性读写动作——`get_material`、`set_material`——覆盖 shader 属性读取、全类型写入、贴图与缩放/偏移、关键字替换与清空、负向拒绝不落盘，以及 EditMode 测试对最终 `.mat` 资产的独立断言。基础工程沿用 RollBall 模板作为可编译、可测试夹具；新增 `Assets/Game/MaterialLab/` 下的原创最小 shader、原创 4×4 棋盘贴图、两份验证材质与测试只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 创建与初始读取 | `create_material` 用自定义 shader `GameHarness/MaterialLab/ProbeSurface` 创建 `ProbeSurface.mat`；`get_material` 读取 | create job `job-mxzj0hnm-e962` exit=0；get job `job-mxzj0pu1-550f` exit=0，读回 8 项：`_Color`（color）、`_Metallic`/`_Glossiness`（range）、`_Mode`（float）、`_TintVector`（vector）、`_SampleCount`（int=3）、`_MainTex`（texture，空，scale=1,1 offset=0,0）、`_Emission`（float） |
| 写入全部属性类型 | `set_material` 传 8 项属性：`_Color=[0.15,0.35,0.6,0.85]`、`_Metallic=0.65`、`_Glossiness=0.25`、`_Mode=2`、`_TintVector=[0.5,0.25,0.125,0.75]`、`_SampleCount=7`、`_MainTex=Assets/Game/MaterialLab/Grid.png`（scale=[2,3]、offset=[0.1,0.2]）、`_Emission=1` | job `job-mxzj11iv-d7d8` exit=0；输出立即读回 8 项全部一致（`_SampleCount=7 · int`，`_MainTex` 路径与 scale/offset 正确） |
| 只改关键字与部分更新 | `set_material` 只传 `keywords: ["_CUSTOM_EMISSION"]` | job `job-mxzj19ig-2b53` exit=0；`get_material` job `job-mxzj1guq-c33b` 显示 `Keywords：_CUSTOM_EMISSION`，8 项属性全部保持上一步的值 |
| 贴图与关键字清除 | 第二份材质 `ProbeSurfaceClear.mat`：先写入 `_MainTex=Grid.png` 与 `keywords: ["_CUSTOM_EMISSION"]`，再传 `_MainTex=null`、`keywords: []` | create job `job-mxzj1tqy-8b99`；set job `job-mxzj21hv-9b29`；clear job `job-mxzj291v-80fd`；`get_material` job `job-mxzj2geg-2796` 显示 `Keywords：（无）`、`_MainTex=（空）`，其余属性保持默认值 |
| 负向拒绝不落盘 | `set_material` 写 `_Metallic` 时用错类型 `int`；写未知属性 `_DoesNotExist`；贴图指向不存在的 `Missing.png`；同批重复传 `_Mode` | 分别失败：`job-mxzj2ubp-e8a9`（`properties[0].type is int, but material property _Metallic is range`）、`job-mxzj32bs-bb36`（`material property not found: _DoesNotExist`，并列出 8 个可用属性）、`job-mxzj39v3-8623`（`texture not found: Assets/Game/MaterialLab/Missing.png`）、`job-mxzj3h7p-714d`（`properties contains duplicate material property: _Mode`）；失败后的 `get_material` job `job-mxzj3ori-d9c8` 显示 `ProbeSurface.mat` 全部值不变 |
| EditMode 独立断言 | `preset unity_editmode_tests` 读取 `ProbeSurface.mat` 与 `ProbeSurfaceClear.mat` 并断言全部类型、关键字、贴图路径/缩放/偏移与清空结果 | 首轮 job `job-mxzj404m-ad61` **8/9（1 失败）**：测试仍用旧 API `Material.GetInt` 读 `Integer` 属性得到 0；修正为 `GetInteger` 后 `job-mxzj4fyj-b5c0` **9/9 通过**（RollBall 原有 7 项 + `MaterialEditTests` 2 项），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed，均引用 `job-mxzj4fyj-b5c0` | T1 done（验收含 EditMode 测试），G0 passed；G1–G5 保持 pending |

### 真实 Unity 暴露的 API 细节

- `ShaderLab` 的旧式 `Int` 属性实际以 float 存储，`ShaderUtil.GetPropertyType` 返回 `Float`，应按 `float` 读写；真正的整数属性须在 shader 中声明为 `Integer`，桥里使用 `Material.GetInteger` / `Material.SetInteger`（`GetInt` / `SetInt` 读不到 `Integer` 槽位）。探针的 `ProbeSurface.shader` 因此使用 `Integer`，桥的 `int` 分支使用 `GetInteger` / `SetInteger`，EditMode 测试也用 `GetInteger` 断言。
- `Vector` 属性在材质 YAML 中与颜色同存于 `m_Colors`，桥通过 `Material.GetVector` / `SetVector` 按 4 分量读取与写入，行为正常。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\material-edit --name "Material Edit Probe" --genre "Unity 材质属性读写与关键字" --core-loop "用受控编辑器动作读写材质属性、贴图与关键字并用 EditMode 测试核对" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\material-edit --template rollball

node bin\game-harness.mjs tool game_task_create --workspace examples\probes\material-edit --json '{"title":"验证材质属性读写（get_material / set_material）","description":"在独立 material-edit 探针里用真实 Unity 验证材质属性读取、写入、贴图与关键字，以及负向拒绝不落盘。","acceptance":"EditMode 测试覆盖并通过材质属性读写（MaterialEditTests 断言最终材质与清空结果，XML 平台为 EditMode）","area":"code","priority":"P0"}'

node bin\game-harness.mjs editor create_material --workspace examples\probes\material-edit --json '{"action":"create_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","shader":"GameHarness/MaterialLab/ProbeSurface","color":[0.1,0.2,0.3,1]}'
node bin\game-harness.mjs editor get_material --workspace examples\probes\material-edit --json '{"action":"get_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat"}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","properties":[{"name":"_Color","type":"color","value":[0.15,0.35,0.6,0.85]},{"name":"_Metallic","type":"range","value":0.65},{"name":"_Glossiness","type":"range","value":0.25},{"name":"_Mode","type":"float","value":2},{"name":"_TintVector","type":"vector","value":[0.5,0.25,0.125,0.75]},{"name":"_SampleCount","type":"int","value":7},{"name":"_MainTex","type":"texture","value":"Assets/Game/MaterialLab/Grid.png","scale":[2,3],"offset":[0.1,0.2]},{"name":"_Emission","type":"float","value":1}]}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","keywords":["_CUSTOM_EMISSION"]}'
node bin\game-harness.mjs editor get_material --workspace examples\probes\material-edit --json '{"action":"get_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat"}'

node bin\game-harness.mjs editor create_material --workspace examples\probes\material-edit --json '{"action":"create_material","material_path":"Assets/Game/MaterialLab/ProbeSurfaceClear.mat","shader":"GameHarness/MaterialLab/ProbeSurface","color":[0.85,0.33,0.18,1]}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurfaceClear.mat","properties":[{"name":"_MainTex","type":"texture","value":"Assets/Game/MaterialLab/Grid.png"}],"keywords":["_CUSTOM_EMISSION"]}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurfaceClear.mat","properties":[{"name":"_MainTex","type":"texture","value":null}],"keywords":[]}'
node bin\game-harness.mjs editor get_material --workspace examples\probes\material-edit --json '{"action":"get_material","material_path":"Assets/Game/MaterialLab/ProbeSurfaceClear.mat"}'

# 负向拒绝示例（每条应失败且不保存）
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","properties":[{"name":"_Metallic","type":"int","value":1}]}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","properties":[{"name":"_DoesNotExist","type":"float","value":1}]}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","properties":[{"name":"_MainTex","type":"texture","value":"Assets/Game/MaterialLab/Missing.png"}]}'
node bin\game-harness.mjs editor set_material --workspace examples\probes\material-edit --json '{"action":"set_material","material_path":"Assets/Game/MaterialLab/ProbeSurface.mat","properties":[{"name":"_Mode","type":"float","value":5},{"name":"_Mode","type":"float","value":6}]}'

node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\material-edit
node bin\game-harness.mjs wait <editmode-job-id> --workspace examples\probes\material-edit
node bin\game-harness.mjs tool game_task_update --workspace examples\probes\material-edit --json '{"id":"T1","status":"done","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\material-edit --json '{"id":"G0","status":"passed","evidence":"<editmode-job-id> passed；EditMode 9/9 通过"}'
```

`Assets/Game/MaterialLab/` 下的 `ProbeSurface.shader`、`Grid.png`（自生成 4×4 棋盘 PNG）、`ProbeSurface.mat`、`ProbeSurfaceClear.mat`、`Tests/Editor/MaterialEditTests.cs` 与测试 asmdef，以及 `.game-harness/project.json` / `tasks.json` 已随探针提交；精确 job 快照在 `.game-harness/jobs/`（被忽略，不提交）。

## 边界

- 这是**自建 RollBall 同源探针**，验证的是材质资产 `.mat` 的 shader 属性读写与 EditMode 持久化断言，不是外部第三方工程或完整游戏验证；没有渲染画面、材质实例（MaterialPropertyBlock）、prefab 内嵌材质覆写或运行时效果验证。
- `get_material` 基于 `ShaderUtil.GetPropertyCount/GetPropertyType/GetPropertyName` 枚举 shader 暴露的属性，当前支持 `Color`、`Vector`、`Float`、`Range`、`Int`（对应 shader `Integer`）、`TexEnv`（贴图）。`get_material` 单次最多返回 256 项并标 `properties_truncated`；`set_material` 单次最多 64 项属性、属性名不可重复、整批先校验再统一保存，失败不落盘。
- `texture` 的 `value` 必须是 `Assets/` 下的贴图路径、空字符串或 `null`（清除贴图）；可选 `scale` / `offset` 各 2 个数字。探针实测的是 `Texture2D`（PNG）路径与缩放/偏移；其他 Texture 资产类型未逐项验证。
- `keywords` 是替换语义（`[]` 清空，省略不改），只做标识符与数量校验，不核对 shader 是否声明该关键字；未知关键字是否被 Unity 保留取决于 Unity 自身。`set_material` 不修改材质 shader（换 shader 仍用 `create_material`）。
- 不支持 `float[]`/`Color[]`/`Vector[]` 数组属性、纹理数组、子资产或全局/运行时材质实例；不支持跨调用事务回滚或 Undo。每次 `set_material` 是独立批处理进程并保存一次。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用 `get_material` / `set_material` 会在启动 Unity 前按 `BridgeVersion >= 0.7.13` 与动作存在性报 `BRIDGE_OUTDATED`，需从模板更新。