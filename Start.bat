@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 22 or newer and run this file again.
  pause
  exit /b 1
)
set "VETO_OPEN_BROWSER=1"
node server.mjs
if errorlevel 1 pause
