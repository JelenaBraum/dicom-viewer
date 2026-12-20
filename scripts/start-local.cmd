@echo off
where uv >nul 2>nul
if errorlevel 1 (
  echo Installing uv using the official installer...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
  if errorlevel 1 exit /b 1
)
set "PATH=%USERPROFILE%\.local\bin;%PATH%"
where uv >nul 2>nul
if errorlevel 1 (
  echo uv was not found after installation.
  exit /b 1
)
set "APP_DIR=%~dp0"
if not exist "%APP_DIR%index.html" set "APP_DIR=%~dp0.."
if exist "%APP_DIR%\package.json" set "APP_DIR=%APP_DIR%\dist"
if not "%~1"=="" set "APP_DIR=%~1"
uv run --script "%~dp0local-server.py" "%APP_DIR%"
