// Visor de PDF para el examen antiguo: abre un PDF de raw/ (GET /api/pdf), dibuja sus páginas en <canvas> y pone
// velos sobre las zonas de solución (cada uno con su «Ver solución»). Sin tokens: pdf.js local (vendor/pdfjs, 4.10.38).
import * as pdfjs from "../../vendor/pdfjs/pdf.mjs";
import { el } from "./dom.js";
import { fraccionNegrita } from "./formato-solucion.js";

let preparado = false;

// lineas(): por página, las líneas de texto en orden de lectura con `y` de 0 (arriba) a 1 (abajo), para lib/tapar.js
export async function abrirPdf(ruta) {
  if (!preparado) { pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.mjs"; preparado = true; }
  const doc = await pdfjs.getDocument({ url: "/api/pdf?ruta=" + encodeURIComponent(ruta), isEvalSupported: false }).promise;
  let cacheLineas = null;

  async function lineas() {
    if (cacheLineas) return cacheLineas;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i), vp = p.getViewport({ scale: 1 }), { items } = await p.getTextContent();
      const porY = new Map();
      for (const it of items) {
        if (!it.str || !it.str.trim() || !it.transform) continue;
        const y = Math.round(it.transform[5]);
        porY.set(y, (porY.get(y) || "") + it.str + " ");
      }
      out.push([...porY].sort((a, b) => b[0] - a[0]).map(([y, t]) => ({ y: Math.min(1, Math.max(0, 1 - y / vp.height)), texto: t.replace(/\s+/g, " ").trim() })));
    }
    return (cacheLineas = out);
  }

  // Dibuja la página n (desde 1) al ancho dado dentro de `contenedor` (lo vacía antes); zonas: [{ desde, hasta }] de esa página
  async function pintar(n, contenedor, ancho, zonas = [], alDestapar = () => {}) {
    const p = await doc.getPage(n), vp1 = p.getViewport({ scale: 1 });
    const escala = ancho / vp1.width, dpr = window.devicePixelRatio || 1, vp = p.getViewport({ scale: escala * dpr });
    const canvas = el("canvas", { width: String(Math.floor(vp.width)), height: String(Math.floor(vp.height)), "aria-label": "Página " + n });
    canvas.style.width = Math.floor(vp.width / dpr) + "px";
    canvas.style.height = Math.floor(vp.height / dpr) + "px";
    const velos = zonas.map((z) => {
      const ver = el("button", { type: "button", class: "btn-sec btn-peq" }, "Ver solución");
      const velo = el("div", { class: "ea-velo", style: "top:" + (z.desde * 100) + "%;height:" + ((z.hasta - z.desde) * 100) + "%" }, el("span", {}, "Solución tapada"), ver);
      ver.addEventListener("click", () => { velo.remove(); alDestapar(); });
      return velo;
    });
    contenedor.replaceChildren(canvas, ...velos);
    await p.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
  }

  // Canvas con la franja [desde, hasta] de la página n; cada página se dibuja entera una sola vez
  const enteras = new Map();
  function entera(n) {
    if (!enteras.has(n)) enteras.set(n, (async () => {
      const p = await doc.getPage(n), vp = p.getViewport({ scale: 1400 / p.getViewport({ scale: 1 }).width });
      const canvas = el("canvas", { width: String(Math.floor(vp.width)), height: String(Math.floor(vp.height)) });
      await p.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      return { canvas, girada: p.rotate % 360 !== 0 };
    })());
    const pagina = enteras.get(n);
    enteras.delete(n); enteras.set(n, pagina); // las 6 últimas; las demás se sueltan (unos 11 MB cada una)
    if (enteras.size > 6) enteras.delete(enteras.keys().next().value);
    return pagina;
  }
  async function recorte(n, desde, hasta) {
    const { canvas: c, girada } = await entera(n);
    if (girada) { desde = 0; hasta = 1; } // en una página girada las alturas de lineas() no valen: entera
    const y = Math.floor(desde * c.height), alto = Math.max(1, Math.ceil((hasta - desde) * c.height));
    const canvas = el("canvas", { width: String(c.width), height: String(alto) });
    canvas.getContext("2d").drawImage(c, 0, y, c.width, alto, 0, 0, c.width, alto);
    if (girada) canvas.dataset.girada = "1";
    return canvas;
  }

  // Las líneas de la página n (mismas `y` que lineas()) con su parte en negrita y, si se pide, en rojo (se mira el dibujo)
  const NEGRITA = /bold|black|heavy|medi|cmbx|[,-]bd/i;
  const formatos = new Map();
  async function formato(n, conColor) {
    const clave = n + (conColor ? "c" : "");
    if (formatos.has(clave)) return formatos.get(clave);
    const p = await doc.getPage(n), vp = p.getViewport({ scale: 1 });
    await p.getOperatorList(); // carga las fuentes, con su nombre
    const { items } = await p.getTextContent();
    let ctx = null, k = 1;
    if (conColor) { const { canvas, girada } = await entera(n); if (!girada) { ctx = canvas.getContext("2d", { willReadFrequently: true }); k = canvas.width / vp.width; } }
    const porY = new Map();
    for (const it of items) {
      if (!it.str || !it.str.trim() || !it.transform) continue;
      const y = Math.round(it.transform[5]);
      if (!porY.has(y)) porY.set(y, { trozos: [], tinta: 0, roja: 0 });
      const l = porY.get(y), f = p.commonObjs.has(it.fontName) ? p.commonObjs.get(it.fontName) : null;
      l.trozos.push({ str: it.str, negrita: !!f && (!!f.bold || !!f.black || NEGRITA.test(f.name || "")) });
      if (!ctx) continue;
      const alto = (it.height || 10) * k, x = Math.floor(it.transform[4] * k), ancho = Math.ceil(it.width * k);
      if (ancho < 1) continue;
      const px = ctx.getImageData(x, Math.floor((vp.height - it.transform[5]) * k - alto), ancho, Math.ceil(alto)).data;
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g = px[i + 1], b = px[i + 2];
        if (r + g + b > 600) continue; // papel
        l.tinta++;
        if (r > 140 && r - g > 70 && r - b > 70) l.roja++;
      }
    }
    const out = [...porY].sort((a, b) => b[0] - a[0]).map(([y, l]) => ({ y: Math.min(1, Math.max(0, 1 - y / vp.height)), texto: l.trozos.map((t) => t.str).join(" ").replace(/\s+/g, " ").trim(), negrita: fraccionNegrita(l.trozos), rojo: l.tinta ? l.roja / l.tinta : 0 }));
    formatos.set(clave, out);
    return out;
  }

  return { paginas: doc.numPages, lineas, formato, pintar, recorte, cerrar: () => doc.destroy() };
}
