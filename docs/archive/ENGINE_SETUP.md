# Unity 安装记录（已完成）

> 2026-12-23 更新：小白一键启动器 `launcher/GameHarnessLauncher.cmd` 已就位（见 `QUICKSTART.md`、`docs/launcher.md`）；安装引导与推荐版本以 `runtime/manifest.json` 为准（**Unity 6000.7.1f1**）。本文下面“下一步”里的 Unity 版本已统一写成 6000.7.1f1。
>
> 2026-12-21 更新：已安装 **Unity 6000.7.1f1**（`C:\Program Files\Unity\Hub\Editor\6000.7.1f1\Editor\Unity.exe`），`node scripts/doctor.mjs` 可识别；V0.3 真实 EditMode 测试 11/11、Windows x64 构建与 `-gh-smoke` 冒烟测试均已跑通。下面是 LTSC 安装记录与备用方案。

当前机器：Windows 10 IoT 企业版 LTSC（19044 / 21H2），i5-10400 / 16GB RAM / GT 730 2GB + UHD 630，C 盘剩余约 115GB。

## 已完成：Unity Hub 4.0.3 已安装

LTSC 没有 Microsoft Store / App Installer，直接双击 `.msix` 会失败；已用系统自带的 Windows PowerShell 5.1 离线安装：

```powershell
powershell.exe -NoProfile -Command "Add-AppxPackage -Path 'C:\Users\admin\Downloads\UnityHubSetup-x64.msix'"
```

- 安装位置：`C:\Program Files\WindowsApps\UnityTechnologies.UnityHub_4.0.3.65535_x64__2vrhnee42bhxm`
- 命令行入口：`C:\Users\admin\AppData\Local\Microsoft\WindowsApps\unityhub.exe`（即 `unityhub`）
- 已确认 Hub 可启动；`node scripts/doctor.mjs` 能识别到 Hub。

## 下一步（需要你在已打开的 Hub 窗口里操作）

1. **登录 / 注册 Unity 账号**，并在 License / 许可页激活免费的 **Personal** 许可。
2. 进入 **Installs → Install Editor**，选 **Unity 6000.7.1f1**（本仓库验证过的版本，与 `runtime/manifest.json` 一致）；若列表加载失败，见下方“备用方案”。
3. 模块保持默认即可：Windows 平台构建支持通常已内置在 Windows 版编辑器里，不需要 Android / iOS / WebGL / Documentation。若列表里单独出现 `Windows Build Support (Mono)` 可以勾选，没有也不用强求。
4. 安装位置保持默认（`C:\Program Files\Unity\Hub\Editor\<版本>\Editor\Unity.exe`）最省事。
5. 安装完成后在 `C:\Users\admin\Documents\game-harness` 运行：

```powershell
node scripts/doctor.mjs
```

期望输出包含：

```text
Unity：已找到 6000.7.1f1
- Unity Hub：C:\Users\admin\AppData\Local\Microsoft\WindowsApps\unityhub.exe
- 6000.7.1f1: C:\Program Files\Unity\Hub\Editor\6000.7.1f1\Editor\Unity.exe
```

## 备用方案：Hub 里下载不了编辑器

当前 Hub 日志里有一次拉取编辑器列表 TLS 握手失败（`tls handshake eof`），可能是网络/代理导致。如果 Hub 界面一直刷不出可安装版本或下载失败，可以直接走官方独立安装器，不依赖 Hub 下载：

1. 打开 Unity 下载存档：https://unity.com/releases/editor/archive
2. 筛出 **Unity 6000.7.1f1**（或更新的 Unity 6 版本），点 Downloads 列的 See all。
3. 在 **Manual installs → Windows** 下载 `UnitySetup64-<版本>.exe`（约 3–4 GB）。
4. 运行 `.exe` 安装器，默认会装到 `C:\Program Files\Unity <版本>\Editor\Unity.exe`。
5. 安装完成后先打开一次 Unity 编辑器，用 Unity 账号登录并激活 Personal 许可。
6. 回到 `C:\Users\admin\Documents\game-harness` 运行 `node scripts/doctor.mjs`；探测器已支持 `C:\Program Files\Unity <版本>\Editor\Unity.exe` 这种独立安装目录。

如果装了非默认路径，把 `Unity.exe` 的完整路径告诉我，或之后在 DSH 中用 `game_project_update` 写入 `editor_path`。

## 显卡与性能注意事项

GT 730 2GB 能跑 Unity 编辑器，但属于低端显卡：

- 项目目标用 2D / 轻量 3D、1280×720、Built-in 或 URP 2D；
- 关闭不必要的后处理、实时阴影和大场景；
- 若 Unity 启动报显卡/驱动错误，先更新 NVIDIA 驱动；
- 不必安装 Unity 的可选重型包，V0.2 只依赖 Test Framework。

## 还需要的小工具

DSH 插件管理器依赖 `pnpm`，本机当前没有。请运行：

```powershell
npm install -g pnpm
```

不需要现在安装 DSH 本体；等 Unity 就绪后我会用临时/项目环境继续验证并安装插件。