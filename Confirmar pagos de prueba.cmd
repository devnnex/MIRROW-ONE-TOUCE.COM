@echo off
setlocal
cd /d "%~dp0"
set "NODE=node"
if exist ".runtime\node.exe" set "NODE=.runtime\node.exe"
echo Mirrow - Consulta de pagos en el sandbox de Wompi.
echo Cierra esta ventana para detener la consulta auxiliar.
"%NODE%" --env-file=.env scripts/sandbox-sync.js --watch
if errorlevel 1 pause
