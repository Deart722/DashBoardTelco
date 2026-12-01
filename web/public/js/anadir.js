// Cuadro «+ Añadir»: diálogo con pestañas (se construye una vez y no se repinta).
import { el, soloEnCasa } from "./lib/dom.js";
import { nombreDe, ymd, tam, limpiar } from "./lib/formato.js";
import { enviar, enviarJSON, leerRaw, soloCasa } from "./lib/api.js";
import { TIPOS } from "./lib/tipos.js";

const ANADIR = document.getElementById("anadir");
const PESTANAS = {};
const selAsig = [];
const EXT_OK = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".md", ".txt", ".docx", ".pptx", ".xlsx", ".zip"];
const MAX_ARCHIVO = 500 * 1024 * 1024;
let ultimosDatos = null, asigPreferida = "", pestanaActual = "asignatura";
const CLAVE_MIN = "dbt.sesion.minutos"; // minutos de la última sesión guardada: se proponen en la siguiente
const leerMin = () => { try { return localStorage.getItem(CLAVE_MIN) || ""; } catch { return ""; } };
const guardarMin = (v) => { try { localStorage.setItem(CLAVE_MIN, v); } catch { /* sin almacenamiento: no se recuerda */ } };

// Archivos de raw/ para el origen de una pregunta: no van en /api/data, se piden al abrir la pestaña Pregunta (y al cambiar los datos con ella abierta)
let rawLista = [], alLlegarRaw = null;
function refrescarRaw() {
  leerRaw().then((j) => { rawLista = j.raw || []; alLlegarRaw?.(); }).catch(() => { /* sin lista: el origen se elige solo entre las notas de wiki/ */ });
}

function mostrarPestana(id) {
  if (!PESTANAS[id]) return;
  pestanaActual = id;
  if (id === "pregunta") refrescarRaw();
  for (const [k, { b, panel }] of Object.entries(PESTANAS)) {
    const on = k === id;
    b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; panel.hidden = !on;
  }
  // En móvil las pestañas se desplazan en horizontal: deja la activa a la vista
  PESTANAS[id].b.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}
let textoOrden = null;
let rellenarSesion = null;
let rellenarCalificacion = null;
// «valores» (opcional) rellena el formulario de Sesión: { asignatura, tema, minutos }
export function abrirAnadir(id, valores) {
  // Sin asignaturas, lo único útil es crear una
  if (ultimosDatos && !ultimosDatos.asignaturas.length) id = "asignatura";
  else if (!id) id = pestanaActual;
  mostrarPestana(id);
  if (id === "sesion" && rellenarSesion) rellenarSesion(valores || { minutos: leerMin(), recuerdo: true });
  if (id === "calificacion" && valores && rellenarCalificacion) rellenarCalificacion(valores); // U12: desde una fecha marcada «hecho»
  if (!ANADIR.open) ANADIR.showModal();
  PESTANAS[id].panel.querySelector("input:not([type=file]), select, textarea")?.focus();
}

const campo = (etq, input, ayuda, clase) => el("label", { class: "campo" + (clase ? " " + clase : "") }, el("span", {}, etq), input, ayuda ? el("small", {}, ayuda) : null);
const entrada = (type, attrs = {}) => el("input", { type, ...attrs });
const desplegable = (opts) => { const s = el("select", {}); opts.forEach(([v, t]) => s.append(el("option", { value: v }, t))); return s; };
function selectorAsignatura() { const s = el("select", { required: "" }); selAsig.push(s); return s; }

// Un formulario por pestaña. «siguiente» devuelve [texto, pestaña] para ofrecer el paso lógico que sigue.
function formulario(id, num, titulo, texto, campos, boton, accion, siguiente) {
  const msg = el("div", { class: "msg", role: "status" });
  const errId = "err-" + id, errEl = el("div", { class: "msg err", id: errId, role: "alert", hidden: "" }); // los errores van aparte, en un role=alert (WCAG 3.3.1, 4.1.3)
  const btn = el("button", { type: "submit", class: "btn" }, boton);
  const f = el("form", { class: "form", novalidate: "" }, texto ? el("p", { class: "desc" }, texto) : null, el("div", { class: "campos" }, campos), el("div", { class: "acciones" }, btn, msg, errEl));
  const limpiarErrores = () => { errEl.hidden = true; errEl.replaceChildren(); for (const c of f.querySelectorAll("[aria-invalid]")) { c.removeAttribute("aria-invalid"); if (c.getAttribute("aria-describedby") === errId) c.removeAttribute("aria-describedby"); } };
  const marcar = (cs) => { for (const c of cs) { c.setAttribute("aria-invalid", "true"); c.setAttribute("aria-describedby", errId); } };
  f.addEventListener("input", (e) => { const c = e.target; if (c.getAttribute?.("aria-invalid") && c.getAttribute("aria-describedby") === errId) { c.removeAttribute("aria-invalid"); c.removeAttribute("aria-describedby"); } });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    limpiarErrores();
    if (!f.checkValidity()) {
      const malos = [...f.elements].filter((c) => c.willValidate && !c.checkValidity());
      marcar(malos);
      const nombres = malos.map((c) => c.closest("label")?.querySelector("span")?.textContent).filter(Boolean);
      errEl.replaceChildren("✘ Revisa los campos obligatorios o con un valor no válido" + (nombres.length ? ": " + nombres.join(", ") : "") + ".");
      errEl.hidden = false; msg.replaceChildren(); malos[0]?.focus(); return;
    }
    msg.className = "msg"; msg.replaceChildren("Guardando…"); btn.disabled = true; btn.setAttribute("aria-busy", "true");
    try {
      const t = await accion();
      msg.className = "msg ok"; msg.replaceChildren(el("span", {}, "✔ " + t));
      const sig = siguiente && siguiente();
      if (sig) msg.append(el("button", { type: "button", class: "btn-sec", "data-abrir": sig[1] }, sig[0] + " →"));
      f.reset(); actualizarSelects(ultimosDatos);
    } catch (er) {
      msg.className = "msg"; msg.replaceChildren();
      errEl.replaceChildren("✘ " + er.message); errEl.hidden = false;
      if (er.campo) { marcar([er.campo]); er.campo.focus(); }
    }
    finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
  });
  const b = el("button", { type: "button", role: "tab", id: "tab-" + id, "aria-controls": "panel-" + id, "aria-selected": "false", tabindex: "-1" }, titulo);
  b.addEventListener("click", () => mostrarPestana(id));
  const panel = el("div", { id: "panel-" + id, role: "tabpanel", "aria-labelledby": "tab-" + id }, f);
  panel.hidden = true;
  PESTANAS[id] = { b, panel };
  return f;
}

// Zona para arrastrar y soltar varios archivos (se usa en Archivos y en Fechas)
function zonaArchivos() {
  const fichero = entrada("file", { multiple: "", class: "vh", accept: EXT_OK.join(",") });
  // Web remota: los archivos van a raw/ del PC; en lugar de la zona, el aviso (el input queda fuera del formulario y siempre vacío)
  if (soloCasa()) return { zona: el("p", { class: "campo ancho" }, soloEnCasa("Subir archivos")), fichero, pintarZona: () => {} };
  const zonaT = el("span", { class: "zona-t" }), zonaI = el("span", { class: "zona-i" });
  const zona = el("label", { class: "zona ancho" }, fichero, el("span", { class: "zona-ico", "aria-hidden": "true" }, "↑"), zonaT, zonaI);
  const pintarZona = () => {
    const fs = [...fichero.files], f = fs[0], total = fs.reduce((s, x) => s + x.size, 0);
    zona.classList.toggle("lleno", !!f);
    zonaT.replaceChildren(!f ? el("span", {}, el("b", {}, "Arrastra aquí los archivos"), " o haz clic para elegirlos") : el("b", {}, fs.length === 1 ? f.name : fs.length + " archivos"));
    zonaI.textContent = f ? tam(total) + " · haz clic para cambiarlos" : "PDF, fotos, Word, PowerPoint, Excel, texto o zip · varios a la vez · máximo 500 MB cada uno";
  };
  pintarZona();
  fichero.addEventListener("change", pintarZona);
  for (const t of ["dragenter", "dragover"]) zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add("sobre"); });
  for (const t of ["dragleave", "drop"]) zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.remove("sobre"); });
  zona.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) { fichero.files = e.dataTransfer.files; pintarZona(); } });
  return { zona, fichero, pintarZona };
}

// Comprueba todos los archivos antes de subir ninguno
export function comprobarArchivos(fs) {
  for (const f of fs) {
    const ext = (f.name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
    if (!EXT_OK.includes(ext)) throw new Error(f.name + ": no se admiten archivos " + (ext || "sin extensión") + ". Admitidos: " + EXT_OK.join(" "));
    if (f.size > MAX_ARCHIVO) throw new Error(f.name + " pesa " + tam(f.size) + " y el máximo es 500 MB.");
  }
}

// mtime actual de una nota (para encadenar escrituras propias sobre la misma nota); undefined si no se puede leer
export async function mtimeNota(carpeta, archivo) {
  try { const j = await (await fetch("/api/nota?carpeta=" + carpeta + "&archivo=" + encodeURIComponent(archivo))).json(); return j.ok ? j.mtime : undefined; }
  catch { return undefined; }
}

// Sube varios archivos de uno en uno; «extra» son los parámetros de destino (tema, tipo o fecha).
// «mtime» es el de la nota del tema o de la fecha tal como la leyó la web: si cambió, el servidor guarda el archivo pero no lo enlaza (409).
// Entre un archivo y el siguiente se relee el mtime, porque el propio enlace acaba de cambiar la nota.
export async function subirArchivos(fs, asignatura, extra, mtime) {
  const hechos = [], fallos = [], destino = extra.fecha ? ["examenes", extra.fecha] : extra.tema ? ["temas", extra.tema] : null;
  for (const f of fs) {
    const q = new URLSearchParams(extra); if (destino && mtime !== undefined) q.set("mtime", mtime);
    try {
      const msg = await enviar("/api/archivo?asignatura=" + encodeURIComponent(asignatura) + "&" + q + "&nombre=" + encodeURIComponent(f.name), { headers: { "Content-Type": "application/octet-stream" }, body: f });
      hechos.push(msg);
      if (destino && !msg.includes("Aviso:")) mtime = await mtimeNota(...destino);
    }
    catch (e) { fallos.push(f.name + ": " + e.message); }
  }
  if (fs.length === 1) { if (fallos.length) throw new Error(fallos[0].replace(/^[^:]+: /, "")); return hechos[0]; }
  if (!hechos.length) throw new Error("No se subió ninguno. " + fallos.join(" · "));
  return hechos.length + " de " + fs.length + " subidos" + (fallos.length ? ". Fallaron: " + fallos.join(" · ") : ".");
}

function construirFormularios() {
  const cuerpo = document.getElementById("anadir-cuerpo");
  const tabs = el("div", { class: "tabs", role: "tablist", "aria-label": "Qué quieres añadir" });
  tabs.addEventListener("keydown", (e) => {
    const ids = Object.keys(PESTANAS), i = ids.indexOf(pestanaActual);
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? ids.length - 1 : null;
    if (n === null) return;
    e.preventDefault(); const id = ids[(n + ids.length) % ids.length]; mostrarPestana(id); PESTANAS[id].b.focus();
  });

  // 1. Asignatura
  const nombre = entrada("text", { required: "", maxlength: "120", placeholder: "Ej.: Señales y sistemas" });
  const curso = entrada("number", { min: "1", max: "6", inputmode: "numeric", placeholder: "1–6" }), cuatri = desplegable([["", "—"], ["1", "1.º"], ["2", "2.º"]]);
  const cred = entrada("number", { min: "0", step: "0.5", inputmode: "decimal", placeholder: "Ej.: 6" }), estado = desplegable([["cursando", "Cursando"], ["aprobada", "Aprobada"], ["pendiente", "Pendiente"]]);
  const prof = entrada("text", { maxlength: "120", placeholder: "Opcional" }), horas = entrada("number", { min: "0", step: "0.5", inputmode: "decimal", placeholder: "Ej.: 6" });
  // Condiciones de evaluación (U2), opcionales: de la guía docente. Los pesos se escriben en % y se guardan como fracción.
  const minEx = entrada("number", { min: "0", max: "10", step: "0.1", inputmode: "decimal", placeholder: "Opcional" }), minPr = entrada("number", { min: "0", max: "10", step: "0.1", inputmode: "decimal", placeholder: "Opcional" });
  const pesoEx = entrada("number", { min: "0", max: "100", step: "1", inputmode: "decimal", placeholder: "Opcional" }), pesoPr = entrada("number", { min: "0", max: "100", step: "1", inputmode: "decimal", placeholder: "Opcional" });
  const cursoAc = entrada("text", { maxlength: "9", placeholder: "Ej.: 2026-27", pattern: "\\d{4}-\\d{2}(\\d{2})?" });
  const aFraccion = (v) => (String(v).trim() === "" ? "" : String(Math.round(Number(v) * 100) / 10000));
  formulario("asignatura", 1, "Asignatura", "", [campo("Nombre", nombre, "", "ancho"), campo("Curso", curso), campo("Cuatrimestre", cuatri), campo("Créditos (ECTS)", cred), campo("Horas de estudio a la semana", horas, "Para compararlas con las reales"), campo("Estado", estado), campo("Profesor", prof), campo("Curso académico", cursoAc, "Opcional (2026-27). Si repites la asignatura otro año, ponle el curso al nombre: «Nombre 2026-27»"), campo("Nota mínima en el examen (sobre 10)", minEx, "Opcional: si no la alcanzas, no apruebas aunque la media pase de 5"), campo("Nota mínima en prácticas (sobre 10)", minPr, "Opcional"), campo("Peso del examen (%)", pesoEx, "Opcional: con el de prácticas, no más de 100 %"), campo("Peso de las prácticas (%)", pesoPr, "Opcional")], "Crear asignatura",
    () => { asigPreferida = limpiar(nombre.value); return enviarJSON("asignatura", { nombre: nombre.value, curso: curso.value, cuatrimestre: cuatri.value, creditos: cred.value, estado: estado.value, profesor: prof.value, horas_semana_plan: horas.value, curso_academico: cursoAc.value, nota_minima_examen: minEx.value, nota_minima_practicas: minPr.value, peso_examen: aFraccion(pesoEx.value), peso_practicas: aFraccion(pesoPr.value) }); },
    () => ["Añadir sus temas", "temas"]);

  // 2. Temas (uno o varios, con numeración automática)
  const asT = selectorAsignatura(), nomT = el("textarea", { required: "", rows: "6", placeholder: "Un tema por línea, por ejemplo:\nIntroducción\nCapa de enlace\nCapa de red" }), numT = entrada("number", { min: "0", inputmode: "numeric", placeholder: "Automático" });
  formulario("temas", 2, "Temas", "Pega el temario: un tema por línea. Se numeran solos a continuación de los que ya tenga la asignatura.", [campo("Asignatura", asT), campo("Empezar en el número", numT, "Vacío: sigue la numeración"), campo("Temas", nomT, "", "ancho")], "Crear temas",
    () => { asigPreferida = asT.value; return enviarJSON("tema", { asignatura: asT.value, nombres: nomT.value.split(/\r?\n/), numero: numT.value }); },
    () => (soloCasa() ? null : ["Subir sus archivos", "archivo"]));

  // 3. Archivo, con zona para arrastrar y soltar
  const { zona, fichero, pintarZona } = zonaArchivos();
  const asA = selectorAsignatura(), temaA = el("select", {}), tipoA = desplegable([["apuntes", "Apuntes"], ["ejercicios", "Ejercicios"]]);
  const llenarTemas = () => { const v = temaA.value; temaA.replaceChildren(el("option", { value: "" }, "Sin tema")); (ultimosDatos?.temas || []).filter((t) => nombreDe(t.asignatura) === asA.value).sort((a, b) => (a.numero || 0) - (b.numero || 0)).forEach((t) => temaA.append(el("option", { value: t.archivo }, t.archivo))); if ([...temaA.options].some((o) => o.value === v)) temaA.value = v; };
  asA.addEventListener("change", llenarTemas); asA.llenarTemas = llenarTemas;
  const fA = formulario("archivo", 3, "Archivos", "Se guardan en raw/<Asignatura>/ y nunca sobrescriben otro. Puedes subir varias fotos a la vez. Con tema, quedan enlazados en él como apuntes o como ejercicios.", [zona, campo("Asignatura", asA), campo("Tema", temaA, "Opcional: lo enlaza en el tema"), campo("Son", tipoA, "Ejercicios: se añaden como casillas en el tema")], "Subir",
    async () => {
      const fs = [...fichero.files]; if (!fs.length) throw Object.assign(new Error("Elige o arrastra al menos un archivo."), { campo: fichero });
      comprobarArchivos(fs);
      asigPreferida = asA.value;
      return subirArchivos(fs, asA.value, { tema: temaA.value, tipo: tipoA.value }, (ultimosDatos?.temas || []).find((t) => t.archivo === temaA.value)?.mtime);
    });
  fA.addEventListener("reset", () => setTimeout(pintarZona));
  if (soloCasa()) for (const c of fA.elements) c.disabled = true; // la pestaña queda para ver qué hay, sin poder enviar

  // 4. Fechas: examen, entrega, práctica o laboratorio, con sus archivos (enunciado, código, informe…)
  const asE = selectorAsignatura(), tipoE = desplegable(Object.entries(TIPOS)), nomE = entrada("text", { maxlength: "120", placeholder: "Opcional, ej.: Parcial 1" }), fecE = entrada("date", { required: "", min: ymd(new Date()) });
  const horaE = entrada("time", {}), pesoE = entrada("number", { min: "0", max: "100", step: "1", inputmode: "numeric", placeholder: "Ej.: 30" });
  const campoFecha = campo("Fecha", fecE), etqFecha = campoFecha.querySelector("span");
  const rotular = () => { etqFecha.textContent = tipoE.value === "entrega" ? "Fecha de entrega" : tipoE.value === "practica" || tipoE.value === "laboratorio" ? "Fecha de realización" : "Fecha"; };
  tipoE.addEventListener("change", rotular); rotular();
  const zE = zonaArchivos();
  const fE = formulario("examen", 4, "Fechas", "Se crea una casilla de plan por cada semana hasta la fecha; tú escribes qué estudiar en cada una. Los archivos van a raw/<Asignatura>/<Título>/ y quedan enlazados en la nota.", [campo("Asignatura", asE), campo("Tipo", tipoE), campoFecha, campo("Hora", horaE, "Opcional"), campo("Nombre", nomE), campo("Peso en la nota", el("span", { class: "sufijo" }, pesoE, el("i", {}, "%")), "Opcional"), zE.zona], "Crear y generar plan",
    async () => {
      const fs = [...zE.fichero.files]; comprobarArchivos(fs);
      asigPreferida = asE.value; const p = pesoE.value.trim();
      const msg = await enviarJSON("examen", { asignatura: asE.value, tipo: tipoE.value, nombre: nomE.value, fecha: fecE.value, hora: horaE.value, peso: p === "" ? "" : String(Number(p) / 100) });
      if (!fs.length) return msg;
      // Mismo título que pone el servidor
      const titulo = limpiar((limpiar(nomE.value) || TIPOS[tipoE.value]) + " - " + asE.value + " - " + fecE.value);
      try { return msg + ". Archivos: " + await subirArchivos(fs, asE.value, { fecha: titulo }, await mtimeNota("examenes", titulo)); } // la nota la acaba de crear esta misma acción
      catch (e) { return msg + ". Archivos: ✘ " + e.message; }
    });
  fE.addEventListener("reset", () => setTimeout(() => { zE.pintarZona(); rotular(); }));

  // 5. Pregunta de repaso: siempre con su origen (nota de wiki/ o archivo de raw/<Asignatura>/)
  const asP = selectorAsignatura(), temaP = el("select", { required: "" }), origenP = el("select", { required: "" });
  const pregP = el("textarea", { required: "", rows: "3", maxlength: "2000", placeholder: "Ej.: ¿Qué es un conjunto vacío?" });
  const respP = el("textarea", { required: "", rows: "4", maxlength: "5000", placeholder: "La respuesta, sacada del origen" });
  const llenarP = () => {
    const vt = temaP.value, vo = origenP.value, a = asP.value;
    temaP.replaceChildren(el("option", { value: "" }, "Elige tema…"));
    (ultimosDatos?.temas || []).filter((t) => nombreDe(t.asignatura) === a).sort((x, y) => (x.numero || 0) - (y.numero || 0)).forEach((t) => temaP.append(el("option", { value: t.archivo }, t.archivo)));
    if ([...temaP.options].some((o) => o.value === vt)) temaP.value = vt;
    const wiki = (ultimosDatos?.wiki || []).filter((n) => !["index", "log"].includes(n.toLowerCase()));
    const raw = rawLista.filter((r) => r.startsWith("raw/" + a + "/"));
    origenP.replaceChildren(el("option", { value: "" }, "Elige el origen…"),
      wiki.length ? el("optgroup", { label: "wiki/" }, wiki.map((n) => el("option", { value: n }, n))) : null,
      raw.length ? el("optgroup", { label: "raw/" + a + "/" }, raw.map((r) => el("option", { value: r }, r.slice(("raw/" + a + "/").length)))) : null);
    if ([...origenP.options].some((o) => o.value === vo)) origenP.value = vo;
  };
  asP.addEventListener("change", llenarP); asP.llenarTemas = llenarP; alLlegarRaw = llenarP;
  formulario("pregunta", 5, "Pregunta", "Crea una pregunta de repaso en repaso/ a partir de una nota de wiki/ o un archivo de raw/ (el origen es obligatorio). Toca repasarla hoy.", [campo("Asignatura", asP), campo("Tema", temaP), campo("Origen", origenP, "De dónde sale la respuesta", "ancho"), campo("Pregunta", pregP, "", "ancho"), campo("Respuesta", respP, "Se guarda plegada bajo «Respuesta»", "ancho")], "Crear pregunta",
    () => { asigPreferida = asP.value; return enviarJSON("pregunta", { asignatura: asP.value, tema: temaP.value, origen: origenP.value, pregunta: pregP.value, respuesta: respP.value }); });

  // Temas de una asignatura como <option>, ordenados por número
  const opcionesTemas = (a) => (ultimosDatos?.temas || []).filter((t) => nombreDe(t.asignatura) === a).sort((x, y) => (x.numero || 0) - (y.numero || 0)).map((t) => el("option", { value: t.archivo }, t.archivo));

  // 6. Sesión de estudio
  const fecS = entrada("date", { required: "", value: ymd(new Date()) }), asS = selectorAsignatura(), temaS = el("select", {});
  const minS = entrada("number", { min: "1", max: "1440", step: "1", inputmode: "numeric", placeholder: "Ej.: 50" }), pomS = entrada("number", { min: "1", step: "1", inputmode: "numeric", placeholder: "Ej.: 2" });
  const comS = el("textarea", { rows: "3", maxlength: "5000", placeholder: "Opcional: qué hiciste" });
  asS.llenarTemas = () => { const v = temaS.value; temaS.replaceChildren(el("option", { value: "" }, "Sin tema"), ...opcionesTemas(asS.value)); if ([...temaS.options].some((o) => o.value === v)) temaS.value = v; };
  asS.addEventListener("change", asS.llenarTemas);
  rellenarSesion = ({ asignatura, tema, minutos, recuerdo }) => {
    if (recuerdo && (minS.value || pomS.value)) return; // no pisa lo que ya estás escribiendo
    if (asignatura && [...asS.options].some((o) => o.value === asignatura)) { asS.value = asignatura; asS.llenarTemas(); }
    if (tema && [...temaS.options].some((o) => o.value === tema)) temaS.value = tema;
    if (minutos) { minS.value = minutos; pomS.value = ""; }
  };
  formulario("sesion", 6, "Sesión", "Apunta una sesión de estudio en sesiones/. Si ya hay una de esa asignatura ese día, se crea otra con « (2)», « (3)»…", [campo("Fecha", fecS), campo("Asignatura", asS), campo("Tema", temaS, "Opcional"), campo("Minutos", minS, "O deja vacío y pon pomodoros"), campo("Pomodoros", pomS, "1 pomodoro = 25 min"), campo("Comentario", comS, "", "ancho")], "Guardar sesión",
    () => {
      if (!minS.value.trim() && !pomS.value.trim()) throw Object.assign(new Error("Pon los minutos o los pomodoros."), { campo: minS });
      asigPreferida = asS.value;
      if (minS.value.trim()) guardarMin(minS.value.trim());
      return enviarJSON("sesion", { fecha: fecS.value, asignatura: asS.value, tema: temaS.value, minutos: minS.value, pomodoros: pomS.value, comentario: comS.value });
    });

  // 7. Calificación
  const asC = selectorAsignatura(), pruebaC = desplegable([["parcial", "Parcial"], ["examen", "Examen"], ["práctica", "Práctica"]]), fecC = entrada("date", { required: "", value: ymd(new Date()) });
  const notaC = entrada("number", { required: "", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Ej.: 6.5" }), maxC = entrada("number", { min: "0.01", step: "0.01", inputmode: "decimal", value: "10" });
  const pesoC = entrada("number", { min: "0", max: "100", step: "1", inputmode: "numeric", placeholder: "Ej.: 30" });
  const flojosC = el("select", { multiple: "", size: "5" }), marcarC = entrada("checkbox", {});
  asC.llenarTemas = () => { const v = [...flojosC.selectedOptions].map((o) => o.value); flojosC.replaceChildren(...opcionesTemas(asC.value)); for (const o of flojosC.options) o.selected = v.includes(o.value); };
  asC.addEventListener("change", asC.llenarTemas);
  // «valores»: { asignatura, prueba, fecha, peso (en %) } de la fecha que se acaba de marcar «hecho»
  rellenarCalificacion = ({ asignatura, prueba, fecha, peso }) => {
    if (asignatura && [...asC.options].some((o) => o.value === asignatura)) { asC.value = asignatura; asC.llenarTemas(); }
    if (prueba && [...pruebaC.options].some((o) => o.value === prueba)) pruebaC.value = prueba;
    if (fecha) fecC.value = fecha;
    pesoC.value = peso ?? "";
  };
  formulario("calificacion", 7, "Calificación", "Guarda una nota en notas/. Los temas flojos quedan en la calificación; si marcas la casilla, además se marcan como flojos en su tema para darles prioridad en el repaso.", [campo("Asignatura", asC), campo("Prueba", pruebaC), campo("Fecha", fecC), campo("Nota", notaC), campo("Nota máxima", maxC), campo("Peso en la nota", el("span", { class: "sufijo" }, pesoC, el("i", {}, "%")), "Opcional"),
    campo("Temas flojos", flojosC, "Ctrl o Mayús + clic para elegir varios", "ancho"), el("label", { class: "campo-chk ancho" }, marcarC, el("span", {}, "Marcar estos temas como flojos (pone flojo: true en cada tema)"))], "Guardar calificación",
    () => {
      asigPreferida = asC.value; const p = pesoC.value.trim();
      return enviarJSON("calificacion", { asignatura: asC.value, prueba: pruebaC.value, fecha: fecC.value, nota: notaC.value, nota_maxima: maxC.value, peso: p, temas_flojos: [...flojosC.selectedOptions].map((o) => o.value), marcarFlojos: marcarC.checked, mtimes: Object.fromEntries([...flojosC.selectedOptions].map((o) => [o.value, (ultimosDatos?.temas || []).find((t) => t.archivo === o.value)?.mtime])) });
    });

  for (const { b } of Object.values(PESTANAS)) tabs.append(b);
  textoOrden = el("p", { class: "orden" }, "Orden recomendado: la asignatura, después sus temas; luego sube archivos y apunta las fechas.");
  cuerpo.append(tabs, textoOrden, ...Object.values(PESTANAS).map((p) => p.panel));
  mostrarPestana("asignatura");
}

// Rellena los selectores de asignatura con los datos más recientes
export function actualizarSelects(d) {
  if (!d) return;
  ultimosDatos = d;
  if (pestanaActual === "pregunta" && ANADIR?.open) refrescarRaw();
  // El orden recomendado solo sirve mientras falten asignaturas o temas
  if (textoOrden) textoOrden.hidden = d.asignaturas.length > 0 && (d.temas || []).length > 0;
  const nombres = d.asignaturas.map((a) => a.archivo).sort((a, b) => a.localeCompare(b, "es"));
  for (const s of selAsig) {
    const v = s.value; s.replaceChildren();
    if (!nombres.length) s.append(el("option", { value: "" }, "Crea primero una asignatura"));
    nombres.forEach((n) => s.append(el("option", { value: n }, n)));
    if (nombres.includes(asigPreferida)) s.value = asigPreferida; else if (nombres.includes(v)) s.value = v;
    if (s.llenarTemas) s.llenarTemas();
  }
}

export function iniciarAnadir() {
  construirFormularios();
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-abrir]"); if (b) abrirAnadir(b.dataset.abrir); });
  ANADIR.querySelector(".cerrar").addEventListener("click", () => ANADIR.close());
  ANADIR.addEventListener("click", (e) => { if (e.target === ANADIR) ANADIR.close(); }); // clic fuera del cuadro
  ANADIR.addEventListener("close", () => { if (location.hash === "#anadir") history.replaceState(null, "", location.pathname + "#/hoy"); });
  window.addEventListener("hashchange", () => { if (location.hash === "#anadir") abrirAnadir(); });
  // Un archivo soltado fuera de la zona de subida no debe abrirse en la pestaña
  for (const t of ["dragover", "drop"]) window.addEventListener(t, (e) => { if (!e.target.closest?.(".zona")) e.preventDefault(); });
}
