// Qué trozo del PDF ocupa cada ejercicio de una ficha, para enseñar el original en vez del texto extraído
// (las fórmulas no sobreviven a la extracción). Puro, sin DOM.
// `paginas`: las líneas de visor-pdf.lineas(), con `y` (línea base) de 0 (arriba) a 1 (abajo).

const CITA = /\[\[(raw\/[^\]|#]+\.pdf)#page=(\d+)[^\]]*\]\]/i;
const MARGEN = 0.016; // lo que sube una línea por encima de su base (mayúsculas, vectores, integrales)

export function cita(texto) {
  const m = String(texto ?? "").match(CITA);
  return m ? { ruta: m[1], pag: Number(m[2]) } : null;
}

const plano = (s) => String(s ?? "").replace(/\[\[[^\]]*\]\]/g, "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

// `y` de la línea donde empieza el enunciado, o null. Se comparan 16 caracteres y, si no, 7 (las fórmulas cambian de orden)
function inicio(lineas, texto) {
  const t = plano(texto);
  for (const n of [16, 7]) {
    const clave = t.slice(0, n);
    if (!clave) return null;
    const l = (lineas || []).find((x, i) => plano(x.texto) && plano(lineas.slice(i, i + 4).map((y) => y.texto).join(" ")).startsWith(clave));
    if (l) return l.y;
  }
  return null;
}

// Trozos [{ pag, desde, hasta }] del ejercicio `i` de `textos` (los de su ficha, en orden)
export function region(paginas, textos, i) {
  const c = cita(textos[i]);
  if (!c) return [];
  const y = inicio(paginas[c.pag - 1], textos[i]);
  if (y === null) return [{ pag: c.pag, desde: 0, hasta: 1 }];
  const desde = Math.max(0, y - MARGEN);
  const sig = cita(textos[i + 1]);
  const ySig = sig && sig.ruta === c.ruta && sig.pag >= c.pag && sig.pag - c.pag <= 2 ? inicio(paginas[sig.pag - 1], textos[i + 1]) : null;
  if (ySig === null || (sig.pag === c.pag && ySig <= y)) return [{ pag: c.pag, desde, hasta: 1 }];
  const hasta = Math.max(0, ySig - MARGEN);
  const out = [];
  for (let pag = c.pag; pag <= sig.pag; pag++) {
    const t = { pag, desde: pag === c.pag ? desde : 0, hasta: pag === sig.pag ? hasta : 1 };
    if (t.hasta - t.desde > 0.01) out.push(t);
  }
  return out;
}

// Partes de `trozo` que caen en una zona de solución (las de lib/tapar.js), de 0 a 1 respecto al propio trozo.
// Las zonas van de línea base a línea base: se suben el mismo margen que los trozos.
export function velos(trozo, zonas) {
  const alto = trozo.hasta - trozo.desde;
  const partes = (zonas || []).filter((z) => z.pag === trozo.pag).map((z) => {
    const a = Math.max(trozo.desde, z.desde - MARGEN), b = Math.min(trozo.hasta, z.hasta < 1 ? z.hasta - MARGEN : 1);
    return { desde: (a - trozo.desde) / alto, hasta: (b - trozo.desde) / alto, mide: b - a };
  }).filter((v) => v.mide > 0.005).sort((a, b) => a.desde - b.desde);
  const out = [];
  for (const { desde, hasta } of partes) {
    const u = out[out.length - 1];
    if (u && desde <= u.hasta) u.hasta = Math.max(u.hasta, hasta); else out.push({ desde, hasta });
  }
  return out;
}

// Los velos de cada trozo de un ejercicio: desde donde empieza la solución hasta su final. Una zona puede cerrarse antes
// de tiempo (un «1)» dentro de la solución parece un enunciado); dentro del mismo ejercicio se sigue tapando.
export function cubrir(trozos, zonas) {
  let empezada = false;
  return trozos.map((t) => {
    if (empezada) return [{ desde: 0, hasta: 1 }];
    const [primero] = velos(t, zonas);
    if (!primero) return [];
    empezada = true;
    return [{ desde: primero.desde, hasta: 1 }];
  });
}
