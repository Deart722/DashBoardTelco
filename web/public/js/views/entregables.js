// Entregables de una fecha (U8): casillas de «## Entregables» en la tarjeta de prácticas, laboratorios y entregas.
// Marcan con POST /api/ejercicio/marcar { carpeta: "examenes" } y añaden con POST /api/entregable/anadir (409 si la nota cambió).
import { el, aviso } from "../lib/dom.js";
import { enviarJSON } from "../lib/api.js";
import { avanceEntregables } from "../lib/entregables.js";

export function bloqueEntregables(e) {
  if (e.tipo === "examen") return null;
  const av = avanceEntregables(e);
  const lista = av.total ? el("ul", { class: "ent-lista" }, e.entregables.map((x) => {
    const chk = el("input", { type: "checkbox", "aria-label": (x.hecho ? "Desmarcar: " : "Marcar como hecho: ") + x.texto, ...(x.hecho ? { checked: "" } : {}) });
    chk.addEventListener("change", async () => {
      chk.disabled = true;
      try { aviso(await enviarJSON("ejercicio/marcar", { carpeta: "examenes", archivo: e.archivo, linea: x.linea, texto: x.bruto, hecho: chk.checked })); }
      catch (er) { chk.checked = !chk.checked; aviso(er.message, true); }
      finally { chk.disabled = false; }
    });
    return el("li", { class: x.hecho ? "hecho" : "" }, el("label", {}, chk, el("span", {}, x.texto)));
  })) : el("p", { class: "muted ent-vacio" }, "Sin entregables: añade qué hay que entregar.");
  const texto = el("input", { type: "text", maxlength: "200", required: "", placeholder: "Ej.: Memoria en PDF", "aria-label": "Nuevo entregable" });
  const btn = el("button", { type: "submit", class: "btn-sec btn-peq" }, "Añadir");
  const f = el("form", { class: "ent-form" }, texto, btn);
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!f.checkValidity()) { f.reportValidity(); return; }
    btn.disabled = true;
    try { aviso(await enviarJSON("entregable/anadir", { archivo: e.archivo, mtime: e.mtime, texto: texto.value })); texto.value = ""; }
    catch (er) { aviso(er.message, true); }
    finally { btn.disabled = false; }
  });
  return el("div", { class: "ex-ent" }, el("span", { class: "ex-etq" }, "Entregables" + (av.total ? " " + av.hechos + "/" + av.total : "")), lista, f);
}
