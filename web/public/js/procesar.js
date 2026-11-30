// Cuadro «Procesar archivos»: vista previa de los archivos de raw/<Asignatura>/ y confirmación. Sin IA ni tokens:
// el servidor extrae el texto (pdftotext / pdf.js), lo ordena en una ficha y propone el tema; aquí el usuario decide.
import { el, ayuda } from "./lib/dom.js";
import { enviarJSON } from "./lib/api.js";
import { nombreDe } from "./lib/formato.js";

const DLG = document.getElementById("procesar");
const CUERPO = document.getElementById("procesar-cuerpo");
const TITULO = document.getElementById("procesar-titulo");
const ESTADO = { nuevo: "Nuevo", cambiado: "Cambiado", procesado: "Ya procesado" };
const TIPOS = [["teoria", "Teoría o apuntes"], ["ejercicios", "Hoja de ejercicios"], ["examen", "Examen"]];

DLG.querySelector(".cerrar").addEventListener("click", () => DLG.close());
DLG.addEventListener("click", (e) => { if (e.target === DLG) DLG.close(); });

const sinRol = (p) => { p.removeAttribute("role"); return p; }; // dentro de okEl/errEl el rol ya lo pone el contenedor
const msg = (texto, clase = "") => el("p", { class: "msg " + clase, role: clase === "err" ? "alert" : "status" }, texto); // errores en role=alert (WCAG 4.1.3)
const seleccion = (opciones, valor, etiqueta) => { const s = el("select", { "aria-label": etiqueta }, opciones.map(([v, t]) => el("option", { value: v }, t))); s.value = valor; return s; };

// Fila de un archivo: casilla, tipo, tema (enlazar, crear o ninguno) y preguntas
function fila(x, temas) {
  const listo = x.estado !== "procesado" && !x.error;
  const usar = el("input", { type: "checkbox", "aria-label": "Procesar " + x.ruta, ...(listo ? { checked: "" } : {}) });
  const tipo = seleccion(TIPOS, x.tipo, "Tipo de documento");
  const opcionesTema = [["", "Sin tema"], ...temas.map((t) => ["e:" + t.archivo, (t.numero != null ? t.numero + ". " : "") + t.archivo]), ["crear", "Crear tema nuevo…"]];
  const p = x.propuesta || {};
  const tema = seleccion(opcionesTema, p.accion === "enlazar" ? "e:" + p.tema : p.accion === "crear" ? "crear" : "", "Tema");
  const numero = el("input", { type: "number", min: "0", step: "1", value: p.numero ?? "", "aria-label": "Número del tema nuevo", class: "pr-num" });
  const titulo = el("input", { type: "text", value: p.titulo || "", "aria-label": "Título del tema nuevo", placeholder: "Título del tema" });
  const nuevo = el("span", { class: "pr-nuevo" }, numero, titulo);
  const verNuevo = () => { nuevo.hidden = tema.value !== "crear"; };
  tema.addEventListener("change", verNuevo); verNuevo();
  const marcas = x.preguntas.map((q) => el("input", { type: "checkbox", "aria-label": q.pregunta }));
  const preguntas = x.preguntas.length ? el("details", { class: "pr-preg" },
    el("summary", {}, x.preguntas.length + (x.preguntas.length === 1 ? " pregunta de repaso posible" : " preguntas de repaso posibles")),
    el("p", { class: "muted" }, "Salen de las definiciones con nombre; la respuesta es el texto literal. Marca las que quieras crear (necesitan tema)."),
    el("ul", {}, x.preguntas.map((q, i) => el("li", {}, el("label", {}, marcas[i], " " + q.pregunta + " ", el("span", { class: "muted" }, "(pág. " + q.pag + ")")))))) : null;
  const c = x.cuentas;
  const resumen = [c.definiciones + " definiciones", c.resultados + " resultados", c.ejercicios + " ejercicios", c.imagen ? c.imagen + " págs. con poco texto" : null].filter(Boolean).join(" · ");
  const nodo = el("div", { class: "pr-fila" + (listo ? "" : " pr-hecho") },
    el("label", { class: "pr-nombre" }, usar, " ", el("b", {}, x.ruta.split("/").pop()), " ", el("span", { class: "tag neutra" }, ESTADO[x.estado] || x.estado)),
    el("div", { class: "muted pr-ruta" }, x.ruta.split("/").slice(0, -1).join("/") + "/ · " + resumen),
    x.aviso ? el("p", { class: x.error ? "msg err" : "muted" }, (x.error ? "✘ " : "") + x.aviso) : null,
    p.aviso ? el("p", { class: "muted" }, p.aviso) : null,
    el("div", { class: "pr-ctrl" }, tipo, tema, nuevo),
    preguntas);
  const pedido = () => {
    if (!usar.checked) return null;
    let t = { accion: "ninguno" };
    if (tema.value.startsWith("e:")) { const n = tema.value.slice(2); t = { accion: "enlazar", tema: n, mtime: temas.find((y) => y.archivo === n)?.mtime }; }
    else if (tema.value === "crear") t = { accion: "crear", numero: numero.value, titulo: titulo.value.trim() };
    return { ruta: x.ruta, tipo: tipo.value, tema: t, preguntas: marcas.flatMap((m, i) => (m.checked ? [i] : [])) };
  };
  return { nodo, pedido, usar };
}

export async function abrirProcesar(asignatura, datos, soloNuevos = false) {
  TITULO.textContent = "Procesar archivos de " + asignatura;
  const espera = msg("Leyendo los archivos de raw/" + asignatura + "/… (puede tardar con muchos PDF)");
  CUERPO.replaceChildren(espera);
  if (!DLG.open) DLG.showModal();
  // Progreso: mientras el servidor analiza, se consulta cuántos archivos lleva (solo lectura)
  const q = encodeURIComponent(asignatura);
  const sondeo = setInterval(async () => {
    try { const g = await (await fetch("/api/procesar/progreso?asignatura=" + q)).json(); if (g.activo && g.total) espera.textContent = "Leyendo los archivos de raw/" + asignatura + "/… " + g.hechos + " de " + g.total; } catch { /* sin conexión: se verá al terminar */ }
  }, 500);
  let v;
  try { v = await (await fetch("/api/procesar/vista?asignatura=" + q + (soloNuevos ? "&solo=nuevos" : ""))).json(); }
  catch { v = { ok: false, error: "No hay conexión con el servidor." }; }
  finally { clearInterval(sondeo); }
  if (!v.ok) return CUERPO.replaceChildren(msg("✘ " + (v.error || "No se pudo leer la vista previa."), "err"));
  const temas = datos.temas.filter((t) => nombreDe(t.asignatura) === asignatura).sort((a, b) => (a.numero ?? 0) - (b.numero ?? 0));
  const filas = v.archivos.map((x) => fila(x, temas));
  const pendientes = v.archivos.filter((x) => x.estado !== "procesado").length;
  const filtro = el("button", { type: "button", class: "btn-sec btn-peq" }, soloNuevos ? "Ver todos los archivos" : "Ver solo lo nuevo");
  filtro.addEventListener("click", () => abrirProcesar(asignatura, datos, !soloNuevos));
  const btn = el("button", { type: "button", class: "btn" }, "Procesar los marcados");
  // Estado y error en regiones vivas separadas: el estado es role=status y el error role=alert (WCAG 3.3.1, 4.1.3)
  const okEl = el("div", { role: "status" }), errEl = el("div", { role: "alert", id: "pr-err" }), salida = el("div", {}, okEl, errEl);
  const limpiarMarcas = () => { for (const f of filas) { f.usar.removeAttribute("aria-invalid"); f.usar.removeAttribute("aria-describedby"); } };
  btn.addEventListener("click", async () => {
    limpiarMarcas(); errEl.replaceChildren();
    const archivos = filas.map((f) => f.pedido()).filter(Boolean);
    if (!archivos.length) {
      okEl.replaceChildren(); errEl.replaceChildren(sinRol(msg("✘ Marca al menos un archivo.", "err")));
      for (const f of filas) { f.usar.setAttribute("aria-invalid", "true"); f.usar.setAttribute("aria-describedby", "pr-err"); f.usar.addEventListener("change", limpiarMarcas, { once: true }); }
      filas[0]?.usar.focus(); return;
    }
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); okEl.replaceChildren(sinRol(msg("Procesando " + archivos.length + (archivos.length === 1 ? " archivo…" : " archivos…"))));
    try { okEl.replaceChildren(sinRol(msg("✔ " + await enviarJSON("procesar", { asignatura, archivos }), "ok"))); btn.textContent = "Hecho"; }
    catch (e) { okEl.replaceChildren(); errEl.replaceChildren(sinRol(msg("✘ " + e.message, "err"))); btn.disabled = false; btn.removeAttribute("aria-busy"); }
  });
  CUERPO.replaceChildren(el("div", {},
    el("p", { class: "dlg-sub muted" }, v.archivos.length + " archivos, " + pendientes + " sin procesar." + (soloNuevos ? " (" + (v.omitidos || 0) + " ya procesados, ocultos)" : ""), " ", filtro),
    ayuda("Cada archivo se convierte en una ficha (DashBoardTelco/fichas/) con sus definiciones, resultados y ejercicios, citando la página. Es texto del documento tal cual: no se usa IA ni se gastan tokens, y raw/ no se toca. Las páginas con poco texto (imágenes, tablas, fórmulas) quedan listadas para que las mires en el original. El tema se propone por el enlace que ya tenga, la primera página o el nombre del archivo; revísalo antes de procesar."),
    v.archivos.length ? el("div", { class: "pr-lista" }, filas.map((f) => f.nodo)) : el("p", { class: "muted" }, "No hay archivos en raw/" + asignatura + "/."),
    v.noProcesables.length ? el("p", { class: "muted" }, "No se pueden procesar (sin texto extraíble): " + v.noProcesables.map((r) => r.split("/").pop()).join(", ") + ".") : null,
    v.archivos.length ? el("div", { class: "pr-pie" }, btn, salida) : null));
}
