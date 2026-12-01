// Operaciones de escritura de la web sobre un Almacen (nucleo/almacen.js): las mismas en el servidor (disco) y en el navegador
// (GitHub). Sin node: ni disco. Cada una es async (almacen, b, { hoy }) y devuelve el mensaje para la web; los errores son ErrorNota.
// Reglas: crear nunca sobrescribe (409); toda escritura sobre una nota existente lleva la versión que la web leyó («mtime» del cuerpo,
// opaca) y da 409 «La nota cambió; recarga.» sin escribir si no coincide; eliminar = mover a la papelera; solo se borra de la
// papelera, con confirmar:true (y el total que veía la web al vaciarla).
import { ErrorNota, CAMBIO } from "./error.js";
import { separar, reescribir } from "./frontmatter.js";
import { rangoSeccion, anadirCasilla } from "./notas.js";
import { limpio, limpioConFinal, num, ymd, corta, lunesDe, fechaValida } from "./util.js";
import * as condiciones from "./condiciones.js";
import { BASE, PAPELERA, rutaNota, nombreValido, nombrePapelera, leerPapelera } from "./almacen.js";

const R = (carpeta, archivo) => BASE + "/" + carpeta + "/" + archivo + ".md";
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Lee la nota y comprueba que su versión es la que la web leyó; si no, 409 sin escribir nada
async function leerVersion(almacen, rel, version) {
  const r = await almacen.leer(rel);
  if (r.version !== version) throw new ErrorNota(409, CAMBIO);
  return r;
}
const existeAsig = async (almacen, a) => !!a && (await almacen.existe(R("asignaturas", a)));
const sinCorchetes = (v) => String(v ?? "").replace(/^\[\[|\]\]$/g, "");
// [[enlaces]] de un texto y su destino sin alias ni encabezado (igual que server/lib/enlaces.js)
const enlacesDe = (texto) => [...String(texto).matchAll(/!?\[\[([^\]\n]+)\]\]/g)].map((m) => m[1]);
const objetivoLimpio = (o) => o.split("|")[0].split("#")[0].trim();

function valorValido(v) {
  const ok = (x) => x === null || ["string", "number", "boolean"].includes(typeof x);
  return ok(v) || (Array.isArray(v) && v.every((x) => x !== null && ok(x)));
}

// ---------- Editar ----------

// { carpeta, archivo, mtime, cambios: { clave: valor } }
export async function editar(almacen, b) {
  const rel = rutaNota(b.carpeta, b.archivo);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  const cambios = b.cambios && typeof b.cambios === "object" && !Array.isArray(b.cambios) ? b.cambios : null;
  if (!cambios || !Object.keys(cambios).length) throw new ErrorNota(400, "No hay cambios que guardar.");
  const actual = separar(texto).fm;
  for (const [k, v] of Object.entries(cambios)) {
    // Las condiciones de evaluación (U2) son opcionales: una asignatura anterior puede no tener la clave y se añade al guardar
    if (!Object.hasOwn(actual, k) && !(b.carpeta === "asignaturas" && condiciones.CLAVES.includes(k))) throw new ErrorNota(400, "La clave «" + k + "» no está en la nota.");
    const a = actual[k];
    if (a && typeof a === "object" && !Array.isArray(a)) throw new ErrorNota(400, "«" + k + "» no se puede editar desde la web.");
    if (!valorValido(v)) throw new ErrorNota(400, "Valor no válido para «" + k + "».");
    if (k === "fecha" && v !== null && (!FECHA.test(v) || ymd(new Date(v + "T00:00:00")) !== v)) throw new ErrorNota(400, "La fecha no es válida.");
  }
  if (b.carpeta === "asignaturas" && condiciones.CLAVES.some((k) => Object.hasOwn(cambios, k))) {
    const val = condiciones.validar({ ...actual, ...cambios }); // notas mínimas de 0 a 10; pesos de 0 a 1 que suman como mucho 1
    for (const k of condiciones.CLAVES) if (Object.hasOwn(cambios, k)) cambios[k] = val[k];
  }
  await almacen.escribir(rel, reescribir(texto, cambios, b.carpeta === "asignaturas"), version);
  return "Guardado: " + b.archivo + " (" + Object.keys(cambios).join(", ") + ").";
}

// { carpeta: temas|examenes, archivo, enlace, mtime }: quita el enlace de «archivos»/«apuntes». El archivo de raw/ no se toca.
export async function quitarArchivo(almacen, b) {
  const rel = rutaNota(b.carpeta, b.archivo, ["temas", "examenes"]);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  const fm = separar(texto).fm, objetivo = String(b.enlace ?? "");
  const cambios = {};
  for (const k of ["archivos", "apuntes"]) {
    if (!Array.isArray(fm[k])) continue;
    const resto = fm[k].filter((x) => !enlacesDe(x).some((o) => objetivoLimpio(o) === objetivo));
    if (resto.length !== fm[k].length) cambios[k] = resto;
  }
  if (!Object.keys(cambios).length) throw new ErrorNota(409, CAMBIO);
  await almacen.escribir(rel, reescribir(texto, cambios), version);
  return "Quitado el enlace a " + objetivo.split("/").pop() + " de " + b.archivo + ". El archivo sigue en raw/.";
}

// { archivo, mtime, archivar: bool, curso_academico?, estado? }: archivar = estado: archivada (+ curso_academico si se da);
// restaurar = estado: aprobada por defecto (o cursando/pendiente). Reescribe solo esas claves; no mueve ni borra nada.
const CURSO_AC = /^\d{4}-\d{2}(\d{2})?$/;
export async function archivar(almacen, b) {
  const rel = rutaNota("asignaturas", b.archivo);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  const actual = separar(texto).fm, cambios = {};
  if (b.archivar) {
    if (String(actual.estado ?? "").toLowerCase() === "archivada" && !b.curso_academico) throw new ErrorNota(409, "Ya está archivada.");
    cambios.estado = "archivada";
  } else {
    if (String(actual.estado ?? "").toLowerCase() !== "archivada") throw new ErrorNota(409, "No está archivada.");
    cambios.estado = ["cursando", "aprobada", "pendiente"].includes(b.estado) ? b.estado : "aprobada";
  }
  const curso = String(b.curso_academico ?? "").trim();
  if (curso) {
    if (!CURSO_AC.test(curso)) throw new ErrorNota(400, "El curso académico se escribe como 2026-27.");
    cambios.curso_academico = curso;
  }
  await almacen.escribir(rel, reescribir(texto, cambios, true), version);
  return (b.archivar ? "Archivada: " : "Restaurada: ") + b.archivo + ".";
}

// ---------- Eliminar (mover a la papelera), restaurar y borrar de la papelera ----------

// { carpeta, archivo, mtime, forzar }. Asignaturas y temas enlazados piden confirmar de nuevo (forzar: true).
export async function eliminar(almacen, b, { hoy = new Date() } = {}) {
  const rel = rutaNota(b.carpeta, b.archivo);
  const { version } = await leerVersion(almacen, rel, b.mtime);
  if (["asignaturas", "temas"].includes(b.carpeta) && b.forzar !== true) {
    const n = (await almacen.enlazanA(rel)).length;
    if (n) throw new ErrorNota(409, "La enlazan " + n + (n === 1 ? " nota" : " notas") + "; confirma de nuevo para eliminarla.");
  }
  // La carpeta de origen va en el nombre para poder restaurarla: «AAAA-MM-DD HHMMSS <carpeta> - <nombre>.md»
  const destino = PAPELERA + "/" + nombrePapelera(hoy, b.carpeta, b.archivo) + ".md";
  if (await almacen.existe(destino)) throw new ErrorNota(409, "Ya hay en la papelera una nota con ese nombre; espera un segundo y repite.");
  await almacen.mover(rel, destino, version);
  return "Movida a " + destino + ". Puedes restaurarla desde la vista Papelera.";
}

// { archivo }: devuelve una nota de la papelera a su carpeta con su nombre original. Si ya hay una nota con ese nombre, 409.
export async function restaurar(almacen, b) {
  const e = (await leerPapelera(almacen)).find((x) => x.archivo === b.archivo);
  if (!e) throw new ErrorNota(404, "Esa nota ya no está en la papelera; recarga.");
  if (!e.carpeta) throw new ErrorNota(400, "No se sabe de qué carpeta es; muévela tú en Obsidian.");
  if (!nombreValido(e.nombre)) throw new ErrorNota(400, "Nombre no válido.");
  const origen = PAPELERA + "/" + e.archivo + ".md", destino = R(e.carpeta, e.nombre);
  if (await almacen.existe(destino)) throw new ErrorNota(409, "Ya existe " + e.carpeta + "/" + e.nombre + "; renombra o mueve esa nota antes de restaurar.");
  const { version } = await almacen.leer(origen);
  await almacen.mover(origen, destino, version);
  return "Restaurada: " + e.carpeta + "/" + e.nombre + ".";
}

// { archivo, confirmar: true }: borra definitivamente una nota que ya está en la papelera (no hay vuelta atrás salvo la copia diaria)
export async function borrarDePapelera(almacen, b) {
  if (b.confirmar !== true) throw new ErrorNota(400, "Confirma el borrado definitivo.");
  const e = (await leerPapelera(almacen)).find((x) => x.archivo === b.archivo);
  if (!e) throw new ErrorNota(404, "Esa nota ya no está en la papelera; recarga.");
  const rel = PAPELERA + "/" + e.archivo + ".md";
  const { version } = await almacen.leer(rel);
  await almacen.borrar(rel, version);
  return "Borrada definitivamente: " + e.nombre + ".";
}

// { total, confirmar: true }: total = número de notas que la web mostraba. Si la papelera cambió entretanto, 409 y no se borra nada.
export async function vaciarPapelera(almacen, b) {
  if (b.confirmar !== true) throw new ErrorNota(400, "Confirma el borrado definitivo.");
  const todas = await leerPapelera(almacen);
  if (typeof b.total !== "number" || b.total !== todas.length) throw new ErrorNota(409, "La papelera cambió; recarga y vuelve a confirmar.");
  if (!todas.length) return "La papelera ya estaba vacía.";
  const rels = todas.map((e) => PAPELERA + "/" + e.archivo + ".md");
  const n = await almacen.borrarVarios(rels);
  if (n < rels.length) {
    const fallos = [];
    for (let i = 0; i < rels.length; i++) if (await almacen.existe(rels[i])) fallos.push(todas[i].nombre);
    throw new ErrorNota(500, "Se borraron " + n + " y no se pudieron borrar " + (rels.length - n) + ": " + fallos.slice(0, 5).join(", ") + (fallos.length > 5 ? "…" : "") + ".");
  }
  return "Papelera vaciada: " + n + (n === 1 ? " nota borrada" : " notas borradas") + " definitivamente.";
}

// ---------- Repaso ----------

const FACILIDAD_MIN = 1.3, FACILIDAD_MAX = 3, FACILIDAD_INI = 2.5, SUBE = 0.1, BAJA = 0.2;
const redondear2 = (x) => Math.round(x * 100) / 100;

// Cálculo puro del repaso. fm = frontmatter de la pregunta; las preguntas antiguas pueden no tener ultimo ni repasos.
// Falla → intervalo 1 y facilidad − 0,2 (mínimo 1,3). Acierta → intervalo = round(intervalo × facilidad) y facilidad + 0,1 (máximo 3).
// Devuelve las claves a escribir (proximo_repaso, intervalo, facilidad, ultimo, repasos; y fallos al fallar) y los días hasta el próximo repaso.
export function calcularRepaso(fm, acierto, hoy = new Date()) {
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

// { archivo, mtime, acierto }: solo se reescriben proximo_repaso, intervalo, facilidad, ultimo y repasos (y fallos al fallar);
// las que falten se añaden.
export async function responderPregunta(almacen, b, { hoy = new Date() } = {}) {
  const rel = rutaNota("repaso", b.archivo, ["repaso"]);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  if (typeof b.acierto !== "boolean") throw new ErrorNota(400, "Indica si acertaste o fallaste.");
  const fm = separar(texto).fm;
  if (fm.tipo !== "pregunta") throw new ErrorNota(400, "Esa nota no es una pregunta.");
  const r = calcularRepaso(fm, b.acierto, hoy);
  await almacen.escribir(rel, reescribir(texto, r.cambios, true), version);
  return (b.acierto ? "Acertada" : "Fallada") + ": vuelve el " + corta(r.fecha) + " (intervalo " + r.intervalo + (r.intervalo === 1 ? " día)." : " días).");
}

// ---------- Casillas: plan semanal, ejercicios y entregables ----------

// Cambia la casilla de la línea «linea» (desde 0) de la sección «seccion» si su texto sigue siendo «esperado»; si no, 409
function cambiarCasilla(texto, seccion, linea, esperado, hecho, re) {
  const partes = texto.split(/(\r?\n)/); // líneas en posiciones pares, saltos en impares: se recompone exacto
  const lineas = partes.filter((_, i) => i % 2 === 0), n = Number(linea), [ini, fin] = rangoSeccion(lineas, seccion);
  const m = Number.isInteger(n) && n > ini && n < fin ? lineas[n].match(re) : null;
  if (!m || m[4] !== esperado) throw new ErrorNota(409, CAMBIO);
  partes[n * 2] = m[1] + (hecho ? "x" : " ") + m[3] + m[4];
  return { texto: partes.join(""), linea: m[4] };
}

// { archivo, mtime, linea, texto, hecho }: cambia solo esa casilla «- [ ]» ↔ «- [x]» de «## Plan semanal»
export async function marcarPlan(almacen, b) {
  const rel = rutaNota("examenes", b.archivo, ["examenes"]);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  const r = cambiarCasilla(texto, "Plan semanal", b.linea, b.texto, b.hecho, /^(\s*- \[)( |x|X)(\] )(.*)$/);
  await almacen.escribir(rel, r.texto, version);
  return (b.hecho ? "Hecha: " : "Pendiente: ") + r.linea.replace(/\[sem::[^\]]*\]/, "").trim();
}

// { carpeta?: temas|fichas|examenes, archivo, linea, texto, hecho }: igual que el plan, pero en «## Ejercicios» de un tema o ficha
// (o «## Entregables» de una fecha, U8). Comprueba la línea y su texto, no la versión que leyó la web.
export async function marcarEjercicio(almacen, b) {
  const rel = rutaNota(b.carpeta ?? "temas", b.archivo, ["temas", "fichas", "examenes"]);
  const seccion = b.carpeta === "examenes" ? "Entregables" : "Ejercicios";
  const { texto, version } = await almacen.leer(rel);
  const r = cambiarCasilla(texto, seccion, b.linea, b.texto, b.hecho, /^(\s*[-*] \[)( |x|X)(\] )(.*)$/);
  await almacen.escribir(rel, r.texto, version);
  return (b.hecho ? "Ejercicio hecho: " : "Ejercicio pendiente: ") + r.linea.trim();
}

// { archivo, mtime, texto, sem }: añade «- [ ] texto [sem:: lunes]» al final de «## Plan semanal»
export async function tareaPlan(almacen, b) {
  const rel = rutaNota("examenes", b.archivo, ["examenes"]);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  const t = String(b.texto ?? "").replace(/\s+/g, " ").trim();
  if (!t) throw new ErrorNota(400, "Escribe la tarea.");
  if (t.length > 300) throw new ErrorNota(400, "La tarea es demasiado larga (máximo 300 caracteres).");
  if (/\[sem::/i.test(t)) throw new ErrorNota(400, "No escribas [sem:: …]; elige la semana en el desplegable.");
  const sem = String(b.sem ?? "");
  if (!FECHA.test(sem) || ymd(lunesDe(new Date(sem + "T00:00:00"))) !== sem) throw new ErrorNota(400, "La semana debe indicarse con la fecha de su lunes.");
  await almacen.escribir(rel, anadirCasilla(texto, "Plan semanal", t + " [sem:: " + sem + "]"), version);
  return "Tarea añadida a " + b.archivo + " (semana del " + sem + ").";
}

// { archivo, mtime, texto }: añade «- [ ] texto» al final de «## Entregables» de una fecha (U8; crea la sección si falta)
export async function entregable(almacen, b) {
  const rel = rutaNota("examenes", b.archivo, ["examenes"]);
  const { texto, version } = await leerVersion(almacen, rel, b.mtime);
  const t = String(b.texto ?? "").replace(/\s+/g, " ").trim();
  if (!t) throw new ErrorNota(400, "Escribe el entregable.");
  if (t.length > 200) throw new ErrorNota(400, "El entregable es demasiado largo (máximo 200 caracteres).");
  await almacen.escribir(rel, anadirCasilla(texto, "Entregables", t), version);
  return "Entregable añadido a " + b.archivo + ".";
}

// ---------- Crear notas (nunca sobrescribe: si ya existe, 409) ----------

const BT = "`".repeat(3);
const TIPOS = { examen: "Examen", entrega: "Entrega", practica: "Práctica", laboratorio: "Laboratorio" };

export async function asignatura(almacen, b) {
  const n = limpio(b.nombre); if (!n) throw new ErrorNota(400, "Pon el nombre de la asignatura.");
  const estado = ["cursando", "aprobada", "pendiente"].includes(b.estado) ? b.estado : "cursando";
  const curso = String(b.curso_academico ?? "").trim(); // opcional: «2026-27»
  if (curso && !/^\d{4}-\d{2}(\d{2})?$/.test(curso)) throw new ErrorNota(400, "El curso académico se escribe como 2026-27, o déjalo vacío.");
  const cond = condiciones.validar(b); // opcionales: nota_minima_examen, nota_minima_practicas, peso_examen, peso_practicas (vacío = sin definir)
  const yaml = ["---", "tipo: asignatura", "nombre: " + JSON.stringify(n), "curso: " + num(b.curso), "cuatrimestre: " + num(b.cuatrimestre), "creditos: " + num(b.creditos), "estado: " + estado, "profesor: " + JSON.stringify(String(b.profesor ?? "").trim()), "horas_semana_plan: " + num(b.horas_semana_plan),
    ...condiciones.CLAVES.map((k) => k + ": " + (cond[k] ?? "")), ...(curso ? ["curso_academico: " + JSON.stringify(curso)] : []), "---"].join("\n");
  const cuerpo = "\n# " + n + "\n\n## Temas y apuntes\n" + BT + "dataview\nTABLE WITHOUT ID file.link AS Tema, apuntes AS Apuntes, archivos AS Archivos, choice(flojo, \"⚠️ flojo\", \"\") AS Estado\nFROM \"DashBoardTelco/temas\"\nWHERE asignatura = this.file.link\nSORT numero ASC\n" + BT + "\n";
  try { await almacen.crear(R("asignaturas", n), yaml + cuerpo); }
  catch (e) { // sigue sin sobrescribir (409); si es el mismo nombre en otro curso, se sugiere el sufijo del curso
    if (e.estado === 409) throw new ErrorNota(409, "Ya existe la asignatura «" + n + "» y no se sobrescribe. Si la repites en otro curso académico, ponle el curso al nombre, p. ej. «" + n + " " + (curso || "2026-27") + "».");
    throw e;
  }
  return "Asignatura creada: " + n;
}

export async function tema(almacen, b) {
  const a = limpio(b.asignatura);
  if (!(await existeAsig(almacen, a))) throw new ErrorNota(400, "Elige una asignatura que exista.");
  const lista = (Array.isArray(b.nombres) ? b.nombres : [b.nombre]).map((x) => limpio(String(x ?? "").replace(/^\s*\d+\s*[.):\-]\s*/, ""))).filter(Boolean);
  if (!lista.length) throw new ErrorNota(400, "Escribe al menos un tema.");
  if (lista.length > 100) throw new ErrorNota(400, "Máximo 100 temas de una vez.");
  const { nombres, inicio } = await crearTemas(almacen, a, lista, b.numero);
  return lista.length === 1 ? "Tema creado: " + nombres[0] + " (n.º " + inicio + ")" : "Creados " + lista.length + " temas, del n.º " + inicio + " al " + (inicio + lista.length - 1) + ".";
}

// Crea los temas «<a> - <nombre>» numerados desde «numero» (o tras el mayor de la asignatura). Nunca sobrescribe.
// También la usa «Procesar archivos» (servidor) para crear el tema detectado.
export async function crearTemas(almacen, a, lista, numero) {
  // Numeración: desde el número indicado, o a continuación del mayor número que ya tenga la asignatura
  let inicio = num(numero);
  if (String(numero ?? "").trim() !== "" && !(Number.isInteger(inicio) && inicio >= 0)) throw new ErrorNota(400, "El número del tema debe ser un entero desde 0, o déjalo vacío para numerar automáticamente.");
  if (inicio === "") {
    let max = 0;
    for (const t of await almacen.notas("temas")) if (sinCorchetes(t.asignatura) === a && Number(t.numero) > max) max = Number(t.numero);
    inicio = max + 1;
  }
  const nombres = lista.map((n) => limpio(a + " - " + n));
  const repetidos = nombres.filter((f, k) => nombres.indexOf(f) !== k);
  if (repetidos.length) throw new ErrorNota(400, "Tema repetido en tu lista: " + repetidos[0]);
  for (const f of nombres) if (await almacen.existe(R("temas", f))) throw new ErrorNota(409, "Ya existe: " + f + ". No se ha creado ningún tema.");
  for (let k = 0; k < lista.length; k++) {
    const yaml = ["---", "tipo: tema", "asignatura: " + JSON.stringify("[[" + a + "]]"), "numero: " + (inicio + k), "apuntes: []", "archivos: []", "flojo: false", "---"].join("\n");
    await almacen.crear(R("temas", nombres[k]), yaml + "\n# " + nombres[k] + "\n");
  }
  return { nombres, inicio };
}

// U8: casillas por defecto de «## Entregables» según el tipo de fecha (los exámenes no llevan); se pueden cambiar en la nota o desde la tarjeta
const ENTREGABLES = { entrega: ["Enunciado leído", "Archivo final preparado", "Subido al aula"], practica: ["Enunciado leído", "Código", "Informe", "Subido al aula"], laboratorio: ["Enunciado leído", "Código", "Informe", "Subido al aula"] };
const seccionEntregables = (tipo) => (ENTREGABLES[tipo] ? "\n## Entregables\n" + ENTREGABLES[tipo].map((t) => "- [ ] " + t).join("\n") + "\n" : "");

// Fecha (examen, entrega, práctica o laboratorio) con su plan semanal desde la semana de «hoy»
export async function examen(almacen, b, { hoy = new Date() } = {}) {
  const a = limpio(b.asignatura);
  if (!(await existeAsig(almacen, a))) throw new ErrorNota(400, "Elige una asignatura que exista.");
  const tipo = Object.hasOwn(TIPOS, b.tipo) ? b.tipo : "examen";
  const hora = String(b.hora ?? "").trim();
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new ErrorNota(400, "Pon la hora como HH:MM (por ejemplo 09:30) o déjala vacía.");
  // Rechaza fechas imposibles (p. ej. 31 de febrero), que JavaScript convertiría en otro día sin avisar
  if (!fechaValida(b.fecha)) throw new ErrorNota(400, "Pon una fecha válida (esa fecha no existe).");
  if (b.fecha < ymd(hoy)) throw new ErrorNota(400, "La fecha " + b.fecha + " ya ha pasado. Pon la fecha del examen o entrega que viene.");
  const fin = lunesDe(new Date(b.fecha + "T00:00:00")), lineas = [];
  for (let w = lunesDe(hoy); w <= fin && lineas.length < 26; w.setDate(w.getDate() + 7)) lineas.push("- [ ] Semana de " + ymd(w) + ": [sem:: " + ymd(w) + "]");
  if (!lineas.length) lineas.push("- [ ] Semana de " + ymd(fin) + ": [sem:: " + ymd(fin) + "]");
  const titulo = limpioConFinal((limpio(b.nombre) || TIPOS[tipo]) + " - " + a, b.fecha);
  const yaml = ["---", "tipo: " + tipo, "asignatura: " + JSON.stringify("[[" + a + "]]"), "fecha: " + b.fecha, ...(hora ? ["hora: " + JSON.stringify(hora)] : []), "peso: " + num(b.peso), "temas: []", "archivos: []", "estado: pendiente", "---"].join("\n");
  await almacen.crear(R("examenes", titulo), yaml + "\n# " + titulo + "\n\n## Plan semanal\nUna casilla por semana hasta la fecha; escribe tú qué estudiar en cada una.\n" + lineas.join("\n") + "\n" + seccionEntregables(tipo));
  return "Creado: " + titulo + " (" + lineas.length + " semanas de plan)";
}

// Tema «t» de la asignatura «a»: devuelve su nombre o lanza 400
export async function temaDe(almacen, a, t) {
  const nombre = limpio(t), rel = R("temas", nombre);
  if (!nombre || !(await almacen.existe(rel))) throw new ErrorNota(400, "Elige un tema que exista.");
  if (sinCorchetes(separar((await almacen.leer(rel)).texto).fm.asignatura) !== a) throw new ErrorNota(400, "El tema «" + nombre + "» no es de " + a + ".");
  return nombre;
}

// Pregunta de repaso: repaso/<Tema> - P<n>.md con el formato de la plantilla «Nueva pregunta»
export async function pregunta(almacen, b, { hoy = new Date() } = {}) {
  const a = limpio(b.asignatura);
  if (!(await existeAsig(almacen, a))) throw new ErrorNota(400, "Elige una asignatura que exista.");
  const t = await temaDe(almacen, a, b.tema);
  // Origen obligatorio: una nota de wiki/ o un archivo de raw/<Asignatura>/
  const o = String(b.origen ?? "").trim().replace(/\\/g, "/");
  let enlace;
  if (o.startsWith("raw/")) {
    if (!o.startsWith("raw/" + a + "/") || o.split("/").some((s) => s === "..") || o.includes("\0") || !(await almacen.existe(o))) throw new ErrorNota(400, "El origen debe ser un archivo de raw/" + a + "/.");
    enlace = o.replace(/\.md$/i, "");
  } else {
    if (!o || !nombreValido(o) || !(await almacen.existe("wiki/" + o + ".md"))) throw new ErrorNota(400, "Elige el origen: una nota de wiki/ o un archivo de raw/.");
    enlace = o;
  }
  const q = String(b.pregunta ?? "").trim(), r = String(b.respuesta ?? "").trim();
  if (!q) throw new ErrorNota(400, "Escribe la pregunta.");
  if (!r) throw new ErrorNota(400, "Escribe la respuesta.");
  if (q.length > 2000 || r.length > 5000) throw new ErrorNota(400, "La pregunta o la respuesta es demasiado larga.");
  return "Pregunta creada: " + (await crearPregunta(almacen, a, t, enlace, q, r, hoy)) + " (toca repasarla hoy)";
}

// Crea repaso/<Tema> - P<n>.md (n = el mayor que ya exista para ese tema + 1); devuelve su nombre.
// También la usa «Procesar archivos» (servidor) para las preguntas de las definiciones.
export async function crearPregunta(almacen, a, t, enlace, q, r, hoy = new Date()) {
  const re = new RegExp("^" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " - P(\\d+)\\.md$");
  let n = 0;
  for (const f of await almacen.listar(BASE + "/repaso")) { const m = f.match(re); if (m && Number(m[1]) > n) n = Number(m[1]); }
  const yaml = ["---", "tipo: pregunta", "asignatura: " + JSON.stringify("[[" + a + "]]"), "tema: " + JSON.stringify("[[" + t + "]]"), "origen: " + JSON.stringify("[[" + enlace + "]]"), "proximo_repaso: " + ymd(hoy), "intervalo: 1", "facilidad: 2.5", "ultimo:", "repasos: 0", "---"].join("\n");
  const cuerpo = q.split(/\r?\n/).join("\n") + "\n\n> [!question]- Respuesta\n" + r.split(/\r?\n/).map((x) => "> " + x).join("\n") + "\n\nTras repasar: se anota `ultimo` (acierto o fallo) y se suma 1 a `repasos`. Si fallas, `intervalo: 1` y `facilidad` baja 0,2 (mínimo 1,3); si aciertas, `intervalo` = intervalo × facilidad (redondeado), `facilidad` sube 0,1 (máximo 3) y `proximo_repaso` = hoy + intervalo.\n";
  const nombre = t + " - P" + (n + 1);
  await almacen.crear(R("repaso", nombre), yaml + "\n" + cuerpo);
  return nombre;
}

// Sesión de estudio: sesiones/Sesion AAAA-MM-DD <Asignatura>.md; si ya existe, « (2)», « (3)»… sin sobrescribir nunca
export async function sesion(almacen, b) {
  const a = limpio(b.asignatura);
  if (!(await existeAsig(almacen, a))) throw new ErrorNota(400, "Elige una asignatura que exista.");
  if (!fechaValida(b.fecha)) throw new ErrorNota(400, "Pon una fecha válida.");
  const t = String(b.tema ?? "").trim() ? await temaDe(almacen, a, b.tema) : "";
  const pom = num(b.pomodoros);
  if (pom !== "" && !(Number.isInteger(pom) && pom > 0)) throw new ErrorNota(400, "Los pomodoros deben ser un número entero mayor que 0.");
  let min = num(b.minutos);
  if (min === "" && pom !== "") min = pom * 25; // un pomodoro = 25 min
  if (!(Number.isInteger(min) && min > 0 && min <= 1440)) throw new ErrorNota(400, "Pon los minutos (entero de 1 a 1440) o los pomodoros.");
  const coment = String(b.comentario ?? "").trim();
  if (coment.length > 5000) throw new ErrorNota(400, "El comentario es demasiado largo.");
  const yaml = ["---", "tipo: sesion", "fecha: " + b.fecha, "asignatura: " + JSON.stringify("[[" + a + "]]"), "tema: " + JSON.stringify(t ? "[[" + t + "]]" : ""), "minutos: " + min, "pomodoros: " + pom, "---"].join("\n");
  const base = limpio("Sesion " + b.fecha + " " + a);
  for (let n = 1; n <= 100; n++) {
    const nombre = base + (n > 1 ? " (" + n + ")" : "");
    try { await almacen.crear(R("sesiones", nombre), yaml + "\n" + (coment ? coment + "\n" : "")); return "Sesión guardada: " + nombre + " (" + min + " min)"; }
    catch (e) { if (e.estado !== 409) throw e; }
  }
  throw new ErrorNota(409, "Hay demasiadas sesiones de " + a + " ese día.");
}

// Calificación: notas/<Prueba> - <Asignatura> - AAAA-MM-DD.md. Con «marcarFlojos», pone flojo: true en cada tema flojo
// (mtimes: { tema: versión que leyó la web }; un tema que cambió no se marca y se avisa, pero la calificación sí se guarda).
const PRUEBAS = { "práctica": "Práctica", parcial: "Parcial", examen: "Examen" };
export async function calificacion(almacen, b) {
  const a = limpio(b.asignatura);
  if (!(await existeAsig(almacen, a))) throw new ErrorNota(400, "Elige una asignatura que exista.");
  if (!Object.hasOwn(PRUEBAS, b.prueba)) throw new ErrorNota(400, "Elige el tipo de prueba: práctica, parcial o examen.");
  if (!fechaValida(b.fecha)) throw new ErrorNota(400, "Pon una fecha válida.");
  const max = String(b.nota_maxima ?? "").trim() === "" ? 10 : num(b.nota_maxima);
  if (!(typeof max === "number" && max > 0)) throw new ErrorNota(400, "La nota máxima debe ser un número mayor que 0.");
  const nota = num(b.nota);
  if (!(typeof nota === "number" && nota >= 0 && nota <= max)) throw new ErrorNota(400, "Pon la nota (de 0 a " + max + ").");
  const peso = num(b.peso);
  if (peso !== "" && !(peso >= 0 && peso <= 100)) throw new ErrorNota(400, "El peso es un porcentaje de 0 a 100.");
  const flojos = [];
  for (const t of Array.isArray(b.temas_flojos) ? b.temas_flojos : []) { const x = await temaDe(almacen, a, t); if (!flojos.includes(x)) flojos.push(x); }
  const yaml = ["---", "tipo: calificacion", "asignatura: " + JSON.stringify("[[" + a + "]]"), "prueba: " + b.prueba, "fecha: " + b.fecha, "nota: " + nota, "nota_maxima: " + max, "peso: " + (peso === "" ? "" : peso / 100),
    ...(flojos.length ? ["temas_flojos:", ...flojos.map((t) => "  - " + JSON.stringify("[[" + t + "]]"))] : ["temas_flojos: []"]), "---"].join("\n");
  const nombre = limpioConFinal(PRUEBAS[b.prueba] + " - " + a, b.fecha);
  await almacen.crear(R("notas", nombre), yaml + "\n");
  if (b.marcarFlojos !== true || !flojos.length) return "Calificación guardada: " + nombre;
  // Solo se reescribe la clave «flojo» de cada tema
  const hechos = [], avisos = [], mtimes = b.mtimes && typeof b.mtimes === "object" ? b.mtimes : {};
  for (const t of flojos) {
    try {
      const rel = R("temas", t), { texto, version } = await almacen.leer(rel), fm = separar(texto).fm;
      if (fm.flojo === true) continue;
      if (!Object.hasOwn(fm, "flojo")) { avisos.push(t + " no tiene la clave flojo"); continue; }
      if (version !== mtimes[t]) throw new ErrorNota(409, CAMBIO); // el tema cambió desde que la web lo leyó: no se marca
      await almacen.escribir(rel, reescribir(texto, { flojo: true }), version); hechos.push(t);
    } catch (e) { avisos.push(t + ": " + e.message); }
  }
  return "Calificación guardada: " + nombre + (hechos.length ? ". Marcados como flojos: " + hechos.join(", ") : "") + (avisos.length ? ". Aviso: " + avisos.join(" · ") : "");
}
