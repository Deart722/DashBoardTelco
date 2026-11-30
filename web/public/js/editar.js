// Editar y eliminar notas desde la web (asignaturas, temas, fechas, preguntas de repaso, sesiones y calificaciones).
// Editar reescribe solo las claves cambiadas del frontmatter; eliminar mueve la nota a DashBoardTelco/papelera/.
// Los archivos de raw/ nunca se borran: solo se puede quitar su enlace de una nota.
import { el, aviso, menu, ico, mostrarFlotante, ocultarFlotante } from "./lib/dom.js";
import { enviarJSON } from "./lib/api.js";
import { TIPOS } from "./lib/tipos.js";
import { abrirAnadir } from "./anadir.js";
import { notaDeFecha } from "./lib/u12.js";

const QUE = { asignaturas: "la asignatura", temas: "el tema", examenes: "la fecha", repaso: "la pregunta", sesiones: "la sesión", notas: "la calificación" };
const FECHA = /^\d{4}-\d{2}-\d{2}$/, HORA = /^\d{2}:\d{2}$/;
// Condiciones de evaluación opcionales de la asignatura (U2): se muestran aunque la nota aún no tenga la clave
const CONDICIONES = { nota_minima_examen: "Nota de 0 a 10; vacío = sin mínima.", nota_minima_practicas: "Nota de 0 a 10; vacío = sin mínima.", peso_examen: "Fracción de 0 a 1 (0,6 = 60 %); vacío = sin definir.", peso_practicas: "Fracción de 0 a 1 (0,4 = 40 %); peso_examen + peso_practicas ≤ 1." };
// Etiqueta legible de cada clave del frontmatter (WCAG 2.4.6, 3.3.2); las claves que no estén aquí se muestran con guiones bajos como espacios
const ETIQUETAS = {
  nombre: "Nombre", curso: "Curso", cuatrimestre: "Cuatrimestre", creditos: "Créditos (ECTS)", estado: "Estado", profesor: "Profesor", horas_semana_plan: "Horas de estudio a la semana (plan)",
  nota_minima_examen: "Nota mínima en el examen (sobre 10)", nota_minima_practicas: "Nota mínima en prácticas (sobre 10)", peso_examen: "Peso del examen (fracción 0–1)", peso_practicas: "Peso de las prácticas (fracción 0–1)", curso_academico: "Curso académico",
  asignatura: "Asignatura", numero: "Número del tema", flojo: "Tema flojo", apuntes: "Apuntes enlazados", archivos: "Archivos enlazados", temas: "Temas", tipo: "Tipo",
  fecha: "Fecha", hora: "Hora", peso: "Peso en la nota (fracción 0–1)", tema: "Tema", origen: "Origen", proximo_repaso: "Próximo repaso", intervalo: "Intervalo (días)", facilidad: "Facilidad", ultimo: "Resultado del último repaso", repasos: "Número de repasos", fallos: "Número de fallos",
  minutos: "Minutos", pomodoros: "Pomodoros", prueba: "Prueba", nota: "Nota", nota_maxima: "Nota máxima", temas_flojos: "Temas flojos",
};
const etiqueta = (k) => ETIQUETAS[k] || k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
let dlg = null;

function dialogo() {
  if (dlg) return dlg;
  dlg = el("dialog", { class: "dlg", "aria-labelledby": "editar-titulo" });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  return dlg;
}

// Un control por clave según el tipo de su valor actual; «leer()» devuelve el valor con el mismo tipo
function control(carpeta, clave, v) {
  if (clave === "tipo" && carpeta === "examenes" && Object.hasOwn(TIPOS, v)) {
    const s = el("select", {}, Object.entries(TIPOS).map(([k, t]) => el("option", { value: k }, t))); s.value = v;
    return { nodo: s, leer: () => s.value };
  }
  if (clave === "tipo") { const i = el("input", { type: "text", value: String(v ?? ""), disabled: "" }); return { nodo: i, leer: () => v, ayuda: "No se cambia desde la web." }; }
  if (Array.isArray(v)) {
    const t = el("textarea", { rows: String(Math.min(8, Math.max(2, v.length + 1))) }); t.value = v.map(String).join("\n");
    const numeros = v.length > 0 && v.every((x) => typeof x === "number");
    return { nodo: t, ayuda: "Uno por línea.", leer: () => t.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).map((x) => (numeros && x !== "" && !isNaN(Number(x)) ? Number(x) : x)) };
  }
  if (typeof v === "boolean") {
    const s = el("select", {}, el("option", { value: "true" }, "Sí (true)"), el("option", { value: "false" }, "No (false)")); s.value = String(v);
    return { nodo: s, leer: () => s.value === "true" };
  }
  if (typeof v === "number" || v === null) {
    // Vacío = sin valor; si escribes un número se guarda como número, si no, como texto
    const i = el("input", { type: "text", inputmode: typeof v === "number" ? "decimal" : "text", value: v === null ? "" : String(v) });
    return { nodo: i, leer: () => { const x = i.value.trim().replace(",", "."); return x === "" ? null : !isNaN(Number(x)) ? Number(x) : i.value.trim(); } };
  }
  if (typeof v === "string") {
    const type = FECHA.test(v) ? "date" : HORA.test(v) ? "time" : "text";
    const i = el("input", { type, value: v });
    return { nodo: i, leer: () => i.value.trim() };
  }
  return null; // objetos anidados: no editables
}

export async function abrirEditar(carpeta, archivo) {
  let datos;
  try {
    const r = await fetch("/api/nota?carpeta=" + encodeURIComponent(carpeta) + "&archivo=" + encodeURIComponent(archivo));
    datos = await r.json();
    if (!datos.ok) throw new Error(datos.error);
  } catch (e) { aviso("No se pudo leer la nota: " + e.message, true); return; }
  const d = dialogo();
  const controles = [], omitidas = [];
  const campos = carpeta === "asignaturas" ? { ...datos.fm, ...Object.fromEntries(Object.keys(CONDICIONES).filter((k) => !Object.hasOwn(datos.fm, k)).map((k) => [k, null])) } : datos.fm;
  for (const [k, v] of Object.entries(campos)) { const c = control(carpeta, k, v); if (c && carpeta === "asignaturas" && CONDICIONES[k]) c.ayuda = CONDICIONES[k]; if (c) controles.push([k, v, c]); else omitidas.push(k); }
  const msg = el("div", { class: "msg", role: "status" }), btn = el("button", { type: "submit", class: "btn" }, "Guardar");
  const errEl = el("div", { class: "msg err", id: "editar-err", role: "alert", hidden: "" }); // errores aparte, en role=alert (WCAG 3.3.1, 4.1.3)
  const limpiarErr = () => { errEl.hidden = true; errEl.replaceChildren(); for (const [, , c] of controles) { c.nodo.removeAttribute("aria-invalid"); if (c.nodo.getAttribute("aria-describedby") === "editar-err") c.nodo.removeAttribute("aria-describedby"); } };
  const f = el("form", { class: "form", novalidate: "" },
    el("p", { class: "desc" }, "Se reescriben solo los campos que cambies; el resto de la nota queda igual. Para renombrar la nota, hazlo en Obsidian: así se actualizan los enlaces que apuntan a ella."),
    el("div", { class: "campos" }, controles.map(([k, , c]) => el("label", { class: "campo" + (c.nodo.tagName === "TEXTAREA" ? " ancho" : "") }, el("span", {}, etiqueta(k)), c.nodo, c.ayuda ? el("small", {}, c.ayuda) : null))),
    omitidas.length ? el("p", { class: "nota-pie" }, "No editables aquí: " + omitidas.join(", ") + ".") : null,
    el("div", { class: "acciones" }, btn, el("button", { type: "button", class: "btn-sec", "data-cerrar": "" }, "Cancelar"), msg, errEl));
  f.querySelector("[data-cerrar]").addEventListener("click", () => d.close());
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    limpiarErr();
    const cambios = {};
    for (const [k, v, c] of controles) { const n = c.leer(); if (JSON.stringify(n) !== JSON.stringify(v)) cambios[k] = n; }
    if (!Object.keys(cambios).length) { msg.className = "msg"; msg.textContent = "No has cambiado nada."; return; }
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); msg.className = "msg"; msg.textContent = "Guardando…";
    try {
      const t = await enviarJSON("editar", { carpeta, archivo, mtime: datos.mtime, cambios });
      d.close(); aviso(t);
      if (carpeta === "examenes" && cambios.estado === "hecho" && datos.fm.estado !== "hecho") ofrecerNota({ ...datos.fm, archivo }); // U12
    }
    catch (er) {
      msg.className = "msg"; msg.textContent = "";
      errEl.replaceChildren("✘ " + er.message); errEl.hidden = false; btn.disabled = false; btn.removeAttribute("aria-busy");
      // Se marcan los campos cambiados que el mensaje menciona por su clave o por su etiqueta
      const malos = controles.filter(([k, , c]) => k in cambios && (er.message.includes(k) || er.message.includes(etiqueta(k))));
      for (const [, , c] of malos) { c.nodo.setAttribute("aria-invalid", "true"); c.nodo.setAttribute("aria-describedby", "editar-err"); }
      malos[0]?.[2].nodo.focus();
    }
  });
  d.replaceChildren(el("div", { class: "dlg-in" },
    el("div", { class: "dlg-cab" }, el("h2", { id: "editar-titulo" }, "Editar " + QUE[carpeta]), el("button", { type: "button", class: "cerrar", "aria-label": "Cerrar" }, ico("x"))),
    el("p", { class: "muted dlg-sub" }, archivo), f));
  d.querySelector(".cerrar").addEventListener("click", () => d.close());
  if (!d.open) d.showModal();
  f.querySelector("input:not([disabled]), select, textarea")?.focus();
}

export async function eliminarNota(carpeta, archivo, mtime) {
  if (!confirm("¿Eliminar " + QUE[carpeta] + " «" + archivo + "»?\n\nNo se borra: se mueve a DashBoardTelco/papelera/ y puedes restaurarla desde la vista Papelera. Los archivos de raw/ no se tocan.")) return;
  let forzar = false;
  if (carpeta === "asignaturas" || carpeta === "temas") {
    try {
      const r = await (await fetch("/api/enlazan?carpeta=" + encodeURIComponent(carpeta) + "&archivo=" + encodeURIComponent(archivo))).json();
      if (!r.ok) throw new Error(r.error);
      if (r.n) {
        const lista = r.notas.slice(0, 12).map((n) => "· " + n.split("/").pop().replace(/\.md$/i, "")).join("\n") + (r.n > 12 ? "\n· …y " + (r.n - 12) + " más" : "");
        if (!confirm("«" + archivo + "» está enlazada desde " + r.n + (r.n === 1 ? " nota" : " notas") + ":\n\n" + lista + "\n\nEsos enlaces quedarán rotos. ¿Eliminarla de todos modos?")) return;
        forzar = true;
      }
    } catch (e) { aviso("No se pudo comprobar quién la enlaza: " + e.message, true); return; }
  }
  try { aviso(await enviarJSON("eliminar", { carpeta, archivo, mtime, forzar })); }
  catch (e) { aviso(e.message, true); }
}

// Quita el enlace a un archivo de raw/ de una nota (tema o fecha). El archivo no se mueve ni se borra.
export async function quitarArchivo(carpeta, archivo, enlace, mtime) {
  const nombre = enlace.split("/").pop();
  if (!confirm("¿Quitar «" + nombre + "» de " + QUE[carpeta] + " «" + archivo + "»?\n\nSolo se quita el enlace; el archivo sigue en raw/.")) return;
  try { aviso(await enviarJSON("quitar-archivo", { carpeta, archivo, enlace, mtime })); }
  catch (e) { aviso(e.message, true); }
}

// U12: tras marcar una fecha «hecho», aviso con «Apuntar nota»: abre Calificación con asignatura, prueba, fecha y peso de la fecha ya puestos
let ofertaEl = null, ofertaT;
export function ofrecerNota(fecha) {
  if (!ofertaEl) { ofertaEl = el("div", { class: "toast", role: "status", "aria-live": "polite", popover: "manual" }); document.body.append(ofertaEl); }
  const b = el("button", { type: "button", class: "btn-mini", "data-apuntar-nota": "" }, "Apuntar nota");
  b.addEventListener("click", () => { ocultarFlotante(ofertaEl); abrirAnadir("calificacion", notaDeFecha(fecha)); });
  ofertaEl.className = "toast";
  ofertaEl.replaceChildren("✔ Fecha marcada como hecha. ", b);
  mostrarFlotante(ofertaEl);
  clearTimeout(ofertaT); ofertaT = setTimeout(() => ocultarFlotante(ofertaEl), 20000);
}

// «Marcar como hecha»: pone estado: hecho en la fecha (con su mtime; 409 si cambió) y ofrece apuntar la nota
export async function marcarHecha(fecha) {
  try { await enviarJSON("editar", { carpeta: "examenes", archivo: fecha.archivo, mtime: fecha.mtime, cambios: { estado: "hecho" } }); ofrecerNota(fecha); }
  catch (e) { aviso(e.message, true); }
}

// Menú «⋯» con «Editar» y «Eliminar» para una nota; «extra» añade acciones propias de la vista al principio
export function acciones(carpeta, nota, extra = []) {
  return el("span", { class: "acc" }, menu("Acciones de " + nota.archivo, [...extra,
    { texto: "Editar", accion: () => abrirEditar(carpeta, nota.archivo) },
    { texto: "Eliminar", peligro: true, accion: () => eliminarNota(carpeta, nota.archivo, nota.mtime) }]));
}

// Menú «⋯» con «Quitar de este tema/fecha» para un archivo enlazado (solo quita el enlace; el archivo sigue en raw/)
export function botonQuitar(carpeta, nota, enlace) {
  return menu("Acciones de " + enlace.split("/").pop(), [{ texto: carpeta === "temas" ? "Quitar de este tema" : "Quitar de esta fecha", accion: () => quitarArchivo(carpeta, nota.archivo, enlace, nota.mtime) }]);
}
