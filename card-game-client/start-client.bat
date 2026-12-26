@echo off
rem Double-click this file to start the Card Game client on Windows.
chcp 65001 >nul
title Card Game Client
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js/npm is not installed or not in PATH.
  echo Install Node.js from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing client dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo [INFO] Starting client: http://localhost:5173
echo [INFO] Press Ctrl+C to stop.
call npm run dev
if errorlevel 1 (
  echo [ERROR] Client stopped with an error.
  pause
)
