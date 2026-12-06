@echo off
cd /d "%~dp0.."
node "%~dp0..\src\bridge.js" >> "%~dp0..\state\bridge.log" 2>&1
