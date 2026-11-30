// Vista Repaso: preguntas cuyo próximo repaso es hoy o antes; primero las de temas flojos.
// «Ver respuesta» muestra la respuesta del callout de la nota; «Acerté» / «Fallé» recalculan el siguiente repaso en el servidor.
import { el, vacio, seccion, aviso } from "../lib/dom.js";
import { nombreDe, corta, sumaDias, ymd } from "../lib/formato.js";
import { enviarJSON } from "../lib/api.js";
import { acciones } from "../editar.js";
import { pedirFoco } from "../lib/repintado.js";

// Preguntas con la respuesta abierta (por archivo): el repintado tras responder otra no debe cerrarlas
const abiertas = new Set();

// Sesión de la ruta Repaso (se pierde al cambiar de vista; el repintado por SSE no la toca porque vive en el módulo):
// modo «tarjeta» (una pregunta cada vez) o «lista»; qué se ha respondido en esta sesión (archivo → acierto) y los próximos repasos que devolvió el servidor
// `mostrar`: cuántas preguntas enseña la lista (20 y «Ver más»; tras vacaciones pueden ser miles)
const PAGINA = 20;
let modo = "tarjeta", hechas = new Map(), fechas = [], enviando = false, ultimo = null, mostrar = PAGINA;
window.addEventListener("hashchange", () => { if (location.hash === "#anadir") return; modo = "tarjeta"; hechas = new Map(); fechas = []; abiertas.clear(); mostrar = PAGINA; });

// Responder en la ruta Repaso no repinta por SSE (enviarJSON con local): la vista se redibuja aquí y el contador del menú baja uno
function bajarCuenta() {
  for (const c of document.querySelectorAll("[data-cuenta-repaso]")) {
    const n = Math.max(0, (Number(c.textContent) || 0) - 1);
    c.textContent = n; c.hidden = !n; c.setAttribute("aria-label", n + (n === 1 ? " pregunta por repasar" : " preguntas por repasar"));
  }
}
function anotar(archivo, acierto, mensaje) {
  hechas.set(archivo, acierto);
  bajarCuenta();
  // El aviso del servidor dice «vuelve el 18 nov (intervalo 3 días)»: la fecha completa se recompone con el intervalo
  const f = /intervalo (\d+)/.exec(mensaje || "");
  if (f) fechas.push(sumaDias(ymd(new Date()), Number(f[1])));
}
const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

// La vista se redibuja sin pedir datos (la respuesta del servidor llega antes que el aviso de cambio)
function redibujar() {
  if (ultimo) document.getElementById("repaso")?.replaceWith(repaso(ultimo.d, ultimo.ctx));
}
// Foco útil tras cada paso: «Ver respuesta» de la tarjeta actual, o el botón del resumen
const focoTarjeta = () => document.getElementById("rep-ver") || document.getElementById("rep-si") || document.getElementById("rep-fin") || document.getElementById("rep-lista") || document.getElementById("repaso");

// Atajos de la tarjeta: Espacio/Intro = ver respuesta, 1 = acerté, 2 = fallé. Solo actúan con el foco dentro de la tarjeta (WCAG 2.1.4);
// no se disparan escribiendo en un campo ni con un diálogo abierto; con el foco en un botón o enlace, Espacio/Intro los activa el propio botón (si no, se ejecutaría dos veces).
document.addEventListener("keydown", (e) => {
  if (!document.getElementById("rep-tarjeta") || e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector("dialog[open]")) return;
  const a = e.target instanceof Element ? e.target : document.body;
  if (!a.closest("#rep-tarjeta")) return;
  if (a.closest("input, textarea, select, [contenteditable], .menu-lista")) return;
  const boton = a.closest("button, a, summary");
  const pulsar = (id) => { const b = document.getElementById(id); if (b && !b.disabled) { e.preventDefault(); b.click(); } };
  if (e.key === "1") pulsar("rep-si");
  else if (e.key === "2") pulsar("rep-no");
  else if ((e.key === " " || e.key === "Enter") && !boton) pulsar("rep-ver");
});

// Foco tras responder: el primer botón visible de la pregunta nº i de la lista («Ver respuesta», o «Acerté» si ya está abierta); sin preguntas, la sección
function siguiente(i) {
  const li = document.querySelectorAll("#repaso ul.rep > li")[i];
  const b = li && [...li.querySelectorAll(".resp-acc button")].find((x) => !x.closest("[hidden]") && !x.hidden && !x.disabled);
  if (b) return b;
  const s = document.getElementById("repaso");
  s?.setAttribute("tabindex", "-1");
  return s;
}

function responder(p, registrar) {
  const resp = el("div", { class: "resp", hidden: "" }, p.respuesta || "(La nota no tiene respuesta en el callout «> [!question]- Respuesta».)");
  const ver = el("button", { type: "button", class: "btn-sec" }, "Ver respuesta");
  const si = el("button", { type: "button", class: "btn-sec btn-ok" }, "Acerté"), no = el("button", { type: "button", class: "btn-sec peligro" }, "Fallé");
  const botones = el("span", { class: "resp-bot", hidden: "" }, si, no);
  const abrir = () => { resp.hidden = false; botones.hidden = false; ver.hidden = true; };
  if (abiertas.has(p.archivo)) abrir();
  ver.addEventListener("click", () => { abiertas.add(p.archivo); abrir(); si.focus(); });
  const enviar = async (acierto) => {
    si.disabled = no.disabled = true;
    const lista = si.closest("ul"), i = [...lista.children].indexOf(si.closest("li"));
    try {
      const m = await enviarJSON("repaso/responder", { archivo: p.archivo, mtime: p.mtime, acierto }, { local: registrar });
      aviso(m);
      abiertas.delete(p.archivo);
      if (registrar) { anotar(p.archivo, acierto, m); redibujar(); siguiente(i)?.focus(); } // sin repintado por SSE: se redibuja aquí y el foco va a la pregunta que ocupa su sitio
      else pedirFoco(() => siguiente(i)); // en Hoy sí repinta el SSE: el foco se pide para después
    }
    catch (e) { aviso(e.message, true); si.disabled = no.disabled = false; }
  };
  si.addEventListener("click", () => enviar(true));
  no.addEventListener("click", () => enviar(false));
  return el("div", { class: "resp-caja" }, resp, el("div", { class: "resp-acc" }, ver, botones));
}

const meta = (p, { temaPor, punto }) => {
  const a = nombreDe(p.asignatura), t = nombreDe(p.tema);
  return el("div", { class: "meta" }, el("span", {}, punto(a), a), el("span", {}, t), temaPor[t]?.flojo ? el("span", { class: "tag atencion" }, "⚠ tema flojo") : null, p.ultimo === "fallo" ? el("span", { class: "tag" }, "falló la última vez") : null, Number(p.fallos) >= 2 ? el("span", { class: "tag" }, "falló " + Number(p.fallos) + " veces") : null, el("span", {}, "Origen: " + nombreDe(p.origen)), acciones("repaso", p));
};

// Una pregunta cada vez: «n de N», «Ver respuesta» y después «Acerté» / «Fallé» (los mismos botones y el mismo endpoint que la lista)
function tarjeta(p, ctx, n, total) {
  const abierta = abiertas.has(p.archivo);
  const resp = el("div", { class: "resp", id: "rep-resp" }, p.respuesta || "(La nota no tiene respuesta en el callout «> [!question]- Respuesta».)");
  const ver = el("button", { type: "button", class: "btn-sec", id: "rep-ver", "aria-describedby": "rep-q" }, "Ver respuesta");
  const si = el("button", { type: "button", class: "btn-sec btn-ok", id: "rep-si" }, "Acerté"), no = el("button", { type: "button", class: "btn-sec peligro", id: "rep-no" }, "Fallé");
  ver.addEventListener("click", () => { abiertas.add(p.archivo); redibujar(); document.getElementById("rep-si")?.focus(); });
  const enviar = async (acierto) => {
    if (enviando) return;
    enviando = true; si.disabled = no.disabled = true;
    try {
      const m = await enviarJSON("repaso/responder", { archivo: p.archivo, mtime: p.mtime, acierto }, { local: true });
      aviso(m); anotar(p.archivo, acierto, m); abiertas.delete(p.archivo);
      enviando = false; redibujar();
      pedirFoco(focoTarjeta); focoTarjeta().focus();
    } catch (e) { enviando = false; aviso(e.message, true); si.disabled = no.disabled = false; si.focus(); }
  };
  si.addEventListener("click", () => enviar(true));
  no.addEventListener("click", () => enviar(false));
  return el("div", { class: "rep-tarjeta", id: "rep-tarjeta", "data-clave": p.archivo },
    el("div", { class: "rep-prog" }, el("b", {}, "Pregunta " + n + " de " + total),
      el("div", { class: "rep-barra", role: "progressbar", "aria-label": "Progreso del repaso", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(n - 1) }, el("i", { style: "width:" + Math.round(((n - 1) / total) * 100) + "%" }))),
    el("p", { class: "q", id: "rep-q" }, p.texto || p.archivo),
    el("div", { class: "resp-caja" }, abierta ? resp : null, el("div", { class: "resp-acc" }, abierta ? [si, no] : ver)),
    el("p", { class: "rep-atajos" }, "Atajos (con el foco en esta tarjeta): ", el("kbd", {}, "Espacio"), " o ", el("kbd", {}, "Intro"), " ver respuesta · ", el("kbd", {}, "1"), " acerté · ", el("kbd", {}, "2"), " fallé"),
    meta(p, ctx));
}

// Al terminar la cola: aciertos, fallos y cuándo vuelve la primera pregunta
function resumen(proximo) {
  const aciertos = [...hechas.values()].filter(Boolean).length, fallos = hechas.size - aciertos, sig = [...fechas].sort()[0] || proximo;
  return el("div", { class: "rep-resumen" },
    el("p", { class: "q" }, hechas.size === 1 ? "Has repasado 1 pregunta." : "Has repasado " + hechas.size + " preguntas."),
    el("p", { class: "rep-cifras" }, el("span", { class: "tag ok" }, "✔ " + plural(aciertos, "acertada", "acertadas")), el("span", { class: "tag" }, "✘ " + plural(fallos, "fallada", "falladas"))),
    el("p", {}, sig ? "La próxima pregunta vuelve el " + corta(sig) + "." : "No quedan más preguntas programadas."),
    el("div", { class: "resp-acc" }, el("a", { class: "btn", id: "rep-fin", href: "#/hoy" }, "Volver a Hoy")));
}

function verMas(faltan) {
  const b = el("button", { type: "button", class: "btn-sec", id: "rep-mas" }, "Ver más (" + Math.min(PAGINA, faltan) + " de " + faltan + " que faltan)");
  b.addEventListener("click", () => { mostrar += PAGINA; redibujar(); document.getElementById("rep-mas")?.focus(); });
  return el("p", {}, b);
}

// `limite` (opcional): muestra solo las primeras N preguntas y, debajo, un enlace «Repasar las N» a #/repaso.
// Sin límite (ruta Repaso): una tarjeta cada vez, con «Ver lista completa» como alternativa.
export default function repaso(d, ctx, limite = 0) {
  const { hoy } = ctx;
  if (!limite) ultimo = { d, ctx };
  const toca = d.repaso.filter((p) => p.tipo === "pregunta" && p.proximo_repaso && p.proximo_repaso <= hoy && (limite || !hechas.has(p.archivo)))
    .sort((a, b) => (ctx.temaPor[nombreDe(a.tema)]?.flojo ? 0 : 1) - (ctx.temaPor[nombreDe(b.tema)]?.flojo ? 0 : 1) || a.proximo_repaso.localeCompare(b.proximo_repaso));
  const siguiente = d.repaso.filter((p) => p.proximo_repaso > hoy).map((p) => p.proximo_repaso).sort()[0];
  const resto = limite && toca.length > limite ? toca.length : 0;
  const lista = resto ? toca.slice(0, limite) : limite ? toca : toca.slice(0, mostrar);
  const faltan = limite ? 0 : toca.length - lista.length;
  const cuenta = toca.length + (toca.length === 1 ? " pregunta" : " preguntas");
  if (!limite && !toca.length && hechas.size) return seccion("repaso", "Repaso de hoy", "terminado", resumen(siguiente));
  if (!limite && toca.length && modo === "tarjeta") {
    const ver = el("button", { type: "button", class: "btn-sec", id: "rep-lista" }, "Ver lista completa");
    ver.addEventListener("click", () => { modo = "lista"; redibujar(); document.getElementById("rep-tarjetas")?.focus(); });
    return seccion("repaso", "Repaso de hoy", cuenta, tarjeta(toca[0], ctx, hechas.size + 1, hechas.size + toca.length), el("p", {}, ver));
  }
  const volver = !limite && toca.length ? (() => { const b = el("button", { type: "button", class: "btn-sec", id: "rep-tarjetas" }, "Ver de una en una"); b.addEventListener("click", () => { modo = "tarjeta"; redibujar(); focoTarjeta().focus(); }); return el("p", {}, b); })() : null;
  return seccion("repaso", "Repaso de hoy", cuenta, volver,
    toca.length ? [el("ul", { class: "rep" }, lista.map((p) => el("li", { "data-clave": p.archivo }, el("p", { class: "q" }, p.texto || p.archivo), responder(p, !limite), meta(p, ctx)))), resto ? el("p", {}, el("a", { class: "btn-sec", href: "#/repaso" }, "Repasar las " + resto)) : null, faltan > 0 ? verMas(faltan) : null] : vacio(["No toca repasar nada hoy." + (siguiente ? " La próxima pregunta toca el " + corta(siguiente) + "." : " Las preguntas que crees aparecerán aquí."), siguiente ? null : el("button", { type: "button", class: "btn-sec", "data-abrir": "pregunta" }, "Crear pregunta")]));
}

// Versión para la ruta Hoy: solo las primeras 3 preguntas y un enlace al Repaso completo.
export const repasoResumen = (d, ctx) => repaso(d, ctx, 3);
