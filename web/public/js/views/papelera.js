// Vista Papelera: notas eliminadas desde la web (DashBoardTelco/papelera/), con su carpeta de origen y cuándo se eliminaron.
// «Restaurar» la devuelve a su carpeta con su nombre original. Desde la web nunca se borra nada de la papelera.
import { el, vacio, seccion, tabla, aviso, ayuda } from "../lib/dom.js";
import { enviarJSON, leerPapelera } from "../lib/api.js";

function botonRestaurar(p) {
  if (!p.carpeta) return el("span", { class: "muted" }, "Carpeta desconocida: muévela en Obsidian");
  const b = el("button", { type: "button", class: "btn-sec btn-peq", "aria-label": "Restaurar " + p.nombre }, "Restaurar");
  b.addEventListener("click", async () => {
    b.disabled = true;
    try { aviso(await enviarJSON("restaurar", { archivo: p.archivo })); }
    catch (e) { aviso(e.message, true); b.disabled = false; }
  });
  return b;
}

// La lista no va en /api/data: se pide al abrir la vista, de 50 en 50 (/api/papelera?pagina=)
let paginaActual = 0;
export default function papelera() {
  const cuerpo = el("div", {}, el("p", { class: "muted" }, "Cargando…")), cuenta = el("small", {});
  const sec = seccion("papelera", "Papelera", "",
    ayuda("Notas eliminadas desde la web. «Restaurar» la devuelve a su carpeta con su nombre; si ya hay una nota con ese nombre, no se mueve nada. Para borrarlas del todo, hazlo tú en Obsidian (DashBoardTelco/papelera/)."), cuerpo);
  sec.querySelector("h2").append(cuenta);
  const cargarPagina = (n) => leerPapelera(n).then((j) => {
    paginaActual = j.pagina;
    cuenta.textContent = j.total + (j.total === 1 ? " nota" : " notas");
    if (!j.total) return cuerpo.replaceChildren(vacio("La papelera está vacía."));
    const nav = j.paginas > 1 ? el("p", { class: "muted" },
      botonPagina("Anterior", j.pagina > 0, () => cargarPagina(j.pagina - 1)), " Página " + (j.pagina + 1) + " de " + j.paginas + " ", botonPagina("Siguiente", j.pagina < j.paginas - 1, () => cargarPagina(j.pagina + 1))) : null;
    cuerpo.replaceChildren(tabla(["Nota", "Carpeta", "Eliminada", ""], j.items.map((p) => [p.nombre, p.carpeta || "—", p.fecha || "—", botonRestaurar(p)])), ...(nav ? [nav] : []));
  }).catch((e) => cuerpo.replaceChildren(el("p", { class: "aviso error" }, "No se pudo leer la papelera: " + e.message)));
  cargarPagina(paginaActual);
  return sec;
}

function botonPagina(texto, activo, alPulsar) {
  const b = el("button", { type: "button", class: "btn-sec btn-peq", ...(activo ? {} : { disabled: "" }) }, texto);
  b.addEventListener("click", alPulsar);
  return b;
}
