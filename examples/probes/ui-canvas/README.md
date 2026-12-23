# UI Canvas 探针（V0.7.23）

目标：用真实 Unity 6000.7.1f1 验证 `game_unity_editor` 的 `create_ui_canvas`、`add_ui_element`、`get_ui_layout` 能力——用 `com.unity.ugui` 创建并配置 Screen Space Overlay Canvas、批量搭建 HUD 与布局组、在强制重建布局后读取 RectTransform 世界/屏幕矩形与组件摘要，同时验证整批校验失败不落盘与只读动作不改场景。基础工程沿用 RollBall 模板作为可编译、可测试夹具；`Assets/UiLab/` 下的场景与 EditMode 测试均为探针自建，只用于验证工具层能力，不是打磨某款游戏。

## 验证结果

| 能力 | 命令/动作 | 结果 |
| --- | --- | --- |
| 夹具生成 | `init` + `scaffold --template rollball`；`scaffold` 自动把 `com.unity.ugui: 2.7.0` 写入 `Packages/manifest.json`；`create_scene` 生成 `Assets/UiLab/UiLab.unity`（默认 Main Camera + Directional Light） | 真实动作 exit=0；场景文件 SHA256 `97C7F046181C714EFCA3C3D54FFE936A284F35301AABEDAA1051868479119158` |
| 创建 Canvas 与事件系统 | `create_ui_canvas`（constant_pixel_size / scaleFactor=1 / sort=3 / pixelPerfect=false）创建 `Canvas` 并创建唯一 `EventSystem`；再用 scale_with_screen_size / ref 1280×720 / match 0.5 / sort=7 / pixelPerfect=true 创建 `ScaleCanvas` | `job-my092t7f-ab35`、`job-my09315l-ba1d` exit=0；第二次复用已有 `EventSystem`，未重复创建；场景中 EventSystem 数量 1 |
| 批量创建 UI 元素 | `add_ui_element` 在 `Canvas` 下创建 7 项：`HudPanel`（stretch Panel）、`TitleBar`（顶部拉伸 64 高）、`SettingsButton`（右上 Button，`interactable=false`）、`TitleText`（legacy Text，\"RUNNER HUD\"，fontSize 30，middle_left，raycast=false）、`ListPanel`（VerticalLayoutGroup，padding 16/16/12/12，spacing 6，upper_left，不控制子尺寸）、`RowA`/`RowB`（Image）；在 `ScaleCanvas` 下创建 `GridPanel`（GridLayoutGroup，padding 8/8/8/8，spacing 4/6，cell 80×40，fixed_column_count 2，upper_left）与 `CellA`/`CellB` | `job-my0938x2-2b86`、`job-my093gnu-a483` exit=0；共 12 个 RectTransform（2 Canvas 根 + 10 元素） |
| 读取布局 | `get_ui_layout` 只读采样 `Assets/UiLab/UiLab.unity`（先强制 Canvas / LayoutRebuilder 重建） | `job-my09768i-c816` exit=0：2 Canvas / 12 RectTransform / 1 EventSystem；Canvas 640×480，ScaleCanvas scaleFactor≈0.57735（本地大小 1108.513×831.384）；HudPanel world `0,0 640×480`；TitleBar `0,416 640×64`；SettingsButton `488,424 140×48`；TitleText `16,428 320×40`；ListPanel `24,24 320×220`；RowA `40,196 280×36`、RowB `40,154 280×36`（spacing=6）；GridPanel world `501.436,11.547 127.017×80.829`；CellA `506.055,64.663 46.188×23.094`、CellB `554.552,64.663 46.188×23.094`（横向间距 4 单位）；Overlay 下 screen_rect 与 world_rect 一致 |
| 负向：整批校验失败不落盘 | `add_ui_element` 批内第二项 `HudPanel` 已存在；批内第一项引用靠后项 `Canvas/LaterPanel` 作为 parent；`get_ui_layout` 指定不存在的 `canvas_path`；`create_ui_canvas` 重名 `Canvas` | `job-my09510e-935f`、`job-my0959cf-44be`、`job-my095h2m-1bf2`、`job-my095p1m-2c40` 均 exit=1，返回明确错误；场景 SHA256 仍为 `97C7F046181C714EFCA3C3D54FFE936A284F35301AABEDAA1051868479119158` |
| 负向：Node 输入校验 | constant_pixel_size 传 `ui_reference_resolution`；元素带未知字段 `bogus`；`get_ui_layout` 传 `save: true` | 均返回 `INVALID_INPUT`，不启动 Unity |
| EditMode 独立断言 | `preset unity_editmode_tests`：`UiCanvasTests` 两项——`UiCanvasHierarchyPersistsAcrossReopen`（重开场景后逐个断言 2 Canvas / 唯一 EventSystem 及全部 10 个元素的组件、锚点、颜色、Text/Button/LayoutGroup 配置）与 `UiLayoutMatchesExpectedRects`（断言 HUD、标题栏、文本、按钮、列表面板、VerticalLayoutGroup 子项、ScaleCanvas、GridPanel 与 GridLayoutGroup 两个单元格的世界矩形与屏幕矩形） | `job-my097es9-4caa` **9/9 通过**（RollBall 7 + `UiCanvasTests` 2），exit=0，result=Passed，platform=EditMode |
| 证据账本 | `game_task_update` T1 done、`game_gate_set` G0 passed | 最终证据使用 `job-my09768i-c816`、`job-my097es9-4caa` 回查通过；G1–G5 保持 pending |

### 真实 Unity 暴露的细节

- **Unity JsonUtility 会把缺失对象反序列化为非 null 空对象**：`add_ui_element` 请求里省略 `layout` 时，桥收到 `BridgeUiElementSpec.layout` 的 `type` 为空字符串而不是 null，首轮真实调用因此误报 `layout.type must be horizontal / vertical / grid`（`job-my08xfyl-a4c0`）。桥已把 `layout != null && string.IsNullOrWhiteSpace(layout.type)` 归一化为 null，再校验/应用；随后同批 7 个元素一次成功。
- **CanvasScaler 默认参考值回显**：常量缩放模式下 CanvasScaler 仍保留默认 `referenceResolution=1920×1080`、`screenMatchMode=MatchWidthOrHeight`、`matchWidthOrHeight=0.5`；桥在创建 CanvasScaler 后先统一写入这组默认值再按缩放模式覆盖，因此常量模式回显为明确的 0.5 而不是 0，缩放模式也能正确配置 1280×720 / 0.5。
- **UGUI 依赖用 `versionDefines` 隔离**：桥编辑器 asmdef 声明 `com.unity.ugui >= 1.0.0` 时定义 `GAME_HARNESS_UGUI`，有依赖时编译完整 UGUI 实现，无依赖时仍可编译并让三个 UI 动作返回缺少 `com.unity.ugui` 的明确错误。探针测试 asmdef 直接引用 `UnityEngine.UI` 程序集；缺失 UGUI 的分支由 Node 单测与源码守卫覆盖，未单独做真实无包工程编译验证。
- **布局组会接管子项锚点**：VerticalLayoutGroup / GridLayoutGroup 子项在 `LayoutRebuilder` 重建后会由布局组改写锚点与 anchoredPosition；`get_ui_layout` 返回的是重建后的真实世界/屏幕矩形，因此探针测试对布局组子项断言矩形而非初始锚点。GridLayoutGroup 的固定列数模式会把子项排成一行两列并保留 `cell_size` 与 `spacing`；注意 bottom_right 锚点配合 pivot(1,0) 时 `anchored_position=[-20,20]` 才是向画布内缩 20 单位（`[-20,-20]` 会把底边放到画布外）。
- **Text 使用 legacy `UnityEngine.UI.Text`**：字体通过 `Resources.GetBuiltinResource<Font>` 取 `LegacyRuntime.ttf`（回退 `Arial.ttf`），不依赖 TextMeshPro 资源导入；文本对齐支持 `upper_left / upper_center / upper_right / middle_left / middle_center / middle_right / lower_left / lower_center / lower_right`。

## 复现

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"
node bin\game-harness.mjs init --workspace examples\probes\ui-canvas --name "UI Canvas Probe" --genre "Unity UI 画布与布局" --core-loop "用 create_ui_canvas / add_ui_element / get_ui_layout 搭建并检查 UGUI HUD 与布局" --slice-minutes 5 --mode free
node bin\game-harness.mjs scaffold --workspace examples\probes\ui-canvas --template rollball
# 自写探针测试已提交：UnityProject/Assets/UiLab/Tests/Editor/{GameHarness.UiLab.Tests.EditMode.asmdef,UiCanvasTests.cs}

node bin\game-harness.mjs editor create_scene --workspace examples\probes\ui-canvas --json '{"scene_path":"Assets/UiLab/UiLab.unity","include_default_objects":true,"save":true}'
node bin\game-harness.mjs editor create_ui_canvas --workspace examples\probes\ui-canvas --json '{"scene_path":"Assets/UiLab/UiLab.unity","name":"Canvas","ui_scale_mode":"constant_pixel_size","ui_scale_factor":1,"ui_sort_order":3,"ui_pixel_perfect":false,"ui_event_system":true}'
node bin\game-harness.mjs editor create_ui_canvas --workspace examples\probes\ui-canvas --json '{"scene_path":"Assets/UiLab/UiLab.unity","name":"ScaleCanvas","ui_scale_mode":"scale_with_screen_size","ui_reference_resolution":[1280,720],"ui_match_width_or_height":0.5,"ui_sort_order":7,"ui_pixel_perfect":true,"ui_event_system":true}'

$main = @'
{"scene_path":"Assets/UiLab/UiLab.unity","canvas_path":"Canvas","save":true,"elements":[
 {"name":"HudPanel","type":"panel","anchor_preset":"stretch","size_delta":[0,0],"color":[0.05,0.06,0.1,0.85]},
 {"name":"TitleBar","type":"panel","parent":"Canvas/HudPanel","anchor_min":[0,1],"anchor_max":[1,1],"pivot":[0.5,1],"anchored_position":[0,0],"size_delta":[0,64],"color":[0.1,0.12,0.18,0.95]},
 {"name":"SettingsButton","type":"button","parent":"Canvas/HudPanel/TitleBar","anchor_preset":"top_right","pivot":[1,1],"anchored_position":[-12,-8],"size_delta":[140,48],"color":[0.2,0.5,0.9,1],"interactable":false},
 {"name":"TitleText","type":"text","parent":"Canvas/HudPanel/TitleBar","anchor_preset":"middle_left","pivot":[0,0.5],"anchored_position":[16,0],"size_delta":[320,40],"color":[1,0.85,0.2,1],"text":"RUNNER HUD","font_size":30,"alignment":"middle_left","raycast_target":false},
 {"name":"ListPanel","type":"panel","parent":"Canvas/HudPanel","anchor_preset":"bottom_left","pivot":[0,0],"anchored_position":[24,24],"size_delta":[320,220],"color":[0.12,0.13,0.18,0.9],"layout":{"type":"vertical","padding":[16,16,12,12],"spacing":6,"child_alignment":"upper_left","child_control_width":false,"child_control_height":false}},
 {"name":"RowA","type":"image","parent":"Canvas/HudPanel/ListPanel","anchor_preset":"middle_center","size_delta":[280,36],"color":[0.25,0.3,0.4,1],"raycast_target":false},
 {"name":"RowB","type":"image","parent":"Canvas/HudPanel/ListPanel","anchor_preset":"middle_center","size_delta":[280,36],"color":[0.3,0.36,0.48,1],"raycast_target":false}
]}
'@
node bin\game-harness.mjs editor add_ui_element --workspace examples\probes\ui-canvas --json $main

$grid = @'
{"scene_path":"Assets/UiLab/UiLab.unity","canvas_path":"ScaleCanvas","save":true,"elements":[
 {"name":"GridPanel","type":"panel","anchor_preset":"bottom_right","pivot":[1,0],"anchored_position":[-20,20],"size_delta":[220,140],"color":[0.15,0.2,0.25,0.9],"layout":{"type":"grid","padding":[8,8,8,8],"spacing":[4,6],"cell_size":[80,40],"constraint":"fixed_column_count","constraint_count":2,"child_alignment":"upper_left"}},
 {"name":"CellA","type":"image","parent":"ScaleCanvas/GridPanel","anchor_preset":"middle_center","color":[0.8,0.45,0.2,1],"raycast_target":false},
 {"name":"CellB","type":"image","parent":"ScaleCanvas/GridPanel","anchor_preset":"middle_center","color":[0.35,0.7,0.45,1],"raycast_target":false}
]}
'@
node bin\game-harness.mjs editor add_ui_element --workspace examples\probes\ui-canvas --json $grid

node bin\game-harness.mjs editor get_ui_layout --workspace examples\probes\ui-canvas --json '{"scene_path":"Assets/UiLab/UiLab.unity"}'
node bin\game-harness.mjs preset unity_editmode_tests --workspace examples\probes\ui-canvas
node bin\game-harness.mjs tool game_job_wait --workspace examples\probes\ui-canvas --json '{"id":"<editmode-job-id>","timeout_ms":240000}'

# 负向示例：批内第二项已存在，整批拒绝且场景哈希不变
node bin\game-harness.mjs editor add_ui_element --workspace examples\probes\ui-canvas --json '{"scene_path":"Assets/UiLab/UiLab.unity","canvas_path":"Canvas","save":true,"elements":[{"name":"NewTemp","type":"panel"},{"name":"HudPanel","type":"panel"}]}'
node bin\game-harness.mjs editor get_ui_layout --workspace examples\probes\ui-canvas --json '{"scene_path":"Assets/UiLab/UiLab.unity","save":true}'

node bin\game-harness.mjs tool game_task_update --workspace examples\probes\ui-canvas --json '{"id":"T1","status":"done","evidence":"job-my09768i-c816 passed get_ui_layout；job-my097es9-4caa passed EditMode 9/9（含 UiCanvasTests 2 项）；负向 job-my09510e-935f / job-my0959cf-44be / job-my095h2m-1bf2 / job-my095p1m-2c40 均 exit=1 且场景哈希不变"}'
node bin\game-harness.mjs tool game_gate_set --workspace examples\probes\ui-canvas --json '{"id":"G0","status":"passed","evidence":"job-my09768i-c816 passed get_ui_layout；job-my097es9-4caa passed EditMode 9/9（含 UiCanvasTests 2 项）；场景哈希未变"}'
```

`UnityProject/Assets/UiLab/UiLab.unity`（含 `.meta`）、`UnityProject/Assets/UiLab/Tests/Editor/UiCanvasTests.cs` 与测试 asmdef、`UnityProject/Packages/manifest.json`，以及 `.game-harness/project.json` / `tasks.json` / 账本已随探针提交；`Library/`、`.game-harness/jobs/`、`.game-harness/bridge/`、`.game-harness/test-results/` 被忽略，不提交。

## 边界

- 这是**自建 RollBall 同源探针**，只验证 Unity 编辑器 UGUI 画布/元素创建与布局读取；不是外部第三方工程验证，也不做 UI 运行时交互、点击事件、动画过渡、Input System 或 Screen Space Camera 模式。
- `create_ui_canvas` 仅支持 Screen Space Overlay，缩放模式只支持 `constant_pixel_size` 与 `scale_with_screen_size`，不暴露 World Space、RawImage、Image 贴图/九宫格、TextMeshPro、自定义字体、Button 颜色过渡/点击事件绑定等高级 UGUI 功能；这些留给人工在 Unity 中继续编辑。
- `add_ui_element` 一批 1–100 项，元素类型仅 `empty / panel / image / text / button`，支持显式锚点或 `anchor_preset`、颜色、Text 文本/字号/对齐、Button 可交互开关，以及单个 Horizontal/Vertical/GridLayoutGroup 布局；不支持横向列表溢出滚动、ContentSizeFitter、ScrollRect、CanvasGroup。
- `get_ui_layout` 只读，接受 `scene_path` 与可选 `canvas_path`，不接受 `save`；返回值用于检查层级与矩形是否落在预期位置，不等价于渲染截图；实际画面像素/字体栅格化未在本探针截图验证。
- 旧工作区的旧 `HarnessBridge.cs` 不会被覆盖，调用三个 UI 动作会在启动 Unity 前按 `BridgeVersion >= 0.7.23` 与动作存在性报 `BRIDGE_OUTDATED`；旧工程还需更新 `GameHarness.Bridge.Editor.asmdef` 的 `versionDefines` 并确保 `Packages/manifest.json` 含 `com.unity.ugui`。