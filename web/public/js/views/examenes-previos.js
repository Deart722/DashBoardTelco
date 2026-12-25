// Exámenes anteriores (U13, vista propia #/anteriores): fichas con tipo_doc: examen agrupadas por asignatura y curso, con casillas para los ejercicios resueltos.
// Todo empieza plegado (asignatura y cada examen): con cientos de ejercicios, desplegado era ilegible.
// Las casillas se marcan con POST /api/ejercicio/marcar { carpeta: "fichas" } (igual que los ejercicios de un tema). Sin rutas ni campos nuevos.
import { el, seccion, vacio, aviso, ayuda } from "../lib/dom.js";
import { strip } from "../lib/formato.js";
import { enviarJSON } from "../lib/api.js";
import { examenesAnteriores } from "../lib/examenes-previos.js";
import { botonExamenAntiguo } from "./examen-antiguo.js";
import { enunciado, tituloEjercicio } from "./enunciado.js";

const sinPag = (t) => strip(t); // texto sin [[enlaces]]; la cita de página queda como «(raw/….pdf, pág. N)»

function casilla(f, e, i) {
  const chk = el("input", { type: "checkbox", "aria-label": (e.hecho ? "Desmarcar: " : "Marcar como resuelto: ") + sinPag(e.texto).slice(0, 80), ...(e.hecho ? { checked: "" } : {}) });
  chk.addEventListener("change", async () => {
    chk.disabled = true;
    try { aviso(await enviarJSON("ejercicio/marcar", { carpeta: "fichas", archivo: f.archivo, linea: e.linea, texto: e.bruto, hecho: chk.checked })); }
    catch (er) { chk.checked = !chk.checked; aviso(er.message, true); }
    finally { chk.disabled = false; }
  });
  const pdf = enunciado(f.ejercicios.map((x) => x.texto), i);
  return el("li", { class: e.hecho ? "hecho" : "" }, el("label", {}, chk, el("span", {}, pdf ? tituloEjercicio(e.texto) : sinPag(e.texto))), pdf);
}

// Lo que el usuario despliega se recuerda mientras la página está abierta: la vista se repinta tras cada cambio
// (p. ej. al marcar un ejercicio) y, si no, todo volvería a plegarse.
const abiertos = new Set();
function plegable(clave, props, ...hijos) {
  const d = el("details", { ...props, ...(abiertos.has(clave) ? { open: "" } : {}) }, ...hijos);
  d.addEventListener("toggle", () => (d.open ? abiertos.add(clave) : abiertos.delete(clave)));
  return d;
}

const rutaDe = (v) => String(Array.isArray(v) ? v[0] : v ?? "").replace(/^s*[[|]]s*$/g, "").split("|")[0].trim();

export default function examenesPrevios(d, { punto }) {
  const grupos = examenesAnteriores(d);
  return seccion("examenes-previos", "Exámenes anteriores", grupos.length ? grupos.reduce((t, g) => t + g.hechos, 0) + " de " + grupos.reduce((t, g) => t + g.total, 0) + " ejercicios resueltos" : "",
    ayuda("Aquí salen las fichas de «Procesar archivos» que se detectaron como examen (tipo_doc: examen), agrupadas por asignatura y curso (el curso se deduce del nombre del archivo: «2020-21», «20_21» o un año). Marca los ejercicios que ya resolviste: cuentan en la preparación de los temas igual que los demás ejercicios, y cada fecha muestra cuántos de estos lleva resueltos. Si una ficha no sale como examen, cámbiale el tipo en «Procesar archivos» (vuelve a procesar el archivo)."),
    grupos.length ? el("div", { class: "pv-lista" }, grupos.map((g) => plegable("a:" + g.asignatura, { class: "pv-asig" },
      el("summary", {}, punto(g.asignatura), g.asignatura, el("span", { class: "contador" }, g.hechos + "/" + g.total + " ejercicios")),
      el("p", { class: "pv-ea" }, botonExamenAntiguo(g.asignatura, d), el("span", { class: "muted" }, " Hazlo en papel con reloj y luego compara con la solución.")),
      g.cursos.map((c) => el("div", { class: "pv-curso" }, el("h4", {}, c.curso),
        c.fichas.map((x) => el("div", { class: "pv-ficha" },
          el("p", { class: "pv-tit" }, el("b", {}, x.ficha.archivo.replace(/^[^-]+ - /, "")), x.tema ? el("span", { class: "muted" }, " · " + x.tema) : null, el("span", { class: "muted" }, " · " + x.hechos + "/" + x.ejercicios), " ", botonExamenAntiguo(g.asignatura, d, rutaDe(x.ficha.origen))),
          x.ejercicios ? plegable("f:" + x.ficha.archivo, { class: "pv-ej" }, el("summary", {}, "Ver los " + x.ejercicios + (x.ejercicios === 1 ? " ejercicio" : " ejercicios")),
            el("ul", { class: "ent-lista" }, x.ficha.ejercicios.map((e, i) => casilla(x.ficha, e, i))))
            : el("p", { class: "muted" }, "Esta ficha no tiene ejercicios detectados: míralos en el original."))))))))
      : vacio("Aún no hay exámenes anteriores. Sube un examen de años pasados a raw/<Asignatura>/ y pulsa «Procesar archivos»: si lo reconoce como examen, saldrá aquí."));
}
