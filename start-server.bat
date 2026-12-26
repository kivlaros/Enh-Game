@echo off
rem Double-click this file to start the Card Game server on Windows.
chcp 65001 >nul
title Card Game Server
cd /d "%~dp0"

where bun >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Bun is not installed or not in PATH.
  echo Install Bun from https://bun.sh and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing server dependencies...
  call bun install
  if errorlevel 1 (
    echo [ERROR] bun install failed.
    pause
    exit /b 1
  )
)

echo [INFO] Starting server: ws://localhost:3000/game
echo [INFO] Press Ctrl+C to stop.
call bun run dev
if errorlevel 1 (
  echo [ERROR] Server stopped with an error.
  pause
)
