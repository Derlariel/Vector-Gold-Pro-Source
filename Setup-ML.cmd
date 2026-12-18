@echo off
setlocal
cd /d "%~dp0"
echo Vector Model Lab - optional CPU models for Windows x64
echo Installs packages from PyPI into this project's .venv-ml only.
if exist ".venv-ml\Scripts\python.exe" goto install
where.exe uv.exe >nul 2>nul
if not errorlevel 1 (
  uv.exe venv --python 3.11 .venv-ml
  if not errorlevel 1 goto install
)
py -3.11 -m venv .venv-ml
if not errorlevel 1 goto install
py -3.12 -m venv .venv-ml
if errorlevel 1 goto fail
:install
where.exe uv.exe >nul 2>nul
if errorlevel 1 goto pip
uv.exe pip install --python ".venv-ml\Scripts\python.exe" --only-binary :all: -r requirements-ml.txt
if errorlevel 1 goto fail
goto verify
:pip
".venv-ml\Scripts\python.exe" -m pip install --only-binary=:all: -r requirements-ml.txt
if errorlevel 1 goto fail
:verify
node.exe ml-smoke.mjs
if errorlevel 1 goto fail
echo Ready. Open Vector, connect MT5 Demo, then run Model Lab.
pause
exit /b 0
:fail
echo Setup failed. Check the internet connection and Python 3.11 or 3.12 x64, or install uv.
echo Vector still works with the built-in models.
pause
exit /b 1
