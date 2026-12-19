@echo off
setlocal
cd /d "%~dp0"
set "EDITOR=%ProgramFiles%\MetaTrader 5\MetaEditor64.exe"
if not "%~1"=="" set "EDITOR=%~f1"
if not exist "%EDITOR%" (
 echo MetaEditor64.exe not found. Pass its full path as the first argument.
 exit /b 1
)
if not exist "VectorSafetyFeed.mq5" exit /b 1
set "OUT=%CD%\VectorSafetyFeed.ex5"
set "LOG=%CD%\safety-compile-%RANDOM%.log"
set "BEFORE="
if exist "%OUT%" for /f "delims=" %%a in ('powershell.exe -NoProfile -Command "(Get-Item -LiteralPath $env:OUT).LastWriteTimeUtc.Ticks"') do set "BEFORE=%%a"
start "" /wait "%EDITOR%" /compile:"%CD%\VectorSafetyFeed.mq5" /log:"%LOG%"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; if (-not (Test-Path -LiteralPath $env:OUT)) {exit 1}; $f=Get-Item -LiteralPath $env:OUT; if ($f.Length -lt 1 -or $f.LastWriteTimeUtc.Ticks.ToString() -eq $env:BEFORE) {exit 1}"
if errorlevel 1 (
 echo No new EX5 was verified. Inspect "%LOG%" or compile with F7 in MetaEditor.
 exit /b 1
)
echo Compiled "%OUT%". Copy it into the Demo terminal's MQL5\Experts folder.
echo Attach VectorSafetyFeed in place of VectorDemoFeed, one feed only.
endlocal
