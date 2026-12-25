// Solución reconocida por el formato cuando el PDF no la anuncia: en rojo, o en texto normal tras un enunciado en negrita.
// Puro, sin DOM. Líneas de un ejercicio en orden de lectura: { y, texto, negrita (0..1), rojo (0..1) }.

// Letras y cifras matemáticas en negrita (𝐀 𝒂 𝜶 𝟐…): las fórmulas de Word no usan una fuente «Bold»
const MATES_NEGRITA = /[\u{1D400}-\u{1D433}\u{1D468}-\u{1D49B}\u{1D4D0}-\u{1D503}\u{1D56C}-\u{1D59F}\u{1D5D4}-\u{1D607}\u{1D63C}-\u{1D66F}\u{1D6A8}-\u{1D6E1}\u{1D71C}-\u{1D755}\u{1D790}-\u{1D7D7}]/u;
const largo = (s) => String(s).replace(/\s+/g, "").length;

// Parte de los caracteres de unos trozos de texto ({ str, negrita }) que van en negrita
export function fraccionNegrita(trozos) {
  let total = 0, n = 0;
  for (const t of trozos) for (const c of t.str) {
    if (/\s/.test(c)) continue;
    total++;
    if (t.negrita || MATES_NEGRITA.test(c)) n++;
  }
  return total ? n / total : 0;
}

// `y` donde acaba el enunciado en negrita y empieza el texto normal, o null. Un título corto en negrita no cuenta.
export function inicioNegrita(lineas) {
  let negritas = 0;
  for (const l of lineas) {
    if (largo(l.texto) < 8) continue; // subíndices, flechas y números sueltos
    if (l.negrita >= 0.2) negritas += largo(l.texto) * l.negrita;
    else return negritas >= 45 ? l.y : null;
  }
  return null;
}

// El PDF marca así sus soluciones si la mayoría (y al menos 3) de sus ejercicios siguen el patrón
export function usaNegrita(ejercicios) {
  const n = ejercicios.filter((l) => inicioNegrita(l) !== null).length;
  return n >= 3 && n >= ejercicios.length * 0.7;
}

// `y` de la primera línea en rojo, si hay texto rojo de sobra para ser una solución (y no un aviso o un título)
export function inicioRojo(lineas) {
  const rojas = lineas.filter((l) => l.rojo >= 0.6 && largo(l.texto) >= 8);
  return rojas.reduce((t, l) => t + largo(l.texto), 0) >= 100 ? rojas[0].y : null;
}

// Dónde empieza el velo: un poco por encima de la línea de la solución (`y`) pero por debajo de la anterior
export const bordeVelo = (y, anterior) => Math.max(y - 0.016, anterior === null ? 0 : anterior + 0.005);
