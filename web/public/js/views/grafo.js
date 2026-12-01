// Vista Grafo: dibuja en un canvas (sin librerías) el grafo de enlaces de las notas o el de graphify, y abre las notas en Obsidian.
// La sección se construye una vez y se reutiliza en cada repintado, para no recalcular el dibujo cuando cambian otras notas.
import { el, seccion } from "../lib/dom.js";
import { calcular } from "../lib/grafo-worker.js";
import { leerGrafo, soloCasa } from "../lib/api.js";

const ALTO = 560; // alto por defecto; el real lo manda el CSS (en móvil cambia): ver alto()
const UMBRAL = 500; // más nodos visibles que esto: por defecto se muestra solo una parte (ver «limitar»)
const INLINE = 150; // hasta aquí el layout se calcula sin worker
const MOVIL = matchMedia("(max-width: 760px)"); // en móvil: filtros plegados, lienzo alto y etiqueta solo del nodo elegido
const TIPOS_CODIGO = new Set(["code", "rationale"]);
const ABRIBLES = /\.(md|pdf|png|jpe?g|webp|canvas)$/i; // lo que Obsidian sabe abrir
const TIPO_TXT = { code: "Código", rationale: "Comentario de código", document: "Nota", concept: "Concepto", fuente: "Fuente de raw/", sin_crear: "Nota sin crear" };
const CLAVE_FUENTE = "dbt-grafo-fuente";
// En la web remota solo hay grafo de enlaces (graphify vive en el PC)
const leerFuente = () => { if (soloCasa()) return "enlaces"; try { return localStorage.getItem(CLAVE_FUENTE) === "graphify" ? "graphify" : "enlaces"; } catch { return "enlaces"; } };
const guardarFuente = (f) => { try { localStorage.setItem(CLAVE_FUENTE, f); } catch { /* sin almacenamiento: no se recuerda */ } };

let seccionEl = null;
let g = null; // { nodos, enlaces, vault, actualizado }
const vista = { escala: 1, x: 0, y: 0, tocada: false }; // pantalla = mundo * escala + (x, y); «tocada»: el usuario ya movió o hizo zoom
const filtro = { fuente: leerFuente(), codigo: false, sinCrear: false, comunidad: "", busca: "", todo: false }; // «todo»: el usuario pidió ver todo el grafo aunque sea grande
let visibles = [], aristas = [], porId = new Map(), vecinos = new Map();
let seleccionado = null, encima = null;
let canvas, ctx, avisoEl, panel, estado, selComunidad, selFuente, busca, chkCodigo, chkSinCrear, lblCodigo, lblSinCrear, leyenda, resumen;
let navEl, selLista, infoLista; // alternativa por teclado al lienzo: lista de nodos y botones de zoom / mover (WCAG 2.1.1, 2.5.7)
const MAX_LISTA = 1000;

function colorComunidad(c) {
  const css = getComputedStyle(document.documentElement);
  return css.getPropertyValue("--s" + ((Math.max(0, c) % 8) + 1)).trim() || "#888";
}

// El layout por fuerzas (repulsión, muelles, gravedad) vive en lib/grafo-worker.js y corre en un Web Worker
// para no bloquear la pestaña. Con grafos pequeños se calcula al momento, sin worker.
let tarea = 0, worker = null; // «tarea» numera cada cálculo: si cambia el filtro, el anterior se cancela y su resultado se ignora
function cancelarCalculo() { tarea++; if (worker) { worker.terminate(); worker = null; } }

function calcularLayout(lista, muelles, semilla, listo) {
  const comunidad = Int32Array.from(lista, (v) => v.comunidad), mia = tarea;
  const sincrono = () => listo(calcular(comunidad, muelles, semilla));
  if (lista.length <= INLINE || typeof Worker === "undefined") return sincrono();
  try {
    worker = new Worker(new URL("../lib/grafo-worker.js", import.meta.url), { type: "module" });
    const w = worker;
    w.onmessage = (e) => { if (mia !== tarea) return; worker = null; w.terminate(); listo(e.data.pos); };
    w.onerror = () => { if (mia !== tarea) return; worker = null; w.terminate(); sincrono(); }; // sin worker: se calcula aquí
    w.postMessage({ comunidad, muelles, semilla });
  } catch { worker = null; sincrono(); }
}

// Alto real del lienzo en píxeles CSS (el CSS lo cambia en pantallas estrechas); ALTO mientras no tenga medida
const alto = () => canvas.clientHeight || ALTO;
// Posición del puntero dentro del área de dibujo (sin el borde de 1 px)
const posicion = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left - canvas.clientLeft, e.clientY - r.top - canvas.clientTop]; };

function encuadrar() {
  // Con el lienzo aún sin ancho útil (oculto o recién insertado) la escala saldría negativa: se espera al ResizeObserver
  if (!visibles.length || canvas.clientWidth < 120) return;
  vista.tocada = false;
  const xs = visibles.map((v) => v.x), ys = visibles.map((v) => v.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = canvas.clientWidth, h = alto(), m = 40;
  vista.escala = Math.min(2, (w - 2 * m) / Math.max(1, maxX - minX), (h - 2 * m) / Math.max(1, maxY - minY));
  vista.x = w / 2 - ((minX + maxX) / 2) * vista.escala;
  vista.y = h / 2 - ((minY + maxY) / 2) * vista.escala;
}

const radio = (v) => 4 + Math.min(8, Math.sqrt(vecinos.get(v.id)?.size || 0) * 1.6);

function dibujar() {
  if (!ctx) return;
  const css = getComputedStyle(document.documentElement);
  const w = canvas.clientWidth, h = alto(), dpr = window.devicePixelRatio || 1;
  // El búfer sigue al tamaño real: si cambia el ancho o el alto se redimensiona, para no estirar el dibujo
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(vista.x, vista.y); ctx.scale(vista.escala, vista.escala);
  const foco = encima || seleccionado;
  const cerca = foco ? new Set([foco.id, ...(vecinos.get(foco.id) || [])]) : null;
  const q = filtro.busca.toLowerCase();
  const coincide = (v) => q && v.etiqueta.toLowerCase().includes(q);
  ctx.lineWidth = 1 / vista.escala;
  for (const a of aristas) {
    const s = porId.get(a.origen), t = porId.get(a.destino);
    const activa = cerca && (a.origen === foco.id || a.destino === foco.id);
    ctx.strokeStyle = activa ? css.getPropertyValue("--ink2") : css.getPropertyValue("--line");
    ctx.globalAlpha = cerca && !activa ? 0.25 : 1;
    if (a.confianza === "INFERRED") ctx.setLineDash([4 / vista.escala, 3 / vista.escala]); else ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(t.x, t.y); ctx.stroke();
  }
  ctx.setLineDash([]);
  const fondo = css.getPropertyValue("--surface").trim(), tinta = css.getPropertyValue("--ink").trim();
  for (const v of visibles) {
    ctx.globalAlpha = (cerca && !cerca.has(v.id)) || (q && !coincide(v)) ? 0.2 : 1;
    const r = radio(v) / Math.max(0.05, vista.escala);
    ctx.beginPath(); ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
    ctx.fillStyle = colorComunidad(v.comunidad); ctx.fill();
    ctx.lineWidth = (v === seleccionado ? 3 : 1.5) / vista.escala; ctx.strokeStyle = v === seleccionado ? tinta : fondo; ctx.stroke();
  }
  // Etiquetas: las del foco y sus vecinos, las que coinciden con la búsqueda, las más conectadas y, con zoom, todas
  ctx.font = 12 / vista.escala + "px Inter, system-ui, sans-serif";
  ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  for (const v of visibles) {
    const grado = vecinos.get(v.id)?.size || 0;
    const mostrar = MOVIL.matches ? v === seleccionado || (q && coincide(v)) : cerca ? cerca.has(v.id) : q ? coincide(v) : grado >= 3 || vista.escala >= 1.5;
    if (!mostrar) continue;
    ctx.globalAlpha = 1;
    const x = v.x + (radio(v) + 4) / vista.escala, txt = v.etiqueta.length > 40 ? v.etiqueta.slice(0, 39) + "…" : v.etiqueta;
    ctx.lineWidth = 3 / vista.escala; ctx.strokeStyle = fondo; ctx.strokeText(txt, x, v.y);
    ctx.fillStyle = tinta; ctx.fillText(txt, x, v.y);
  }
  ctx.restore();
}

function nodoEn(px, py) {
  const x = (px - vista.x) / vista.escala, y = (py - vista.y) / vista.escala;
  let mejor = null, dmin = Infinity;
  for (const v of visibles) {
    const r = (radio(v) + 4) / vista.escala, d = Math.hypot(v.x - x, v.y - y);
    if (d < r && d < dmin) { mejor = v; dmin = d; }
  }
  return mejor;
}

const uriObsidian = (archivo) => "obsidian://open?vault=" + encodeURIComponent(g.vault) + "&file=" + encodeURIComponent(archivo.replace(/\.md$/i, ""));

function pintarPanel() {
  const v = seleccionado;
  if (!v) { panel.replaceChildren(el("p", { class: "muted" }, "Haz clic en un nodo para ver sus conexiones y abrir la nota en Obsidian. Rueda para acercar, arrastra para moverte.")); return; }
  const conexiones = aristas.filter((a) => a.origen === v.id || a.destino === v.id)
    .map((a) => ({ otro: porId.get(a.origen === v.id ? a.destino : a.origen), rel: a.relacion, inferida: a.confianza === "INFERRED" }))
    .sort((a, b) => a.otro.etiqueta.localeCompare(b.otro.etiqueta, "es"));
  panel.replaceChildren(
    el("h3", { style: "margin-top:0" }, v.etiqueta),
    el("p", { class: "gr-meta" }, el("span", { class: "dot", style: "background:" + colorComunidad(v.comunidad) }), v.comunidad_nombre || "Sin comunidad", " · ", TIPO_TXT[v.tipo] || v.tipo || "—"),
    v.archivo ? el("p", { class: "gr-meta muted" }, v.archivo + (v.linea ? " · " + v.linea : "")) : null,
    v.tipo !== "sin_crear" && v.archivo && ABRIBLES.test(v.archivo) ? el("a", { class: "btn-sec", href: uriObsidian(v.archivo) }, "Abrir en Obsidian") : el("p", { class: "muted gr-meta" }, v.tipo === "sin_crear" ? "Esta nota está enlazada pero todavía no existe." : "Este nodo no es una nota que Obsidian pueda abrir."),
    el("h3", {}, conexiones.length + (conexiones.length === 1 ? " conexión" : " conexiones")),
    conexiones.length ? el("ul", { class: "gr-con" }, conexiones.map((c) => {
      const b = el("button", { type: "button", class: "gr-link" }, c.otro.etiqueta);
      b.addEventListener("click", () => seleccionar(c.otro, true));
      return el("li", {}, b, el("span", { class: "muted" }, " " + c.rel.replace(/_/g, " ") + (c.inferida ? " (inferida)" : "")));
    })) : el("p", { class: "muted" }, "Sin conexiones visibles con los filtros actuales."));
}

// Nodos que coinciden con la búsqueda actual (todos si está vacía), por orden alfabético
function coincidencias() {
  const q = filtro.busca.toLowerCase();
  return visibles.filter((v) => !q || v.etiqueta.toLowerCase().includes(q)).sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es"));
}

function pintarLista() {
  if (!selLista) return;
  const lista = coincidencias();
  selLista.replaceChildren(...lista.slice(0, MAX_LISTA).map((v) => el("option", { value: v.id }, v.etiqueta)));
  selLista.value = seleccionado ? seleccionado.id : "";
  if (!seleccionado || selLista.value !== seleccionado.id) selLista.selectedIndex = -1;
  infoLista.textContent = filtro.busca ? lista.length + (lista.length === 1 ? " nodo coincide" : " nodos coinciden") + " con la búsqueda." : lista.length + " nodos.";
  if (lista.length > MAX_LISTA) infoLista.textContent += " Se muestran los " + MAX_LISTA + " primeros: afina la búsqueda.";
}

// Mover y hacer zoom sin ratón (alternativa a arrastrar y a la rueda)
function moverVista(dx, dy) { vista.x += dx; vista.y += dy; vista.tocada = true; dibujar(); }
function zoomVista(f) {
  const px = canvas.clientWidth / 2, py = alto() / 2, nueva = Math.min(8, Math.max(0.1, vista.escala * f));
  vista.x = px - ((px - vista.x) * nueva) / vista.escala; vista.y = py - ((py - vista.y) * nueva) / vista.escala; vista.escala = nueva; vista.tocada = true;
  dibujar();
}

function construirNav() {
  const boton = (txt, etq, accion) => { const b = el("button", { type: "button", class: "btn-sec", "aria-label": etq, title: etq }, txt); b.addEventListener("click", accion); return b; };
  const PASO = 60;
  selLista = el("select", { id: "gr-lista", class: "gr-lista", size: "6" });
  selLista.addEventListener("change", () => { const v = porId.get(selLista.value); if (v) seleccionar(v, true); });
  infoLista = el("small", { class: "muted", role: "status" });
  navEl = el("div", { class: "gr-nav" },
    el("div", { class: "gr-nav-bot", role: "group", "aria-label": "Zoom y desplazamiento del grafo" },
      boton("+", "Acercar", () => zoomVista(1.4)), boton("−", "Alejar", () => zoomVista(1 / 1.4)),
      boton("←", "Mover a la izquierda", () => moverVista(PASO, 0)), boton("→", "Mover a la derecha", () => moverVista(-PASO, 0)),
      boton("↑", "Mover hacia arriba", () => moverVista(0, PASO)), boton("↓", "Mover hacia abajo", () => moverVista(0, -PASO)),
      boton("Encuadrar", "Encuadrar todo el grafo", () => { encuadrar(); dibujar(); })),
    el("label", { for: "gr-lista" }, "Nodos (elige con las flechas ↑ ↓ para ver sus conexiones)"), selLista, infoLista);
}

function seleccionar(v, centrar) {
  seleccionado = v;
  if (selLista) { selLista.value = v ? v.id : ""; if (!v || selLista.value !== v.id) selLista.selectedIndex = -1; }
  if (v && centrar) { vista.x = canvas.clientWidth / 2 - v.x * vista.escala; vista.y = alto() / 2 - v.y * vista.escala; }
  pintarPanel(); dibujar();
}

function aplicarFiltros(conservarVista = false) {
  if (!g?.existe) return;
  cancelarCalculo(); // un filtro nuevo anula el cálculo en curso
  let lista = g.nodos.filter((v) => (filtro.codigo || !TIPOS_CODIGO.has(v.tipo)) && (filtro.sinCrear || v.tipo !== "sin_crear") && (!filtro.comunidad || String(v.comunidad) === filtro.comunidad));
  // Grafo grande sin elección del usuario: primero se quitan las fuentes de raw/ y, si aún sobran, se deja una sola comunidad
  let aviso = "", auto = "";
  if (!filtro.comunidad && !filtro.todo && lista.length > UMBRAL) {
    const total = lista.length, sinRaw = lista.filter((v) => v.tipo !== "fuente");
    if (sinRaw.length < total && sinRaw.length <= UMBRAL) { lista = sinRaw; aviso = "Hay " + total + " nodos: se ocultan los " + (total - sinRaw.length) + " archivos de raw/ para que el grafo sea ágil."; }
    else {
      const cuenta = new Map();
      for (const v of sinRaw) cuenta.set(v.comunidad, (cuenta.get(v.comunidad) || 0) + 1);
      const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
      const [com] = orden.find(([, c]) => c <= UMBRAL) || orden[orden.length - 1] || [];
      if (com !== undefined && cuenta.size > 1) { auto = String(com); lista = sinRaw.filter((v) => v.comunidad === com); aviso = "Hay " + total + " nodos: se muestra solo una comunidad («" + (lista[0].comunidad_nombre || "Comunidad " + com) + "»). Elige otra en el selector."; }
    }
  }
  const pid = new Map(lista.map((v, i) => [v.id, i]));
  const ar = g.enlaces.filter((a) => pid.has(a.origen) && pid.has(a.destino) && a.origen !== a.destino);
  const muelles = new Int32Array(ar.length * 2);
  ar.forEach((a, i) => { muelles[2 * i] = pid.get(a.origen); muelles[2 * i + 1] = pid.get(a.destino); });
  selComunidad.value = filtro.comunidad || auto;
  const verTodo = el("button", { type: "button", class: "btn-sec" }, "Ver todo (puede tardar)");
  verTodo.addEventListener("click", () => { filtro.todo = true; aplicarFiltros(); });
  avisoEl.replaceChildren(...(aviso ? [aviso, verTodo] : []));
  avisoEl.hidden = !aviso;
  if (lista.length > INLINE) resumen.textContent = "Calculando la posición de " + lista.length + " nodos…";
  calcularLayout(lista, muelles, lista.length * 7919 + ar.length, (pos) => {
    lista.forEach((v, i) => { v.x = pos[2 * i]; v.y = pos[2 * i + 1]; });
    visibles = lista; aristas = ar; porId = new Map(lista.map((v) => [v.id, v]));
    vecinos = new Map(lista.map((v) => [v.id, new Set()]));
    for (const a of aristas) { vecinos.get(a.origen).add(a.destino); vecinos.get(a.destino).add(a.origen); }
    seleccionado = seleccionado ? porId.get(seleccionado.id) || null : null; // el nodo de los datos nuevos
    // Si solo cambian los datos (aviso en vivo) y ya moviste la vista, se conserva el encuadre
    if (!conservarVista || !vista.tocada) encuadrar();
    const ocultos = g.nodos.length - visibles.length;
    resumen.textContent = visibles.length + " nodos · " + aristas.length + " enlaces" + (ocultos ? " · " + ocultos + " ocultos por los filtros" : "");
    pintarPanel(); pintarLista(); dibujar();
  });
}

// Línea de estado bajo el grafo. graphify solo se lee: se regenera desde Claude Code, nunca desde la web (gastaría tokens).
function pintarEstado() {
  if (filtro.fuente !== "graphify") { estado.replaceChildren("Grafo de enlaces de tus notas: se actualiza solo al guardar y no gasta tokens."); return; }
  const fecha = g?.actualizado ? "Grafo generado el " + new Date(g.actualizado).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }) + ". " : "";
  estado.replaceChildren(fecha + "Para actualizarlo, pídeselo a Claude Code con /graphify (gasta tokens); la vista se actualiza sola al terminar.");
}

async function cargarGrafo(conservarVista = false) {
  const pedida = filtro.fuente;
  let datos;
  try {
    datos = await leerGrafo(pedida);
  } catch (e) { datos = { existe: false, error: soloCasa() ? "No se pudo leer el grafo: " + e.message : "No hay conexión con el servidor." }; }
  if (pedida !== filtro.fuente) return; // llegó tarde: ya se eligió otra fuente
  g = datos;
  if (!g.existe) {
    cancelarCalculo(); avisoEl.hidden = true;
    canvas.hidden = true; navEl.hidden = true;
    resumen.textContent = g.error || (filtro.fuente === "graphify" ? "Todavía no hay grafo de graphify (falta graphify-out/graph.json). Créalo desde Claude Code con /graphify." : "No hay notas con las que construir el grafo.");
    pintarEstado(); return;
  }
  canvas.hidden = false; navEl.hidden = false;
  const comunidades = [...new Map(g.nodos.map((v) => [v.comunidad, v.comunidad_nombre || "Comunidad " + v.comunidad])).entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  const previa = selComunidad.value;
  selComunidad.replaceChildren(el("option", { value: "" }, "Todas las comunidades"), ...comunidades.map(([id, nombre]) => el("option", { value: String(id) }, nombre)));
  if ([...selComunidad.options].some((o) => o.value === previa)) selComunidad.value = previa; else filtro.comunidad = "";
  aplicarFiltros(conservarVista);
  pintarEstado();
}

// Muestra solo los controles que tienen sentido con la fuente elegida
function pintarControles() {
  const graphify = filtro.fuente === "graphify";
  lblCodigo.hidden = !graphify; lblSinCrear.hidden = graphify; leyenda.hidden = !graphify;
}

function construir() {
  canvas = el("canvas", { class: "gr-canvas", style: "height:" + ALTO + "px", role: "img", "aria-label": "Grafo de conocimiento del vault. Para explorarlo con el teclado usa la lista de nodos y los botones que hay debajo." });
  construirNav();
  ctx = canvas.getContext("2d");
  avisoEl = el("div", { class: "gr-aviso", role: "status", hidden: true });
  panel = el("aside", { class: "gr-panel", "aria-live": "polite" });
  resumen = el("span", { class: "muted" });
  estado = el("div", { class: "gr-estado", role: "status" });
  chkCodigo = el("input", { type: "checkbox" });
  chkSinCrear = el("input", { type: "checkbox" });
  lblCodigo = el("label", { class: "gr-chk" }, chkCodigo, "Mostrar código");
  lblSinCrear = el("label", { class: "gr-chk" }, chkSinCrear, "Mostrar notas sin crear");
  selFuente = el("select", { "aria-label": "Fuente del grafo" }, el("option", { value: "enlaces" }, "Fuente: Enlaces de las notas"), soloCasa() ? el("option", { value: "graphify", disabled: "" }, "Fuente: graphify (Solo disponible en casa, con el PC)") : el("option", { value: "graphify" }, "Fuente: graphify"));
  selFuente.value = filtro.fuente;
  leyenda = el("span", { class: "muted" }, "Línea discontinua: relación inferida");
  selComunidad = el("select", { "aria-label": "Filtrar por comunidad" });
  busca = el("input", { type: "search", placeholder: "Buscar nodo…", "aria-label": "Buscar nodo" });

  chkCodigo.addEventListener("change", () => { filtro.codigo = chkCodigo.checked; aplicarFiltros(); });
  chkSinCrear.addEventListener("change", () => { filtro.sinCrear = chkSinCrear.checked; aplicarFiltros(); });
  selFuente.addEventListener("change", () => {
    filtro.fuente = selFuente.value; guardarFuente(filtro.fuente);
    filtro.comunidad = ""; filtro.todo = false; selComunidad.value = ""; seleccionado = null; pintarControles(); cargarGrafo();
  });
  selComunidad.addEventListener("change", () => { filtro.comunidad = selComunidad.value; filtro.todo = !selComunidad.value; aplicarFiltros(); }); // «Todas» = el usuario pide verlo todo
  busca.addEventListener("input", () => { filtro.busca = busca.value.trim(); pintarLista(); dibujar(); });
  // Intro: con una sola coincidencia la elige; con varias, lleva el foco a la lista (ya filtrada) para elegir con las flechas
  busca.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !filtro.busca) return;
    const r = coincidencias();
    if (!r.length) return;
    seleccionar(r[0], true);
    if (r.length > 1) selLista.focus();
  });

  // Ratón: rueda = zoom alrededor del cursor, arrastrar = mover, clic = seleccionar
  let arrastre = null;
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [px, py] = posicion(e);
    const f = Math.exp(-e.deltaY * 0.0015), nueva = Math.min(8, Math.max(0.1, vista.escala * f));
    vista.x = px - ((px - vista.x) * nueva) / vista.escala; vista.y = py - ((py - vista.y) * nueva) / vista.escala; vista.escala = nueva; vista.tocada = true;
    dibujar();
  }, { passive: false });
  canvas.addEventListener("pointerdown", (e) => { arrastre = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y, movido: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (arrastre) {
      const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) arrastre.movido = true;
      if (arrastre.movido) { vista.x = arrastre.vx + dx; vista.y = arrastre.vy + dy; vista.tocada = true; dibujar(); }
      return;
    }
    const v = nodoEn(...posicion(e));
    if (v !== encima) { encima = v; canvas.style.cursor = v ? "pointer" : "grab"; dibujar(); }
  });
  canvas.addEventListener("pointerup", (e) => {
    if (arrastre && !arrastre.movido) seleccionar(nodoEn(...posicion(e)), false);
    arrastre = null;
  });
  canvas.addEventListener("pointerleave", () => { if (encima) { encima = null; dibujar(); } });
  canvas.addEventListener("dblclick", () => { if (seleccionado?.archivo && ABRIBLES.test(seleccionado.archivo)) location.href = uriObsidian(seleccionado.archivo); });

  // Si cambia el ancho y no has movido la vista, se vuelve a encuadrar todo el grafo
  new ResizeObserver(() => { if (!vista.tocada) encuadrar(); dibujar(); }).observe(canvas);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", dibujar);
  document.fonts?.ready.then(dibujar); // las etiquetas usan Inter: se redibuja cuando la fuente está cargada
  window.addEventListener("dbt:grafo", () => cargarGrafo(true));

  // Los controles van plegados bajo «Filtros» en móvil (para que el lienzo suba a la primera pantalla) y abiertos en escritorio
  const filtros = el("details", { class: "gr-filtros" }, el("summary", {}, "Filtros"), el("div", { class: "gr-controles" }, selFuente, busca, selComunidad, lblCodigo, lblSinCrear));
  filtros.open = !MOVIL.matches;
  MOVIL.addEventListener("change", () => { filtros.open = !MOVIL.matches; dibujar(); });
  seccionEl = seccion("grafo", "Grafo de conocimiento", "", filtros,
    el("div", { class: "gr-cuerpo" }, el("div", { class: "gr-lienzo" }, avisoEl, canvas, el("div", { class: "gr-pie" }, resumen, leyenda), navEl), panel),
    estado);
  pintarControles();
  pintarPanel();
  cargarGrafo();
}

export default function grafo() {
  if (!seccionEl) construir();
  return seccionEl;
}
