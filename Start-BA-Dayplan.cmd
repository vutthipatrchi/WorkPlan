@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or later is required. Install Node.js, then run this file again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo Frontend build missing. Run npm install and npm run build first.
  pause
  exit /b 1
)
node --env-file-if-exists=.env backend\server.mjs
if errorlevel 1 pause
