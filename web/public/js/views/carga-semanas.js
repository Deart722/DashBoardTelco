// Carga por semana (U4, vista Calendario): las próximas semanas con sus fechas, peso, casillas del plan y horas planificadas.
// Avisa de las semanas con 2 o más fechas. No hay horario de clases (U9 pendiente): las horas son las planificadas, no las libres.
import { el, seccion, vacio, ayuda } from "../lib/dom.js";
import { nombreDe, corta, fmt } from "../lib/formato.js";
import { nombreTipo, icono } from "../lib/tipos.js";
import { cargaSemanas } from "../lib/carga-semanas.js";

export default function cargaSemanasVista(d, { hoy, color }) {
  const semanas = cargaSemanas(d.examenes, d.asignaturas, hoy);
  const hay = semanas.some((s) => s.fechas.length);
  const picos = semanas.filter((s) => s.pico);
  const lista = el("ol", { class: "cs-lista" }, semanas.map((s) => el("li", { class: "cs-sem" + (s.pico ? " pico" : ""), "data-clave": s.lunes },
    el("div", { class: "cs-cab" },
      el("b", {}, (s.actual ? "Esta semana" : "Semana del " + corta(s.lunes)) + (s.actual ? " (" + corta(s.lunes) + ")" : "")),
      s.pico ? el("span", { class: "tag atencion cs-tag" }, "⚠ " + s.aviso) : null),
    s.fechas.length ? el("ul", { class: "cs-fechas" }, s.fechas.map((e) => { const a = nombreDe(e.asignatura); return el("li", {}, icono(e.tipo, color(a)), el("span", {}, corta(e.fecha) + (e.hora ? " " + e.hora : "") + " · " + nombreTipo(e.tipo) + " de " + (a || e.archivo))); })) : el("p", { class: "muted cs-libre" }, "Sin fechas."),
    el("p", { class: "cs-meta muted" },
      el("span", {}, s.fechas.length ? "Peso: " + Math.round(s.peso * 100) + " %" + (s.sinPeso ? " (" + s.sinPeso + " sin peso)" : "") : "Peso: 0 %"),
      s.tareas.total ? el("span", {}, "Plan: " + s.tareas.hechas + " de " + s.tareas.total + " casillas") : null,
      s.horas ? el("span", {}, "Planificadas: " + fmt(s.horas) + " h") : null))));
  return seccion("carga-semanas", "Carga de las próximas semanas", picos.length ? picos.length + (picos.length === 1 ? " semana cargada" : " semanas cargadas") : "",
    ayuda("Una fila por semana (de lunes a domingo) con las fechas pendientes que caen en ella, su peso en la nota, las casillas del plan semanal y las horas que tienes planificadas (la suma de horas_semana_plan de las asignaturas que cursas). Se avisa cuando hay 2 o más fechas en la misma semana. Aún no hay horario de clases, así que no se descuentan las horas ocupadas."),
    hay ? lista : vacio("No hay fechas pendientes en las próximas " + semanas.length + " semanas."));
}
