# 参与开发

## 环境

- Windows 10/11、Node 22.23.2、Unity 6000.7.1f1（真实 Unity 集成验证需要）。
- 仓库无第三方 npm 依赖；提交前在仓库根目录运行：

```powershell
npm run check
npm test
```

## 约定

- 提交前确保 `npm run check` 与 `npm test` 全部通过；不要通过修改无关断言掩盖失败。
- 文档、CLI 帮助、工具描述与 Studio 页面保持专业表述，不使用已清理的口语化旧词（完整禁用词表见 `tests/docs.test.mjs`）。
- 修改 `templates/` 下的 `HarnessBridge.cs` 时，同步更新 `examples/` 中活工程副本、桥版本号与 `lib/unity.mjs` 的 `MIN_BRIDGE_VERSION`，并运行同步测试。
- 不提交 `Library/`、`Temp/`、`Logs/`、`Builds/`、`node_modules/` 等运行产物；历史快照保持原样，不在清理任务中改动。
- 默认只提交代码与测试，不打 release 包；需要发布包时由维护者明确决定。
- 文档中的命令与工具名必须与 `bin/game-harness.mjs --help`、`lib/tools.mjs` 保持一致，`tests/docs.test.mjs` 会校验。

## 提交

使用简短、面向变更的提交信息（例如 `docs: ...`、`test: ...`、`chore: release 0.8.0 baseline`），一个主题一个提交。