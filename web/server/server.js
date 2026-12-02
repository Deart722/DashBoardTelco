// Servidor de DashBoardTelco: arranque y router. Arranque: node server.js  ->  http://localhost:3000
// Cada vista añade sus rutas en routes/<vista>.js; la lógica compartida vive en lib/.
const http = require("node:http");
const { PORT } = require("./config");
const { Err, responder, errorHttp, hostValido, lecturaValida, origenValido, servirEstatico } = require("./lib/http");
const vault = require("./lib/vault");
const eventos = require("./lib/eventos");

// Para añadir una vista: crea routes/<vista>.js que exporte [{ metodo, ruta, manejar, escritura? }] y añádelo aquí
const RUTAS = [...require("./routes/datos"), ...require("./routes/ficha"), ...require("./routes/anadir"), ...require("./routes/grafo"), ...require("./routes/editar"), ...require("./routes/procesar"), ...require("./routes/copia"), ...require("./routes/sync"), ...require("./routes/importar"), ...require("./routes/pdf")];

async function atenderEscritura(ruta, req, res, url) {
  try {
    if (!origenValido(req)) throw new Err(403, "Petición no permitida.");
    const mensaje = await ruta.manejar(req, url);
    responder(res, 200, { ok: true, mensaje });
  } catch (e) { errorHttp(res, e); }
}

function enrutar(req, res) {
  if (!hostValido(req)) { res.writeHead(403); return res.end("Host no permitido"); }
  let url;
  try { url = new URL(req.url, "http://localhost"); } catch { throw new Err(400, "Dirección no válida."); }
  const ruta = RUTAS.find((r) => r.metodo === req.method && r.ruta === url.pathname);
  if (ruta) {
    if (ruta.escritura) return atenderEscritura(ruta, req, res, url);
    // Lecturas de la API (algunas pesadas): no las dispara otra web abierta en el navegador
    if (!lecturaValida(req)) throw new Err(403, "Petición no permitida.");
    return ruta.manejar(req, res, url);
  }
  if (req.method === "POST") return responder(res, 404, { ok: false, error: "No existe." });
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); } // HEAD: mismas cabeceras, sin cuerpo
  servirEstatico(res, url);
}

async function main() {
  await vault.iniciar();
  vault.vigilar(() => eventos.avisar("cambio"));

  http.createServer((req, res) => {
    try {
      const r = enrutar(req, res);
      if (r && typeof r.catch === "function") r.catch((e) => errorHttp(res, e));
    } catch (e) { errorHttp(res, e); }
  }).listen(PORT, "127.0.0.1", () => console.log("DashBoardTelco en http://localhost:" + PORT));
}
main().catch((e) => { console.error(e); process.exit(1); });
