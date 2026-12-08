@echo off
setlocal
cd /d "%~dp0"

set "NODE_BIN="
for /f "delims=" %%I in ('where node 2^>nul') do (
  if not defined NODE_BIN set "NODE_BIN=%%I"
)

if not defined NODE_BIN (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"
)
if not defined NODE_BIN (
  if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_BIN=%LOCALAPPDATA%\Programs\nodejs\node.exe"
)

if not defined NODE_BIN (
  echo.
  echo [kana] Node.js 22+ was not found on this PC.
  echo Please install Node.js 22 LTS from https://nodejs.org and try again.
  echo.
  pause
  exit /b 1
)

"%NODE_BIN%" "scripts\launch.mjs" %*
set "EXIT_CODE=%ERRORLEVEL%"
if %EXIT_CODE% NEQ 0 (
  echo.
  echo [kana] Kana exited with an error ^(code %EXIT_CODE%^).
  pause
  exit /b %EXIT_CODE%
)
