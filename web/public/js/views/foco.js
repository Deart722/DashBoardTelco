// Bloque de foco (vista Hoy): un tema, una duración y una cuenta atrás sin interrupciones. El estado vive en js/lib/foco.js (localStorage).
// Al terminar propone «Registrar sesión»: abre «+ Añadir» → Sesión con la asignatura, el tema y los minutos ya puestos.
import { el, seccion, aviso, ayuda, ico } from "../lib/dom.js";
import { nombreDe, corta } from "../lib/formato.js";
import { esFecha } from "../lib/tipos.js";
import { estado, guardarConfig, iniciar, cerrar, fmt, bloquesHoy, MIN_DEF, MIN_MAX } from "../lib/foco.js";
import { abrirAnadir } from "../anadir.js";
import { enviarJSON } from "../lib/api.js";
import { sesionDeFoco } from "../lib/u12.js";

let repintar = null; // actualiza la tarjeta que hay en pantalla (solo hay una)
window.addEventListener("dbt:foco", () => repintar && repintar());

export default function foco(d, ctx = {}) {
  // Primero las asignaturas con la fecha pendiente más próxima (su grupo lo indica); después, el resto por orden alfabético
  const proxima = new Map();
  for (const e of d.examenes) {
    const a = nombreDe(e.asignatura);
    if (a && esFecha(e) && e.estado === "pendiente" && e.fecha >= (ctx.hoy || "") && (!proxima.has(a) || e.fecha < proxima.get(a))) proxima.set(a, e.fecha);
  }
  const orden = (a, b) => (proxima.has(b) ? 1 : 0) - (proxima.has(a) ? 1 : 0) || (proxima.get(a) || "").localeCompare(proxima.get(b) || "") || a.localeCompare(b, "es");
  const temas = d.temas.map((t) => ({ asig: nombreDe(t.asignatura), tema: t.archivo, n: t.numero || 0 })).filter((t) => t.asig)
    .sort((a, b) => orden(a.asig, b.asig) || a.n - b.n);
  const cont = el("div", { class: "foco" });
  const sec = seccion("foco", "Bloque de foco", "", cont,
    ayuda("Elige un tema y una duración (25 min por defecto) y pulsa Iniciar: la cuenta atrás sigue aunque recargues la página o cambies de pestaña. Al acabar suena un pitido corto y se avisa aquí y en el título de la pestaña; después puedes registrar la sesión con ese tema y esa duración. Tras cada bloque terminado hay una pausa obligatoria (5 min; 15 min cada 4 bloques del día) y no se puede empezar otro hasta que acabe; un bloque cancelado no cuenta. Todo se guarda solo en este navegador."));
  let fase = null, reloj = null, barra = null;

  function formulario(e) {
    if (!temas.length) return el("p", { class: "vacio" }, "Añade temas a una asignatura para poder enfocarte en uno.");
    const sel = el("select", { required: "" }, el("option", { value: "" }, "Elige un tema…"));
    // Dentro de cada grupo solo el tema (la asignatura ya la da el grupo); el valor sigue siendo la posición en `temas`
    const quitar = (a, t) => { const p = a + " - "; return t.startsWith(p) && t.length > p.length ? t.slice(p.length) : t; };
    for (const a of [...new Set(temas.map((t) => t.asig))]) sel.append(el("optgroup", { label: a + (proxima.has(a) ? " · próxima fecha " + corta(proxima.get(a)) : "") }, temas.map((t, i) => t.asig === a ? el("option", { value: String(i) }, quitar(a, t.tema)) : null)));
    const i0 = temas.findIndex((t) => t.asig === e.asig && t.tema === e.tema);
    if (i0 >= 0) sel.value = String(i0);
    const min = el("input", { type: "number", min: "1", max: String(MIN_MAX), step: "1", inputmode: "numeric", value: String(e.min || MIN_DEF) });
    const elegido = () => temas[Number(sel.value)];
    const recordar = () => { const t = sel.value !== "" ? elegido() : null; guardarConfig(t ? t.asig : "", t ? t.tema : "", Math.round(Number(min.value)) || MIN_DEF); };
    sel.addEventListener("change", recordar); min.addEventListener("change", recordar);
    const ir = el("button", { type: "submit", class: "btn" }, ico("clock"), "Iniciar");
    const f = el("form", { class: "foco-form", novalidate: "" },
      el("label", { class: "campo" }, el("span", {}, "Tema"), sel),
      el("label", { class: "campo min" }, el("span", {}, "Minutos"), min), ir,
      el("button", { type: "button", class: "btn-sec", "data-abrir": "sesion" }, ico("plus"), "Apuntar sesión")); // atajo: abre «Añadir» en Sesión
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const t = sel.value !== "" ? elegido() : null, m = Number(min.value);
      if (!t) { aviso("Elige un tema para el bloque de foco.", true); sel.focus(); return; }
      if (!Number.isInteger(m) || m < 1 || m > MIN_MAX) { aviso("Los minutos deben ser un número entero entre 1 y " + MIN_MAX + ".", true); min.focus(); return; }
      iniciar(t.asig, t.tema, m);
    });
    return f;
  }

  function pintar() {
    const e = estado();
    if (e.fase === fase) { // misma fase: solo se actualiza la cuenta atrás
      if (fase === "corre" || fase === "pausa") { reloj.textContent = fmt(e.restante); barra.style.width = Math.round((1 - e.restante / (e.dur * 60000)) * 100) + "%"; }
      return;
    }
    fase = e.fase;
    // Al cambiar de fase se reconstruye la tarjeta: si el foco estaba en ella (el botón pulsado ya no existe), pasa al primer control de la fase nueva
    const tenia = cont.contains(document.activeElement), devolverFoco = () => { if (tenia) cont.querySelector("button:not(:disabled), select, input")?.focus(); };
    if (fase === "libre") { const n = bloquesHoy(); cont.replaceChildren(...[formulario(e), n ? el("p", { class: "nota-pie" }, "Bloques completados hoy: " + n) : null].filter(Boolean)); devolverFoco(); return; }
    if (fase === "pausa") {
      reloj = el("div", { class: "foco-reloj", role: "timer" }, fmt(e.restante));
      barra = el("i", { style: "width:" + Math.round((1 - e.restante / (e.dur * 60000)) * 100) + "%" });
      cont.replaceChildren(el("p", { class: "foco-pausa", role: "status" }, ico("clock"), "Pausa obligatoria de " + e.dur + " min: descansa antes del siguiente bloque."), reloj,
        el("div", { class: "kpi-barra", "aria-hidden": "true" }, barra), el("p", { class: "nota-pie" }, "Bloques completados hoy: " + bloquesHoy() + (e.dur >= 15 ? " (pausa larga cada 4)" : "")));
      devolverFoco();
      return;
    }
    const que = el("p", { class: "foco-tema" }, "«" + e.tema + "»", el("span", { class: "muted" }, " · " + e.asig + " · " + e.dur + " min"));
    if (fase === "corre") {
      reloj = el("div", { class: "foco-reloj", role: "timer" }, fmt(e.restante));
      barra = el("i", {});
      const cancelar = el("button", { type: "button", class: "btn-sec" }, ico("x"), "Cancelar");
      cancelar.addEventListener("click", cerrar);
      cont.replaceChildren(que, reloj, el("div", { class: "kpi-barra", "aria-hidden": "true" }, barra), el("div", { class: "foco-acc" }, cancelar));
      barra.style.width = Math.round((1 - e.restante / (e.dur * 60000)) * 100) + "%";
      devolverFoco();
      return;
    }
    // U12: «Registrar sesión» guarda ya (asignatura, tema y minutos del bloque, fecha de hoy); «Editar antes» abre el formulario relleno
    const registrar = el("button", { type: "button", class: "btn" }, "Registrar sesión");
    const editar = el("button", { type: "button", class: "btn-sec" }, "Editar antes");
    const descartar = el("button", { type: "button", class: "btn-sec" }, "Descartar");
    registrar.addEventListener("click", async () => {
      registrar.disabled = editar.disabled = true;
      try { aviso(await enviarJSON("sesion", sesionDeFoco(e))); cerrar(); }
      catch (er) { aviso(er.message, true); registrar.disabled = editar.disabled = false; } // el bloque sigue ahí: puedes reintentar o editarlo
    });
    editar.addEventListener("click", () => { cerrar(); abrirAnadir("sesion", { asignatura: e.asig, tema: e.tema, minutos: String(e.dur) }); });
    descartar.addEventListener("click", cerrar);
    cont.replaceChildren(el("p", { class: "foco-fin", role: "status" }, "✔ Bloque terminado"), que, el("div", { class: "foco-acc" }, registrar, editar, descartar));
    devolverFoco();
  }
  repintar = pintar;
  pintar();
  return sec;
}
