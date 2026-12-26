@echo off
cd /d "%~dp0"
set "N=node"
if exist node.exe set "N=node.exe"
if not exist node.exe where node >nul 2>nul || (echo Node.js was not found. See "Run it on your own PC" in README.md. & pause & exit /b)
start "" http://localhost:3000
"%N%" server.js
pause
