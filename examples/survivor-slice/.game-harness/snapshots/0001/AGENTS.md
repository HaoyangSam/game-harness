# AGENTS

<!-- GAME-HARNESS:START -->
# Game Harness 代理规则（自动维护）

当前模式：guided。按阶段门与范围卡推进；一次只做一个 P0 任务，先证明核心循环再扩展。

1. 开始前先读取 `.game-harness/project.json` 与 `docs/design/GDD.md`；用 `game_project_get` 获取当前阶段门与任务。
2. 一次只做一个 P0 任务；当前 P0 未通过编译/测试前，不新增玩法机制。范围上限：1 个核心循环 + 最多 3 个机制，切片目标 10 分钟。
3. 机制实现后必须通过 `game_preset_run` 启动编译或测试，再用 `game_job_status` / `game_job_log` 读取真实结果。没有 job id 或日志证据，不许把任务标为 done，不许声称“已完成/已通过”。
4. G3 通过前只使用占位美术是默认建议：几何体、纯色、程序化纹理、UI 卡片或许可清晰的 CC0 素材；如果你有明确的美术/玩法判断，可以自行选择，但记录来源与取舍。
5. 不复制任何参考游戏的源码、素材、内部命名或界面。REA 只用于你拥有或明确获授权的参考游戏，产物限于行为规格与验收用例。
6. 做不出来时把任务标为 `blocked` 并写清阻塞原因和下一步需要人类做的事，不要伪造日志或缩小验收标准。
7. 素材来源与许可记录在 `docs/assets/ASSETS.md`；设计取舍记录在 `docs/design/DECISIONS.md`；试玩记录用 `game_playtest_add`。
8. 操作 Unity 工程时优先用工具层：修改前 `game_unity_inspect`；查层级/列资源/创建场景对象、材质、预制体用 `game_unity_editor`；编译、测试、构建后用 `game_unity_diagnose` 读取文件/行号/错误码与失败测试。不要只靠读日志尾部猜错误。
<!-- GAME-HARNESS:END -->
