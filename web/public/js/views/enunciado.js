// Enunciado de un ejercicio de ficha tal como se ve en su PDF (recorte dibujado con pdf.js, sin IA ni tokens).
// Devuelve null si la casilla no cita un PDF o en la web remota (raw/ solo está en el PC): se deja el texto.
import { el } from "../lib/dom.js";
import { soloCasa } from "../lib/api.js";
import { cita, region, cubrir } from "../lib/recorte.js";
import { zonasSolucion } from "../lib/tapar.js";
import { zonasPorFormato } from "../lib/zonas-formato.js";
import { abrirPdf } from "../lib/visor-pdf.js";

const TOPE = 3; // PDFs abiertos: por encima se cierra el más antiguo que nadie esté dibujando
const visores = new Map(); // ruta -> { pdf, usos }
function recortar() {
  for (const [ruta, v] of visores) {
    if (visores.size <= TOPE) return;
    if (v.usos) continue;
    visores.delete(ruta); v.pdf.then((x) => x.cerrar(), () => {});
  }
}
async function conVisor(ruta, fn) {
  let v = visores.get(ruta);
  visores.delete(ruta);
  if (!v) { v = { pdf: abrirPdf(ruta), usos: 0 }; v.pdf.catch(() => visores.delete(ruta)); }
  visores.set(ruta, v);
  v.usos++;
  try { return await fn(await v.pdf); }
  finally { v.usos--; recortar(); }
}
const alturas = new Map(); // al repintar la vista se reserva el hueco y el scroll no salta

const destapados = new Set(); // lo ya destapado sigue así al repintar la vista

// El recorte de un trozo con un velo sobre lo que el PDF marca como solución
function conVelos(canvas, velado, texto, alDestapar) {
  const div = el("div", { class: "ej-trozo" }, canvas);
  if (destapados.has(texto)) return div;
  // En una página girada las alturas no valen: si tiene solución, se tapa entera
  for (const p of canvas.dataset.girada && velado.length ? [{ desde: 0, hasta: 1 }] : velado) {
    const ver = el("button", { type: "button", class: "btn-sec btn-peq" }, "Ver solución");
    ver.addEventListener("click", alDestapar);
    div.append(el("div", { class: "ea-velo", style: "top:" + (p.desde * 100) + "%;height:" + ((p.hasta - p.desde) * 100) + "%" }, el("span", {}, "Solución tapada"), ver));
  }
  return div;
}

// El enunciado en texto (respaldo y lectores de pantalla), cortado donde empiece a decir «Solución»
const sinSolucion = (texto) => String(texto).replace(/\s*\(\[\[.*$/, "").split(/(?<!\p{L})(?:soluci[oó]n|solution|resoluci[oó]n)\s*[:.]/iu)[0].trim();

// Se dibuja al acercarse a la pantalla (un <details> cerrado no cuenta)
const pendientes = new WeakMap();
let observador = null;
function alVerse(nodo, fn) {
  observador ||= new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { observador.unobserve(e.target); pendientes.get(e.target)?.(); }
  }, { rootMargin: "300px 0px" });
  pendientes.set(nodo, fn);
  observador.observe(nodo);
}

// Número con el que empieza el enunciado, o su principio
export const tituloEjercicio = (texto) => {
  const c = cita(texto), num = String(texto).match(/^\s*(?:(?:ejercicio|problema)\s+)?(\d{1,3})\s*[.)-]/i);
  return (num ? "Ejercicio " + num[1] : String(texto).replace(/\s*\(\[\[.*$/, "").slice(0, 40) + "…") + (c ? " · pág. " + c.pag : "");
};

// `textos`: los ejercicios de la ficha en orden; `i`: el que se pinta
export function enunciado(textos, i) {
  const c = cita(textos[i]);
  if (!c || soloCasa()) return null;
  const caja = el("div", { class: "ej-pdf", role: "img", "aria-label": sinSolucion(textos[i]) }, el("span", { class: "muted" }, "Dibujando…"));
  if (alturas.has(textos[i])) caja.style.minHeight = alturas.get(textos[i]) + "px";
  alVerse(caja, async () => {
    try {
      const lienzos = await conVisor(c.ruta, async (v) => {
        const out = [], lineas = await v.lineas(), zonas = zonasSolucion(lineas);
        const destapar = () => { destapados.add(textos[i]); caja.querySelectorAll(".ea-velo").forEach((x) => x.remove()); };
        // Además de lo anunciado como «Solución», lo que el formato delata (rojo, o normal tras la negrita)
        const todas = [...zonas, ...await zonasPorFormato(v, lineas, textos, i)];
        const trozos = region(lineas, textos, i), velado = cubrir(trozos, todas);
        for (const [k, t] of trozos.entries()) out.push(conVelos(await v.recorte(t.pag, t.desde, t.hasta), velado[k], textos[i], destapar));
        return out;
      });
      const original = el("a", { href: "/api/pdf?ruta=" + encodeURIComponent(c.ruta) + "#page=" + c.pag, target: "_blank", rel: "noopener" }, "Abrir el PDF");
      caja.setAttribute("role", "group"); // con un enlace dentro ya no es una imagen
      caja.replaceChildren(...lienzos, original);
      caja.style.minHeight = "";
      alturas.set(textos[i], caja.offsetHeight);
    } catch {
      // Sin PDF: el texto extraído, como antes
      caja.removeAttribute("role");
      caja.replaceChildren(el("p", {}, caja.getAttribute("aria-label")));
    }
  });
  return caja;
}
