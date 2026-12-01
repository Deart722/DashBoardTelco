#!/bin/sh
# Arranca el servidor de DashBoardTelco y abre la página en el navegador (Linux y macOS).
# Si ya estaba en marcha, solo abre la página. Para pararlo: Ctrl+C.
PORT="${PORT:-3000}"
URL="http://localhost:$PORT/"
abrir() { if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1; else open "$URL"; fi; }
command -v node >/dev/null 2>&1 || { echo "No se encuentra Node.js. Instálalo desde https://nodejs.org"; exit 1; }
if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then abrir; exit 0; fi
( i=0; while [ $i -lt 60 ]; do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && { abrir; break; }; sleep 0.25; i=$((i+1)); done ) &
cd "$(dirname "$0")/../server" && PORT="$PORT" DBT_VAULT="${DBT_VAULT:-$HOME/Vault}" exec node server.js
