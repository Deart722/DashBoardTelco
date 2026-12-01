// Acceso a las notas de DashBoardTelco: leer frontmatter, reunir todos los datos, vigilar cambios y crear notas.
const fs = require("node:fs");
const path = require("node:path");
const { BASE, VAULT, CARPETAS, PAPELERA } = require("../config");
const { dentro } = require("./util");
const { Err } = require("./http");

const WIKI = path.join(VAULT, "wiki");
// El frontmatter (js-yaml incluido) vive en el núcleo compartido con el navegador; require() de un módulo ES es síncrono
const { separar, anadirALista } = require("../../public/js/nucleo/frontmatter.js");
const { interpretarNota, seccionDe, rangoSeccion, anadirCasilla, anadirEjercicio, anadirArchivo } = require("../../public/js/nucleo/notas.js");
// js-yaml ya está cargado: se conserva la función por compatibilidad con quien la llama al arrancar
async function iniciar() {}

// Lectura de disco; la interpretación (frontmatter, plan, ejercicios…) vive en el núcleo y no toca el disco
function leerNota(ruta, carpeta) {
  const texto = fs.readFileSync(ruta, "utf8");
  return interpretarNota(texto, { carpeta, archivo: path.basename(ruta, ".md"), version: fs.statSync(ruta).mtimeMs });
}

// Caché de notas: ruta -> { mtimeMs, size, nota }. Se invalida por archivo desde el vigilante (fs.watch da el nombre),
// desde las escrituras de la propia web y con un barrido periódico de «stat» que corrige eventos perdidos.
const cache = new Map();
const oyentes = [], barredores = [];
let contadorVersion = 0;
// Cambia cada vez que se invalida o se detecta un cambio en las notas; sirve de ETag interno
const version = () => contadorVersion;
// Avisa de un cambio en «ruta» (null = cualquiera). estructural: se creó, borró o renombró un archivo
function invalidar(ruta, estructural = true) {
  if (ruta) cache.delete(ruta);
  contadorVersion++;
  for (const o of oyentes) o(ruta, estructural);
}
const alInvalidar = (fn) => { oyentes.push(fn); };
const alBarrer = (fn) => { barredores.push(fn); };
// Compara con el disco cada nota cacheada y descarta las que cambiaron o desaparecieron; devuelve cuántas
function barrer() {
  let cambios = 0;
  for (const [ruta, e] of cache) {
    let st = null;
    try { st = fs.statSync(ruta); } catch { /* ya no existe */ }
    if (!st || st.mtimeMs !== e.mtimeMs || st.size !== e.size) { cache.delete(ruta); cambios++; }
  }
  for (const b of barredores) cambios += b() || 0;
  if (cambios) { contadorVersion++; for (const o of oyentes) o(null, true); }
  return cambios;
}

// Todas las notas de una carpeta; las que no se pueden leer van a «errores». Las ya leídas salen de la caché
function leerCarpeta(carpeta, errores = []) {
  const dir = path.join(BASE, carpeta), out = [];
  if (!fs.existsSync(dir)) return out;
  const vistas = new Set();
  let nuevas = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".md")) continue;
    const ruta = path.join(dir, f);
    vistas.add(ruta);
    let e = cache.get(ruta);
    if (!e) {
      try {
        const st = fs.statSync(ruta); // antes de leer: si la nota cambia durante la lectura, el barrido la volverá a leer
        e = { mtimeMs: st.mtimeMs, size: st.size, nota: leerNota(ruta, carpeta) };
        cache.set(ruta, e); nuevas++;
      } catch (err) { errores.push(carpeta + "/" + f + ": " + err.message.split("\n")[0]); continue; }
    }
    out.push({ ...e.nota }); // copia: quien la recibe puede añadirle campos sin ensuciar la caché
  }
  // Notas que ya no están (borradas o movidas fuera de la web)
  const pref = dir + path.sep;
  for (const k of cache.keys()) if (k.startsWith(pref) && !vistas.has(k)) { cache.delete(k); nuevas++; }
  if (nuevas) contadorVersion++;
  return out;
}

// Nombre de la asignatura de un enlace «[[X]]» o «[[X|alias]]»
const nombreAsig = (v) => String(v ?? "").replace(/^\s*\[\[|\]\]\s*$/g, "").split("|")[0].trim();
const archivada = (a) => String(a.estado ?? "").trim().toLowerCase() === "archivada";

// {archivo: true} incluye los cursos archivados (`estado: archivada`). Por defecto se excluyen la asignatura y todo lo suyo (temas, preguntas,
// sesiones, notas, fichas y fechas, por su «asignatura»). Lo excluido va en `d.ocultos` (no enumerable: no sale en el JSON) para que
// «Sin asignar» siga sin contar los archivos que enlazan los temas archivados. Nada se mueve: archivar es solo la marca del frontmatter.
function datos({ archivo = false } = {}) {
  const errores = [];
  const out = { generado: new Date().toISOString() };
  for (const c of CARPETAS) out[c] = leerCarpeta(c, errores);
  const arch = new Set(out.asignaturas.filter(archivada).map((a) => a.archivo));
  out.nArchivadas = arch.size;
  if (archivo) out.archivo = true;
  else if (arch.size) {
    const ocultos = {};
    for (const c of CARPETAS) {
      const es = (n) => (c === "asignaturas" ? arch.has(n.archivo) : arch.has(nombreAsig(n.asignatura)));
      ocultos[c] = out[c].filter(es);
      out[c] = out[c].filter((n) => !es(n));
    }
    Object.defineProperty(out, "ocultos", { value: ocultos, enumerable: false });
  }
  // Notas de wiki/ (solo nombres): sirven para saber qué apuntes existen ya
  let wiki = [];
  try { wiki = fs.readdirSync(WIKI).filter((f) => f.toLowerCase().endsWith(".md")).map((f) => f.slice(0, -3)); } catch { /* sin wiki/ */ }
  out.wiki = wiki.sort((a, b) => a.localeCompare(b, "es"));
  out.vault = path.basename(VAULT);
  out.errores = errores;
  return out;
}

// Llama a «aviso» (agrupando ráfagas de 300 ms) cuando cambia cualquier carpeta de notas.
// Cada evento invalida solo el archivo cambiado; un evento sin nombre o el barrido de cada minuto revisan toda la caché.
const BARRIDO_MS = 60000;
function vigilar(aviso) {
  let timer = null;
  const alerta = () => { clearTimeout(timer); timer = setTimeout(aviso, 300); };
  const evento = (dir) => (tipo, nombre) => {
    if (!nombre) barrer();
    else if (!String(nombre).endsWith(".tmp")) invalidar(path.join(dir, String(nombre)), tipo === "rename");
    alerta();
  };
  for (const dir of [...CARPETAS.map((c) => path.join(BASE, c)), WIKI]) {
    if (!fs.existsSync(dir)) continue;
    fs.watch(dir, evento(dir));
  }
  // raw/ entero (solo lectura): para que los archivos nuevos o importados aparezcan sin recargar
  const raw = path.join(VAULT, "raw");
  if (fs.existsSync(raw)) fs.watch(raw, { recursive: true }, evento(raw));
  setInterval(() => { if (barrer()) alerta(); }, BARRIDO_MS).unref();
}

// Crea la nota sin sobrescribir nunca una existente
function crearNota(carpeta, nombre, texto) {
  const ruta = path.join(BASE, carpeta, nombre + ".md");
  if (!dentro(path.join(BASE, carpeta), ruta)) throw new Err(400, "Nombre no válido.");
  try { fs.writeFileSync(ruta, texto, { flag: "wx" }); } catch (e) { if (e.code === "EEXIST") throw new Err(409, "Ya existe: " + nombre); throw e; }
  invalidar(ruta, true);
}

// Escritura atómica de una nota existente: escribe en «.<nombre>.<pid>-<n>.tmp» de la misma carpeta (no acaba en .md,
// así ninguna lista de notas lo lee) y lo renombra sobre el destino. Si algo falla, borra el temporal y el original queda intacto.
let contadorTmp = 0;
function escribir(ruta, texto) {
  const tmp = path.join(path.dirname(ruta), "." + path.basename(ruta) + "." + process.pid + "-" + ++contadorTmp + ".tmp");
  try {
    fs.writeFileSync(tmp, texto, { flag: "wx" });
    fs.renameSync(tmp, ruta);
    invalidar(ruta, false);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* no llegó a crearse */ }
    throw e;
  }
}

const existeAsig = (a) => a && fs.existsSync(path.join(BASE, "asignaturas", a + ".md"));

// Papelera: cada nota eliminada se guarda como «AAAA-MM-DD HHMMSS <carpeta> - <nombre>.md»; así se sabe a qué carpeta devolverla
const PAPELERA_RE = new RegExp("^(\\d{4}-\\d{2}-\\d{2}) (\\d{2})(\\d{2})(\\d{2}) (?:(" + CARPETAS.join("|") + ") - )?(.+)\\.md$");
function leerPapelera() {
  let lista = [];
  try { lista = fs.readdirSync(PAPELERA).filter((f) => f.toLowerCase().endsWith(".md")); } catch { return []; }
  return lista.map((f) => {
    const m = f.match(PAPELERA_RE);
    // Sin carpeta en el nombre (formato antiguo o puesto a mano): se lista, pero no se puede restaurar desde la web
    return m ? { archivo: f.slice(0, -3), fecha: m[1] + " " + m[2] + ":" + m[3] + ":" + m[4], carpeta: m[5] || null, nombre: m[6] } : { archivo: f.slice(0, -3), fecha: "", carpeta: null, nombre: f.slice(0, -3) };
  }).sort((a, b) => b.archivo.localeCompare(a.archivo));
}

module.exports = { version, invalidar, alInvalidar, alBarrer, barrer, leerPapelera, iniciar, separar, seccionDe, rangoSeccion, anadirCasilla, anadirEjercicio, leerNota, leerCarpeta, datos, vigilar, crearNota, escribir, existeAsig, anadirArchivo, anadirALista };
