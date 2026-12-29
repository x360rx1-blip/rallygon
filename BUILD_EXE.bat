@echo off
REM RALLYGON — one-click Windows EXE build (Windows).
REM Double-click this file: installs dependencies, builds dist-exe\RALLYGON.exe.
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
call npm install
if errorlevel 1 (
  echo npm install FAILED. Check your internet connection and run this file again.
  pause
  exit /b 1
)
call npm run dist:win
if exist "dist-exe\RALLYGON.exe" (
  echo.
  echo DONE: dist-exe\RALLYGON.exe — double-click it to play, no internet needed.
  start dist-exe
) else (
  echo BUILD FAILED. Scroll up for the error text.
)
pause
