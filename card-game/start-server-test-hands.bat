@echo off
rem Backward-compatible alias: starts the server in test mode with test hands.
chcp 65001 >nul
title Card Game Server (test hands)
echo [INFO] TEST_HANDS=1: each starting hand gets attacks, defenses and look cards.
call "%~dp0start-server-test.bat"
