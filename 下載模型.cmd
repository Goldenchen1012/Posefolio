@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0" || goto failed
set "PYTHONUTF8=1"
set "PY=python"
echo Posefolio v0.2.0  ^|  本機模型下載與檢查
echo 請先關閉姿勢庫。已通過檢查的檔案會保留，缺少的檔案會自動下載。
echo 首次下載約 1.6 GB。這個工具不會讀取或傳送圖庫照片。
echo.
if exist "python\python.exe" (
  set "PY=python\python.exe"
  goto download
)
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
"%PY%" -c "import requests" >nul 2>&1
if not errorlevel 1 goto download
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if not exist ".venv\Scripts\python.exe" goto failed
set "PY=.venv\Scripts\python.exe"
"%PY%" -m pip install "requests>=2.32,<3"
if errorlevel 1 goto failed
:download
"%PY%" -B -X utf8 -u setup_vision.py
if errorlevel 1 goto failed
echo.
echo 模型與執行檔均已通過檢查。請雙擊「啟動姿勢庫.cmd」。
pause
exit /b 0
:failed
echo.
echo 安裝未完成。請確認已完整解壓縮、網路可用且磁碟空間足夠。
echo 若下載中斷，請再執行本檔。若檔案校驗失敗，請參考「安裝及使用說明.txt」。
pause
exit /b 1
