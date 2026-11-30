// Vista Grafo: dos fuentes con la misma forma de datos.
// - «enlaces» (por defecto): grafo de los [[enlaces]] de las notas, calculado al momento y sin tokens.
// - «graphify»: graphify-out/graph.json simplificado, solo lectura. La web nunca lo regenera (gastaría tokens):
//   se regenera desde Claude Code con /graphify cuando el usuario lo pide.
const fs = require("node:fs");
const path = require("node:path");
const { VAULT } = require("../config");
const { responder } = require("../lib/http");
const eventos = require("../lib/eventos");
const enlaces = require("../lib/enlaces");

const DIR = path.join(VAULT, "graphify-out");
const GRAFO = path.join(DIR, "graph.json");

function leerGraphify() {
  if (!fs.existsSync(GRAFO)) return { existe: false };
  const g = JSON.parse(fs.readFileSync(GRAFO, "utf8"));
  const nodos = (g.nodes || []).map((n) => ({
    id: n.id, etiqueta: n.label, comunidad: n.community ?? -1, comunidad_nombre: n.community_name || "",
    tipo: n.file_type || "", archivo: n.source_file || "", linea: n.source_location || "",
  }));
  const ids = new Set(nodos.map((n) => n.id));
  const aristas = (g.links || g.edges || []).filter((l) => ids.has(l.source) && ids.has(l.target))
    .map((l) => ({ origen: l.source, destino: l.target, relacion: l.relation || "", confianza: l.confidence || "" }));
  return { existe: true, actualizado: fs.statSync(GRAFO).mtime.toISOString(), vault: path.basename(VAULT), nodos, enlaces: aristas };
}

// Avisa a la web («grafo») cuando cambia graph.json o cualquier nota que alimenta el grafo de enlaces
let timer = null;
const avisar = () => { clearTimeout(timer); timer = setTimeout(() => eventos.avisar("grafo"), 500); };
if (fs.existsSync(DIR)) fs.watch(DIR, (tipo, f) => { if (f === "graph.json") avisar(); });
for (const dir of enlaces.ORIGENES) if (fs.existsSync(dir)) fs.watch(dir, (tipo, f) => { if (!f || /\.md$/i.test(f)) avisar(); });

module.exports = [
  { metodo: "GET", ruta: "/api/grafo", manejar: (req, res, url) => {
    const graphify = url.searchParams.get("fuente") === "graphify";
    try { responder(res, 200, graphify ? leerGraphify() : enlaces.construir()); }
    catch (e) { responder(res, 500, { existe: false, error: "No se pudo construir el grafo: " + e.message }); }
  } },
];
