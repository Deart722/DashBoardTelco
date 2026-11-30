// Vista Horas: horas reales frente a planificadas esta semana y evolución de las últimas 8 semanas.
import { el, vacio, seccion, tabla, tip } from "../lib/dom.js";
import { nombreDe, lunesDe, sumaDias, corta, fmt } from "../lib/formato.js";
import { acciones } from "../editar.js";

// Carga: horas de hoy frente al objetivo diario (horas_semana_plan de las asignaturas que cursas / 7, como en resumen.js) y avisos al superarlo; sin plan, nada.
function carga(d, hoy, horasSemana) {
  const plan = d.asignaturas.filter((a) => a.estado === "cursando").reduce((t, a) => t + (Number(a.horas_semana_plan) || 0), 0);
  if (!plan) return null;
  const obj = plan / 7, hoyH = d.sesiones.filter((s) => s.tipo === "sesion" && s.fecha === hoy).reduce((t, s) => t + (Number(s.minutos) || 0) / 60, 0);
  const avisos = [];
  if (hoyH > obj) avisos.push("⚠ Hoy superas el objetivo diario (" + fmt(hoyH) + " h de ~" + fmt(obj) + " h): descansa o deja el resto para otro día.");
  if (horasSemana > plan) avisos.push("⚠ Esta semana superas lo planificado (" + fmt(horasSemana) + " h de " + fmt(plan) + " h).");
  return el("div", { class: "carga" }, el("p", { class: "carga-hoy" }, el("b", {}, "Hoy: " + fmt(hoyH) + " h de ~" + fmt(obj) + " h/día")),
    avisos.map((t) => el("p", { class: "carga-aviso", role: "status" }, t)));
}

export default function horas(d, { hoy, lunes, domingo, nombres, color, punto, asigPor }) {
  const real = {};
  for (const s of d.sesiones.filter((x) => x.tipo === "sesion" && x.fecha >= lunes && x.fecha <= domingo)) { const a = nombreDe(s.asignatura); real[a] = (real[a] || 0) + (Number(s.minutos) || 0) / 60; }
  const cursando = d.asignaturas.filter((a) => a.estado === "cursando").map((a) => a.archivo);
  const filasA = [...new Set([...cursando, ...Object.keys(real)])].sort((a, b) => a.localeCompare(b, "es"));
  const maxH = Math.max(1, ...filasA.map((a) => Math.max(real[a] || 0, Number(asigPor[a]?.horas_semana_plan) || 0)));
  const totR = filasA.reduce((s, a) => s + (real[a] || 0), 0), totP = filasA.reduce((s, a) => s + (Number(asigPor[a]?.horas_semana_plan) || 0), 0);
  const semanas = Array.from({ length: 8 }, (_, i) => sumaDias(lunes, -7 * (7 - i)));
  const porSem = Object.fromEntries(semanas.map((l) => [l, {}]));
  for (const s of d.sesiones.filter((x) => x.tipo === "sesion" && x.fecha)) { const l = lunesDe(s.fecha); if (porSem[l]) { const a = nombreDe(s.asignatura); porSem[l][a] = (porSem[l][a] || 0) + (Number(s.minutos) || 0) / 60; } }
  const maxS = Math.max(1, ...semanas.map((l) => Object.values(porSem[l]).reduce((x, y) => x + y, 0)));
  const usadas = nombres.filter((n) => semanas.some((l) => porSem[l][n]));

  const sesionesSemana = d.sesiones.filter((x) => x.tipo === "sesion" && x.fecha >= lunes && x.fecha <= domingo).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || a.archivo.localeCompare(b.archivo, "es"));
  const filasHoras = filasA.map((a) => {
    const r = real[a] || 0, p = Number(asigPor[a]?.horas_semana_plan) || 0, dif = r - p;
    const pista = el("div", { class: "pista" }, el("div", { class: "real", style: "width:" + (r / maxH) * 100 + "%;background:" + color(a) }), p ? el("div", { class: "plan", style: "left:" + (p / maxH) * 100 + "%" }) : null);
    tip(pista, [a, "Reales: " + fmt(r) + " h", p ? "Planificadas: " + fmt(p) + " h" : "Sin horas planificadas"], { decorativo: true });
    return el("div", { class: "fila-h" }, el("div", { class: "n" }, punto(a), el("span", {}, a)), pista,
      el("div", { class: "v" }, fmt(r) + (p ? " de " + fmt(p) + " h" : " h"), p ? el("small", {}, (dif >= 0 ? "▲ +" : "▼ ") + fmt(dif) + " h") : null));
  });
  const columnas = el("div", { class: "cols" }, semanas.map((l) => {
    const tot = Object.values(porSem[l]).reduce((x, y) => x + y, 0);
    return el("div", { class: "col" }, tot ? el("div", { class: "tot" }, fmt(tot)) : null,
      nombres.filter((n) => porSem[l][n]).reverse().map((n) => { const s = el("div", { class: "seg", style: "height:" + (porSem[l][n] / maxS) * 150 + "px;background:" + color(n) }); tip(s, [n, "Semana del " + corta(l), fmt(porSem[l][n]) + " h"], { decorativo: true }); return s; }));
  }));
  return seccion("horas", "Horas de estudio", "Esta semana: " + fmt(totR) + (totP ? " de " + fmt(totP) + " h planificadas" : " h"),
    carga(d, hoy, totR),
    filasA.length ? el("div", {}, filasHoras, el("p", { class: "nota-pie" }, "La barra son las horas reales; la marca vertical, las planificadas.")) : vacio(["Todavía no hay asignaturas cursando ni sesiones.", el("button", { type: "button", class: "btn-sec", "data-abrir": "asignatura" }, "Crear asignatura")]),
    el("h3", { class: "sec-h3" }, "Sesiones de esta semana"),
    sesionesSemana.length ? el("ul", { class: "ses-lista" }, sesionesSemana.map((s) => el("li", {}, el("span", {}, corta(s.fecha)), el("span", {}, punto(nombreDe(s.asignatura)), nombreDe(s.asignatura)), nombreDe(s.tema) ? el("span", { class: "muted" }, nombreDe(s.tema)) : null, el("span", {}, (Number(s.minutos) || 0) + " min"), acciones("sesiones", s))))
      : el("p", { class: "muted" }, "Sin sesiones esta semana.", el("button", { type: "button", class: "btn-sec", "data-abrir": "sesion" }, "Apuntar sesión")),
    el("h3", { class: "sec-h3" }, "Últimas 8 semanas"),
    usadas.length ? el("div", {}, columnas, el("div", { class: "ejex" }, semanas.map((l) => el("span", {}, corta(l)))), el("div", { class: "ley" }, usadas.map((n) => el("span", {}, punto(n), n))),
      el("details", { class: "tabla" }, el("summary", {}, "Ver como tabla"), tabla(["Semana del", ...usadas, "Total"], semanas.map((l) => [corta(l), ...usadas.map((n) => porSem[l][n] ? fmt(porSem[l][n]) : "–"), fmt(Object.values(porSem[l]).reduce((x, y) => x + y, 0))]), false, "Horas por semana y asignatura"))) : vacio("Sin sesiones en las últimas 8 semanas."));
}
