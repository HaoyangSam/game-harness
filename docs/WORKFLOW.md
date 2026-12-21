# AI 开发工作流

## 每次会话开始

1. `game_project_get` 读取项目范围、阶段门、任务。
2. 如果返回 `NOT_FOUND`，先与用户确认游戏名、类型、核心循环，再 `game_project_init`。
3. G0 未通过时先 `game_engine_status`，不要写需要运行验证的代码。

## 一次只推进一个任务

```text
game_task_create（写清 acceptance）
→ game_task_update(status=doing)
→ 实现代码
→ game_preset_run(unity_compile / unity_editmode_tests)
→ game_job_status → game_job_log
→ 成功：game_task_update(evidence="job-xxx passed ...", status=done)
→ 失败：继续修；修不了：status=blocked + note 写清需要人类做什么
```

规则：

- 没有 job id 和日志结论，任务不能标 `done`；
- 同时最多一个 `doing` 的 P0 任务；
- 当前 P0 没通过编译/测试前不新增机制；
- 机制上限 3 个；G3 前只使用占位美术。

## 阶段门

| 门 | 名称 | 通过条件示例 |
| --- | --- | --- |
| G0 | 环境就绪 | `game_engine_status` 找到 Unity；用户已激活许可 |
| G1 | 垂直切片定义 | GDD 写完：1 个核心循环、≤3 个机制、胜负条件 |
| G2 | 核心循环可玩 | 编译 + EditMode 测试 job 通过，占位场景可运行 |
| G3 | 10 分钟切片 | 10–15 分钟可玩；`game_playtest_add` ≥ 5 次且有正面 fun 证据 |
| G4 | 内容管线 | 数据驱动扩展内容后自动测试仍通过 |
| G5 | 发布候选 | 构建成功、存档/设置检查、素材许可记录完成 |

## 美术与内容纪律

- 占位优先：Cube / Sphere / 纯色 / 程序化纹理 / UI 卡片；
- 可读性：颜色区分状态、形状区分类型、文字解释规则；
- 外部素材先进 `docs/assets/ASSETS.md` 记录来源与许可；
- 不复制任何参考游戏的代码、素材、内部命名或界面。

## REA 的位置（可选）

当你想参考某个你**有权分析**的游戏时：

1. 用 REA 只研究一个具体系统/行为；
2. 产出行为规格、边界条件、黑盒验收用例；
3. 把规格转成 `docs/evidence/` 记录和自己项目里的测试题；
4. 不把反编译代码或素材直接放进项目。

## 人工检查点

- 需要安装软件、登录账号、下载大文件、接受许可时，AI 必须停下来说明；
- 每个阶段门通过前，由你确认游戏是否真的好玩，尤其是 G3。