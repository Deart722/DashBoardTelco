// Edición desde la web: marcar y añadir tareas del plan semanal, editar el frontmatter, quitar enlaces a archivos y eliminar notas.
// Reglas: eliminar = mover a DashBoardTelco/papelera/; solo se borra del disco desde la Papelera (una nota o vaciarla, con confirmación),
// nunca se toca raw/,
// y si la nota cambió desde que la web la leyó, se responde 409 sin escribir.
const fs = require("node:fs");
const path = require("node:path");
const { BASE, VAULT, PAPELERA } = require("../config");
const { Err, responder, errorHttp, leerJSON } = require("../lib/http");
const { ymd, corta, lunesDe, dentro } = require("../lib/util");
const vault = require("../lib/vault");
const enlaces = require("../lib/enlaces");
const condiciones = require("../lib/condiciones");

const EDITABLES = ["asignaturas", "temas", "examenes", "repaso", "sesiones", "notas", "fichas"];
const CAMBIO = "La nota cambió; recarga.";

// Ruta de una nota de una carpeta permitida; siempre dentro de DashBoardTelco/<carpeta>/
function rutaNota(carpeta, archivo, carpetas = EDITABLES) {
  if (!carpetas.includes(carpeta)) throw new Err(400, "Carpeta no permitida.");
  const dir = path.join(BASE, carpeta), ruta = path.join(dir, String(archivo ?? "") + ".md");
  if (!archivo || !dentro(dir, ruta) || path.dirname(ruta) !== dir) throw new Err(400, "Nombre no válido.");
  if (!fs.existsSync(ruta)) throw new Err(404, "No existe la nota " + carpeta + "/" + archivo + ".");
  return ruta;
}

// 409 si el archivo cambió desde que la web lo leyó (mtime en milisegundos)
function comprobarMtime(ruta, mtime) {
  if (typeof mtime !== "number" || fs.statSync(ruta).mtimeMs !== mtime) throw new Err(409, CAMBIO);
}

// ---------- Frontmatter: reescribir solo unas claves, conservando todo lo demás tal cual ----------

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const SIN_COMILLAS = new Set(["acierto", "fallo", "cursando", "aprobada", "archivada"]); // `ultimo` (repaso) y `estado` de las asignaturas: sin comillas, como en las plantillas
const escalar = (v) => (typeof v === "string" ? (FECHA.test(v) || SIN_COMILLAS.has(v) ? v : JSON.stringify(v)) : String(v));
function serializar(clave, v) {
  if (Array.isArray(v)) return v.length ? [clave + ":", ...v.map((x) => "  - " + escalar(x))] : [clave + ": []"];
  if (v === null) return [clave + ":"];
  return [clave + ": " + escalar(v)];
}

function cabecera(texto) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Err(400, "La nota no tiene cabecera YAML.");
  return { m, ini: m[0].indexOf(m[1]) };
}

// Devuelve el texto con las claves de «cambios» reescritas; el resto de líneas del frontmatter y el cuerpo quedan igual.
// Con anadir = true, las claves que no estén se añaden al final del frontmatter (si no, es un error).
function reescribir(texto, cambios, anadir = false) {
  const { m, ini } = cabecera(texto);
  const eol = m[1].includes("\r\n") ? "\r\n" : "\n";
  const l = m[1].split(/\r?\n/);
  for (const [clave, v] of Object.entries(cambios)) {
    const i = l.findIndex((x) => x.startsWith(clave + ":"));
    if (i === -1 && anadir) { l.push(...serializar(clave, v)); continue; }
    if (i === -1) throw new Err(400, "La clave «" + clave + "» no está en la nota.");
    // El valor de la clave ocupa sus líneas siguientes sangradas o de lista («- …»)
    let j = i + 1; while (j < l.length && (/^\s+\S/.test(l[j]) || /^-(\s|$)/.test(l[j]))) j++;
    l.splice(i, j - i, ...serializar(clave, v));
  }
  const nuevo = texto.slice(0, ini) + l.join(eol) + texto.slice(ini + m[1].length);
  // Comprobación: el YAML resultante se lee igual que lo que se quería escribir
  const fm = vault.separar(nuevo).fm;
  for (const [clave, v] of Object.entries(cambios)) {
    if (JSON.stringify(fm[clave]) !== JSON.stringify(v)) throw new Err(400, "No se pudo guardar «" + clave + "» con ese valor.");
  }
  return nuevo;
}

function valorValido(v) {
  const ok = (x) => x === null || ["string", "number", "boolean"].includes(typeof x);
  return ok(v) || (Array.isArray(v) && v.every((x) => x !== null && ok(x)));
}

// GET /api/nota?carpeta=&archivo= : frontmatter actual y mtime, para el formulario de edición
function leer(req, res, url) {
  try {
    const ruta = rutaNota(url.searchParams.get("carpeta"), url.searchParams.get("archivo"));
    const texto = fs.readFileSync(ruta, "utf8");
    responder(res, 200, { ok: true, fm: vault.separar(texto).fm, mtime: fs.statSync(ruta).mtimeMs });
  } catch (e) { errorHttp(res, e); }
}

// POST /api/editar { carpeta, archivo, mtime, cambios: { clave: valor } }
function editar(b) {
  const ruta = rutaNota(b.carpeta, b.archivo);
  comprobarMtime(ruta, b.mtime);
  const cambios = b.cambios && typeof b.cambios === "object" && !Array.isArray(b.cambios) ? b.cambios : null;
  if (!cambios || !Object.keys(cambios).length) throw new Err(400, "No hay cambios que guardar.");
  const texto = fs.readFileSync(ruta, "utf8"), actual = vault.separar(texto).fm;
  for (const [k, v] of Object.entries(cambios)) {
    // Las condiciones de evaluación (U2) son opcionales: una asignatura anterior puede no tener la clave y se añade al guardar
    if (!Object.hasOwn(actual, k) && !(b.carpeta === "asignaturas" && condiciones.CLAVES.includes(k))) throw new Err(400, "La clave «" + k + "» no está en la nota.");
    const a = actual[k];
    if (a && typeof a === "object" && !Array.isArray(a)) throw new Err(400, "«" + k + "» no se puede editar desde la web.");
    if (!valorValido(v)) throw new Err(400, "Valor no válido para «" + k + "».");
    if (k === "fecha" && v !== null && (!FECHA.test(v) || ymd(new Date(v + "T00:00:00")) !== v)) throw new Err(400, "La fecha no es válida.");
  }
  if (b.carpeta === "asignaturas" && condiciones.CLAVES.some((k) => Object.hasOwn(cambios, k))) {
    const val = condiciones.validar({ ...actual, ...cambios }); // notas mínimas de 0 a 10; pesos de 0 a 1 que suman como mucho 1
    for (const k of condiciones.CLAVES) if (Object.hasOwn(cambios, k)) cambios[k] = val[k];
  }
  vault.escribir(ruta, reescribir(texto, cambios, b.carpeta === "asignaturas"));
  return "Guardado: " + b.archivo + " (" + Object.keys(cambios).join(", ") + ").";
}

// POST /api/quitar-archivo { carpeta: temas|examenes, archivo, enlace, mtime }: quita el enlace de «archivos»/«apuntes». El archivo de raw/ no se toca.
function quitarArchivo(b) {
  const ruta = rutaNota(b.carpeta, b.archivo, ["temas", "examenes"]);
  comprobarMtime(ruta, b.mtime);
  const texto = fs.readFileSync(ruta, "utf8"), fm = vault.separar(texto).fm, objetivo = String(b.enlace ?? "");
  const cambios = {};
  for (const k of ["archivos", "apuntes"]) {
    if (!Array.isArray(fm[k])) continue;
    const resto = fm[k].filter((x) => !enlaces.enlacesDe(x).some((o) => enlaces.objetivoLimpio(o) === objetivo));
    if (resto.length !== fm[k].length) cambios[k] = resto;
  }
  if (!Object.keys(cambios).length) throw new Err(409, CAMBIO);
  vault.escribir(ruta, reescribir(texto, cambios));
  return "Quitado el enlace a " + objetivo.split("/").pop() + " de " + b.archivo + ". El archivo sigue en raw/.";
}

// ---------- Eliminar: mover a la papelera ----------

// Notas (fuera de la propia) que enlazan a esta, resolviendo los enlaces como Obsidian
function enlazanA(carpeta, archivo) {
  const id = "DashBoardTelco/" + carpeta + "/" + archivo + ".md";
  return [...new Set(enlaces.construir().enlaces.filter((e) => e.destino === id && e.origen !== id).map((e) => e.origen))].sort();
}

function enlazan(req, res, url) {
  try {
    const carpeta = url.searchParams.get("carpeta"), archivo = url.searchParams.get("archivo");
    rutaNota(carpeta, archivo);
    const notas = enlazanA(carpeta, archivo);
    responder(res, 200, { ok: true, n: notas.length, notas });
  } catch (e) { errorHttp(res, e); }
}

// POST /api/eliminar { carpeta, archivo, mtime, forzar }
function eliminar(b) {
  const ruta = rutaNota(b.carpeta, b.archivo);
  comprobarMtime(ruta, b.mtime);
  if (["asignaturas", "temas"].includes(b.carpeta) && b.forzar !== true) {
    const n = enlazanA(b.carpeta, b.archivo).length;
    if (n) throw new Err(409, "La enlazan " + n + (n === 1 ? " nota" : " notas") + "; confirma de nuevo para eliminarla.");
  }
  const d = new Date(), hms = [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, "0")).join("");
  // La carpeta de origen va en el nombre para poder restaurarla: «AAAA-MM-DD HHMMSS <carpeta> - <nombre>.md»
  const destino = path.join(PAPELERA, ymd(d) + " " + hms + " " + b.carpeta + " - " + b.archivo + ".md");
  if (!dentro(PAPELERA, destino)) throw new Err(400, "Nombre no válido.");
  fs.mkdirSync(PAPELERA, { recursive: true });
  if (fs.existsSync(destino)) throw new Err(409, "Ya hay en la papelera una nota con ese nombre; espera un segundo y repite.");
  fs.renameSync(ruta, destino);
  return "Movida a " + path.relative(VAULT, destino).split(path.sep).join("/") + ". Puedes restaurarla desde la vista Papelera.";
}

// POST /api/restaurar { archivo }: devuelve una nota de la papelera a su carpeta con su nombre original.
// Si ya hay una nota con ese nombre, 409 y no se mueve nada.
function restaurar(b) {
  const e = vault.leerPapelera().find((x) => x.archivo === b.archivo);
  if (!e) throw new Err(404, "Esa nota ya no está en la papelera; recarga.");
  if (!e.carpeta) throw new Err(400, "No se sabe de qué carpeta es; muévela tú en Obsidian.");
  const origen = path.join(PAPELERA, e.archivo + ".md"), dir = path.join(BASE, e.carpeta), destino = path.join(dir, e.nombre + ".md");
  if (!dentro(PAPELERA, origen) || !dentro(dir, destino) || path.dirname(destino) !== dir) throw new Err(400, "Nombre no válido.");
  if (fs.existsSync(destino)) throw new Err(409, "Ya existe " + e.carpeta + "/" + e.nombre + "; renombra o mueve esa nota antes de restaurar.");
  fs.mkdirSync(dir, { recursive: true });
  fs.renameSync(origen, destino);
  return "Restaurada: " + e.carpeta + "/" + e.nombre + ".";
}

// ---------- Borrar definitivamente (solo notas que ya están en la papelera) ----------
// Solo se borran archivos .md que lista leerPapelera(), siempre dentro de DashBoardTelco/papelera/. No hay vuelta atrás
// salvo la copia de seguridad diaria (web/copia/). Ambas rutas exigen confirmar:true (la web lo envía tras el confirm()).

// POST /api/papelera/borrar { archivo, confirmar: true }
function borrarDePapelera(b) {
  if (b.confirmar !== true) throw new Err(400, "Confirma el borrado definitivo.");
  const e = vault.leerPapelera().find((x) => x.archivo === b.archivo);
  if (!e) throw new Err(404, "Esa nota ya no está en la papelera; recarga.");
  const ruta = path.join(PAPELERA, e.archivo + ".md");
  if (!dentro(PAPELERA, ruta) || path.dirname(ruta) !== PAPELERA) throw new Err(400, "Nombre no válido.");
  fs.unlinkSync(ruta);
  return "Borrada definitivamente: " + e.nombre + ".";
}

// POST /api/papelera/vaciar { total, confirmar: true }: total = número de notas que la web mostraba.
// Si la papelera cambió entretanto (otra nota eliminada o restaurada), 409 y no se borra nada.
function vaciarPapelera(b) {
  if (b.confirmar !== true) throw new Err(400, "Confirma el borrado definitivo.");
  const todas = vault.leerPapelera();
  if (typeof b.total !== "number" || b.total !== todas.length) throw new Err(409, "La papelera cambió; recarga y vuelve a confirmar.");
  if (!todas.length) return "La papelera ya estaba vacía.";
  let n = 0;
  const fallos = [];
  for (const e of todas) {
    const ruta = path.join(PAPELERA, e.archivo + ".md");
    if (!dentro(PAPELERA, ruta) || path.dirname(ruta) !== PAPELERA) continue;
    try { fs.unlinkSync(ruta); n++; } catch (err) { fallos.push(e.nombre); }
  }
  if (fallos.length) throw new Err(500, "Se borraron " + n + " y no se pudieron borrar " + fallos.length + ": " + fallos.slice(0, 5).join(", ") + (fallos.length > 5 ? "…" : "") + ".");
  return "Papelera vaciada: " + n + (n === 1 ? " nota borrada" : " notas borradas") + " definitivamente.";
}

// ---------- Repaso ----------

const FACILIDAD_MIN = 1.3, FACILIDAD_MAX = 3, FACILIDAD_INI = 2.5, SUBE = 0.1, BAJA = 0.2;
const redondear2 = (x) => Math.round(x * 100) / 100;

// Cálculo puro del repaso. fm = frontmatter de la pregunta; las preguntas antiguas pueden no tener ultimo ni repasos.
// Falla → intervalo 1 y facilidad − 0,2 (mínimo 1,3). Acierta → intervalo = round(intervalo × facilidad) y facilidad + 0,1 (máximo 3).
// Devuelve las claves a escribir (proximo_repaso, intervalo, facilidad, ultimo, repasos; y fallos al fallar) y los días hasta el próximo repaso.
function calcularRepaso(fm, acierto, hoy = new Date()) {
  const ant = Number(fm.intervalo) >= 1 ? Number(fm.intervalo) : 1;
  const fac = Number(fm.facilidad) > 0 ? Number(fm.facilidad) : FACILIDAD_INI;
  const intervalo = acierto ? Math.max(1, Math.round(ant * fac)) : 1;
  const facilidad = acierto ? Math.min(FACILIDAD_MAX, redondear2(fac + SUBE)) : Math.max(FACILIDAD_MIN, redondear2(fac - BAJA));
  const repasos = (Number(fm.repasos) >= 0 ? Math.floor(Number(fm.repasos)) : 0) + 1;
  const d = new Date(hoy); d.setDate(d.getDate() + intervalo);
  const cambios = { proximo_repaso: ymd(d), intervalo, facilidad, ultimo: acierto ? "acierto" : "fallo", repasos };
  // `fallos` (U5): total de fallos de la pregunta. Solo se escribe al fallar; si falta, se crea con 1 en el primer fallo.
  if (!acierto) cambios.fallos = (Number(fm.fallos) >= 0 ? Math.floor(Number(fm.fallos)) : 0) + 1;
  return { cambios, intervalo, fecha: ymd(d) };
}

// POST /api/repaso/responder { archivo, mtime, acierto }: ver calcularRepaso.
// Solo se reescriben proximo_repaso, intervalo, facilidad, ultimo y repasos (las dos últimas se añaden si la pregunta no las tenía).
function responderPregunta(b) {
  const ruta = rutaNota("repaso", b.archivo, ["repaso"]);
  comprobarMtime(ruta, b.mtime);
  if (typeof b.acierto !== "boolean") throw new Err(400, "Indica si acertaste o fallaste.");
  const texto = fs.readFileSync(ruta, "utf8"), fm = vault.separar(texto).fm;
  if (fm.tipo !== "pregunta") throw new Err(400, "Esa nota no es una pregunta.");
  const r = calcularRepaso(fm, b.acierto);
  vault.escribir(ruta, reescribir(texto, r.cambios, true));
  return (b.acierto ? "Acertada" : "Fallada") + ": vuelve el " + corta(r.fecha) + " (intervalo " + r.intervalo + (r.intervalo === 1 ? " día)." : " días).");
}

// ---------- Plan semanal ----------

// POST /api/plan/marcar { archivo, mtime, linea, texto, hecho }: cambia solo esa casilla «- [ ]» ↔ «- [x]»
function marcar(b) {
  const ruta = rutaNota("examenes", b.archivo, ["examenes"]);
  comprobarMtime(ruta, b.mtime);
  const texto = fs.readFileSync(ruta, "utf8");
  const partes = texto.split(/(\r?\n)/); // líneas en posiciones pares, saltos en impares: se recompone exacto
  const lineas = partes.filter((_, i) => i % 2 === 0), n = Number(b.linea), [ini, fin] = vault.rangoSeccion(lineas, "Plan semanal");
  const k = n * 2; // solo vale una casilla dentro de «## Plan semanal»
  const m = Number.isInteger(n) && n > ini && n < fin ? lineas[n].match(/^(\s*- \[)( |x|X)(\] )(.*)$/) : null;
  if (!m || m[4] !== b.texto) throw new Err(409, CAMBIO);
  partes[k] = m[1] + (b.hecho ? "x" : " ") + m[3] + m[4];
  vault.escribir(ruta, partes.join(""));
  return (b.hecho ? "Hecha: " : "Pendiente: ") + m[4].replace(/\[sem::[^\]]*\]/, "").trim();
}

// POST /api/ejercicio/marcar { carpeta?: temas|fichas, archivo, linea, texto, hecho }: igual que el plan, pero en un tema
// o una ficha, y solo para casillas dentro de su sección «## Ejercicios»
function marcarEjercicio(b) {
  const ruta = rutaNota(b.carpeta ?? "temas", b.archivo, ["temas", "fichas", "examenes"]);
  const seccion = b.carpeta === "examenes" ? "Entregables" : "Ejercicios"; // U8: en una fecha, la sección «## Entregables»
  const texto = fs.readFileSync(ruta, "utf8");
  const partes = texto.split(/(\r?\n)/), lineas = partes.filter((_, i) => i % 2 === 0);
  const n = Number(b.linea), [ini, fin] = vault.rangoSeccion(lineas, seccion);
  const m = Number.isInteger(n) && n > ini && n < fin ? lineas[n].match(/^(\s*[-*] \[)( |x|X)(\] )(.*)$/) : null;
  if (!m || m[4] !== b.texto) throw new Err(409, CAMBIO);
  partes[n * 2] = m[1] + (b.hecho ? "x" : " ") + m[3] + m[4];
  vault.escribir(ruta, partes.join(""));
  return (b.hecho ? "Ejercicio hecho: " : "Ejercicio pendiente: ") + m[4].trim();
}

// POST /api/plan/tarea { archivo, mtime, texto, sem }: añade «- [ ] texto [sem:: lunes]» al final de «## Plan semanal»
function tarea(b) {
  const ruta = rutaNota("examenes", b.archivo, ["examenes"]);
  comprobarMtime(ruta, b.mtime);
  const t = String(b.texto ?? "").replace(/\s+/g, " ").trim();
  if (!t) throw new Err(400, "Escribe la tarea.");
  if (t.length > 300) throw new Err(400, "La tarea es demasiado larga (máximo 300 caracteres).");
  if (/\[sem::/i.test(t)) throw new Err(400, "No escribas [sem:: …]; elige la semana en el desplegable.");
  const sem = String(b.sem ?? "");
  if (!FECHA.test(sem) || ymd(lunesDe(new Date(sem + "T00:00:00"))) !== sem) throw new Err(400, "La semana debe indicarse con la fecha de su lunes.");
  vault.escribir(ruta, vault.anadirCasilla(fs.readFileSync(ruta, "utf8"), "Plan semanal", t + " [sem:: " + sem + "]"));
  return "Tarea añadida a " + b.archivo + " (semana del " + sem + ").";
}

// POST /api/entregable/anadir { archivo, mtime, texto }: añade «- [ ] texto» al final de «## Entregables» de una fecha (U8; crea la sección si falta)
function entregable(b) {
  const ruta = rutaNota("examenes", b.archivo, ["examenes"]);
  comprobarMtime(ruta, b.mtime);
  const t = String(b.texto ?? "").replace(/\s+/g, " ").trim();
  if (!t) throw new Err(400, "Escribe el entregable.");
  if (t.length > 200) throw new Err(400, "El entregable es demasiado largo (máximo 200 caracteres).");
  vault.escribir(ruta, vault.anadirCasilla(fs.readFileSync(ruta, "utf8"), "Entregables", t));
  return "Entregable añadido a " + b.archivo + ".";
}

// POST /api/archivar { archivo, mtime, archivar: bool, curso_academico?, estado? }: archivar = estado: archivada (+ curso_academico si se da);
// restaurar = estado: aprobada por defecto (o cursando/pendiente). Reescribe solo esas claves; no mueve ni borra nada. 409 si la nota cambió.
const CURSO_AC = /^\d{4}-\d{2}(\d{2})?$/;
function archivar(b) {
  const ruta = rutaNota("asignaturas", b.archivo);
  comprobarMtime(ruta, b.mtime);
  const texto = fs.readFileSync(ruta, "utf8"), actual = vault.separar(texto).fm;
  const cambios = {};
  if (b.archivar) {
    if (String(actual.estado ?? "").toLowerCase() === "archivada" && !b.curso_academico) throw new Err(409, "Ya está archivada.");
    cambios.estado = "archivada";
  } else {
    if (String(actual.estado ?? "").toLowerCase() !== "archivada") throw new Err(409, "No está archivada.");
    cambios.estado = ["cursando", "aprobada", "pendiente"].includes(b.estado) ? b.estado : "aprobada";
  }
  const curso = String(b.curso_academico ?? "").trim();
  if (curso) {
    if (!CURSO_AC.test(curso)) throw new Err(400, "El curso académico se escribe como 2026-27.");
    cambios.curso_academico = curso;
  }
  vault.escribir(ruta, reescribir(texto, cambios, true));
  return (b.archivar ? "Archivada: " : "Restaurada: ") + b.archivo + ".";
}
const json = (fn) => async (req) => fn(await leerJSON(req));
module.exports = [
  { metodo: "GET", ruta: "/api/nota", manejar: leer },
  { metodo: "GET", ruta: "/api/enlazan", manejar: enlazan },
  { metodo: "POST", ruta: "/api/editar", escritura: true, manejar: json(editar) },
  { metodo: "POST", ruta: "/api/quitar-archivo", escritura: true, manejar: json(quitarArchivo) },
  { metodo: "POST", ruta: "/api/archivar", escritura: true, manejar: json(archivar) },
  { metodo: "POST", ruta: "/api/eliminar", escritura: true, manejar: json(eliminar) },
  { metodo: "POST", ruta: "/api/plan/marcar", escritura: true, manejar: json(marcar) },
  { metodo: "POST", ruta: "/api/plan/tarea", escritura: true, manejar: json(tarea) },
  { metodo: "POST", ruta: "/api/repaso/responder", escritura: true, manejar: json(responderPregunta) },
  { metodo: "POST", ruta: "/api/restaurar", escritura: true, manejar: json(restaurar) },
  { metodo: "POST", ruta: "/api/papelera/borrar", escritura: true, manejar: json(borrarDePapelera) },
  { metodo: "POST", ruta: "/api/papelera/vaciar", escritura: true, manejar: json(vaciarPapelera) },
  { metodo: "POST", ruta: "/api/ejercicio/marcar", escritura: true, manejar: json(marcarEjercicio) },
  { metodo: "POST", ruta: "/api/entregable/anadir", escritura: true, manejar: json(entregable) },
];
// Para routes/anadir.js (marcar temas flojos al guardar una calificación); el router solo usa el array
module.exports.reescribir = reescribir;
module.exports.calcularRepaso = calcularRepaso;
module.exports.comprobarMtime = comprobarMtime;
module.exports.CAMBIO = CAMBIO;
