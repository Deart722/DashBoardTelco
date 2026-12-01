// Detalle de una ficha: sus ejercicios con los enlaces resueltos. /api/data solo lleva sus contadores.
// GET /api/ficha?archivo=<nombre de la ficha>  ->  { archivo, ejercicios: [{ hecho, texto, linea, bruto, recursos }] }
const { responder } = require("../lib/http");
const vault = require("../lib/vault");
const enlaces = require("../lib/enlaces");

// Detalle de la ficha «archivo» (se busca por nombre entre las fichas leídas: el nombre nunca forma una ruta) o null si no existe
function detalleFicha(archivo) {
  const f = vault.leerCarpeta("fichas").find((x) => x.archivo === archivo);
  if (!f) return null;
  const idx = enlaces.indexar();
  const ver = (o) => enlaces.recurso(o, idx);
  return { archivo, ejercicios: (f.ejercicios || []).map((e) => ({ ...e, recursos: enlaces.enlacesDe(e.texto).map(ver) })) };
}

module.exports = [
  { metodo: "GET", ruta: "/api/ficha", manejar: (req, res, url) => {
    const d = detalleFicha(url.searchParams.get("archivo") || "");
    if (!d) return responder(res, 404, { ok: false, error: "Esa ficha no existe; recarga." });
    responder(res, 200, d);
  } },
];
module.exports.detalleFicha = detalleFicha;
