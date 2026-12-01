// Ayudas HTTP: errores con código, respuestas JSON, lectura del cuerpo y archivos estáticos.
const fs = require("node:fs");
const path = require("node:path");
const { HOSTS, PUBLIC } = require("../config");
const { ErrorNota } = require("../../public/js/nucleo/error.js");

const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
const MAX_JSON = 100 * 1024;

class Err extends Error { constructor(code, msg) { super(msg); this.code = code; } }

const responder = (res, code, obj) => { res.writeHead(code, { "Content-Type": TIPOS[".json"], "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };

// Responde a un error capturado: los `Err` llevan su código y su mensaje (pensado para el usuario); cualquier otro
// error es un 500 con mensaje genérico (e.message puede llevar rutas absolutas) y el detalle va solo a la consola.
function errorHttp(res, e) {
  const propio = e instanceof Err || e instanceof ErrorNota; // ErrorNota viene del núcleo compartido (lleva `estado`)
  if (!propio) console.error(e);
  if (res.headersSent) return res.end();
  responder(res, propio ? e.code ?? e.estado : 500, { ok: false, error: propio ? e.message : "Error interno del servidor." });
}

// Solo se atiende a localhost: impide que una web ajena lea tus datos mediante DNS rebinding
const hostValido = (req) => HOSTS.includes(req.headers.host || "");
// Evita que otra página web abierta en tu navegador escriba en tu vault
// En lecturas pesadas (GET): el navegador marca las peticiones de otra web con Sec-Fetch-Site (cross-site / same-site); se aceptan
// las propias (same-origin), las escritas a mano en la barra (none), las que llevan X-DBT y las de clientes sin esa cabecera (curl, pruebas)
const lecturaValida = (req) => hostValido(req) && (req.headers["x-dbt"] === "1" || !req.headers["sec-fetch-site"] || ["same-origin", "none"].includes(req.headers["sec-fetch-site"]));
const origenValido = (req) => hostValido(req) && (!req.headers.origin || HOSTS.some((h) => req.headers.origin === "http://" + h)) && req.headers["x-dbt"] === "1";

function leerJSON(req) {
  return new Promise((ok, fail) => {
    let n = 0, excedido = false; const trozos = [];
    // Al pasarse se descarta el resto sin cortar la conexión, para que el cliente reciba el 413
    req.on("data", (c) => { if (excedido) return; n += c.length; if (n > MAX_JSON) { excedido = true; trozos.length = 0; fail(new Err(413, "Petición demasiado grande.")); req.resume(); } else trozos.push(c); });
    req.on("end", () => { if (excedido) return; try { ok(JSON.parse(Buffer.concat(trozos).toString("utf8") || "{}")); } catch { fail(new Err(400, "JSON no válido.")); } });
    req.on("error", fail);
  });
}

function servirEstatico(res, url) {
  let rel;
  try { rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, ""); }
  catch { res.writeHead(400); return res.end("Petición no válida"); } // p. ej. «GET /%»: URIError
  if (rel.includes("\0")) { res.writeHead(400); return res.end("Petición no válida"); }
  const ruta = path.resolve(PUBLIC, rel);
  if (!ruta.startsWith(PUBLIC + path.sep) || !fs.existsSync(ruta) || !fs.statSync(ruta).isFile()) { res.writeHead(404); return res.end("No encontrado"); }
  // no-cache: el navegador pregunta siempre si cambió, así no sirve JS/CSS antiguos tras actualizar (sin Ctrl+F5)
  res.writeHead(200, { "Content-Type": TIPOS[path.extname(ruta)] || "application/octet-stream", "Cache-Control": "no-cache" });
  fs.createReadStream(ruta).on("error", () => res.destroy()).pipe(res);
}

module.exports = { Err, responder, errorHttp, hostValido, lecturaValida, origenValido, leerJSON, servirEstatico };
