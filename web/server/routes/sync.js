// Aviso de sincronización con GitHub: lee web/.sync/estado.json (lo escribe tools/sincronizar-notas.ps1) y expone solo un resumen.
// Nunca devuelve rutas ni lista .sync/ (la web solo sirve public/). Sin archivo: estado neutro { existe: false }.
const fs = require("node:fs");
const path = require("node:path");
const { SYNC } = require("../config");
const { responder } = require("../lib/http");

const ESTADO = path.join(SYNC, "estado.json");
const corto = (s, n) => String(s ?? "").slice(0, n);

function resumen() {
  let o;
  try { o = JSON.parse(fs.readFileSync(ESTADO, "utf8").replace(/^﻿/, "")); }
  catch { return { existe: false }; } // sin archivo o ilegible
  if (!o || typeof o !== "object") return { existe: false };
  return { existe: true, fecha: corto(o.fecha, 32), resultado: corto(o.resultado, 16), mensaje: corto(o.mensaje, 300) };
}

module.exports = [
  { metodo: "GET", ruta: "/api/sync", manejar: (req, res) => responder(res, 200, resumen()) },
];
