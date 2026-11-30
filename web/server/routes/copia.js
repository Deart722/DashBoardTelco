// Aviso de copia de seguridad: lee web/.copias/estado.json (lo escribe copia/copia-vault.ps1) y expone solo un resumen.
// Nunca devuelve rutas ni lista .copias/ (la web solo sirve public/).
const fs = require("node:fs");
const path = require("node:path");
const { BASE } = require("../config");
const { responder } = require("../lib/http");

const ESTADO = path.join(BASE, "web", ".copias", "estado.json");
const corto = (s, n) => String(s ?? "").slice(0, n);

function resumen() {
  let o;
  try { o = JSON.parse(fs.readFileSync(ESTADO, "utf8").replace(/^﻿/, "")); }
  catch { return { existe: false }; } // sin archivo o ilegible
  if (!o || typeof o !== "object") return { existe: false };
  const f = new Date(String(o.fecha ?? "").replace(" ", "T")); // «AAAA-MM-DD HH:mm:ss», hora local
  const dias = Number.isNaN(f.getTime()) ? null : Math.max(0, Math.floor((Date.now() - f.getTime()) / 86400000));
  return { existe: true, fecha: corto(o.fecha, 32), resultado: corto(o.resultado, 16), mensaje: corto(o.mensaje, 300), dias };
}

module.exports = [
  { metodo: "GET", ruta: "/api/copia", manejar: (req, res) => responder(res, 200, resumen()) },
];
