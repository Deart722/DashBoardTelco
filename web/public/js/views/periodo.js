// Resumen semanal y mensual (U11, vista Horas): qué hiciste en la semana o el mes y qué queda. Se calcula al abrir; no guarda nada.
import { el, seccion, vacio, ayuda } from "../lib/dom.js";
import { nombreDe, corta, fmt } from "../lib/formato.js";
import { nombreTipo, icono } from "../lib/tipos.js";
import { periodos, resumenPeriodo } from "../lib/periodo.js";

let elegido = "semana-pasada"; // se recuerda mientras la página esté abierta

const dato = (valor, texto) => el("div", { class: "per-dato" }, el("b", {}, valor), el("span", {}, texto));
const rango = (p) => corta(p.desde) + " – " + corta(p.hasta);

export default function periodo(d, { hoy, punto }) {
  const lista = periodos(hoy), per = lista.find((p) => p.id === elegido) || lista[0], r = resumenPeriodo(d, per, hoy);
  const cont = el("div", { class: "per-cuerpo", "aria-live": "polite" });
  const pintar = () => {
    const p = lista.find((x) => x.id === elegido) || lista[0], x = resumenPeriodo(d, p, hoy);
    for (const b of botones.children) b.setAttribute("aria-pressed", String(b.dataset.id === p.id));
    cont.replaceChildren(...cuerpo(x, punto).filter(Boolean));
  };
  const botones = el("div", { class: "per-sel", role: "group", "aria-label": "Periodo" }, lista.map((p) => {
    const b = el("button", { type: "button", class: "btn-sec btn-peq", "data-id": p.id, "aria-pressed": String(p.id === per.id) }, p.etiqueta);
    b.addEventListener("click", () => { elegido = p.id; pintar(); });
    return b;
  }));
  cont.replaceChildren(...cuerpo(r, punto).filter(Boolean));
  return seccion("periodo", "Resumen semanal y mensual", rango(per),
    ayuda("Se calcula al abrir la vista con tus sesiones, preguntas, plan y calificaciones; no guarda nada. Las preguntas respondidas cuentan solo su última respuesta (la web no guarda un historial): una pregunta respondida en el periodo y otra vez después no aparece en él. Las casillas del plan cuentan por su semana, no por el día en que se marcaron."),
    botones, cont);
}

function cuerpo(r, punto) {
  if (r.futuro) return [vacio("Ese periodo aún no ha empezado.")];
  const out = [];
  out.push(el("div", { class: "per-datos" },
    dato(fmt(r.horas) + " h", r.sesiones + (r.sesiones === 1 ? " sesión" : " sesiones") + " en " + r.dias + (r.dias === 1 ? " día" : " días")),
    dato(r.preguntas.respondidas ? r.preguntas.aciertos + "/" + r.preguntas.respondidas : "—", r.preguntas.pct == null ? "preguntas respondidas" : "preguntas acertadas (" + Math.round(r.preguntas.pct * 100) + " %)"),
    dato(r.plan.total ? r.plan.hechas + "/" + r.plan.total : "—", "casillas del plan hechas"),
    r.pomodoros ? dato(String(r.pomodoros), r.pomodoros === 1 ? "pomodoro apuntado" : "pomodoros apuntados") : null));
  if (r.sinDatos) out.push(vacio("Sin sesiones, preguntas respondidas, plan ni calificaciones en este periodo."));
  if (r.porAsignatura.length) out.push(el("ul", { class: "per-lista" }, r.porAsignatura.map((a) => el("li", {}, punto(a.asignatura), el("span", {}, a.asignatura), el("b", {}, fmt(a.horas) + " h")))));
  if (r.calificaciones.length) out.push(el("h3", { class: "sec-h3" }, "Calificaciones nuevas"), el("ul", { class: "per-lista" }, r.calificaciones.map((n) =>
    el("li", {}, punto(nombreDe(n.asignatura)), el("span", {}, (n.prueba ? n.prueba + " · " : "") + nombreDe(n.asignatura) + " · " + corta(n.fecha)), el("b", {}, n.nota !== "" && n.nota != null ? n.nota + "/" + (n.nota_maxima || 10) : "sin nota")))));
  out.push(el("h3", { class: "sec-h3" }, "Lo que queda"));
  const queda = [];
  if (r.pendientesPlan) queda.push(el("li", {}, r.pendientesPlan + (r.pendientesPlan === 1 ? " casilla del plan de este periodo sin hacer." : " casillas del plan de este periodo sin hacer.")));
  if (r.vencidas) queda.push(el("li", { class: "per-aviso" }, "⚠ " + r.vencidas + (r.vencidas === 1 ? " fecha vencida sigue pendiente." : " fechas vencidas siguen pendientes.") + " Ciérralas en «Esta semana vence» de Hoy."));
  for (const e of r.proximas) queda.push(el("li", {}, icono(e.tipo), el("span", {}, corta(e.fecha) + " · " + nombreTipo(e.tipo) + " de " + (nombreDe(e.asignatura) || e.archivo))));
  out.push(queda.length ? el("ul", { class: "per-lista per-queda" }, queda) : el("p", { class: "muted per-nada" }, "Nada pendiente del " + corta(r.ventanaProximas.desde) + " al " + corta(r.ventanaProximas.hasta) + "."));
  if (queda.length && r.proximas.length) out.splice(out.length - 1, 0, el("p", { class: "muted per-nada" }, "Próximos 7 días (" + corta(r.ventanaProximas.desde) + " – " + corta(r.ventanaProximas.hasta) + "):"));
  return out;
}
