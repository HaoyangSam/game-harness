# 按我说的改一轮

工作区（绝对路径）：C:\Users\admin\Documents\game-harness\examples\tower-slice
底板：塔防切片（tower）

只允许修改本工作区内的文件；禁止修改工作区之外的任何文件（包括 Game Harness 工具仓库的 docs、lib、templates 等）。

你是这个游戏的开发 AI。这一轮请按 Studio 的收件箱和试玩反馈自动改一轮，不要反问用户，直接动手。

## 第一步：先读 round brief
如果你有 game-harness 的 MCP 工具（服务名 game-harness），请直接调用 MCP 工具完成这一轮：game_round_brief → 改一轮（game_tune_wave / game_add_tower，或 CLI intent / module）→ game_tower_sim → game_version_add → game_inbox_done；有 MCP 时不要改用 shell 手敲同名 CLI。
如果没有 MCP 工具，先执行下面的命令（如果当前目录不是 Game Harness 仓库根，用第二条绝对路径命令）：

    node bin/game-harness.mjs round brief --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice"
    node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs round brief --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice"

也可以调用 MCP 工具 game_round_brief。读清楚：未处理的收件箱条目、当前版本号与摘要、最新试玩四问、机器人 sim 结果（含 fresh）和 stale 状态。

## 第二步：按 brief 改这一轮
- （当前未处理条目：ib-1） 只做这一轮最值得改的一件事。
- 优先用现成的稳定入口（改完会自动做快照、校验、测试、打包、截图）：MCP 工具 game_add_tower / game_tune_wave（塔防），没有 MCP 时用：
    node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs intent add_tower --json '<参数JSON>' --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice"（tune_wave 同理，C:\Users\admin\Documents\game-harness\bin\game-harness.mjs 是仓库 bin/game-harness.mjs 的绝对路径）
    node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs module ... --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice"
- 也允许直接改工作区里的文件；改完必须做对应验证（测试、打包、机器人试跑等按需）。
- 如果改了游戏内容（塔防是 tower-content.json），必须重新跑一次机器人试跑（MCP game_tower_sim 或 CLI game-harness tower-sim --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice"），让 sim 结果重新对应当前内容（fresh=true）。
- 禁止修改验收门槛（idle 必须 0 胜、smart 胜率 ≥0.8、normal 胜率 < smart 胜率），禁止改测试断言或绕过检查；做不到就如实留下说明。

## 第三步：收尾（必须做）
1. 写版本摘要（版本号必须 +1）：
    MCP 工具 game_version_add { workspace, title, summary }；没有 MCP 时用：
    node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs version add --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice" --title "第N版：<标题>" --summary "<一句话说清这一轮改了什么>"
2. 把这一轮处理过的收件箱条目标为 done（只追加 done 标记，不删原始记录）：
    MCP 工具 game_inbox_done { workspace, ids: [<处理过的收件箱 id...>] }；没有 MCP 时用：
    node C:\Users\admin\Documents\game-harness\bin\game-harness.mjs round done --workspace "C:\Users\admin\Documents\game-harness\examples\tower-slice" <处理过的收件箱 id...>
    如果 brief 显示没有未处理条目，就跳过这一条；不要编造 id。
3. 最后用一句话总结这一轮改了什么（并注明你调用了哪些工具）。

不要把临时文件留在工作区；不要修改 docs 里写死的验收门槛。
