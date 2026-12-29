@echo off
REM RALLYGON — one-click browser play (Windows).
REM Double-click this file: starts a local server and opens the game.
REM Do NOT open index.html directly — browsers block ES modules on file://.
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
node tools\serve.mjs --open
pause
