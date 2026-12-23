@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
title Game Harness 启动器

rem ===== 下面三行必须与 runtime/manifest.json 的 node 段一致（单测会核对）=====
set "NODE_VERSION=v22.23.2"
set "NODE_MSI_URL=https://nodejs.org/dist/v22.23.2/node-v22.23.2-x64.msi"
set "NODE_MSI_SHA256=ce9572ae220c345fbae2340bbb4d084e8ca5e0fe093ee7067d43094ae23be989"
rem ================================================================

set "HERE=%~dp0"
set "CORE=%~dp0launcher-core.mjs"
set "SIMULATE_NO_NODE="
echo %* | findstr /C:"--simulate-no-node" >nul && set "SIMULATE_NO_NODE=1"
if defined SIMULATE_NO_NODE goto :simulate_node

where node >nul 2>nul
if errorlevel 1 goto :need_node

node "%CORE%" %*
if errorlevel 1 (
  echo.
  echo 启动器出错了，按任意键关闭。
  pause >nul
)
goto :eof

:simulate_node
echo == Game Harness 启动器（演练：模拟电脑上还没有安装 Node）==
where node >nul 2>nul
if errorlevel 1 goto :need_node
node "%CORE%" bootstrap-node %*
if errorlevel 1 pause >nul
goto :eof

:need_node
echo == Game Harness 启动器 ==
echo 这台电脑还没有安装 Node.js（装好之后，双击这里就能一步步准备游戏环境）。
echo.
echo 我可以从 Node.js 官网下载官方的 %NODE_VERSION% 安装包（约 30MB），
echo 先核对文件指纹（sha256）没错，再打开安装程序（会弹一次管理员确认）。
echo.
if defined SIMULATE_NO_NODE (
  echo 演练模式：跳过确认，直接下载并校验；校验通过后调用 msiexec 静默安装。
) else (
  choice /c YN /m "现在自动下载并安装吗（Y=自动装，N=打开官网自己装）"
  if errorlevel 2 goto :open_node_page
)
set "MSI=%TEMP%\node-%NODE_VERSION%-x64.msi"
echo 正在下载：%NODE_MSI_URL%
curl.exe -L --fail --silent --show-error -o "%MSI%" "%NODE_MSI_URL%"
if errorlevel 1 goto :download_failed
echo 正在核对文件指纹……
powershell -NoProfile -Command "if ((Get-FileHash -Algorithm SHA256 -LiteralPath '%MSI%').Hash.ToLower() -ne '%NODE_MSI_SHA256%') { exit 1 }"
if errorlevel 1 goto :hash_failed
echo 核对通过，正在安装（如果弹出管理员确认请点“是”）……
msiexec /i "%MSI%" /qb /norestart
if errorlevel 1 goto :install_failed
echo.
echo 安装好了。正在重新打开启动器……
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo 请关掉这个窗口，再双击一次 GameHarnessLauncher.cmd。
  pause >nul
  goto :eof
)
node "%CORE%" %*
if errorlevel 1 pause >nul
goto :eof

:open_node_page
start "" "https://nodejs.org/zh-cn/download"
echo 已打开 Node.js 官网。装好 Node 之后，重新双击 GameHarnessLauncher.cmd 就行。
pause >nul
goto :eof

:download_failed
echo 下载没成功（可能是网络不通）。可以重新双击启动器，选 N 去官网手动安装。
pause >nul
goto :eof

:hash_failed
echo 文件指纹对不上，已停止安装（没有运行安装包）。请稍后重试，或去官网手动安装。
pause >nul
goto :eof

:install_failed
echo 安装程序没有成功（可能需要管理员权限）。可以稍后去 Node.js 官网手动安装。
pause >nul
goto :eof