// Extracción de texto de un PDF, sin IA ni tokens: pdftotext (principal) y pdf.js (respaldo), página a página.
// Única excepción a «la web no ejecuta programas»: execFile del pdftotext configurado, sin shell y con argumentos fijos.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { PDFTOTEXT } = require("../config");

const UMBRAL = 20; // menos palabras = página imagen
const PDFJS = path.join(__dirname, "..", "vendor", "pdfjs");
const palabras = (s) => (String(s || "").match(/\S+/g) || []).length;

const rotos = (t) => (String(t).match(/�/g) || []).length;

// Combina las páginas de los dos motores: pdftotext manda; pdf.js solo entra en las páginas donde pdftotext
// saca menos de «umbral» palabras, y solo si saca más (pdf.js separa símbolos y cuenta de más en las demás),
// o donde pdftotext deja símbolos ilegibles («�») y pdf.js menos
function combinar(a, b, umbral = UMBRAL) {
  const n = Math.max(a ? a.length : 0, b ? b.length : 0);
  const paginas = [], imagen = [];
  for (let i = 0; i < n; i++) {
    const ta = a ? a[i] ?? "" : "", tb = b ? b[i] ?? "" : "";
    // También pdf.js si pdftotext no supo leer los símbolos de la página (fuentes de fórmulas sin mapa: «�») y pdf.js sí
    const usaB = !a || (palabras(ta) < umbral && palabras(tb) > palabras(ta)) || (b && rotos(ta) >= 3 && rotos(tb) < rotos(ta) && palabras(tb) * 2 >= palabras(ta));
    const texto = usaB ? tb : ta;
    const motor = usaB ? (b ? "pdfjs" : null) : (a ? "pdftotext" : null);
    paginas.push({ n: i + 1, texto, motor });
    if (palabras(texto) < umbral) imagen.push(i + 1);
  }
  return { paginas, imagen };
}

// pdftotext: una llamada por documento; las páginas van separadas por \f. null si falla.
function conPdftotext(ruta) {
  return new Promise((ok) => {
    execFile(PDFTOTEXT, ["-layout", "-enc", "UTF-8", ruta, "-"], { timeout: 120000, maxBuffer: 64 * 1024 * 1024, windowsHide: true, encoding: "utf8" }, (e, salida) => {
      if (e || !salida) return ok(null);
      const ps = salida.split("\f");
      if (ps.length > 1 && ps[ps.length - 1].trim() === "") ps.pop();
      ok(ps);
    });
  });
}

// pdf.js (vendor/pdfjs): texto de cada página uniendo sus trozos; salto de línea cuando cambia la altura. null si falla.
let pdfjs = null;
async function cargarPdfjs() {
  if (pdfjs) return pdfjs;
  // Al cargarse en Node, pdf.js avisa de que no hay canvas (solo hace falta para dibujar, no para extraer texto): se silencia
  const { log, warn } = console;
  console.log = console.warn = () => {};
  let lib;
  try { lib = await import(pathToFileURL(path.join(PDFJS, "pdf.mjs")).href); } finally { console.log = log; console.warn = warn; }
  lib.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(PDFJS, "pdf.worker.mjs")).href;
  return (pdfjs = lib);
}
async function conPdfjs(ruta) {
  try {
    const lib = await cargarPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(fs.readFileSync(ruta)), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      let texto = "", y = null;
      for (const it of items) {
        const yy = it.transform ? Math.round(it.transform[5]) : y;
        if (y !== null && yy !== y) texto += "\n"; else if (texto && !texto.endsWith(" ")) texto += " ";
        texto += it.str; y = yy;
        if (it.hasEOL) { texto += "\n"; y = null; }
      }
      out.push(texto.replace(/[ \t]+\n/g, "\n"));
    }
    await doc.destroy();
    return out;
  } catch { return null; }
}

// Pool de extracciones: como mucho CONCURRENCIA a la vez (pdftotext y pdf.js), el resto espera su turno
const CONCURRENCIA = 4;
let activas = 0;
const esperando = [];
async function turno(fn) {
  if (activas >= CONCURRENCIA) await new Promise((ok) => esperando.push(ok));
  activas++;
  try { return await fn(); } finally { activas--; const sig = esperando.shift(); if (sig) sig(); }
}

// Páginas del PDF combinando los dos motores; nunca lanza: si fallan los dos, paginas: [] y error legible
const extraerPaginas = (ruta) => turno(() => extraer(ruta));
// pdf.js se ejecuta si pdftotext falla, deja alguna página pobre o alguna con símbolos ilegibles (fórmulas: «�»)
const necesitaPdfjs = (a) => !a || a.length === 0 || a.some((t) => palabras(t) < UMBRAL || rotos(t) >= 3);
async function extraer(ruta) {
  const a = await conPdftotext(ruta);
  const b = necesitaPdfjs(a) ? await conPdfjs(ruta) : null;
  if ((!a || !a.length) && (!b || !b.length)) return { paginas: [], imagen: [], error: "No se pudo leer el PDF (¿dañado, protegido o vacío?)." };
  return combinar(a && a.length ? a : null, b && b.length ? b : null);
}

// sha256 del archivo, leído por partes (sin cargar entero en memoria)
function sha256(ruta) {
  return new Promise((ok, fail) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(ruta).on("data", (c) => h.update(c)).on("end", () => ok(h.digest("hex"))).on("error", fail);
  });
}

// Caché de huellas por (ruta, mtime, size), con tope LRU: un archivo que no ha cambiado no se vuelve a leer
const TOPE_HUELLAS = 1000;
const huellas = new Map();
async function huella(ruta) {
  const st = await fs.promises.stat(ruta);
  const previa = huellas.get(ruta);
  if (previa && previa.mtimeMs === st.mtimeMs && previa.size === st.size) { huellas.delete(ruta); huellas.set(ruta, previa); return previa.h; }
  const h = await sha256(ruta);
  huellas.delete(ruta); huellas.set(ruta, { mtimeMs: st.mtimeMs, size: st.size, h });
  while (huellas.size > TOPE_HUELLAS) huellas.delete(huellas.keys().next().value);
  return h;
}

module.exports = { combinar, extraerPaginas, necesitaPdfjs, huella, CONCURRENCIA, palabras, UMBRAL };
