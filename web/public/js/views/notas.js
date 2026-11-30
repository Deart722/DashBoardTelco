// Vista Notas: calificaciones y temas marcados como flojos.
import { el, vacio, seccion, tip, tabla } from "../lib/dom.js";
import { nombreDe, corta, fmt } from "../lib/formato.js";
import { acciones } from "../editar.js";
import { estadoNota, condiciones, dec } from "../lib/nota.js";

// Temas que el alumno marcó como flojos al apuntar la calificación (campo `temas_flojos`)
function flojosDe(n) {
  const ts = (Array.isArray(n.temas_flojos) ? n.temas_flojos : n.temas_flojos ? [n.temas_flojos] : []).map(nombreDe).filter(Boolean);
  return ts.length ? el("div", { class: "muted" },"Flojos: " + ts.join(", ")) : null;
}

// U1: por asignatura, nota ponderada actual, peso evaluado, nota necesaria para llegar a 5 y escenarios (todo en el navegador, sin tokens)
const pct = (x) => Math.round(x * 100) + " %";
function situacion(e) {
  const l = [];
  if (e.situacion === "terminada-aprobada") l.push("✔ Evaluada al 100 %: nota final " + dec(e.puntos) + ". Aprobada.");
  else if (e.situacion === "terminada-suspensa") l.push("✘ Evaluada al 100 %: nota final " + dec(e.puntos) + ". Suspensa.");
  else {
    l.push("Nota actual: " + dec(e.notaActual) + " sobre lo evaluado (peso evaluado " + pct(e.pesoEvaluado) + "; aporta " + dec(e.puntos) + " de 10 puntos).");
    if (e.situacion === "aprobada") l.push("✔ Con lo ya evaluado llegas al 5; en el " + pct(e.pesoRestante) + " que queda no necesitas nota.");
    else if (e.situacion === "imposible") l.push("✘ En el " + pct(e.pesoRestante) + " que queda necesitarías " + dec(e.necesaria) + " de media: más de 10, no llegas.");
    else l.push("Necesitas un " + dec(e.necesaria) + " de media en el " + pct(e.pesoRestante) + " que queda para llegar a 5.");
  }
  return l;
}

function bloqueAsignatura(a, e, punto, nombre) {
  const sin = condiciones(a).c, definidas = ["examen", "practicas"].some((k) => sin[k].peso !== null || sin[k].minima !== null);
  const cuerpo = [];
  if (e.situacion === "sin-datos") cuerpo.push(el("p", { class: "muted" }, "Sin calificaciones todavía."));
  else if (!e.calculable) cuerpo.push(el("p", { class: "nota-falta" }, "No se puede calcular todavía. Falta:"), el("ul", {}, e.faltan.map((x) => el("li", {}, x))));
  else {
    cuerpo.push(...situacion(e).map((x) => el("p", { class: "nota-linea" }, x)));
    for (const av of e.avisos) cuerpo.push(el("p", { class: av.nivel === "alerta" ? "nota-alerta" : "muted nota-linea" }, (av.nivel === "alerta" ? "⚠ " : "") + av.texto));
    if (e.escenarios.length) cuerpo.push(el("details", { class: "nota-esc" }, el("summary", {}, "Escenarios: si saco X en lo que queda"),
      tabla(["Si saco…", "Nota final", "¿Apruebo?"], e.escenarios.map((s) => [dec(s.nota), dec(s.final), s.aprueba ? "✔ Sí" : "✘ No: " + s.motivo]), false, "Escenarios de " + nombre)));
  }
  if (!definidas && e.situacion !== "sin-datos") cuerpo.push(el("p", { class: "muted nota-linea" }, "Sin nota mínima ni pesos por bloque: edita la asignatura si la guía docente los pide."));
  return el("div", { class: "nota-asig" + (e.situacion === "sin-datos" ? " sin-datos" : ""), "data-clave": nombre }, el("h4", { class: "con-punto" }, punto(nombre), nombre), cuerpo);
}

function notaPorAsignatura(d, punto, hoy) {
  const asigs = d.asignaturas.filter((a) => a.tipo === "asignatura" && (a.estado === "cursando" || d.notas.some((n) => n.tipo === "calificacion" && nombreDe(n.asignatura) === a.archivo)));
  if (!asigs.length) return null;
  return el("div", { class: "nota-por-asig" }, el("h3", { class: "sec-h3" }, "Nota por asignatura"),
    asigs.sort((x, y) => x.archivo.localeCompare(y.archivo, "es")).map((a) => bloqueAsignatura(a, estadoNota(a, d.notas, d.examenes, hoy), punto, a.archivo)));
}

export default function notas(d, { color, punto, hoy }) {
  const cal = d.notas.filter((n) => n.tipo === "calificacion").sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const flojos = d.temas.filter((t) => t.flojo === true);
  return seccion("notas", "Notas y puntos débiles", cal.length + (cal.length === 1 ? " calificación" : " calificaciones"),
    cal.length ? el("div", {}, cal.map((n) => {
      const a = nombreDe(n.asignatura), max = Number(n.nota_maxima) || 10, v = Number(n.nota), pct = isNaN(v) ? 0 : Math.max(0, Math.min(100, (v / max) * 100));
      const pista = el("div", { class: "pista" }, el("div", { class: "real", style: "width:" + pct + "%;background:" + color(a) }), el("div", { class: "plan", style: "left:50%" }));
      tip(pista, [a + " · " + (n.prueba || ""), "Nota: " + (isNaN(v) ? "sin nota" : fmt(v) + " de " + fmt(max)), n.peso ? "Peso: " + Math.round(Number(n.peso) * 100) + " %" : "Sin peso", "La marca es el aprobado (50 %)"], { decorativo: true });
      return el("div", { class: "nota" }, el("div", { class: "a" }, punto(a), el("span", {}, a)), el("div", { class: "p" }, (n.prueba || "") + " · " + (n.fecha ? corta(String(n.fecha)) : ""), flojosDe(n)), pista, el("div", { class: "v" }, isNaN(v) ? "–" : fmt(v) + "/" + fmt(max)), acciones("notas", n));
    })) : vacio(["Aún no hay calificaciones.", el("button", { type: "button", class: "btn-sec", "data-abrir": "calificacion" }, "Apuntar calificación")]),
    notaPorAsignatura(d, punto, hoy),
    el("h3", { class: "sec-h3" }, "Temas que toca reforzar"),
    flojos.length ? el("div", { class: "chips" }, flojos.map((t) => el("span", { class: "chip" }, punto(nombreDe(t.asignatura)), t.archivo))) : el("p", { class: "muted" }, "Ningún tema marcado como flojo. Pon flojo: true en un tema para darle prioridad en el repaso."));
}
