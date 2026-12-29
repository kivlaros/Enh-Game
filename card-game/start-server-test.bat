@echo off
rem Double-click to start the Card Game server in test mode (TEST_HANDS=1).
chcp 65001 >nul
title Card Game Server (test mode)
set TEST_HANDS=1
echo [INFO] TEST_HANDS=1: test hands include attacks, defenses and look cards.
echo [INFO] Wizard, Acid Dragon and Utorelyy Orzhenosts are in every starting hand.
call "%~dp0start-server.bat"
