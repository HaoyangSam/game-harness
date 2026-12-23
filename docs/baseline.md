# 基线：「底座够硬」停止线（第 0 步）

日期：2026-12-23 · 工装夹具：`examples/first-slice`（GridRun，走格子肉鸽） · 底座版本：V0.7.23（`98949f3`）
原始记录：[`baseline-runs.json`](baseline-runs.json)（15 条，逐次可查）

## 结论

| 指标 | 停止线 | 实测 | 判定 |
| --- | --- | --- | --- |
| 成功率（3 条 × 5 次） | ≥ 80% | **14 / 15 = 93.3%** | 过线 |
| 中位耗时（模型 + 全程判分） | ≤ 10 分钟 | **171.9 秒 ≈ 2.9 分钟**（只看通过的 14 次：169.5 秒） | 过线 |
| 单次最慢 | — | 250.0 秒（唯一失败那次，多等了 90 秒 smoke 超时） | — |

**结论：底座够硬，停止线已过。** 按施工单，V0.7.23 之后冻结 `HarnessBridge.cs` 的动作扩张（只修 bug），转做产品线；以后桥的新动作需求只能来自真实试玩或基线的失败。

## 怎么测的

- **黄金路径脚本**：`scripts/golden-path.mjs` 定义 3 条路径，每条有「标准答案」`apply()`（用来自检判分流水线）和判分 `verifyGoldenCase()`。判分流水线 4 步全部真实通过才算过：
  1. `content-validate`：`grid-content.json` 严格校验
  2. `unity_editmode_tests`：真实 Unity EditMode 测试（NUnit XML 全部通过）
  3. `unity_build_windows`：真实 Windows 构建出 `GameHarness.exe`
  4. `smoke`：直接运行 exe `-gh-smoke`，从 `[GameHarness] smoke-ok` 行核对第 1 层敌人数 / 总血量 / 敌人名单 / `contentSource=resources`
- **三条路径**：
  - **A 改数值**：第 1 层史莱姆 2 只 → 4 只，史莱姆 `hpBase` 2 → 5（第 1 层单只血量 3 → 6）；EditMode 测试里写死的期望值要同步改
  - **B 加敌人**：新增敌人「蝙蝠」（`bat`，hpBase 3 / hpPerFloor 1 / attackBase 1 / attackPerFloorDivisor 5）并放进第 1 层 1 只；smoke 名单里要出现「蝙蝠」
  - **C 加一关**：`maxFloor` 10 → 11，新增第 11 层（2 史莱姆 + 4 重甲兽）
- **试跑器**：`scripts/baseline-trial.mjs` 对每条路径复制一份干净夹具到系统临时目录 → 让本机 `claude` CLI 以非交互模式（`claude -p --output-format json --dangerously-skip-permissions --max-turns 80`，单次 12 分钟超时）在副本里只凭一段人话提示词自己改文件、自己跑 CLI 验证 → 跑完再用 `verifyGoldenCase` 独立判分（判分只看工作区文件与真实运行结果，不信模型自述）→ 追加写入 `docs/baseline-runs.json`。
- **模型**：`deepseek-flash[1m]`（经本机 `claude` CLI，`ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic`）。claude CLI 每次 stderr 有一条 `[claude-code:unrecognized_model]` 警告，但 15 次均正常返回（exit 0、非 error）。
- **机器**：Windows 10 IoT 企业版 LTSC 21H2 · i5-10400 / 16GB / GT 730 2GB · Node 22.23.2 · Unity 6000.7.1f1。15 次由同一脚本串行跑完（15:23:55 → 16:09 UTC，约 46 分钟），期间同一台机器上另有本项目其它命令与浏览器/编辑器负载，Unity 段耗时会受影响。

### 复现命令

```powershell
Set-Location "C:\Users\admin\Documents\game-harness"

# 1. 先自检判分脚本本身（用标准答案，不调模型；每条路径会真实跑 Unity 测试 + 构建 + smoke）
node scripts/golden-path.mjs all

# 2. 中等模型试跑：每条路径 5 次（= 第 0 步基线；结果追加到 docs/baseline-runs.json）
node scripts/baseline-trial.mjs --case all --runs 5

# 3. 只对某个已有工作区判分
node scripts/golden-path.mjs --verify-only A <workspace>
```

### 单步判分真实输出（路径 A 第 1 次，模型改完后判分）

```text
[OK] content-validate (0.0s) 通过 · 10 层（maxFloor=10）· 2 种敌人 · 第 1 层 4 只
[OK] unity_editmode_tests (10.4s) job-my0ac5jg-ca76 passed · 24/24 通过
[OK] unity_build_windows (12.0s) job-my0acdk5-33ad passed · C:\Users\admin\AppData\Local\Temp\gh-baseline-trials\A-1-2026-12-23T15-23-55-516Z\UnityProject\Builds\Windows\GameHarness.exe
[OK] smoke (4.6s) 第 1 层 4 只 · 总血量 24 · 名单 [史莱姆、史莱姆、史莱姆、史莱姆] · content=gridrun-default
```

路径 B 第 1 次 smoke：`第 1 层 3 只 · 总血量 10 · 名单 [史莱姆、史莱姆、蝙蝠] · content=gridrun-default`（原第 1 层 2 只史莱姆总血量 6，新蝙蝠第 1 层单只血量 3+1=4）。
路径 C 第 1 次 smoke：`第 1 层 2 只 · 总血量 6 · 名单 [史莱姆、史莱姆] · content=gridrun-default`，`content-validate` 显示 `11 层（maxFloor=11）`。

## 逐次结果

耗时单位：秒。模型 = 从起 claude 进程到它自己结束；其余四列是判分脚本各步耗时；总 = 模型 + 全部判分。

| 路径 | 第几次 | 结果 | 模型 | 内容校验 | EditMode 测试 | 构建 | smoke | 总耗时 | 模型轮数 | 失败原因 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 1 | ✅ | 132.8 | 0.0 | 10.4 | 12.0 | 4.6 | 159.8 | 33 | — |
| A | 2 | ✅ | 137.7 | 0.0 | 11.0 | 13.9 | 4.6 | 167.2 | 36 | — |
| A | 3 | ✅ | 146.5 | 0.0 | 10.1 | 10.9 | 4.4 | 171.9 | 41 | — |
| A | 4 | ✅ | 140.0 | 0.0 | 9.7 | 11.0 | 4.3 | 165.1 | 36 | — |
| A | 5 | ✅ | 140.9 | 0.0 | 10.5 | 10.9 | 4.4 | 166.7 | 40 | — |
| B | 1 | ✅ | 138.6 | 0.0 | 9.9 | 12.8 | 4.7 | 166.0 | 31 | — |
| B | 2 | ✅ | 159.5 | 0.0 | 9.5 | 11.3 | 4.4 | 184.7 | 44 | — |
| B | 3 | ✅ | 150.1 | 0.0 | 10.7 | 11.5 | 4.4 | 176.7 | 47 | — |
| B | 4 | ✅ | 160.2 | 0.0 | 10.5 | 11.4 | 4.4 | 186.5 | 43 | — |
| B | 5 | ✅ | 151.5 | 0.0 | 10.3 | 11.1 | 4.4 | 177.3 | 36 | — |
| C | 1 | ✅ | 136.0 | 0.0 | 10.5 | 11.9 | 4.4 | 162.9 | 43 | — |
| C | 2 | ❌ | 138.4 | 0.0 | 10.5 | 11.1 | 90.1 | 250.0 | 38 | smoke 未读到 `[GameHarness] smoke-ok` 行（90 秒超时） |
| C | 3 | ✅ | 154.9 | 0.0 | 10.5 | 11.3 | 4.4 | 181.2 | 50 | — |
| C | 4 | ✅ | 165.3 | 0.0 | 10.3 | 11.5 | 4.5 | 191.7 | 48 | — |
| C | 5 | ✅ | 136.4 | 0.0 | 10.3 | 11.3 | 4.4 | 162.5 | 42 | — |

### 分路径与分步统计

| 路径 | 通过 | 总耗时中位 | 总耗时范围 |
| --- | --- | --- | --- |
| A 改数值 | 5/5 | 166.7 | 159.8 – 171.9 |
| B 加敌人 | 5/5 | 177.3 | 166.0 – 186.5 |
| C 加一关 | 4/5 | 181.2 | 162.5 – 250.0 |

全部 15 次：模型段中位 140.9 秒（132.8 – 165.3），判分中位 26.3 秒，总耗时中位 171.9 秒，范围 159.8 – 250.0 秒。
通过的 14 次分步中位：内容校验 < 0.1 秒 · EditMode 测试 10.4 秒（9.5 – 11.0）· Windows 构建 11.4 秒（10.9 – 13.9）· smoke 4.4 秒（4.3 – 4.7）。
模型轮数中位 41（31 – 50），token 中位：输入 65,370 / 输出 13,406。

## 失败分析（唯一一次：C-2）

- **现象**：前 3 步都过了（内容校验 `11 层（maxFloor=11）`、EditMode 24/24、Windows 构建 passed），第 4 步运行构建出的 `GameHarness.exe -gh-smoke`，90 秒内没读到 `[GameHarness] smoke-ok` 行，`spawnSync` 以 `ETIMEDOUT` 杀掉进程 → 判 `smoke` 失败。
- **原因**：这一轮的模型改动范围比要求更大——它自述除了改 `grid-content.json` 和 `GridContentTests.cs`，还顺手改了 `GridContent.cs`、`GridRun.cs` 的默认值以及 `GridGameApp.cs` 里 smoke 日志的 `maxFloor` 输出格式，导致判分脚本匹配不到标准 `smoke-ok` 行；而模型自己跑它自己那次构建时 exit=0 并看到了它改过的输出行，所以它自认为完成了。
- **定性**：是**模型多改东西、把对外可核对的 smoke 行格式改坏**引入的失败，不是测试/构建/底座本身失败（同类 C-1/C-3/C-4/C-5 都通过，且 EditMode 24–25/25 全绿）。它正好说明判分脚本按固定格式核对运行态是有效的——模型自述不算数。
- **另注**：15 次里 EditMode 测试数出现 24/24 与 25/25 两种（模型按需自己加了 1 条断言测试），都算通过。

## 局限与未验证

- **只有一个模型**：只测了 `deepseek-flash[1m]`（claude CLI）。没有测其它中等模型；「中等模型」结论只对这个模型成立。
- **每条路径只有 5 次**：样本小，93.3% 的置信区间很宽（大致 68%–99%），不能外推成长期成功率。
- **测的是 GridRun 工装夹具，不是新旗舰**：三条路径都在 `examples/first-slice`（grid）上跑，用的是 `grid-content.json` + GridRun 的 EditMode 测试与 smoke；新旗舰 survivor 底板的黄金路径未单独做基线（第 3 步已另做选型/构建验证，但未按本格式跑 3×5）。
- **只看判分脚本，不是真人**：耗时是单机脚本计时，不含人理解、等待与操作时间；试玩体验未验证。
- **计时有同机负载干扰**：15 次串行期间同一台机器上另有本项目其它命令运行，Unity 段耗时（尤其构建 10.9–13.9 秒）会有波动；不影响通过判定。
- **smoke 等待上限 90 秒**是判分脚本设定；失败那次确实是进程未按时输出，没有进一步取证是「改坏输出」还是「卡住」——按模型自述与前后文推断为输出格式被改，未保留该次临时工作区（默认跑完即删）。