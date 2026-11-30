// Vista Papelera: notas eliminadas desde la web (DashBoardTelco/papelera/), con su carpeta de origen y cuándo se eliminaron.
// «Restaurar» la devuelve a su carpeta con su nombre original. «Borrar» y «Vaciar papelera» las borran del disco
// definitivamente, siempre tras un confirm() (solo se recuperan desde la copia de seguridad diaria).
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

function botonBorrar(p, recargar) {
  const b = el("button", { type: "button", class: "btn-sec btn-peq peligro", "aria-label": "Borrar definitivamente " + p.nombre }, "Borrar");
  b.addEventListener("click", async () => {
    if (!confirm("¿Borrar definitivamente «" + p.nombre + "»?\n\nSe borra del disco y no se puede deshacer desde la web (solo desde la copia de seguridad diaria).")) return;
    b.disabled = true; b.setAttribute("aria-busy", "true");
    try { aviso(await enviarJSON("papelera/borrar", { archivo: p.archivo, confirmar: true }, { local: true })); recargar(); }
    catch (e) { aviso(e.message, true); b.disabled = false; b.removeAttribute("aria-busy"); }
  });
  return b;
}

// La lista no va en /api/data: se pide al abrir la vista, de 50 en 50 (/api/papelera?pagina=)
let paginaActual = 0;
export default function papelera() {
  const cuerpo = el("div", {}, el("p", { class: "muted" }, "Cargando…")), cuenta = el("small", {});
  const vaciar = el("button", { type: "button", class: "btn-sec btn-peq peligro", hidden: "" }, "Vaciar papelera");
  const sec = seccion("papelera", "Papelera", "",
    ayuda("Notas eliminadas desde la web. «Restaurar» la devuelve a su carpeta con su nombre; si ya hay una nota con ese nombre, no se mueve nada. «Borrar» quita una nota del disco y «Vaciar papelera» las quita todas: no se puede deshacer desde la web, solo recuperar desde la copia de seguridad diaria."),
    el("p", { class: "papelera-acc" }, vaciar), cuerpo);
  sec.querySelector("h2").append(cuenta);
  let total = 0;
  const cargarPagina = (n) => leerPapelera(n).then((j) => {
    paginaActual = j.pagina; total = j.total;
    cuenta.textContent = j.total + (j.total === 1 ? " nota" : " notas");
    vaciar.hidden = !j.total;
    if (!j.total) return cuerpo.replaceChildren(vacio("La papelera está vacía."));
    const nav = j.paginas > 1 ? el("p", { class: "muted" },
      botonPagina("Anterior", j.pagina > 0, () => cargarPagina(j.pagina - 1)), " Página " + (j.pagina + 1) + " de " + j.paginas + " ", botonPagina("Siguiente", j.pagina < j.paginas - 1, () => cargarPagina(j.pagina + 1))) : null;
    const recargar = () => cargarPagina(paginaActual);
    cuerpo.replaceChildren(tabla(["Nota", "Carpeta", "Eliminada", ""], j.items.map((p) => [p.nombre, p.carpeta || "—", p.fecha || "—", el("span", { class: "papelera-fila-acc" }, botonRestaurar(p), botonBorrar(p, recargar))])), ...(nav ? [nav] : []));
  }).catch((e) => cuerpo.replaceChildren(el("p", { class: "aviso error" }, "No se pudo leer la papelera: " + e.message)));
  vaciar.addEventListener("click", async () => {
    if (!total) return;
    if (!confirm("¿Vaciar la papelera y borrar definitivamente " + (total === 1 ? "1 nota" : "las " + total + " notas") + "?\n\nSe borran del disco y no se puede deshacer desde la web (solo desde la copia de seguridad diaria).")) return;
    vaciar.disabled = true; vaciar.setAttribute("aria-busy", "true");
    try { aviso(await enviarJSON("papelera/vaciar", { total, confirmar: true }, { local: true })); paginaActual = 0; }
    catch (e) { aviso(e.message, true); }
    vaciar.disabled = false; vaciar.removeAttribute("aria-busy");
    cargarPagina(paginaActual);
  });
  cargarPagina(paginaActual);
  return sec;
}

function botonPagina(texto, activo, alPulsar) {
  const b = el("button", { type: "button", class: "btn-sec btn-peq", ...(activo ? {} : { disabled: "" }) }, texto);
  b.addEventListener("click", alPulsar);
  return b;
}
