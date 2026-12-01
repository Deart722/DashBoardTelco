// Grafo de enlaces de las notas: se calcula leyendo los [[enlaces]] de Obsidian, sin LLM ni tokens.
// Misma forma de respuesta que el grafo de graphify, para que la vista los dibuje igual.
const fs = require("node:fs");
const path = require("node:path");
const { VAULT, BASE, CARPETAS } = require("../config");
const vault = require("./vault");

// Notas que son nodos del grafo (todas sus .md)
const ORIGENES = [path.join(VAULT, "wiki"), ...CARPETAS.map((c) => path.join(BASE, c))];
// Campos del frontmatter cuyos [[enlaces]] cuentan como aristas, con su nombre como relación
const CAMPOS = ["fuentes", "asignatura", "tema", "temas", "apuntes", "archivos", "origen"];
// Carpetas que no se indexan como destino de enlaces
const IGNORAR = new Set([".obsidian", ".claude", ".git", "graphify-out", "node_modules"]);
const IGNORAR_RUTAS = [path.join(BASE, "web")];

const rel = (ruta) => path.relative(VAULT, ruta).split(path.sep).join("/");
const sinMd = (s) => s.replace(/\.md$/i, "");

// Caché del índice: se reutiliza mientras ninguna carpeta cambie. Cada carpeta guarda su mtime (cambia al crear,
// borrar o renombrar dentro) y los eventos estructurales del vigilante la descartan sin esperar.
let cacheIdx = null;
const dirCambiado = (dirs) => dirs.some(([d, m]) => { try { return fs.statSync(d).mtimeMs !== m; } catch { return true; } });

// Lista todos los archivos del vault (solo lectura) para resolver enlaces como Obsidian
function indexar() {
  if (cacheIdx && !dirCambiado(cacheIdx.dirs)) return cacheIdx.idx;
  const archivos = [], dirs = [];
  const recorrer = (dir) => {
    let entradas;
    try { dirs.push([dir, fs.statSync(dir).mtimeMs]); } catch { return; }
    try { entradas = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entradas) {
      const ruta = path.join(dir, e.name);
      if (e.isDirectory()) { if (!IGNORAR.has(e.name) && !IGNORAR_RUTAS.includes(ruta)) recorrer(ruta); }
      else if (e.isFile()) archivos.push(rel(ruta));
    }
  };
  recorrer(VAULT);
  // Web remota (DBT_PANEL=1) sin raw/: el índice DashBoardTelco/raw-indice.json hace de lista de archivos de raw/
  if (process.env.DBT_PANEL === "1" && !fs.existsSync(path.join(VAULT, "raw"))) {
    try {
      const lista = JSON.parse(fs.readFileSync(path.join(BASE, "raw-indice.json"), "utf8"));
      const ya = new Set(archivos);
      if (Array.isArray(lista)) for (const r of lista) if (typeof r === "string" && r.startsWith("raw/") && !ya.has(r)) { archivos.push(r); ya.add(r); }
    } catch { /* sin índice o ilegible: no hay archivos de raw/ */ }
  }
  archivos.sort((a, b) => a.localeCompare(b));
  const porRuta = new Set(archivos);
  const porNombre = new Map(); // nombre (sin .md en notas) -> primera ruta en orden alfabético
  const repetidos = new Map(); // nombre -> todas sus rutas, solo los que tienen más de una
  for (const a of archivos) {
    const nombre = sinMd(a.split("/").pop()).toLowerCase();
    if (!porNombre.has(nombre)) porNombre.set(nombre, a);
    else { if (!repetidos.has(nombre)) repetidos.set(nombre, [porNombre.get(nombre)]); repetidos.get(nombre).push(a); }
  }
  const idx = { lista: archivos, porRuta, porNombre, repetidos };
  cacheIdx = { idx, dirs };
  return idx;
}

// Enlaces de un archivo de raw/ (sin los de bloques de código), cacheados por ruta absoluta
const cacheRaw = new Map();
function enlacesDeArchivo(ruta) {
  let e = cacheRaw.get(ruta);
  if (!e) {
    const st = fs.statSync(ruta);
    e = { mtimeMs: st.mtimeMs, size: st.size, lista: enlacesDe(sinCodigo(fs.readFileSync(ruta, "utf8"))) };
    cacheRaw.set(ruta, e);
  }
  return e.lista;
}

// Resultado de construir(): válido mientras no cambie la versión de las notas ni el índice.
// «firmas» guarda ruta -> mtime/size de las notas leídas para que el barrido periódico detecte cambios sin evento.
let cacheGrafo = null;
vault.alInvalidar((ruta, estructural) => {
  if (ruta) cacheRaw.delete(ruta);
  if (estructural) cacheIdx = null;
  cacheGrafo = null;
});
vault.alBarrer(() => {
  let cambios = 0;
  const igual = (r, e) => { try { const st = fs.statSync(r); return st.mtimeMs === e.mtimeMs && st.size === e.size; } catch { return false; } };
  for (const [r, e] of cacheRaw) if (!igual(r, e)) { cacheRaw.delete(r); cambios++; }
  if (cacheGrafo && cacheGrafo.firmas.some(([r, e]) => !igual(r, e))) { cacheGrafo = null; cambios++; }
  return cambios;
});

// Destino de un enlace: ruta relativa existente o null
function resolver(objetivo, idx) {
  const t = objetivo.split("|")[0].split("#")[0].trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!t) return null;
  if (idx.porRuta.has(t)) return t;
  if (idx.porRuta.has(t + ".md")) return t + ".md";
  return idx.porNombre.get(sinMd(t.split("/").pop()).toLowerCase()) || null;
}

// Nombres que coinciden con varios archivos: un [[enlace]] sin ruta resuelve al primero (orden alfabético) pero Obsidian
// lo trata como ambiguo. Devuelve [{ nombre, rutas, elegida }]; no cambia a qué archivo resuelve resolver().
const ambiguos = (idx) => [...idx.repetidos].map(([nombre, rutas]) => ({ nombre, rutas, elegida: rutas[0] })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

// Recurso de un enlace para la web: { nombre, ruta }. Con DBT_PANEL=1 (web remota) los de raw/ llevan soloPC: true (el archivo solo está en el PC)
function recurso(o, idx) {
  const ruta = resolver(o, idx), r = { nombre: objetivoLimpio(o), ruta };
  if (ruta && process.env.DBT_PANEL === "1" && ruta.startsWith("raw/")) r.soloPC = true;
  return r;
}

const objetivoLimpio = (o) => o.split("|")[0].split("#")[0].trim();
const enlacesDe = (texto) => [...String(texto).matchAll(/!?\[\[([^\]\n]+)\]\]/g)].map((m) => m[1]);
// Quita bloques ``` y código en línea, que no son enlaces reales
const sinCodigo = (s) => s.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "").replace(/`[^`\n]*`/g, "");
const valores = (v) => (Array.isArray(v) ? v.flatMap(valores) : v == null ? [] : [String(v)]);

function construir() {
  const idx = indexar();
  if (cacheGrafo && cacheGrafo.v === vault.version() && cacheGrafo.idx === idx) return cacheGrafo.salida;
  const v = vault.version(), firmas = [];
  const nodos = new Map(), enlaces = [], vistos = new Set();
  const notas = [];
  for (const dir of ORIGENES) {
    let lista;
    try { lista = fs.readdirSync(dir); } catch { continue; }
    for (const f of lista) if (f.toLowerCase().endsWith(".md")) notas.push(path.join(dir, f));
  }
  notas.sort();

  // Primero las notas origen, con su frontmatter, para saber la asignatura de cada una
  const datos = [];
  for (const ruta of notas) {
    let fm = {}, cuerpo = "";
    try {
      const st = fs.statSync(ruta);
      ({ fm, cuerpo } = vault.separar(fs.readFileSync(ruta, "utf8")));
      firmas.push([ruta, { mtimeMs: st.mtimeMs, size: st.size }]);
    } catch { /* nota ilegible: nodo sin enlaces */ }
    datos.push({ archivo: rel(ruta), fm, cuerpo });
  }
  const asigDe = (d) => {
    if (d.fm.tipo === "asignatura") return sinMd(d.archivo.split("/").pop());
    const a = valores(d.fm.asignatura).flatMap(enlacesDe)[0] || valores(d.fm.asignatura)[0];
    return a ? objetivoLimpio(a).split("/").pop() : "";
  };
  // Carpeta de nivel superior; dentro de DashBoardTelco, la subcarpeta (temas, examenes…)
  const carpetaDe = (archivo) => { const p = archivo.split("/"); return p[0] === "DashBoardTelco" && p.length > 2 ? p[1] : p.length > 1 ? p[0] : "raíz"; };

  const anadirNodo = (id, datosNodo) => { if (!nodos.has(id)) nodos.set(id, { id, linea: "", ...datosNodo }); return id; };
  const nodoArchivo = (archivo, asignatura) => anadirNodo(archivo, {
    etiqueta: archivo.toLowerCase().endsWith(".md") ? sinMd(archivo.split("/").pop()) : archivo.split("/").pop(),
    tipo: archivo.startsWith("raw/") ? "fuente" : "document", archivo, grupo: asignatura || carpetaDe(archivo),
  });

  for (const d of datos) nodoArchivo(d.archivo, asigDe(d));
  for (const d of datos) {
    const conectar = (objetivo, relacion) => {
      const destino = resolver(objetivo, idx);
      let id;
      if (destino) id = nodos.has(destino) ? destino : nodoArchivo(destino, "");
      else { const nombre = objetivoLimpio(objetivo); if (!nombre) return; id = anadirNodo("sin_crear:" + nombre.toLowerCase(), { etiqueta: nombre, tipo: "sin_crear", archivo: "", grupo: "Sin crear" }); }
      if (id === d.archivo) return;
      const clave = d.archivo + "\n" + id + "\n" + relacion;
      if (vistos.has(clave)) return;
      vistos.add(clave);
      enlaces.push({ origen: d.archivo, destino: id, relacion, confianza: "EXTRACTED" });
    };
    for (const campo of CAMPOS) for (const v of valores(d.fm[campo])) for (const o of enlacesDe(v)) conectar(o, campo);
    for (const o of enlacesDe(sinCodigo(d.cuerpo))) conectar(o, "enlace");
  }

  // Comunidades con id numérico estable: orden alfabético del nombre
  const grupos = [...new Set([...nodos.values()].map((n) => n.grupo))].sort((a, b) => a.localeCompare(b, "es"));
  const salida = [...nodos.values()].map(({ grupo, ...n }) => ({ ...n, comunidad: grupos.indexOf(grupo), comunidad_nombre: grupo }));
  const resultado = { existe: true, actualizado: new Date().toISOString(), vault: path.basename(VAULT), nodos: salida, enlaces };
  cacheGrafo = { v, idx, salida: resultado, firmas };
  return resultado;
}

module.exports = { recurso, enlacesDeArchivo, construir, ORIGENES, indexar, resolver, ambiguos, enlacesDe, valores, objetivoLimpio, sinCodigo };
