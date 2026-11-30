// Vista Asignaturas: tabla con créditos por estado.
import { el, vacio, seccion, tabla, aviso } from "../lib/dom.js";
import { enviarJSON, verArchivo, fijarArchivo } from "../lib/api.js";
import { acciones } from "../editar.js";
import { prepararTemas } from "../lib/preparacion.js";
import { riesgoAsignatura } from "../lib/riesgo.js";
import { estadoNota } from "../lib/riesgo-nota.js";
import { bloqueRiesgo } from "../lib/riesgo-vista.js";
import { condiciones, dec } from "../lib/nota.js";

// «Examen 60 % (mín. 4) · Prácticas 40 %» con lo que tenga definido la asignatura (U2); vacío si no hay nada
function evaluacion(a) {
  const { c } = condiciones(a), t = [];
  for (const [k, n] of [["examen", "Examen"], ["practicas", "Prácticas"]]) { const v = c[k]; if (v.peso !== null || v.minima !== null) t.push(n + (v.peso !== null ? " " + Math.round(v.peso * 100) + " %" : "") + (v.minima !== null ? " (mín. " + dec(v.minima) + ")" : "")); }
  return t.join(" · ");
}

const ordenadas = (d) => d.asignaturas.filter((a) => a.tipo === "asignatura").sort((a, b) => (a.curso - b.curso) || (a.cuatrimestre - b.cuatrimestre) || a.archivo.localeCompare(b.archivo, "es"));

// Archivado por marca (estado: archivada + curso_academico): no se mueve ni se borra nada; el curso terminado sale de /api/data salvo con «Ver archivo»
async function archivar(a, archivar) {
  let curso = a.curso_academico || "";
  if (archivar) {
    const r = prompt("Archivar «" + a.archivo + "»: sale de las vistas (y de /api/data) pero no se mueve ni se borra nada; se recupera con «Ver archivo» → Restaurar.\n\nCurso académico (p. ej. 2026-27; vacío = no anotarlo):", curso);
    if (r === null) return;
    curso = r.trim();
  } else if (!confirm("¿Restaurar «" + a.archivo + "»? Vuelve con estado «aprobada» (cámbialo con Editar si hace falta).")) return;
  try { aviso(await enviarJSON("archivar", { archivo: a.archivo, mtime: a.mtime, archivar, curso_academico: archivar ? curso : "" })); }
  catch (e) { aviso(e.message, true); }
}
const accionArchivo = (a) => [{ texto: a.estado === "archivada" ? "Restaurar" : "Archivar curso", accion: () => archivar(a, a.estado !== "archivada") }];

// Conmutador «Ver archivo»: pide /api/data?archivo=1 (con los cursos archivados). El modo se guarda por pestaña; se recarga para volver a pedir los datos
export function conmutadorArchivo(d) {
  const n = d.nArchivadas || 0, on = verArchivo();
  if (!n && !on) return null;
  const b = el("button", { type: "button", class: "btn-sec btn-peq", "data-ver-archivo": on ? "1" : "0", "aria-pressed": String(on) }, on ? "Ocultar archivo" : "Ver archivo" + (n ? " (" + n + ")" : ""));
  b.title = on ? "Vuelve a ocultar los cursos archivados" : "Muestra también las asignaturas archivadas y todo lo suyo";
  b.addEventListener("click", () => { fijarArchivo(!on); location.reload(); });
  return b;
}

export function asignaturas(d, { punto, hoy }) {
  const asigs = ordenadas(d);
  const porTema = prepararTemas(d, hoy);
  // Semáforo (U10) solo de las que cursas; el resto, en blanco
  const riesgo = (a) => (a.estado === "cursando" ? bloqueRiesgo(riesgoAsignatura(a, d, hoy, porTema, { estadoNota })) : "");
  const cred = {}; for (const a of asigs) cred[a.estado] = (cred[a.estado] || 0) + (Number(a.creditos) || 0);
  return seccion("asignaturas", "Asignaturas", Object.entries(cred).map(([k, v]) => v + " créditos " + k).join(" · "),
    el("p", {}, conmutadorArchivo(d)),
    asigs.length ? tabla(["Asignatura", "Curso", "Cuatrimestre", "Créditos", "Estado", "Profesor", "Horas/semana", "Evaluación", "Riesgo", ""], asigs.map((a) => [el("span", { class: "con-punto" }, punto(a.archivo), a.archivo), a.curso ?? "", a.cuatrimestre ?? "", a.creditos ?? "", (a.estado ?? "") + (a.curso_academico ? " · " + a.curso_academico : ""), a.profesor || "", a.horas_semana_plan ?? "", evaluacion(a), riesgo(a), acciones("asignaturas", a, accionArchivo(a))]), true) : vacio(["Todavía no hay asignaturas.", el("button", { type: "button", class: "btn-sec", "data-abrir": "asignatura" }, "Crear asignatura")]));
}
