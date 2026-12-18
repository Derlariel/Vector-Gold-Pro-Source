@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
 echo Node.js 24 is required. https://nodejs.org/
 pause
 exit /b 1
)
set "PORT=4147"
echo Vector Free - local paper trading only
echo Open http://127.0.0.1:4147/ and keep this window open.
echo Use Ctrl+C to stop.
node.exe --env-file-if-exists=.env server.mjs
if errorlevel 1 pause
endlocal
