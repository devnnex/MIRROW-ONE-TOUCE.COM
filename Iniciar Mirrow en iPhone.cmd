@echo off
setlocal
cd /d "%~dp0"
set "NODE=node"
if exist ".runtime\node.exe" set "NODE=.runtime\node.exe"
set "NPM=npm.cmd"
if exist "%LOCALAPPDATA%\Programs\n8n-local\node-v24.24.0-win-x64\npm.cmd" set "NPM=%LOCALAPPDATA%\Programs\n8n-local\node-v24.24.0-win-x64\npm.cmd"
if not exist "iphone\node_modules\expo\bin\cli" (
  echo Preparando la version de prueba para iPhone...
  "%NPM%" --prefix iphone install --no-fund --no-audit
  if errorlevel 1 (
    echo No se pudo instalar la app de prueba. Revisa tu conexion.
    pause
    exit /b 1
  )
)
echo.
echo Mirrow iPhone de prueba
echo Instala Expo Go y usa la misma cuenta gratuita de Expo en Expo Go y Windows.
echo Mantén el iPhone y este equipo en la misma red Wi-Fi y escanea el QR cuando aparezca.
echo Mantén esta ventana abierta mientras pruebas Mirrow.
echo.
set "Path=%~dp0.runtime;%Path%"
"%NPM%" --prefix iphone start
if errorlevel 1 (
  echo.
  echo Expo se detuvo. Verifica la cuenta de Expo, la instalacion y la red Wi-Fi.
  pause
)
