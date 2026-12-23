@echo off
setlocal
cd /d "%~dp0"
set "NODE=node"
if exist ".runtime\node.exe" set "NODE=.runtime\node.exe"
if not exist "dist\site\main.js" (
  echo Instala Node.js 24 y ejecuta npm ci seguido de npm run build.
  pause
  exit /b 1
)
echo Mirrow - Mantener esta ventana abierta mientras se usa el servidor local.
"%NODE%" --env-file-if-exists=.env server/start.js --open
if errorlevel 1 pause
