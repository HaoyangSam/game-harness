# reference-js：REA 行为证据闭环探针

这个目录不是游戏工程，而是验证“REA 只做证据索引，AI/人写行为规格，验收用例验证行为”的合规探针：

1. `../reference-js` 是一个自建、可授权分析的纯 JavaScript 参考样本（回合制清层 + 三选一升级）。
2. 用 Game Harness 集成命令调用 REA 6.0.0，生成 `generated/evidence.json`、`generated/summary.json`、`generated/rea-summary.md`。
3. 根据摘要中的函数源位置，把可观察行为写成 `BEHAVIOR_SPEC.md`（只写行为，不抄源码/素材/命名）。
4. 用 `ACCEPTANCE_CASES.md` 与 `acceptance-cases.mjs` 对参考样本验证这些规则；同样的规格可直接交给 AI 在自有 Unity 工程里重新实现。

## 重新生成证据

在仓库根目录运行（需要本机 Node 能通过 npx 访问 npm 缓存或网络）：

```powershell
node bin/game-harness.mjs rea-analyze examples/probes/reference-js --authorized --output-dir examples/probes/reference-js-analysis/generated
```

`--authorized` 是显式声明：你拥有分析该参考程序的合法授权，且只用于提炼行为规格与验收用例。不要分析无权分析的第三方软件，也不要把 REA 用于绕过付费、会员、广告、DRM 或访问控制。

## 验证行为规格

```powershell
node examples/probes/reference-js-analysis/acceptance-cases.mjs
```

## 本机 REA 版本说明

- `rea-agents@6.0.0` 在本机 Node 22.23.2 下可完成 `analyze-javascript-application`（约 8 秒）。
- 本机实测 `rea-agents@6.5.0`、`6.7.0` 的 `rea doctor` 报 Windows 原生自检失败（私有对象 DACL 被拒绝访问），`7.x` 还要求更高的 Node 22 小版本；因此适配器默认锁定 `6.0.0`。
- 以后升级 Node 或修复该 Windows 自检后，可通过环境变量 `GAME_HARNESS_REA_PACKAGE` 指定新版本，并重新跑本探针验证。