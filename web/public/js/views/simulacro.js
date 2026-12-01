// Simulacro (U5): un cuadro con N preguntas de los temas de una fecha o de un tema, mezcladas y priorizando lo flojo.
// Por defecto NO toca el calendario de repaso; con «Contar para el repaso» cada respuesta usa repaso/responder como en la vista Repaso
// (y suma `fallos` al fallar). Al acabar: nota estimada, aciertos por tema y botón para marcar como flojos los temas con más fallos
// (reutiliza POST /api/editar). Todo en el navegador y sin IA: no gasta tokens.
import { el, ico, aviso, tabla, soloEnCasa } from "../lib/dom.js";
import { fmt, nombreDe } from "../lib/formato.js";
import { enviarJSON, soloCasa } from "../lib/api.js";
import { prepararTemas } from "../lib/preparacion.js";
import { N_DEFECTO, cantidad, preguntasDe, temasDeFecha, elegir, resultado, reloj } from "../lib/simulacro.js";
import { abrirAnadir } from "../anadir.js";
import { candidatos } from "../lib/examen-antiguo.js";
import { abrirExamenAntiguo } from "./examen-antiguo.js";

let dlg = null, temporizador = null;

function dialogo() {
  if (dlg) return dlg;
  dlg = el("dialog", { class: "dlg dlg-sim", "aria-labelledby": "sim-titulo" });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { clearInterval(temporizador); temporizador = null; });
  document.body.append(dlg);
  return dlg;
}

const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

// Pinta el cuadro: cabecera fija (título y cerrar) y el contenido de cada paso
function pintar(titulo, ...contenido) {
  const cerrar = el("button", { type: "button", class: "cerrar", "aria-label": "Cerrar" }, ico("x"));
  cerrar.addEventListener("click", () => dlg.close());
  dlg.replaceChildren(el("div", { class: "dlg-in" }, el("div", { class: "dlg-cab" }, el("h2", { id: "sim-titulo" }, titulo), cerrar), ...contenido));
}

// Abre el simulacro. `temas`: nombres de las notas de tema; si va vacío se usan todos los de `asignatura`.
export function abrirSimulacro({ titulo, asignatura, temas }, d, ctx) {
  const porTema = ctx.porTema || prepararTemas(d, ctx.hoy);
  const nombres = (temas && temas.length ? temas : [...porTema.values()].filter((t) => t.asignatura === asignatura).map((t) => t.tema.archivo)).filter((n) => porTema.has(n));
  const disponibles = preguntasDe(d, nombres);
  dialogo();
  const tit = "Simulacro · " + titulo;
  if (!dlg.open) dlg.showModal();
  const enfocar = (sel) => requestAnimationFrame(() => dlg.querySelector(sel)?.focus());

  // ---- Paso 1: preparar ----
  function preparar() {
    clearInterval(temporizador);
    if (!disponibles.length) {
      const crear = el("button", { type: "button", class: "btn", id: "sim-crear" }, "Crear preguntas");
      crear.addEventListener("click", () => { dlg.close(); abrirAnadir("pregunta"); });
      const hayAntiguo = asignatura && candidatos(d, asignatura).length;
      // En la web remota el examen antiguo (PDF de raw/) no está: se dice en lugar del botón
      const antiguo = !hayAntiguo ? null : soloCasa() ? soloEnCasa("Hacer un examen antiguo") : el("button", { type: "button", class: "btn-sec", id: "sim-antiguo" }, "Hacer un examen antiguo");
      if (antiguo?.tagName === "BUTTON") antiguo.addEventListener("click", () => { dlg.close(); abrirExamenAntiguo({ asignatura }, d); });
      pintar(tit, el("div", { class: "vacio" }, el("p", {}, nombres.length ? "Todavía no hay preguntas de repaso de " + (nombres.length === 1 ? "este tema" : "estos " + nombres.length + " temas") + ". Crea algunas (siempre con su origen en wiki/ o raw/) y vuelve." : "No hay temas con preguntas para este simulacro. Crea temas y preguntas de repaso y vuelve."), el("p", {}, crear, antiguo ? " " : null, antiguo)));
      enfocar("#sim-crear");
      return;
    }
    const n = el("input", { type: "number", min: "1", max: String(disponibles.length), step: "1", value: String(Math.min(N_DEFECTO, disponibles.length)), id: "sim-n", inputmode: "numeric" });
    const crono = el("input", { type: "checkbox", id: "sim-crono" }), cuenta = el("input", { type: "checkbox", id: "sim-cuenta" });
    const f = el("form", { class: "form", novalidate: "" },
      el("p", { class: "desc" }, plural(disponibles.length, "pregunta disponible", "preguntas disponibles") + " en " + plural(nombres.length, "tema", "temas") + ". Salen mezcladas y con más probabilidad las de temas flojos, poco preparados o con más fallos."),
      el("div", { class: "campos" },
        el("label", { class: "campo" }, el("span", {}, "Número de preguntas"), n, el("small", {}, "Por defecto " + N_DEFECTO + "; máximo " + disponibles.length + ".")),
        el("label", { class: "campo sim-chk" }, crono, el("span", {}, "Cronómetro"), el("small", {}, "Cuenta el tiempo que tardas; no limita nada.")),
        el("label", { class: "campo sim-chk" }, cuenta, el("span", {}, "Contar para el repaso"), el("small", {}, "Apagado (lo normal): no cambia cuándo te toca repasar cada pregunta. Encendido: cada Acerté o Fallé se guarda como en Repaso."))),
      el("div", { class: "acciones" }, el("button", { type: "submit", class: "btn", id: "sim-empezar" }, "Empezar"), el("button", { type: "button", class: "btn-sec", "data-cerrar": "" }, "Cancelar")));
    f.querySelector("[data-cerrar]").addEventListener("click", () => dlg.close());
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const cant = cantidad(n.value, disponibles.length);
      correr(elegir(disponibles, porTema, cant), { crono: crono.checked, cuenta: cuenta.checked });
    });
    pintar(tit, f);
    enfocar("#sim-n");
  }

  // ---- Paso 2: responder ----
  function correr(preguntas, op) {
    const respuestas = [], inicio = Date.now();
    let i = 0, abierta = false, enviando = false;
    const tiempo = el("span", { class: "sim-tiempo", role: "timer", "aria-label": "Tiempo" }, "00:00");
    const tick = () => { tiempo.textContent = reloj((Date.now() - inicio) / 1000); };
    clearInterval(temporizador);
    if (op.crono) temporizador = setInterval(tick, 1000);

    function paso() {
      if (i >= preguntas.length) return fin();
      const p = preguntas[i], t = nombreDe(p.tema);
      const resp = el("div", { class: "resp", id: "sim-resp" }, p.respuesta || "(La nota no tiene respuesta en el callout «> [!question]- Respuesta».)");
      const ver = el("button", { type: "button", class: "btn-sec", id: "sim-ver", "aria-describedby": "sim-q" }, "Ver respuesta");
      const si = el("button", { type: "button", class: "btn-sec btn-ok", id: "sim-si" }, "Acerté"), no = el("button", { type: "button", class: "btn-sec peligro", id: "sim-no" }, "Fallé");
      const botones = el("span", { class: "resp-bot", hidden: "" }, si, no);
      resp.hidden = true;
      ver.addEventListener("click", () => { abierta = true; resp.hidden = false; botones.hidden = false; ver.hidden = true; si.focus(); });
      const responder = async (acierto) => {
        if (enviando) return;
        enviando = true; si.disabled = no.disabled = true;
        if (op.cuenta) {
          try { aviso(await enviarJSON("repaso/responder", { archivo: p.archivo, mtime: p.mtime, acierto })); }
          catch (e) { aviso("No se guardó para el repaso (" + e.message + "); el simulacro sigue.", true); }
        }
        respuestas.push({ p, acierto });
        enviando = false; i++; abierta = false;
        paso();
      };
      si.addEventListener("click", () => responder(true));
      no.addEventListener("click", () => responder(false));
      const terminar = el("button", { type: "button", class: "btn-mini", id: "sim-terminar" }, "Terminar ya");
      terminar.addEventListener("click", () => fin());
      pintar(tit,
        el("div", { class: "rep-prog" }, el("b", {}, "Pregunta " + (i + 1) + " de " + preguntas.length),
          el("div", { class: "rep-barra", role: "progressbar", "aria-label": "Progreso del simulacro", "aria-valuemin": "0", "aria-valuemax": String(preguntas.length), "aria-valuenow": String(i) }, el("i", { style: "width:" + Math.round((i / preguntas.length) * 100) + "%" })),
          op.crono ? tiempo : null),
        el("div", { class: "rep-tarjeta sim-tarjeta" },
          el("p", { class: "q", id: "sim-q" }, p.texto || p.archivo),
          el("div", { class: "resp-caja" }, resp, el("div", { class: "resp-acc" }, ver, botones)),
          el("div", { class: "meta" }, el("span", {}, t), porTema.get(t)?.flojo ? el("span", { class: "tag atencion" }, "⚠ tema flojo") : null, Number(p.fallos) > 0 ? el("span", { class: "tag" }, "falló " + plural(Number(p.fallos), "vez", "veces")) : null)),
        el("p", { class: "acciones" }, terminar, op.cuenta ? el("span", { class: "muted" }, "Contando para el repaso") : el("span", { class: "muted" }, "No cambia tu calendario de repaso")));
      if (op.crono) tick();
      enfocar("#sim-ver");
    }

    // ---- Paso 3: resultado ----
    function fin() {
      clearInterval(temporizador); temporizador = null;
      const seg = (Date.now() - inicio) / 1000, r = resultado(respuestas);
      const nuevos = r.masFallos.filter((x) => !porTema.get(x.tema)?.flojo);
      const msg = el("p", { class: "msg", role: "status" });
      const flojos = el("button", { type: "button", class: "btn", id: "sim-flojos" }, "Marcar " + plural(nuevos.length, "tema como flojo", "temas como flojos"));
      flojos.addEventListener("click", async () => {
        flojos.disabled = true; msg.className = "msg"; msg.textContent = "Guardando…";
        const hechos = [], errores = [];
        for (const x of nuevos) {
          const tema = d.temas.find((y) => y.archivo === x.tema);
          try { await enviarJSON("editar", { carpeta: "temas", archivo: x.tema, mtime: tema?.mtime, cambios: { flojo: true } }); hechos.push(x.tema); }
          catch (e) { errores.push(x.tema + ": " + e.message); }
        }
        msg.className = "msg " + (errores.length ? "err" : "ok");
        msg.textContent = (hechos.length ? "✔ Marcados como flojos: " + hechos.join(", ") + ". " : "") + errores.join(" · ");
        if (errores.length) flojos.disabled = false;
        else flojos.hidden = true;
      });
      const otro = el("button", { type: "button", class: "btn-sec", id: "sim-otro" }, "Otro simulacro"), cerrar = el("button", { type: "button", class: "btn-sec" }, "Cerrar");
      otro.addEventListener("click", preparar); cerrar.addEventListener("click", () => dlg.close());
      pintar(tit, r.total ? el("div", { class: "rep-resumen" },
        el("p", { class: "sim-nota" }, el("b", {}, fmt(r.nota)), " / 10", el("small", {}, " nota estimada")),
        el("p", { class: "rep-cifras" }, el("span", { class: "tag ok" }, "✔ " + plural(r.aciertos, "acertada", "acertadas")), el("span", { class: "tag" }, "✘ " + plural(r.total - r.aciertos, "fallada", "falladas")), op.crono ? el("span", { class: "muted" }, " Tiempo: " + reloj(seg)) : null),
        r.total < preguntas.length ? el("p", { class: "muted" }, "Terminaste antes: la nota cuenta solo las " + r.total + " respondidas de " + preguntas.length + "."): null,
        el("p", { class: "muted" }, op.cuenta ? "Las respuestas se han guardado en tu repaso." : "No se ha cambiado nada de tu calendario de repaso."))
        : el("p", { class: "vacio" }, "No respondiste ninguna pregunta: no hay nota."),
      r.total ? el("div", {}, el("h3", {}, "Aciertos por tema"), tabla(["Tema", "Aciertos", "%"], r.porTema.map((x) => [x.tema, x.aciertos + " de " + x.total, Math.round((x.aciertos / x.total) * 100) + " %"]), true)) : null,
      r.total ? el("div", {}, el("h3", {}, "Temas con más fallos"),
        r.masFallos.length ? el("ul", { class: "sim-fallos" }, r.masFallos.map((x) => el("li", {}, el("b", {}, x.tema), " · " + plural(x.fallos, "fallo", "fallos"), porTema.get(x.tema)?.flojo ? el("span", { class: "tag atencion" }, "ya marcado flojo") : null)))
          : el("p", { class: "muted" }, "Sin fallos: nada que reforzar."),
        nuevos.length ? el("p", {}, flojos) : null, msg) : null,
      el("div", { class: "acciones" }, otro, cerrar));
      enfocar("#sim-otro");
    }
    paso();
  }

  preparar();
}

// Botón «Simulacro» para una tarjeta de fecha (examen, entrega…): usa los temas de la fecha o, si no tiene, todos los de su asignatura
// Los temas de la fecha se calculan al pulsar, no al pintar la tarjeta: el botón solo guarda e, d y ctx.
export function botonSimulacroFecha(e, d, ctx) {
  return crearBoton(() => {
    const porTema = ctx.porTema || prepararTemas(d, ctx.hoy);
    const temas = temasDeFecha(e, porTema);
    abrirSimulacro({ titulo: e.archivo, asignatura: nombreDe(e.asignatura), temas }, d, { ...ctx, porTema });
  });
}

// Botón «Simulacro» para un tema
export function botonSimulacroTema(t, d, ctx) {
  return crearBoton(() => abrirSimulacro({ titulo: t.archivo, asignatura: nombreDe(t.asignatura), temas: [t.archivo] }, d, ctx));
}

function crearBoton(abrir) {
  const b = el("button", { type: "button", class: "btn-sec btn-peq sim-btn" }, "Simulacro");
  b.addEventListener("click", abrir);
  return b;
}
