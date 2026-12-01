@echo off
rem Doble clic: arranca el servidor de DashBoardTelco y abre la pagina en el navegador.
rem Si ya estaba en marcha, solo abre la pagina (nunca arranca un segundo servidor ni para el que hay).
rem Para pararlo, cierra esta ventana (o Ctrl+C dentro de ella).
setlocal
title DashBoardTelco
if "%PORT%"=="" set "PORT=3000"
set "URL=http://localhost:%PORT%/"

where node >nul 2>nul
if errorlevel 1 (
  echo No se encuentra Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo.
  pause
  exit /b 1
)

rem Ya en marcha: solo abrir la pagina
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:%PORT%/' | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  start "" "%URL%"
  exit /b 0
)

rem Abre el navegador en cuanto el servidor responda (hasta 15 s), sin bloquear esta ventana
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 60; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:%PORT%/' | Out-Null; Start-Process '%URL%'; break } catch { Start-Sleep -Milliseconds 250 } }"

echo DashBoardTelco en %URL%
echo Cierra esta ventana para pararlo.
echo.
rem El vault (las notas) vive fuera del repositorio; DBT_VAULT lo indica al servidor
if "%DBT_VAULT%"=="" set "DBT_VAULT=C:\Vault"
cd /d "%~dp0..\server"
node server.js
if errorlevel 1 pause
