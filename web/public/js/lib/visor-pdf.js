// Visor de PDF para el examen antiguo: abre un PDF de raw/ (GET /api/pdf), dibuja sus páginas en <canvas> y pone
// velos sobre las zonas de solución (cada uno con su «Ver solución»). Sin tokens: pdf.js local (vendor/pdfjs, 4.10.38).
import * as pdfjs from "../../vendor/pdfjs/pdf.mjs";
import { el } from "./dom.js";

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

  return { paginas: doc.numPages, lineas, pintar, cerrar: () => doc.destroy() };
}
