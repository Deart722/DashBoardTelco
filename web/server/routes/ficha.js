// Detalle de una ficha: sus ejercicios con los enlaces resueltos. /api/data solo lleva sus contadores.
// GET /api/ficha?archivo=<nombre de la ficha>  ->  { archivo, ejercicios: [{ hecho, texto, linea, bruto, recursos }] }
const { responder } = require("../lib/http");
const vault = require("../lib/vault");
const enlaces = require("../lib/enlaces");

module.exports = [
  { metodo: "GET", ruta: "/api/ficha", manejar: (req, res, url) => {
    const archivo = url.searchParams.get("archivo") || "";
    // Se busca por nombre entre las fichas leídas: el nombre nunca forma una ruta
    const f = vault.leerCarpeta("fichas").find((x) => x.archivo === archivo);
    if (!f) return responder(res, 404, { ok: false, error: "Esa ficha no existe; recarga." });
    const idx = enlaces.indexar();
    const ver = (o) => ({ nombre: enlaces.objetivoLimpio(o), ruta: enlaces.resolver(o, idx) });
    responder(res, 200, { archivo, ejercicios: (f.ejercicios || []).map((e) => ({ ...e, recursos: enlaces.enlacesDe(e.texto).map(ver) })) });
  } },
];
