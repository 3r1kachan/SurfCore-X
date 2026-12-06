@echo off
rem Start voxd-breeze (BreezeBlue TTS shim) in the background.
rem Logs: state\breeze-shim.log   Config: config.json socialV2.voice.tts.breeze
cd /d "%~dp0"
if not exist state mkdir state
node src\voxd-breeze.mjs --port 8767 >> state\breeze-shim.log 2>&1
