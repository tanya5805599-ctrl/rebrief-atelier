@echo off
chcp 65001 >nul
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 server.py --open
  goto end
)
where python >nul 2>nul
if not errorlevel 1 (
  python server.py --open
  goto end
)
echo 请先安装 Python 3.10 或以上版本：https://www.python.org/downloads/
echo 安装时勾选 Add python.exe to PATH。
:end
pause
