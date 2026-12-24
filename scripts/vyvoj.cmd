@echo off
setlocal
cd /d "%~dp0.." || exit /b 1
node scripts/build-preview.js && node scripts/check-public.js --preview && python scripts/local-server.py build/preview --port 8766
if errorlevel 1 pause
