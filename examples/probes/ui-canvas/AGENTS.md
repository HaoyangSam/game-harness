# AGENTS

<!-- GAME-HARNESS:START -->
# Game Harness 代理规则（自动维护）

当前模式：free。工具只做项目账本、证据记录与引擎执行，不限制代理的架构、功能范围或任务并行；阶段门、P0 上限和范围卡都是可选建议，强代理可以自由扩展、提前验证或跳过流程。注意：free 只放宽流程限制，任务标为 done 仍必须引用可回对的真实通过 job 证据。

1. 开始前先读取 `.game-harness/project.json` 与 `docs/design/GDD.md`；用 `game_project_get` 获取当前阶段门与任务。
2. 范围上限（1 个核心循环 + 最多 3 个机制，切片 5 分钟）是默认建议，不是能力上限；先把可玩闭环跑通，再按需要扩展。
3. 可用 `game_preset_run` 或 `game_custom_run` 执行任意编译、测试、构建命令并留下日志；也可以直接使用你自己的 shell 与文件工具。但把任务标为 done 仍必须引用真实通过、可由工具回查的 job 证据；没有 job id 不得声称“已完成/已通过”。
4. G3 通过前只使用占位美术是默认建议：几何体、纯色、程序化纹理、UI 卡片或许可清晰的 CC0 素材；如果你有明确的美术/玩法判断，可以自行选择，但记录来源与取舍。
5. 不复制任何参考游戏的源码、素材、内部命名或界面。REA 只用于你拥有或明确获授权的参考游戏，产物限于行为规格与验收用例。
6. 做不出来时把任务标为 `blocked` 并写清阻塞原因和下一步需要人类做的事，不要伪造日志或缩小验收标准。
7. 素材来源与许可记录在 `docs/assets/ASSETS.md`；设计取舍记录在 `docs/design/DECISIONS.md`；试玩记录用 `game_playtest_add`。
8. 操作 Unity 工程时优先用工具层：修改前 `game_unity_inspect`；查层级/列资源/创建场景对象、材质、预制体用 `game_unity_editor`；编译、测试、构建后用 `game_unity_diagnose` 读取文件/行号/错误码与失败测试。不要只靠读日志尾部猜错误。
<!-- GAME-HARNESS:END -->
