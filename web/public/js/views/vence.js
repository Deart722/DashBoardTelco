// Franja «Esta semana vence» de Hoy (U3): fechas pendientes de los próximos 7 días y las vencidas que siguen «pendiente».
// Las vencidas llevan el texto «Vencida» (no solo color) y «Marcar hecha», que reutiliza POST /api/editar (estado: hecha).
import { el, vacio, seccion, aviso } from "../lib/dom.js";
import { nombreDe, corta } from "../lib/formato.js";
import { nombreTipo, icono } from "../lib/tipos.js";
import { prepararTemas, prepExamen } from "../lib/preparacion.js";
import { calcularVence } from "../lib/vence.js";
import { enviarJSON } from "../lib/api.js";
import { TIPOS_CURSO, eventosCurso, proximosCurso } from "../lib/curso.js";

const cuenta = (n) => (n === 0 ? "hoy" : n === 1 ? "mañana" : n > 0 ? "en " + n + " días" : "hace " + -n + (n === -1 ? " día" : " días"));

function marcarHecha(e, btn) {
  btn.disabled = true;
  enviarJSON("editar", { carpeta: "examenes", archivo: e.archivo, mtime: e.mtime, cambios: { estado: "hecha" } })
    .then((t) => aviso(t))
    .catch((er) => { aviso(er.message, true); btn.disabled = false; });
}

export default function vence(d, { hoy, color }) {
  const porTema = prepararTemas(d, hoy);
  const items = calcularVence(d.examenes, hoy, (e) => prepExamen(e, porTema));
  const nVenc = items.filter((x) => x.vencida).length;
  const extra = items.length ? items.length + (items.length === 1 ? " fecha" : " fechas") + (nVenc ? " · " + nVenc + (nVenc === 1 ? " vencida" : " vencidas") : "") : "";
  // Calendario académico: festivos, límites y periodos de los próximos 7 días (o en curso). No se pueden «marcar hecha»: son avisos del curso.
  const curso = proximosCurso(eventosCurso(d.calendario), hoy);
  const avisos = curso.map(({ e, enCurso, dias }) => el("li", { class: "vence-item vence-curso", "data-clave": "curso-" + e.desde + "-" + e.tipo },
    el("div", { class: "vence-cab" }, el("b", {}, e.nombre), el("span", { class: "vence-tipo" }, TIPOS_CURSO[e.tipo])),
    el("div", { class: "vence-meta muted" }, el("span", {}, (e.hasta !== e.desde ? corta(e.desde) + " – " + corta(e.hasta) : corta(e.desde)) + " · " + (enCurso ? "en curso" : cuenta(dias))))));
  if (!items.length && !avisos.length) return seccion("vence", "Esta semana vence", "", vacio("Nada vence en los próximos 7 días ni hay fechas vencidas sin cerrar."));
  return seccion("vence", "Esta semana vence", extra, el("ul", { class: "vence" }, ...avisos, ...items.map(({ e, dias, vencida, prep, plan, archivos, faltan }) => {
    const a = nombreDe(e.asignatura);
    const prepTxt = prep != null ? "Preparación " + Math.round(prep * 100) + " %" : plan.total ? "Plan " + plan.hechas + "/" + plan.total : "Sin preparación medida";
    const arch = archivos ? archivos + (archivos === 1 ? " archivo" : " archivos") : e.tipo === "examen" ? null : "Sin archivos";
    const btn = el("button", { type: "button", class: "btn-sec btn-peq" }, "Marcar hecha");
    btn.setAttribute("aria-label", "Marcar hecha: " + e.archivo);
    btn.addEventListener("click", () => marcarHecha(e, btn));
    return el("li", { class: "vence-item" + (vencida ? " vencida" : ""), "data-clave": e.archivo },
      el("div", { class: "vence-cab" },
        el("b", {}, icono(e.tipo, color(a)), (a || e.archivo)),
        el("span", { class: "vence-tipo" }, nombreTipo(e.tipo)),
        vencida ? el("span", { class: "tag vence-tag" }, "⚠ Vencida") : null),
      el("div", { class: "vence-meta muted" },
        el("span", {}, corta(e.fecha) + (e.hora ? " " + e.hora : "") + " · " + cuenta(dias)),
        el("span", {}, prepTxt),
        arch ? el("span", { class: faltan ? "vence-falta" : "" }, arch + (faltan ? " (" + faltan + " sin encontrar)" : "")) : null),
      vencida ? el("div", { class: "vence-acc" }, btn) : null);
  })));
}
