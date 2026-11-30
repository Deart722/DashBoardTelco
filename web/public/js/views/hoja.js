// Hoja de repaso imprimible (U7, ruta #/hoja): definiciones y resultados de las fichas de un tema o de una fecha, con su página.
// Se imprime (o se guarda como PDF) desde el navegador: @media print oculta el menú y los controles. Sin rutas ni escrituras.
import { el, seccion, vacio, ayuda } from "../lib/dom.js";
import { nombreDe } from "../lib/formato.js";
import { prepararTemas } from "../lib/preparacion.js";
import { esFecha, nombreTipo } from "../lib/tipos.js";
import { hojaRepaso } from "../lib/hoja.js";

// Selección actual: { tipo: "tema" | "fecha", clave }. La fijan los botones «Hoja de repaso» y el selector de la propia vista.
let sel = null, soloFlojo = false;
export function botonHoja(tipo, clave) {
  const b = el("button", { type: "button", class: "btn-sec btn-peq" }, "Hoja de repaso");
  b.setAttribute("aria-label", "Hoja de repaso de " + clave);
  b.addEventListener("click", () => { sel = { tipo, clave }; location.hash = "#/hoja"; });
  return b;
}

const citaTxt = (i) => (i.pag ? " (" + i.origen + ", pág. " + i.pag + ")" : "");
const itemLi = (i) => el("li", {}, i.nombre ? el("b", {}, i.nombre + ": ") : null, i.texto, i.pag ? el("span", { class: "hoja-cita" }, citaTxt(i)) : null);

function bloques(h) {
  if (!h.secciones.length) return vacio(sel ? (h.omitidos ? "Ningún tema flojo en esta selección." : "No hay temas para esta selección.") : "Elige un tema o una fecha.");
  return el("div", { class: "hoja-cuerpo" }, h.secciones.map((s) => {
    const defs = s.fichas.flatMap((f) => f.definiciones), res = s.fichas.flatMap((f) => f.resultados);
    return el("article", { class: "hoja-tema" },
      el("h3", {}, s.tema, s.flojo ? el("span", { class: "tag" }, "⚠ flojo") : null),
      !s.fichas.length ? el("p", { class: "muted" }, "Este tema no tiene fichas: usa «Procesar archivos» en Asignaturas y temas.")
        : !defs.length && !res.length ? el("p", { class: "muted" }, "Las fichas de este tema no tienen definiciones ni resultados.")
        : [defs.length ? el("div", {}, el("h4", {}, "Definiciones"), el("ul", {}, defs.map(itemLi))) : null,
           res.length ? el("div", {}, el("h4", {}, "Resultados"), el("ul", {}, res.map(itemLi))) : null]);
  }));
}

export default function hoja(d, { hoy }) {
  const porTema = prepararTemas(d, hoy);
  const fechas = d.examenes.filter(esFecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const temas = d.temas.filter((t) => t.tipo === "tema").sort((a, b) => a.archivo.localeCompare(b.archivo, "es"));
  const cont = el("div", { class: "hoja-sal" });
  const pintar = () => {
    const h = hojaRepaso(d, sel, porTema, soloFlojo);
    cont.replaceChildren(...[sel ? el("h2", { class: "hoja-tit" }, "Hoja de repaso: " + h.titulo) : null,
      h.todosAsignatura ? el("p", { class: "muted" }, "Esta fecha no tiene temas: se incluyen todos los de su asignatura.") : null,
      h.omitidos ? el("p", { class: "muted hoja-nota" }, "Solo temas flojos o con preguntas falladas (" + h.omitidos + (h.omitidos === 1 ? " tema omitido" : " temas omitidos") + ").") : null,
      bloques(h)].filter(Boolean));
  };
  const valor = (s) => (s ? s.tipo + ":" + s.clave : "");
  const selector = el("select", { id: "hoja-sel", "aria-label": "Tema o fecha" }, el("option", { value: "" }, "Elige…"),
    el("optgroup", { label: "Fechas" }, fechas.map((e) => el("option", { value: "fecha:" + e.archivo }, nombreTipo(e.tipo) + " · " + (nombreDe(e.asignatura) || "") + " · " + e.fecha))),
    el("optgroup", { label: "Temas" }, temas.map((t) => el("option", { value: "tema:" + t.archivo }, t.archivo))));
  selector.value = valor(sel);
  if (selector.value !== valor(sel)) selector.value = "";
  selector.addEventListener("change", () => { const v = selector.value, i = v.indexOf(":"); sel = v ? { tipo: v.slice(0, i), clave: v.slice(i + 1) } : null; pintar(); });
  const chk = el("input", { type: "checkbox", id: "hoja-flojo", ...(soloFlojo ? { checked: "" } : {}) });
  chk.addEventListener("change", () => { soloFlojo = chk.checked; pintar(); });
  const imprimir = el("button", { type: "button", class: "btn" }, "Imprimir o guardar PDF");
  imprimir.addEventListener("click", () => window.print());
  const volver = el("a", { class: "btn-sec btn-peq", href: "#/temas" }, "Volver");
  pintar();
  return seccion("hoja", "Hoja de repaso", "",
    ayuda("Junta las definiciones y los resultados de las fichas del tema, o de los temas de la fecha, en una sola página con la página del original. El texto es el de las fichas, sin reescribir. «Solo lo flojo» deja los temas marcados como flojos o con preguntas falladas. Imprime con el navegador (también sirve «Guardar como PDF»)."),
    el("div", { class: "hoja-ctrl" }, el("label", { class: "campo", for: "hoja-sel" }, el("span", {}, "Tema o fecha"), selector),
      el("label", { class: "hoja-chk" }, chk, "Solo lo flojo"), imprimir, volver),
    cont);
}
