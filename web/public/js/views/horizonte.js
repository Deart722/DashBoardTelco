// Vista Horizonte: línea temporal de las fechas pendientes (examen, entrega, práctica, laboratorio) y plan de esta semana.
import { el, vacio, seccion, aviso } from "../lib/dom.js";
import { nombreDe, sumaDias, lunesDe, corta, mayus, textoPlan } from "../lib/formato.js";
import { esFecha, nombreTipo, icono, leyenda } from "../lib/tipos.js";
import { enviarJSON } from "../lib/api.js";

// Formulario «Añadir tarea»: texto, semana (por defecto la actual) y la fecha pendiente a la que pertenece
function formTarea(prox, lunes) {
  const texto = el("input", { type: "text", required: "", maxlength: "300", placeholder: "Ej.: problemas 1–10 del tema 2" });
  const semana = el("select", {});
  for (let w = lunes, i = 0; i === 0 || (w <= lunesDe(prox[prox.length - 1].fecha) && i < 27); w = sumaDias(w, 7), i++) semana.append(el("option", { value: w }, i === 0 ? "Esta semana (" + corta(w) + ")" : "Semana del " + corta(w)));
  const fecha = el("select", { required: "" }, prox.map((e) => el("option", { value: e.archivo }, nombreTipo(e.tipo) + " · " + (nombreDe(e.asignatura) || "") + " · " + corta(e.fecha) + " — " + e.archivo)));
  const btn = el("button", { type: "submit", class: "btn-sec" }, "Añadir tarea");
  const f = el("form", { class: "hz-tarea" },
    el("label", { class: "campo ancho" }, el("span", {}, "Tarea"), texto),
    el("label", { class: "campo" }, el("span", {}, "Semana"), semana),
    el("label", { class: "campo" }, el("span", {}, "Fecha a la que pertenece"), fecha),
    el("div", {}, btn));
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!f.checkValidity()) { f.reportValidity(); return; }
    btn.disabled = true;
    try { aviso(await enviarJSON("plan/tarea", { archivo: fecha.value, mtime: prox.find((e) => e.archivo === fecha.value)?.mtime, texto: texto.value, sem: semana.value })); texto.value = ""; }
    catch (er) { aviso(er.message, true); }
    finally { btn.disabled = false; }
  });
  return el("details", { class: "hz-anadir" }, el("summary", {}, "+ Añadir tarea al plan"), f);
}

const PLURAL = { examen: "exámenes", entrega: "entregas", practica: "prácticas", laboratorio: "laboratorios" };

// Coloca las etiquetas de los eventos sin que se solapen entre sí ni con «esta semana» o las fechas del eje.
// Mide en el navegador: prueba arriba/abajo y, si choca, sube o baja otro nivel. Después ajusta el alto del lienzo.
function colocar(lienzo) {
  const W = lienzo.clientWidth, estrecho = W < 520;
  if (!W) return;
  lienzo.style.setProperty("--y", "100px");
  const base = lienzo.getBoundingClientRect(), y0 = 100;
  // Rectángulos relativos a la línea (y = 0 en la línea)
  const rel = (n) => { const r = n.getBoundingClientRect(); return { l: r.left - base.left, r: r.right - base.left, t: r.top - base.top - y0, b: r.bottom - base.top - y0 }; };
  const choca = (a, b) => a.l < b.r + 4 && b.l < a.r + 4 && a.t < b.b + 3 && b.t < a.b + 3;
  const ocupados = [...lienzo.querySelectorAll(".hz-band span, .hz-week span")].map(rel);
  const punto = rel(lienzo.querySelector(".hz-now i")); // el punto de «hoy» frena a las etiquetas, no a las guías (que nacen a 8 px del eje)
  for (const [i, m] of [...lienzo.querySelectorAll(".hz-m")].entries()) {
    const lbl = m.querySelector(".lbl"), x = m.offsetLeft;
    lbl.style.left = "0px"; lbl.style.top = "0px";
    const w = lbl.offsetWidth, h = lbl.offsetHeight;
    // Ancho normal: etiqueta centrada en su marcador. Estrecho (móvil): acaba en su marcador y se alinea a la derecha, así la guía de cada etiqueta
    // queda fuera de las de los marcadores anteriores y se pueden apilar sin que se crucen
    lbl.style.textAlign = estrecho ? "right" : "";
    lbl.style.left = (estrecho ? Math.max(-x, 2 - w) : Math.max(0, Math.min(W - w, x - w / 2)) - x) + "px";
    // Candidatos: alterna el lado preferido (pares arriba, impares abajo) y se aleja nivel a nivel
    const arriba = (k) => -16 - h - k * (h + 6), abajo = (k) => 34 + k * (h + 6);
    const cands = [];
    for (let k = 0; k < 12; k++) i % 2 === 0 ? cands.push(arriba(k), abajo(k)) : cands.push(abajo(k), arriba(k));
    // La guía (línea corta del marcador a su etiqueta) también cuenta: no puede cruzar otra etiqueta ni otra guía
    const guiaDe = (t) => t < 0 ? { l: x - 2, r: x + 2, t: t + h, b: -8 } : { l: x - 2, r: x + 2, t: 8, b: t };
    let elegido = cands[0], rect = null, gr = null;
    for (const t of cands) {
      lbl.style.top = t + "px";
      const r = rel(lbl), g = guiaDe(t);
      if (!choca(punto, r) && !ocupados.some((o) => choca(o, r) || choca(o, g))) { elegido = t; rect = r; gr = g; break; }
    }
    lbl.style.top = elegido + "px";
    gr = gr || guiaDe(elegido);
    const guia = m.querySelector(".guia");
    guia.style.top = gr.t + "px"; guia.style.height = Math.max(0, gr.b - gr.t) + "px";
    ocupados.push(rect || rel(lbl), gr);
  }
  const arribaMax = Math.min(0, ...ocupados.map((o) => o.t)), abajoMax = Math.max(0, ...ocupados.map((o) => o.b));
  const y = Math.ceil(-arribaMax + 6);
  lienzo.style.setProperty("--y", y + "px");
  lienzo.style.height = Math.ceil(y + abajoMax + 6) + "px";
}

export default function horizonte(d, { hoy, lunes, domingo, dias }) {
  const prox = d.examenes.filter((e) => esFecha(e) && e.estado === "pendiente" && e.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
  let hz;
  if (!prox.length) hz = vacio(["No hay exámenes, entregas, prácticas ni laboratorios pendientes. Aparecerán aquí cuando los apuntes.", el("button", { type: "button", class: "btn-sec", "data-abrir": "examen" }, "Apuntar fecha")]);
  else {
    const span = Math.max(28, dias(prox[prox.length - 1].fecha) + 5);
    const pos = (n) => (n / span) * 100;
    const lienzo = el("div", { class: "hz" }, el("div", { class: "hz-line" }));
    const finSem = Math.min(span, dias(domingo) + 1);
    lienzo.append(el("div", { class: "hz-band", style: "left:0;width:" + pos(finSem) + "%" }, el("span", {}, "esta semana")));
    for (let n = dias(sumaDias(lunes, 7)), i = 0; n < span; n += 7, i++) {
      lienzo.append(el("div", { class: "hz-week", style: "left:" + pos(n) + "%" }, i % 2 === 0 ? el("span", {}, corta(sumaDias(hoy, n))) : null));
    }
    lienzo.append(el("div", { class: "hz-now" }, el("i", {})));
    // Varias fechas de la misma asignatura el mismo día (p. ej. parcial y recuperación) comparten marcador y etiqueta
    const grupos = new Map();
    for (const e of prox) { const k = e.fecha + "|" + (nombreDe(e.asignatura) || e.archivo); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(e); }
    const lista = el("ol", { class: "hz-lista", "aria-label": "Fechas pendientes, de la más próxima a la más lejana" }); // en pantallas estrechas (css) sustituye al eje
    for (const g of grupos.values()) {
      const e = g[0], n = dias(e.fecha), p = pos(n);
      const a = nombreDe(e.asignatura);
      const tipos = [...new Set(g.map((x) => x.tipo))];
      const que = g.length === 1 ? nombreTipo(e.tipo) : tipos.length === 1 ? g.length + " " + PLURAL[e.tipo] : g.length + " fechas";
      const m = el("div", { class: "hz-m", style: "left:" + p + "%", ...(g.length > 1 ? { title: g.map((x) => x.archivo + (x.hora ? " (" + x.hora + ")" : "")).join("\n") } : {}) },
        el("i", { class: "guia", "aria-hidden": "true" }),
        icono(e.tipo),
        el("div", { class: "lbl" }, el("b", {}, a || e.archivo), el("em", {}, que + " · " + corta(e.fecha) + " · " + (n === 0 ? "hoy" : n + (n === 1 ? " día" : " días")))));
      lienzo.append(m);
      lista.append(el("li", {}, icono(e.tipo),
        el("div", {}, el("b", {}, a || e.archivo), el("span", { class: "muted" }, que + " · " + corta(e.fecha)), n < finSem ? el("span", { class: "tag neutra" }, "esta semana") : null),
        el("span", { class: "hz-n" }, n === 0 ? "hoy" : n + (n === 1 ? " día" : " días"))));
    }
    // Se recoloca al entrar en la página y cada vez que cambia el ancho
    let anchoPrevio = 0;
    const recolocar = () => { if (lienzo.isConnected && lienzo.clientWidth !== anchoPrevio) { anchoPrevio = lienzo.clientWidth; colocar(lienzo); } };
    new ResizeObserver(recolocar).observe(lienzo);
    queueMicrotask(recolocar); // en cuanto app.js inserta la vista, aunque la pestaña esté en segundo plano

    // Hechas y pendientes: cada casilla se marca o desmarca en la nota desde aquí
    const delPlan = prox.flatMap((e) => (e.plan || []).filter((t) => t.sem && t.sem >= lunes && t.sem <= domingo).map((t) => ({ e, t })));
    const tareas = delPlan.filter(({ t }) => textoPlan(t)), sinDetallar = delPlan.length - tareas.length; // las casillas sin texto se agrupan en una línea
    hz = el("div", {},
      el("div", { class: "hz-panel" }, lienzo, lista, leyenda()),
      el("h3", { class: "sec-h3" }, "Plan de esta semana"),
      tareas.length ? el("ul", { class: "tareas" }, tareas.map(({ e, t }) => {
        const chk = el("input", { type: "checkbox", ...(t.hecho ? { checked: "" } : {}) });
        chk.addEventListener("change", async () => {
          chk.disabled = true;
          try { aviso(await enviarJSON("plan/marcar", { archivo: e.archivo, mtime: e.mtime, linea: t.linea, texto: t.bruto, hecho: chk.checked })); }
          catch (er) { chk.checked = !chk.checked; aviso(er.message, true); }
          finally { chk.disabled = false; }
        });
        return el("li", { class: t.hecho ? "hecho" : "" }, el("label", {}, chk, el("span", {}, mayus(textoPlan(t))), el("span", { class: "muted" }, " · " + (nombreDe(e.asignatura) || e.archivo))));
      })) : el("p", { class: "muted" }, delPlan.length ? "Ninguna tarea detallada para esta semana." : "No hay tareas con casilla para esta semana."),
      sinDetallar ? el("p", { class: "nota-pie" }, sinDetallar + (sinDetallar === 1 ? " casilla sin detallar" : " casillas sin detallar") + " (solo tienen la semana): escribe qué estudiar con «+ Añadir tarea al plan».") : null,
      formTarea(prox, lunes));
  }
  return seccion("horizonte", "Lo que viene", prox.length ? prox.length + (prox.length === 1 ? " fecha" : " fechas") : "", hz);
}
