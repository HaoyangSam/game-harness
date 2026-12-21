# Unity 安装指引（需要你操作）

当前机器状态：Windows，i5-10400 / 16GB RAM / GT 730 2GB + UHD 630，C 盘剩余约 115GB。没有检测到 Unity Hub 或 Unity 编辑器。

## 安装步骤

1. 打开 Unity 官网下载并安装 **Unity Hub**：
   - https://unity.com/download
   - 国内网络如访问困难，可使用 Unity 中国官网的下载入口。
2. 启动 Unity Hub，登录或注册 Unity 账号。
3. 激活免费的 **Personal** 许可（Hub 左侧 License / 许可）。
4. 安装编辑器：
   - 首选 **Unity 6 LTS**（6000.x LTS）。如果安装包过大、启动异常或显卡不兼容，再选 **Unity 2022.3 LTS**。
   - 安装位置保持默认（`C:\Program Files\Unity\Hub\Editor\<版本>\Editor\Unity.exe`）最省事。
   - 模块**只勾选 Windows Build Support (Mono)**；不要勾 Android、iOS、WebGL、Documentation，节省时间和空间。
5. 安装完成后回到 `C:\Users\admin\Documents\game-harness` 运行：

```powershell
node scripts/doctor.mjs
```

期望输出包含：

```text
Unity：已找到 6000.x.x
- Unity Hub：C:\Program Files\Unity Hub\Unity Hub.exe
- 6000.x.x: C:\Program Files\Unity\Hub\Editor\6000.x.x\Editor\Unity.exe
```

## 如果安装了非默认路径

把 `Unity.exe` 的完整路径告诉我，或之后在 DSH 中用 `game_project_update` 写入 `editor_path`。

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