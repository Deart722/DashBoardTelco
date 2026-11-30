// GET /api/pdf?ruta=raw/…/x.pdf: sirve un PDF de raw/ para el visor del examen antiguo (solo lectura).
// Solo PDFs dentro de raw/; cualquier otra cosa, 400; si no existe, 404. Nunca escribe nada.
const fs = require("node:fs");
const path = require("node:path");
const { VAULT, RAW } = require("../config");
const { Err } = require("../lib/http");
const { dentro } = require("../lib/util");

function servirPdf(req, res, url) {
  const ruta = String(url.searchParams.get("ruta") ?? "").replace(/\\/g, "/");
  const abs = path.join(VAULT, ruta);
  if (!ruta.startsWith("raw/") || !dentro(RAW, abs) || !/\.pdf$/i.test(ruta)) throw new Err(400, "Solo se pueden abrir PDFs de raw/.");
  let st;
  try { st = fs.statSync(abs); } catch { throw new Err(404, "No existe ese PDF."); }
  if (!st.isFile()) throw new Err(404, "No existe ese PDF.");
  res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": st.size, "Cache-Control": "no-cache" });
  fs.createReadStream(abs).on("error", () => res.destroy()).pipe(res);
}

module.exports = [{ metodo: "GET", ruta: "/api/pdf", manejar: servirPdf }];
