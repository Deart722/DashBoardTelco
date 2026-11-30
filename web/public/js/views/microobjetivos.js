// Microobjetivos de hoy (vista Hoy): de 3 a 5 tareas pequeñas con casilla y progreso inmediato («2 de 4 hechos hoy»).
// Orden: tareas del plan de esta semana (fecha más próxima primero), «Repasar N preguntas» y un objetivo ligado a la próxima fecha.
// Las tareas del plan se marcan en su nota (plan/marcar); «Repasar» y «próxima fecha» solo en este navegador (localStorage, una clave por día).
import { el, seccion, aviso, ayuda } from "../lib/dom.js";
import { nombreDe, corta, mayus, textoPlan } from "../lib/formato.js";
import { esFecha, nombreTipo } from "../lib/tipos.js";
import { enviarJSON } from "../lib/api.js";
import { prepararTemas, temasDeExamen } from "../lib/preparacion.js";

const MAX = 5;
const clave = (hoy) => "dbt.micro." + hoy;
function leerDia(hoy) { try { return JSON.parse(localStorage.getItem(clave(hoy))) || {}; } catch { return {}; } }
function guardarDia(hoy, v) { try { localStorage.setItem(clave(hoy), JSON.stringify(v)); } catch { /* sin almacenamiento: no se recuerda */ } }

export default function microobjetivos(d, { hoy, lunes, domingo, dias }) {
  const dia = leerDia(hoy);
  const prox = d.examenes.filter((e) => esFecha(e) && e.estado === "pendiente" && e.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const items = [];

  // 1) Tareas del plan de esta semana de las fechas pendientes
  // Las casillas «sin detallar» (solo la semana, sin texto) no son objetivos: se resumen en una línea bajo la lista
  let sinDetallar = 0;
  for (const e of prox) for (const t of (e.plan || []).filter((x) => x.sem && x.sem >= lunes && x.sem <= domingo)) {
    if (!textoPlan(t)) { sinDetallar++; continue; }
    items.push({ texto: mayus(textoPlan(t)), detalle: nombreDe(e.asignatura) || e.archivo, hecho: !!t.hecho,
      guardar: (hecho) => enviarJSON("plan/marcar", { archivo: e.archivo, mtime: e.mtime, linea: t.linea, texto: t.bruto, hecho }) });
  }

  // 2) Repasar las preguntas que tocan hoy (se recuerda cuántas había, porque al responderlas dejan de tocar)
  const repasar = d.repaso.filter((p) => p.tipo === "pregunta" && p.proximo_repaso && p.proximo_repaso <= hoy).length;
  const n = Math.max(Number(dia.n) || 0, repasar);
  if (n !== (Number(dia.n) || 0)) { dia.n = n; guardarDia(hoy, dia); }
  if (n > 0) items.push({ texto: "Repasar " + n + (n === 1 ? " pregunta" : " preguntas"), detalle: "Repaso de hoy", hecho: repasar === 0 || !!dia.rep, fija: repasar === 0,
    guardar: (hecho) => { dia.rep = hecho; guardarDia(hoy, dia); } });

  // 3) Un objetivo ligado a la próxima fecha: el tema menos preparado (los flojos primero) o, sin temas, la propia fecha
  if (prox.length) {
    const e = prox[0], a = nombreDe(e.asignatura) || e.archivo, cuando = dias(e.fecha) === 0 ? "hoy" : "el " + corta(e.fecha);
    const temas = temasDeExamen(e, prepararTemas(d, hoy)).filter((t) => !t.falta).sort((x, y) => (y.flojo ? 1 : 0) - (x.flojo ? 1 : 0) || x.pct - y.pct);
    const t = temas[0], id = "f:" + e.archivo + ":" + (t ? t.tema.archivo : "");
    items.push({ texto: t ? "Avanzar en «" + t.tema.archivo + "»" + (t.flojo ? " (tema flojo)" : "") : "Avanzar en " + a, detalle: nombreTipo(e.tipo) + " · " + a + " · " + cuando, hecho: !!(dia.f && dia.f[id]),
      guardar: (hecho) => { dia.f = { ...(dia.f || {}), [id]: hecho }; guardarDia(hoy, dia); } });
  }

  const lista = items.slice(0, MAX);
  if (!lista.length) return seccion("microobjetivos", "Objetivos de hoy", "", el("p", { class: "vacio" }, "Sin objetivos para hoy: no hay tareas del plan, preguntas por repasar ni fechas pendientes."));

  const total = lista.length;
  const cuenta = el("small", { "aria-live": "polite" });
  const barra = el("i", {}), caja = el("div", { class: "kpi-barra", role: "img" }, barra);
  const ul = el("ul", { class: "tareas micro" });
  const actualizar = () => {
    const h = ul.querySelectorAll("input:checked").length;
    cuenta.textContent = h + " de " + total + " hechos hoy";
    barra.style.width = Math.round((h / total) * 100) + "%";
    caja.setAttribute("aria-label", Math.round((h / total) * 100) + " %");
  };
  for (const it of lista) {
    const chk = el("input", { type: "checkbox", ...(it.hecho ? { checked: "" } : {}), ...(it.fija ? { disabled: "" } : {}) });
    const li = el("li", { class: it.hecho ? "hecho" : "" }, el("label", {}, chk, el("span", {}, it.texto), el("span", { class: "muted" }, " · " + it.detalle)));
    chk.addEventListener("change", async () => {
      li.classList.toggle("hecho", chk.checked); actualizar();
      chk.disabled = true;
      try { await it.guardar(chk.checked); }
      catch (er) { chk.checked = !chk.checked; li.classList.toggle("hecho", chk.checked); actualizar(); aviso(er.message, true); }
      finally { chk.disabled = false; }
    });
    ul.append(li);
  }
  actualizar();
  const sec = seccion("microobjetivos", "Objetivos de hoy", "", caja, ul,
    sinDetallar ? el("p", { class: "nota-pie" }, sinDetallar + (sinDetallar === 1 ? " casilla del plan sin detallar" : " casillas del plan sin detallar") + ": escribe qué estudiar con «+ Añadir tarea al plan» (más abajo) o en la nota de la fecha.") : null,
    ayuda("Hasta 5 objetivos pequeños: primero las tareas del plan de esta semana (la fecha más próxima antes), después repasar las preguntas de hoy y un objetivo ligado a la próxima fecha. Las tareas del plan se marcan en su nota; «Repasar» y el de la próxima fecha solo se recuerdan en este navegador, y «Repasar» se da por hecho cuando ya no quedan preguntas por repasar hoy."));
  sec.querySelector("h2").append(cuenta);
  return sec;
}
