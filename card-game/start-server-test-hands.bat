@echo off
rem Double-click to start the server with test starting hands (attack + defense).
chcp 65001 >nul
title Card Game Server (test hands)
set TEST_HANDS=1
echo [INFO] TEST_HANDS=1: each starting hand gets attack and defense cards.
call "%~dp0start-server.bat"
