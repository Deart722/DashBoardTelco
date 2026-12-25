// Zonas de solución de un ejercicio deducidas del formato de su PDF (visor de visor-pdf.js).
import { region, cita } from "./recorte.js";
import { inicioNegrita, inicioRojo, usaNegrita, bordeVelo } from "./formato-solucion.js";

// Líneas (con formato) que caen en los trozos de un ejercicio, cada una con su página
async function lineasDe(v, trozos, conColor) {
  const out = [];
  for (const t of trozos) for (const l of await v.formato(t.pag, conColor)) if (l.y >= t.desde && l.y < t.hasta) out.push({ ...l, pag: t.pag });
  return out;
}

const porPdf = new WeakMap(); // visor -> Map(textos de la ficha -> ¿usa negrita?)
async function fichaUsaNegrita(v, lineas, textos) {
  if (!porPdf.has(v)) porPdf.set(v, new Map());
  const m = porPdf.get(v), clave = textos.join("\n");
  if (!m.has(clave)) m.set(clave, (async () => {
    const ejercicios = [];
    for (let i = 0; i < textos.length; i++) if (cita(textos[i])) ejercicios.push(await lineasDe(v, region(lineas, textos, i), false));
    return usaNegrita(ejercicios);
  })());
  return m.get(clave);
}

// Zonas [{ pag, desde, hasta }] desde donde empieza la solución del ejercicio `i` hasta su final
export async function zonasPorFormato(v, lineas, textos, i) {
  const trozos = region(lineas, textos, i), ls = await lineasDe(v, trozos, true);
  const desdeLinea = (y) => { // primera línea, en orden de lectura, con esa altura
    if (y === null) return [];
    const k = ls.findIndex((l) => l.y === y), pag = ls[k].pag;
    const antes = ls.slice(0, k).filter((l) => l.pag === pag && l.y < y && l.texto.replace(/\s+/g, "").length >= 8).map((l) => l.y);
    // velos() resta 0,016 a cada zona: se le suma aquí para que el velo quede en el borde calculado
    const borde = bordeVelo(y, antes.length ? Math.max(...antes) : null) + 0.016;
    return trozos.filter((t) => t.pag >= pag).map((t) => ({ pag: t.pag, desde: t.pag === pag ? borde : 0, hasta: 1 }));
  };
  const negrita = await fichaUsaNegrita(v, lineas, textos) ? inicioNegrita(ls) : null;
  return [...desdeLinea(inicioRojo(ls)), ...desdeLinea(negrita)];
}
