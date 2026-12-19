@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
set "DM_NODE="
for %%N in (node.exe) do set "DM_NODE=%%~$PATH:N"
if defined DM_NODE (
  "%DM_NODE%" -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)" 2>nul
  if not errorlevel 1 goto ready
)
set "DM_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%DM_NODE%" (
  "%DM_NODE%" -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)" 2>nul
  if not errorlevel 1 goto ready
)
if exist "%~dp0Node.txt" (
  type "%~dp0Node.txt"
) else (
  echo Dragon Memory requires Node.js 24 or newer.
)
if "%~1"=="" pause
exit /b 1
:ready
if "%~2"=="" goto single
"%DM_NODE%" --no-warnings "%~dp0setup.mjs" recover "%~1" "%~2"
goto result
:single
"%DM_NODE%" --no-warnings "%~dp0setup.mjs" recover "%~1"
:result
set "DM_RESULT=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %DM_RESULT%
