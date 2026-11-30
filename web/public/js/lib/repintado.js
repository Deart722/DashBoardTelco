// Repintado conservador: app.js reconstruye toda la vista en cada cambio de notas; esto guarda antes y devuelve después
// lo que el usuario tiene a medias (foco, scroll, <details> abiertos y lo escrito en formularios).
// Cada elemento se identifica por su camino desde #app: por su id o `data-clave` si lo tiene, y si no por su posición entre hermanos.
// Para que algo sobreviva a los cambios de la lista, ponle `data-clave` estable (p. ej. el archivo de la nota) o un id.
// Lo que no sea de estos tipos (p. ej. la respuesta abierta de una pregunta de Repaso) lo guarda la propia vista.

const segmento = (e) => e.id ? "#" + e.id : e.dataset.clave ? "@" + e.dataset.clave : e.localName + ":" + [...e.parentElement.children].indexOf(e);

function camino(e, raiz) {
  const partes = [];
  for (let n = e; n && n !== raiz; n = n.parentElement) partes.unshift(segmento(n));
  return partes.join(" > ");
}

function buscar(clave, raiz) {
  let nodo = raiz;
  for (const s of clave.split(" > ")) { nodo = [...nodo.children].find((c) => segmento(c) === s); if (!nodo) return null; }
  return nodo;
}

const CAMPOS = "form input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):not([type=submit]):not([type=button]), form select, form textarea";

// Foco que una vista pide para después del próximo repintado (p. ej. tras responder una pregunta). Caduca a los 5 s.
let pedido = null;
export function pedirFoco(buscarElemento) { pedido = { buscarElemento, hasta: Date.now() + 5000 }; }

export function guardarEstado(raiz, ruta) {
  const act = document.activeElement, foco = act && act !== raiz && raiz.contains(act) ? act : null;
  let sel = null;
  if (foco) { try { sel = [foco.selectionStart, foco.selectionEnd]; } catch { /* tipos sin selección */ } }
  return {
    ruta, x: window.scrollX, y: window.scrollY,
    foco: foco ? camino(foco, raiz) : null, sel,
    detalles: [...raiz.querySelectorAll("details")].map((d) => [camino(d, raiz), d.open]),
    campos: [...raiz.querySelectorAll(CAMPOS)].map((c) => [camino(c, raiz), c.value]),
  };
}

export function restaurarEstado(raiz, ruta, e) {
  if (e && e.ruta === ruta) { // al cambiar de vista no se restaura nada: se empieza de cero
    for (const [k, abierto] of e.detalles) { const d = k && buscar(k, raiz); if (d?.localName === "details") d.open = abierto; }
    for (const [k, v] of e.campos) {
      const c = k && buscar(k, raiz);
      if (!c || !c.matches("input, select, textarea") || c.value === v) continue;
      if (c.localName === "select" && ![...c.options].some((o) => o.value === v)) continue;
      c.value = v;
    }
  }
  let foco = null, mismo = false;
  if (pedido && pedido.hasta >= Date.now()) foco = pedido.buscarElemento();
  pedido = null;
  if (!foco && e && e.ruta === ruta && e.foco) { foco = buscar(e.foco, raiz); mismo = true; }
  if (foco && !foco.disabled && !foco.closest("[hidden]")) {
    foco.focus({ preventScroll: true });
    if (mismo && e.sel) { try { foco.setSelectionRange(e.sel[0], e.sel[1]); } catch { /* sin selección */ } }
  }
  if (e && e.ruta === ruta) window.scrollTo(e.x, e.y);
}
