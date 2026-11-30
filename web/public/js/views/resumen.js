// Resumen de la semana para la vista Hoy: horas estudiadas frente a las planificadas, preguntas por repasar y tareas del plan.
import { el } from "../lib/dom.js";
import { fmt } from "../lib/formato.js";
import { esFecha } from "../lib/tipos.js";
import { prepararTemas } from "../lib/preparacion.js";
import { riesgos } from "../lib/riesgo.js";
import { estadoNota } from "../lib/riesgo-nota.js";
import { insigniaRiesgo } from "../lib/riesgo-vista.js";

// Aviso breve (U10): solo asignaturas en ámbar o rojo; nada si todo va bien o no hay datos
function avisoRiesgo(d, hoy) {
  const malas = riesgos(d, hoy, prepararTemas(d, hoy), { estadoNota }).filter((r) => r.nivel === "ambar" || r.nivel === "rojo");
  if (!malas.length) return null;
  return el("div", { class: "aviso aviso-riesgo", role: "status" },
    el("ul", {}, malas.map((r) => el("li", {}, el("b", {}, r.asignatura), " ", insigniaRiesgo(r), " ", el("span", { class: "riesgo-razon" }, r.razon)))),
    el("a", { href: "#/temas" }, "Ver asignaturas"));
}

function kpi(valor, texto, href, pct) {
  return el("a", { class: "kpi", href },
    el("b", {}, valor), el("span", {}, texto),
    pct == null ? null : el("div", { class: "kpi-barra", role: "img", "aria-label": Math.round(pct * 100) + " %" }, el("i", { style: "width:" + Math.round(Math.min(1, pct) * 100) + "%" })));
}

export default function resumen(d, { hoy, lunes, domingo }) {
  const horas = d.sesiones.filter((s) => s.tipo === "sesion" && s.fecha >= lunes && s.fecha <= domingo).reduce((t, s) => t + (Number(s.minutos) || 0) / 60, 0);
  const plan = d.asignaturas.filter((a) => a.estado === "cursando").reduce((t, a) => t + (Number(a.horas_semana_plan) || 0), 0);
  const repasar = d.repaso.filter((p) => p.tipo === "pregunta" && p.proximo_repaso && p.proximo_repaso <= hoy).length;
  const tareas = d.examenes.filter((e) => esFecha(e) && e.estado === "pendiente" && e.fecha >= hoy).flatMap((e) => (e.plan || []).filter((t) => t.sem && t.sem >= lunes && t.sem <= domingo));
  const hechas = tareas.filter((t) => t.hecho).length;
  return el("section", { id: "resumen", "aria-label": "Esta semana", class: "kpis" },
    kpi(fmt(horas) + " h", plan ? "estudiadas de " + fmt(plan) + " h planificadas" : "estudiadas esta semana", "#/horas", plan ? horas / plan : null),
    kpi(String(repasar), repasar === 1 ? "pregunta por repasar hoy" : "preguntas por repasar hoy", "#/repaso", null),
    kpi(hechas + "/" + tareas.length, "tareas del plan hechas", "#/calendario", tareas.length ? hechas / tareas.length : null),
    avisoRiesgo(d, hoy));
}
