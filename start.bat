@echo off
chcp 65001 >nul
cd /d "%~dp0backend"

node --version >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install it with:  winget install OpenJS.NodeJS.LTS
  echo or download LTS from https://nodejs.org  then run this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing backend packages...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

rem يعيد تشغيل السيرفر تلقائيًا لما يتغير أي ملف في src أو data
echo Lamma server: http://localhost:8080  (auto-restarts on changes, close this window to stop)
start "" http://localhost:8080
node --watch-path=src --watch-path=data src\server.js
pause
