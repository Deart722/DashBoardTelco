// Construcción de nodos y piezas visuales comunes a todas las vistas.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  for (const kid of kids.flat()) { if (kid == null || kid === false) continue; e.append(kid instanceof Node ? kid : document.createTextNode(String(kid))); }
  return e;
}
// Recurso de raw/ en la web remota (soloPC): el nombre sin enlace y esta etiqueta, porque el archivo solo está en el PC
export const archivoPC = (nombre) => el("span", {}, nombre, " ", el("span", { class: "tag neutra" }, "Archivo en el PC"));
// Función que en la web remota no existe porque necesita el disco del PC: su nombre y esta etiqueta, en lugar del control
export const soloEnCasa = (que) => el("span", { class: "solo-casa" }, que, " ", el("span", { class: "tag neutra" }, "Solo disponible en casa, con el PC"));
export const vacio = (t) => el("p", { class: "vacio" }, t);
export const seccion = (id, titulo, extra, ...c) => el("section", { id }, el("h2", {}, titulo, extra ? el("small", {}, extra) : null), ...c);
// tarjetas = true: en móvil (≤ 560 px) cada fila se muestra como una tarjeta con «Cabecera: valor» (css .tabla-tarjetas); la 1.ª columna es el título y la última (sin cabecera) las acciones
// Con tarjetas el CSS cambia el display de la tabla en móvil: los roles explícitos mantienen su semántica de tabla
export function tabla(cabeceras, filas, tarjetas = false, etiqueta = "") {
  const r = (role) => (tarjetas ? { role } : {});
  return el("div", { class: "scroll" + (tarjetas ? " tabla-tarjetas" : "") },
    el("table", { ...r("table"), ...(etiqueta ? { "aria-label": etiqueta } : {}) },
      el("thead", r("rowgroup"), el("tr", r("row"), cabeceras.map((h) => el("th", { scope: "col", ...r("columnheader") }, h)))),
      el("tbody", r("rowgroup"), filas.map((f) => el("tr", r("row"), f.map((c, i) => el("td", { ...r("cell"), ...(tarjetas && cabeceras[i] ? { "data-etq": cabeceras[i] } : {}) }, c)))))));
}

// Tooltip: una sola capa para todo el dashboard
const tipEl = document.getElementById("tip");
// { decorativo: true }: el mismo dato ya está en texto visible o en una tabla (p. ej. «Ver como tabla»): el nodo no entra en el tabulador ni en el árbol de accesibilidad
let tipT = null;
const ocultarTip = () => { clearTimeout(tipT); tipEl.hidden = true; };
// Hoverable (1.4.13): al salir del nodo hay un margen para pasar el puntero al propio tooltip; Escape lo cierra sin mover el foco
tipEl.addEventListener("mouseenter", () => clearTimeout(tipT));
tipEl.addEventListener("mouseleave", ocultarTip);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !tipEl.hidden) ocultarTip(); });
export function tip(nodo, lineas, { decorativo = false } = {}) {
  if (decorativo) nodo.setAttribute("aria-hidden", "true");
  else {
    nodo.setAttribute("tabindex", "0");
    // El mismo texto del tooltip, para lectores de pantalla (y para quien toca en vez de pasar el ratón)
    if (!nodo.matches("button, a, input, select, summary")) { nodo.setAttribute("role", "img"); nodo.setAttribute("aria-label", lineas.join(". ")); }
  }
  const mostrar = (x, y) => {
    clearTimeout(tipT);
    tipEl.replaceChildren(...lineas.map((l, i) => el("div", i === 0 ? { style: "font-weight:600" } : {}, l)));
    tipEl.hidden = false;
    const w = tipEl.offsetWidth;
    tipEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 12)) + "px";
    tipEl.style.top = Math.max(8, y - tipEl.offsetHeight - 12) + "px";
  };
  nodo.addEventListener("mousemove", (e) => { if (tipEl.hidden || tipEl.dataset.de !== String(lineas)) { tipEl.dataset.de = String(lineas); mostrar(e.clientX, e.clientY); } else clearTimeout(tipT); }); // quieto una vez abierto: se puede alcanzar con el puntero
  nodo.addEventListener("mouseleave", () => { clearTimeout(tipT); tipT = setTimeout(ocultarTip, 300); });
  nodo.addEventListener("focus", () => { const r = nodo.getBoundingClientRect(); mostrar(r.left + r.width / 2, r.top); });
  nodo.addEventListener("blur", ocultarTip);
}

// Aviso flotante breve (sobrevive a que la vista se repinte tras guardar)
let avisoEl = null, avisoT = null;
export function aviso(texto, error = false) {
  if (!avisoEl) { avisoEl = el("div", { class: "toast", role: "status", "aria-live": "polite", popover: "manual" }); document.body.append(avisoEl); }
  avisoEl.className = "toast" + (error ? " err" : "");
  avisoEl.textContent = (error ? "✘ " : "✔ ") + texto;
  mostrarFlotante(avisoEl);
  clearTimeout(avisoT); avisoT = setTimeout(() => ocultarFlotante(avisoEl), error ? 9000 : 5000);
}

// Avisos flotantes (popover manual): en la capa superior, así que se ven también encima de un <dialog> modal.
// Volver a mostrarlo lo sube por encima de un diálogo abierto después; sin soporte de popover queda el atributo hidden.
export function mostrarFlotante(nodo) {
  nodo.hidden = false;
  try { if (nodo.matches(":popover-open")) nodo.hidePopover(); nodo.showPopover(); } catch { /* sin popover: basta con hidden */ }
}
export function ocultarFlotante(nodo) {
  nodo.hidden = true;
  try { nodo.hidePopover(); } catch { /* ya estaba oculto o no hay popover */ }
}

// Icono de vendor/lucide/iconos.svg (decorativo: el texto o el aria-label del botón dice qué hace)
export function ico(nombre) {
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), u = document.createElementNS(ns, "use");
  s.setAttribute("class", "ico"); s.setAttribute("aria-hidden", "true");
  u.setAttribute("href", "vendor/lucide/iconos.svg#" + nombre);
  s.append(u);
  return s;
}

// Menú «⋯» con acciones: items = [{ texto, accion, peligro? }]. Se cierra con Escape, al elegir o al hacer clic fuera.
export function menu(etiqueta, items) {
  const lista = el("div", { class: "menu-lista", role: "menu", hidden: "" });
  const b = el("button", { type: "button", class: "btn-ico", "aria-label": etiqueta, title: etiqueta, "aria-haspopup": "menu", "aria-expanded": "false" }, ico("ellipsis"));
  const cerrar = (foco) => { lista.hidden = true; b.setAttribute("aria-expanded", "false"); if (foco) b.focus(); };
  for (const it of items) {
    const op = el("button", { type: "button", role: "menuitem", class: it.peligro ? "peligro" : "" }, it.texto);
    op.addEventListener("click", () => { cerrar(false); it.accion(); });
    lista.append(op);
  }
  b.addEventListener("click", () => {
    const abrir = lista.hidden;
    document.querySelectorAll(".menu-lista:not([hidden])").forEach((m) => { m.hidden = true; m.previousElementSibling?.setAttribute("aria-expanded", "false"); });
    lista.hidden = !abrir; b.setAttribute("aria-expanded", String(abrir));
    if (abrir) lista.querySelector("button")?.focus();
  });
  lista.addEventListener("keydown", (e) => {
    const ops = [...lista.querySelectorAll("button")], i = ops.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); cerrar(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ops[(i + (e.key === "ArrowDown" ? 1 : -1) + ops.length) % ops.length].focus(); }
  });
  return el("span", { class: "menu" }, b, lista);
}
// Un clic fuera de cualquier menú abierto lo cierra
document.addEventListener("click", (e) => {
  if (e.target.closest?.(".menu")) return;
  document.querySelectorAll(".menu-lista:not([hidden])").forEach((m) => { m.hidden = true; m.previousElementSibling?.setAttribute("aria-expanded", "false"); });
});

// Explicación plegada tras «?»: la ayuda no ocupa la pantalla hasta que la pides
export const ayuda = (...texto) => el("details", { class: "ayuda" }, el("summary", {}, ico("circle-help"), "Cómo funciona"), el("div", { class: "ayuda-t" }, ...texto));

// Barrido de accesibilidad tras cada repintado: un botón, enlace o resumen sin texto ni aria-label toma el nombre de su title;
// si tampoco lo tiene, se avisa en la consola para que quien añada un icono solo le ponga aria-label.
export function nombrarIconos(raiz) {
  for (const e of raiz.querySelectorAll("button, a[href], summary")) {
    if (e.hasAttribute("aria-label") || e.hasAttribute("aria-labelledby") || e.textContent.trim() || e.closest("[hidden]")) continue;
    if (e.title) e.setAttribute("aria-label", e.title);
    else console.warn("Control sin nombre accesible:", e.outerHTML.slice(0, 120));
  }
}
