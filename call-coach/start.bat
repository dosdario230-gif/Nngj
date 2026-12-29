@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Install the LTS version from https://nodejs.org then run this again.
  pause
  exit /b 1
)
if not exist .env (
  copy .env.example .env >nul
  echo Paste your two keys into the window that opens, save it, then close it.
  notepad .env
)
if not exist node_modules (
  echo Installing, first time only...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet connection and run this again.
    pause
    exit /b 1
  )
)
set OPEN_BROWSER=1
node server.js
pause
