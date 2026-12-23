# Studio v1：本机网页控制台（给编程小白的一屏面板）

`game-harness studio --workspace <工作区>` 会在 `127.0.0.1` 上起一个本地 HTTP 服务并自动打开浏览器（`--no-open` 不开、`--port <n>` 指定端口）。零第三方依赖：Node 原生 `http` + `lib/studio-page.mjs` 里的一张静态页。

## 一屏五块（对应 `GET /api/state`）

| 屏幕位置 | 显示什么 | 数据来源（state 字段） |
| --- | --- | --- |
| 顶部 | 游戏名 + 「第 N 版」+ 五个阶段点（**刚起步 → 能玩了 → 有内容了 → 好玩了 → 可以分享了**，只显示人话，内部编号绝不出现在页面上）+ 上次试玩分数（与再上一次的差值） | `game` / `version_number` / `stage` / `last_playtest` / `playtest_delta` |
| 中间 | 最新游戏画面大图，右上角按钮切换「看上一版 / 看最新画面」 | `shots.latest` / `shots.previous`（`GET /api/shot?which=latest\|previous`） |
| 右上 | 「这一轮改了什么」≤3 条 | `changes`（最新版本的 `summary`） |
| 右侧按钮 | `▶ 试玩`（启动打包好的 `Builds/Windows/GameHarness.exe` 并自动计时）、`↩ 回到上一版`、`发给朋友`（占位，点了只有提示） | `launch` / `restore`；`POST /api/launch`、`POST /api/snapshots/restore` |
| 底部 | 一句话输入框 + 4 个快捷词「太难了 / 太简单了 / 加个新东西 / 挺好」，写进 `.game-harness/studio/inbox.jsonl` 交给下一轮 AI | `POST /api/inbox` |

其它两块：
- **试玩回来弹 4 问**：好玩吗（1–5）/ 哪里卡住了 / 哪里无聊或太难 / 最想改的一件事（+ 自动带上的分钟数，可改）。提交写 `playtests.json`，返回与上一条试玩记录的分数对比并在页面上提示。
- **可信度**：只显示「已确认：能编译 ✓ · 测试 N/N ✓ · 能打包 ✓ · 截图已看 ✓」，没确认的显示 `… 还没确认`。
- **出错**：一句人话 + `让 AI 修` 按钮 + 折叠的「给懂技术的人看」（任务号、状态、日志尾部）。

## HTTP API（全部绑定 127.0.0.1）

| 方法 路径 | 说明 |
| --- | --- |
| `GET /` | 单页 HTML（`lib/studio-page.mjs`） |
| `GET /api/state` | 页面需要的全部状态（见上） |
| `GET /api/snapshots` | `{ snapshots, versions }` 列表 |
| `POST /api/snapshots/restore` `{ seq }` | 调 `restoreSnapshot`：回退前自动存一份当前状态，文件逐字节回到快照，响应 `restored_seq / before_seq / file_count` |
| `POST /api/playtests` `{ fun, minutes, stuck, bored, wish, note, build_label }` | 调 `appendPlaytestRecord`，返回 `playtest` 与 `compare { fun_before, fun_after, delta }` |
| `POST /api/launch` | 启动构建好的 exe（单实例；没有包时 409 + 一句人话），进程退出时记录结束时间与分钟数 |
| `GET /api/doctor` | 4 项人话自检：Node 环境 / Unity 编辑器 / 游戏工程 / 能运行的包 |
| `POST /api/inbox` `{ text, kind }` | 底部输入框与「让 AI 修」写进 `.game-harness/studio/inbox.jsonl` |
| `GET /api/shot?which=latest\|previous` | 截图原图（`image/png`） |

## 状态怎么算（都在 `lib/studio.mjs`）

- **阶段**：按事实/阶段点推导——能运行（正式运行任务最新一次通过且 exe 存在）→ 能玩了；内容文件存在 → 有内容了；G3 已通过或满 3 次「当前版本、≥3 分」试玩 → 好玩了；G5 已通过 → 可以分享了；否则刚起步。
- **已确认**：只看正式预设 `unity_compile / unity_editmode_tests / unity_playmode_tests / unity_build_windows` 的记录（编辑器桥的临时动作不算），按开始时间取最新。最新一次失败/超时才显示「出错」卡片。
- **截图**：`.game-harness/previews/*.png` + `docs/screenshots/*.png`，按修改时间从新到旧，第 1 张=最新、第 2 张=上一版。
- **回到上一版**：有 ≥2 个版本时 = 上一个版本的 `snapshot_id`；否则退到倒数第 2 份快照；都不满足时按钮禁用。

## 真实输出（`examples/survivor-slice`）

```
$ node bin/game-harness.mjs studio --workspace examples\survivor-slice --no-open
studio 已启动：http://127.0.0.1:55783/

GET /api/state（节选）
{"stage":"有内容了","confidence":[["能编译",true],["测试 13/13",true],["能打包",true],["截图已看",true]],
 "shots":{"latest":"/api/shot?which=latest&v=1798040770017","previous":"/api/shot?which=previous&v=1798040762190","count":3}}
GET /api/doctor → [["Node 环境",true],["Unity 编辑器",true],["游戏工程",true],["能运行的包",true]]
```

无头浏览器 1280×900 截图人工看过：标题区、阶段点（有内容了 高亮）、升级三选一大图、「这一轮改了什么」、三个按钮、已确认四项、快捷词与输入框排版正常。

## 验证

```powershell
npm run check   # 含 lib/studio.mjs、lib/studio-page.mjs
npm test        # 81/81 通过，其中 6 条 studio 测试：
#   studio: page speaks plain language with no internal jargon and every block exists
#   studio: state reflects versions, playtests, confidence, errors and screenshots
#   studio: restore API puts every file back to the snapshot state
#   studio: playtest API writes playtests.json and reports comparison with the previous one
#   studio: launch times the game run and missing build gets a plain-language hint
#   studio: CLI studio command serves the page on 127.0.0.1 and stops when killed
```

页面文案测试用正则 `\b(job|gate|guided|free|bridge|evidence|p0)\b|阶段门|垂直切片`（忽略大小写）和 `\bG[0-5]\b` 断言页面 HTML 不出现内部术语。

## 边界（v1 没做的）

- `发给朋友` 只是占位按钮；底部输入与「让 AI 修」只写收件箱文件，studio 本身不含 AI，由下一轮代理读取。
- 试玩固定启动 `UnityProject/Builds/Windows/GameHarness.exe`，不支持自定义路径/多平台；同一时间只跑一局。
- 截图按修改时间排序，没有和版本记录绑定；「上一版」是次新的一张图。
- 服务只监听 127.0.0.1、无登录；回退/试玩只应单人在本机使用。
- 真人多轮试玩（≥3 人 × 10 分钟）仍未验证：`playtests.json` 为空，页面上的试玩分数要等真人点过才有。