// Examen antiguo: un examen real de otros años de raw/ con sus páginas originales (pdf.js), cuenta atrás, la solución tapada
// si el PDF la trae (lib/tapar.js) y, al terminar, la solución y las casillas de los ejercicios de su ficha. Sin IA ni tokens.
import { el, aviso, ico, soloEnCasa } from "../lib/dom.js";
import { ymd, strip } from "../lib/formato.js";
import { enviarJSON, leerRaw, leerFicha, soloCasa } from "../lib/api.js";
import { candidatos, proponer, solucionDe } from "../lib/examen-antiguo.js";
import { zonasSolucion } from "../lib/tapar.js";
import { abrirPdf } from "../lib/visor-pdf.js";
import { enunciado, tituloEjercicio } from "./enunciado.js";

const DURACION = 120;
let dlg = null, temporizador = null, visor = null, observador = null;

function limpiar() {
  clearInterval(temporizador); temporizador = null;
  observador?.disconnect(); observador = null;
  visor?.cerrar(); visor = null;
}

function dialogo() {
  if (dlg) return dlg;
  dlg = el("dialog", { class: "dlg dlg-ea", "aria-labelledby": "ea-titulo" });
  dlg.addEventListener("close", limpiar);
  document.body.append(dlg);
  return dlg;
}

function pintar(titulo, ...contenido) {
  const cerrar = el("button", { type: "button", class: "cerrar", "aria-label": "Cerrar" }, ico("x"));
  cerrar.addEventListener("click", () => dlg.close());
  dlg.replaceChildren(el("div", { class: "dlg-in" }, el("div", { class: "dlg-cab" }, el("h2", { id: "ea-titulo" }, titulo), cerrar), ...contenido));
}

// mm:ss con signo (al pasarse del tiempo sigue contando en negativo)
const reloj = (seg) => { const s = Math.abs(Math.trunc(seg)); return (seg < 0 ? "−" : "") + String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
const nombre = (ruta) => ruta.split("/").pop().replace(/\.pdf$/i, "");
const etiqueta = (x) => (x.curso !== "Sin año" ? x.curso + " · " : "") + nombre(x.ruta) + " · " + x.hechos + "/" + x.total + (x.conSolucion ? " · trae solución" : "");

// Pinta todas las páginas de `v` en `caja`, cada una al entrar en pantalla; zonas: [{pag, desde, hasta}]
function paginas(v, caja, ancho, zonas = []) {
  observador?.disconnect();
  const huecos = Array.from({ length: v.paginas }, (_, i) => el("div", { class: "ea-pag", "data-n": String(i + 1), style: "min-height:" + Math.round(ancho * 1.3) + "px" }));
  caja.replaceChildren(...huecos);
  observador = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting || e.target.dataset.hecho) continue;
      e.target.dataset.hecho = "1";
      const n = Number(e.target.dataset.n);
      v.pintar(n, e.target, ancho, zonas.filter((z) => z.pag === n)).then(() => { e.target.style.minHeight = ""; }).catch((er) => e.target.replaceChildren(el("p", { class: "msg err" }, "No se pudo dibujar la página " + n + ": " + er.message)));
    }
  }, { root: caja, rootMargin: "400px 0px" });
  huecos.forEach((h) => observador.observe(h));
}

// Abre el cuadro. `ruta`: examen concreto (desde «Hacerlo»); si no, la propuesta de lib/examen-antiguo.js
export function abrirExamenAntiguo({ asignatura, ruta }, d) {
  // Red de seguridad: los puntos de entrada ya no lo ofrecen en remoto, pero el PDF y raw/ solo están en el PC
  if (soloCasa()) { aviso("Examen antiguo: solo disponible en casa, con el PC.", true); return; }
  dialogo(); limpiar();
  if (!dlg.open) dlg.showModal();
  const lista = candidatos(d, asignatura);
  const tit = "Examen antiguo · " + asignatura;
  if (!lista.length) { pintar(tit, el("p", { class: "vacio" }, "No hay exámenes antiguos de " + asignatura + " en raw/. Sube alguno y pásalo por «Procesar archivos».")); return; }

  // ---- Paso 1: elegir ----
  const elegido = lista.find((x) => x.ruta === ruta) || proponer(lista);
  const sel = el("select", { id: "ea-sel", "aria-label": "Examen" }, lista.map((x, i) => el("option", { value: String(i) }, etiqueta(x))));
  sel.value = String(lista.indexOf(elegido));
  const min = el("input", { type: "number", id: "ea-min", min: "1", max: "600", step: "1", value: String(DURACION), inputmode: "numeric" });
  const avisoSol = el("p", { class: "msg ea-aviso", role: "note" });
  const verAviso = () => { const x = lista[Number(sel.value)]; avisoSol.hidden = !x.conSolucion; avisoSol.textContent = "Este PDF trae la solución dentro: se tapa donde empieza cada «Solución». Si en algún sitio no la detecta, baja con cuidado."; };
  sel.addEventListener("change", verAviso); verAviso();
  const f = el("form", { class: "form", novalidate: "" },
    el("p", { class: "desc" }, lista.length + (lista.length === 1 ? " examen" : " exámenes") + ". Se propone primero uno sin la solución dentro y que no hayas hecho."),
    el("div", { class: "campos" },
      el("label", { class: "campo" }, el("span", {}, "Examen"), sel),
      el("label", { class: "campo" }, el("span", {}, "Duración (minutos)"), min, el("small", {}, "Al llegar a 0 te avisa, pero no corta."))),
    avisoSol,
    el("div", { class: "acciones" }, el("button", { type: "submit", class: "btn", id: "ea-empezar" }, "Empezar"), el("button", { type: "button", class: "btn-sec", "data-cerrar": "" }, "Cancelar")));
  f.querySelector("[data-cerrar]").addEventListener("click", () => dlg.close());
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const m = Math.min(600, Math.max(1, Math.floor(Number(min.value)) || DURACION));
    hacer(lista[Number(sel.value)], m);
  });
  pintar(tit, f);
  requestAnimationFrame(() => sel.focus());

  // ---- Paso 2: hacer, con el reloj ----
  async function hacer(x, minutos) {
    const caja = el("div", { class: "ea-paginas", tabindex: "0", "aria-label": "Páginas del examen" }, el("p", { class: "muted" }, "Abriendo el PDF…"));
    const tiempo = el("span", { class: "sim-tiempo ea-reloj", role: "timer", "aria-label": "Tiempo restante" }, reloj(minutos * 60));
    const pausa = el("button", { type: "button", class: "btn-sec btn-peq" }, "Pausa"), terminar = el("button", { type: "button", class: "btn btn-peq" }, "Terminar");
    const menos = el("button", { type: "button", class: "btn-sec btn-peq", "aria-label": "Reducir" }, "−"), mas = el("button", { type: "button", class: "btn-sec btn-peq", "aria-label": "Ampliar" }, "+");
    const nota = el("p", { class: "muted ea-nota", role: "status" });
    pintar("Examen antiguo · " + nombre(x.ruta), el("div", { class: "ea-barra" }, tiempo, pausa, terminar, el("span", { class: "ea-zoom" }, menos, mas)), nota, caja);
    let usados = 0, ultimo = Date.now(), parado = false, avisado = false;
    temporizador = setInterval(() => {
      const ahora = Date.now();
      if (!parado) usados += (ahora - ultimo) / 1000;
      ultimo = ahora;
      const quedan = minutos * 60 - usados;
      tiempo.textContent = reloj(quedan);
      if (quedan <= 0 && !avisado) { avisado = true; tiempo.classList.add("ea-pasado"); aviso("Se acabó el tiempo. Puedes seguir o pulsar Terminar."); }
    }, 500);
    pausa.addEventListener("click", () => { parado = !parado; pausa.textContent = parado ? "Seguir" : "Pausa"; });
    let zonas = [], escala = 1;
    try {
      visor = await abrirPdf(x.ruta);
      // Se busca siempre: hay exámenes que traen la solución aunque el nombre no lo diga
      zonas = zonasSolucion(await visor.lineas());
      if (zonas.length) nota.textContent = "Solución tapada en " + new Set(zonas.map((z) => z.pag)).size + (new Set(zonas.map((z) => z.pag)).size === 1 ? " página." : " páginas.");
      else if (x.conSolucion) nota.textContent = "No sé dónde empieza la solución en este PDF: cuidado al mirar abajo.";
      const ancho = () => Math.max(280, Math.floor((caja.clientWidth || 640) * escala) - 4);
      paginas(visor, caja, ancho(), zonas);
      const zoom = (f) => { escala = Math.min(2.5, Math.max(0.5, escala * f)); paginas(visor, caja, ancho(), zonas); };
      menos.addEventListener("click", () => zoom(0.8)); mas.addEventListener("click", () => zoom(1.25));
    } catch (er) { caja.replaceChildren(el("p", { class: "msg err", role: "alert" }, "No se pudo abrir el PDF: " + er.message)); }
    terminar.addEventListener("click", () => { clearInterval(temporizador); temporizador = null; final(x, usados, caja, zonas.length > 0); });
  }

  // ---- Paso 3: final ----
  async function final(x, usados, caja, hayVelos) {
    const minutos = Math.max(1, Math.round(usados / 60));
    const destapar = el("button", { type: "button", class: "btn-sec" }, "Destapar todo");
    destapar.hidden = !hayVelos;
    destapar.addEventListener("click", () => { caja.querySelectorAll(".ea-velo").forEach((v) => v.remove()); destapar.hidden = true; });
    const zonaSol = el("div", { class: "ea-sol" }, el("p", { class: "muted" }, "Buscando la solución en raw/…"));
    // /api/data solo trae el texto de los ejercicios de las fichas de examen; los de las demás se piden a /api/ficha
    const lista = el("div", {}, el("p", { class: "muted" }, "Cargando los ejercicios…"));
    (async () => {
      let ejercicios = x.ficha.ejercicios;
      if (!Array.isArray(ejercicios)) {
        try { ejercicios = (await leerFicha(x.ficha.archivo)).ejercicios || []; }
        catch (er) { lista.replaceChildren(el("p", { class: "msg err", role: "alert" }, "No se pudieron leer los ejercicios: " + er.message)); return; }
      }
      lista.replaceChildren(ejercicios.length ? el("ul", { class: "ent-lista" }, ejercicios.map((e, i) => casilla(x.ficha, e, ejercicios.map((y) => y.texto), i)))
        : el("p", { class: "muted" }, "La ficha no tiene ejercicios detectados: apunta en papel cuáles te salieron."));
    })();
    const sesion = el("button", { type: "button", class: "btn-sec" }, "Apuntar como sesión");
    sesion.addEventListener("click", async () => {
      sesion.disabled = true;
      try { aviso(await enviarJSON("sesion", { asignatura, fecha: ymd(new Date()), minutos })); sesion.textContent = "Sesión apuntada"; }
      catch (er) { aviso(er.message, true); sesion.disabled = false; }
    });
    const resumen = el("div", { class: "ea-final" },
      el("p", {}, el("b", {}, "Tiempo usado: "), minutos + " min."),
      el("div", { class: "acciones" }, destapar, sesion),
      el("h3", {}, "Solución"), zonaSol,
      el("h3", {}, "¿Qué ejercicios te salieron?"), lista);
    // El examen sigue visible debajo para comparar
    pintar("Examen antiguo · " + nombre(x.ruta), resumen, caja);
    let sols = [];
    try { sols = solucionDe(x.ruta, (await leerRaw()).raw || []); } catch { /* sin conexión: se dice abajo */ }
    if (!sols.length) { zonaSol.replaceChildren(el("p", { class: "muted" }, x.conSolucion || hayVelos ? "La solución está en el propio PDF (pulsa «Destapar todo»)." : "No hay solución en raw/ para este examen.")); return; }
    const selSol = el("select", { "aria-label": "Archivo de solución" }, sols.map((r) => el("option", { value: r }, nombre(r))));
    const ver = el("button", { type: "button", class: "btn-sec" }, "Ver solución");
    const cajaSol = el("div", { class: "ea-paginas ea-paginas-sol" });
    ver.addEventListener("click", async () => {
      ver.disabled = true;
      try { visor?.cerrar(); visor = await abrirPdf(selSol.value); paginas(visor, cajaSol, Math.max(280, (cajaSol.clientWidth || 640) - 4)); }
      catch (er) { cajaSol.replaceChildren(el("p", { class: "msg err", role: "alert" }, "No se pudo abrir la solución: " + er.message)); }
      finally { ver.disabled = false; }
    });
    zonaSol.replaceChildren(el("div", { class: "acciones" }, sols.length > 1 ? selSol : null, ver), cajaSol);
  }
}

// Casilla de un ejercicio de la ficha (mismo patrón que Exámenes anteriores: 409 si la ficha cambió → se avisa y se deshace)
function casilla(f, e, textos, i) {
  const chk = el("input", { type: "checkbox", ...(e.hecho ? { checked: "" } : {}) });
  chk.addEventListener("change", async () => {
    chk.disabled = true;
    try { aviso(await enviarJSON("ejercicio/marcar", { carpeta: "fichas", archivo: f.archivo, linea: e.linea, texto: e.bruto, hecho: chk.checked })); e.hecho = chk.checked; }
    catch (er) { chk.checked = !chk.checked; aviso(er.message, true); }
    finally { chk.disabled = false; }
  });
  const pdf = enunciado(textos, i);
  return el("li", {}, el("label", {}, chk, el("span", {}, pdf ? tituloEjercicio(e.texto) : strip(e.texto))), pdf);
}

// Botón para abrir el cuadro: «Examen antiguo» (elige el examen) o «Hacerlo» (uno concreto)
// Acción de menú «⋯» (tarjetas de fechas): elige el examen igual que el botón
export const itemExamenAntiguo = (asignatura, d) => ({ texto: "Examen antiguo", accion: () => abrirExamenAntiguo({ asignatura }, d) });
export function botonExamenAntiguo(asignatura, d, ruta) {
  if (soloCasa()) return soloEnCasa(ruta ? "Hacerlo con el PDF" : "Examen antiguo"); // el PDF está en raw/ del PC
  const b = el("button", { type: "button", class: "btn-sec btn-peq ea-btn" }, ruta ? "Hacerlo" : "Examen antiguo");
  b.addEventListener("click", () => abrirExamenAntiguo({ asignatura, ruta }, d));
  return b;
}
