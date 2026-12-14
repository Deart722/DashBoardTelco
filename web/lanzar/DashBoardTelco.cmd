@echo off
rem Doble clic: arranca el servidor de DashBoardTelco y abre la pagina en el navegador.
rem Si ya estaba en marcha, solo abre la pagina (nunca arranca un segundo servidor ni para el que hay).
rem Puerto: 3000; si otro programa lo ocupa (por ejemplo Localcast), 3050. Con PORT definido, solo ese.
rem Para pararlo, cierra esta ventana (o Ctrl+C dentro de ella).
setlocal
title DashBoardTelco

where node >nul 2>nul
if errorlevel 1 (
  echo No se encuentra Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo.
  pause
  exit /b 1
)

rem Elige el puerto con puerto.ps1: "abierto" si DashBoardTelco ya esta en marcha, "libre" u "ocupado"
set "PEDIDO=%PORT%"
set "ESTADO="
set "ARGUMENTOS="
if not "%PEDIDO%"=="" set "ARGUMENTOS=-Puertos %PEDIDO%"
for /f "tokens=1,2" %%A in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0puerto.ps1" %ARGUMENTOS%') do (
  set "PORT=%%A"
  set "ESTADO=%%B"
)
if "%ESTADO%"=="ocupado" (
  if "%PEDIDO%"=="" (echo Los puertos 3000 y 3050 los usan otros programas. Cierra uno y vuelve a abrir este archivo.) else (echo El puerto %PEDIDO% lo usa otro programa. Cierralo o cambia PORT.)
  pause
  exit /b 1
)
if not "%ESTADO%"=="abierto" if not "%ESTADO%"=="libre" (
  echo No se pudo comprobar el puerto.
  pause
  exit /b 1
)
set "URL=http://localhost:%PORT%/"

rem Ya en marcha: solo abrir la pagina
if "%ESTADO%"=="abierto" (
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
