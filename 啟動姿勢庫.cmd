@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
if exist "python\python.exe" set "PY=python\python.exe"
"%PY%" -c "import flask,numpy,onnxruntime,requests,PIL; from importlib.metadata import version; assert tuple(map(int, version('Flask').split('.')[:2]))>=(3,1)" >nul 2>&1
if not errorlevel 1 goto run
if exist "python\python.exe" goto failed
echo Setting up a local Python environment for Posefolio...
python -m venv .venv
if errorlevel 1 goto failed
set "PY=.venv\Scripts\python.exe"
"%PY%" -m pip install -r requirements.txt
if errorlevel 1 goto failed
:run
echo Starting Posefolio. Keep this window open while using the library.
"%PY%" -X utf8 -B app.py --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start Posefolio. Extract the whole ZIP and check the Windows x64 Visual C++ runtime.
pause
exit /b 1
