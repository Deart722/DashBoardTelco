// Acceso a las notas de DashBoardTelco: leer frontmatter, reunir todos los datos, vigilar cambios y crear notas.
const fs = require("node:fs");
const path = require("node:path");
const { BASE, VAULT, CARPETAS, PAPELERA } = require("../config");
const { dentro } = require("./util");
const { Err } = require("./http");

const WIKI = path.join(VAULT, "wiki");
let load, CORE;
// js-yaml es un módulo ES: se carga una vez al arrancar, antes de leer ninguna nota
async function iniciar() {
  const lib = await import("../vendor/js-yaml.mjs");
  load = lib.load || lib.default.load;
  CORE = lib.CORE_SCHEMA || lib.default.CORE_SCHEMA; // sin tipo fecha: las fechas se quedan como texto AAAA-MM-DD
}

// Separa el frontmatter (ya interpretado) del cuerpo de una nota
function separar(texto) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return { fm: m ? load(m[1], { schema: CORE }) || {} : {}, cuerpo: m ? texto.slice(m[0].length) : texto };
}

function leerNota(ruta, carpeta) {
  const texto = fs.readFileSync(ruta, "utf8");
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fm = m ? load(m[1], { schema: CORE }) || {} : {};
  const nota = { ...fm, archivo: path.basename(ruta, ".md"), mtime: fs.statSync(ruta).mtimeMs };
  if (carpeta === "examenes") {
    // Plan: solo las casillas de la sección «## Plan semanal» (sin ella, el plan queda vacío).
    // «linea» (desde 0) y «bruto» (texto tras la casilla) permiten marcarla desde la web comprobando que no ha cambiado
    nota.plan = [];
    const lp = texto.split(/\r?\n/), [ini, fin] = rangoSeccion(lp, "Plan semanal");
    for (let linea = ini + 1; ini !== -1 && linea < fin; linea++) {
      const l = lp[linea].match(/^\s*- \[( |x|X)\] (.*)$/);
      if (!l) continue;
      const sem = l[2].match(/\[sem::\s*(\d{4}-\d{2}-\d{2})\]/);
      nota.plan.push({ hecho: l[1] !== " ", texto: l[2].replace(/\[sem::[^\]]*\]/, "").trim(), sem: sem ? sem[1] : null, linea, bruto: l[2] });
    }
  }
  if (carpeta === "examenes") {
    // Entregables (U8): casillas de la sección «## Entregables»; se marcan con /api/ejercicio/marcar (carpeta: examenes)
    const le = texto.split(/\r?\n/), [ini, fin] = rangoSeccion(le, "Entregables");
    nota.entregables = [];
    for (let k = ini + 1; ini !== -1 && k < fin; k++) {
      const l = le[k].match(/^\s*[-*] \[( |x|X)\] (.*)$/);
      if (l) nota.entregables.push({ hecho: l[1] !== " ", texto: l[2].trim(), linea: k, bruto: l[2] });
    }
  }
  if (carpeta === "temas" || carpeta === "fichas") {
    // Ejercicios: casillas de la sección «## Ejercicios» del cuerpo del tema o de la ficha.
    // «linea» (desde 0) y «bruto» permiten marcarlas desde la web comprobando que no han cambiado
    const ls = texto.split(/\r?\n/), [ini, fin] = rangoSeccion(ls, "Ejercicios");
    nota.ejercicios = [];
    for (let k = ini + 1; ini !== -1 && k < fin; k++) {
      const l = ls[k].match(/^\s*[-*] \[( |x|X)\] (.*)$/);
      if (l) nota.ejercicios.push({ hecho: l[1] !== " ", texto: l[2].trim(), linea: k, bruto: l[2] });
    }
  }
  if (carpeta === "fichas") {
    // Definiciones y Resultados (U7, hoja de repaso): una línea de texto por viñeta, sin tocar las citas
    const ls = texto.split(/\r?\n/);
    for (const [clave, titulo] of [["definiciones", "Definiciones"], ["resultados", "Resultados"]]) {
      const [ini, fin] = rangoSeccion(ls, titulo);
      nota[clave] = ini === -1 ? [] : ls.slice(ini + 1, fin).map((l) => l.match(/^\s*[-*] (.*)$/)).filter(Boolean).map((m) => m[1].trim());
    }
  }
  if (carpeta === "repaso") {
    const cuerpo = texto.replace(/^---[\s\S]*?\r?\n---\r?\n?/, "");
    const l = cuerpo.split(/\r?\n/).find((x) => x.trim() && !x.startsWith(">") && !/^Tras repasar/.test(x.trim()));
    nota.texto = l ? l.trim() : "";
    // Respuesta: las líneas «> …» que siguen al callout «> [!question]- Respuesta»
    const ls = cuerpo.split(/\r?\n/), i = ls.findIndex((x) => /^>\s*\[!question\]/i.test(x));
    const resp = [];
    if (i !== -1) for (let j = i + 1; j < ls.length && ls[j].startsWith(">"); j++) resp.push(ls[j].replace(/^>\s?/, ""));
    nota.respuesta = resp.join("\n").trim();
  }
  return nota;
}

// Encabezado «## <titulo>»: se compila una vez por llamada, no por línea
const reTitulo = (titulo) => new RegExp("^##\\s+" + titulo + "\\s*$", "i");

// Texto de la sección «## <titulo>» hasta el siguiente encabezado de nivel 1 o 2
function seccionDe(texto, titulo) {
  const re = reTitulo(titulo), l = texto.split(/\r?\n/), i = l.findIndex((x) => re.test(x.trim()));
  if (i === -1) return "";
  let j = i + 1; while (j < l.length && !/^#{1,2}\s/.test(l[j])) j++;
  return l.slice(i + 1, j).join("\n");
}

// [línea del encabezado «## <titulo>», línea donde acaba la sección (excluida)]; [-1, -1] si no existe
function rangoSeccion(lineas, titulo) {
  const re = reTitulo(titulo), i = lineas.findIndex((x) => re.test(x.trim()));
  if (i === -1) return [-1, -1];
  let j = i + 1; while (j < lineas.length && !/^#{1,2}\s/.test(lineas[j])) j++;
  return [i, j];
}

// Añade «- [ ] <texto>» al final de la sección «## <seccion>» (la crea al final de la nota si no existe)
function anadirCasilla(texto, seccion, linea) {
  const eol = texto.includes("\r\n") ? "\r\n" : "\n";
  const l = texto.split(/\r?\n/), item = "- [ ] " + linea, re = reTitulo(seccion);
  const i = l.findIndex((x) => re.test(x.trim()));
  if (i === -1) {
    while (l.length && l[l.length - 1].trim() === "") l.pop();
    return [...l, "", "## " + seccion, item, ""].join(eol);
  }
  let j = i + 1; while (j < l.length && !/^#{1,2}\s/.test(l[j])) j++;
  let k = j; while (k > i + 1 && l[k - 1].trim() === "") k--; // tras la última línea con texto de la sección
  l.splice(k, 0, item);
  return l.join(eol);
}
const anadirEjercicio = (texto, linea) => anadirCasilla(texto, "Ejercicios", linea);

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

// Añade un enlace a la lista «clave» (archivos, apuntes…) del frontmatter, conservando el resto del texto
function anadirALista(texto, clave, enlace) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Error("la nota no tiene cabecera YAML");
  const item = "  - " + JSON.stringify(enlace);
  const l = m[1].split(/\r?\n/);
  const i = l.findIndex((x) => x.startsWith(clave + ":"));
  if (i === -1) l.push(clave + ":", item);
  else if (new RegExp("^" + clave + ":\\s*\\[\\s*\\]\\s*$").test(l[i])) l.splice(i, 1, clave + ":", item);
  else if (new RegExp("^" + clave + ":\\s*$").test(l[i])) { let j = i + 1; while (j < l.length && /^\s+-/.test(l[j])) j++; l.splice(j, 0, item); }
  else throw new Error("el campo " + clave + " tiene un formato no soportado");
  const ini = m[0].indexOf(m[1]);
  return texto.slice(0, ini) + l.join("\n") + texto.slice(ini + m[1].length);
}
const anadirArchivo = (texto, enlace) => anadirALista(texto, "archivos", enlace);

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
