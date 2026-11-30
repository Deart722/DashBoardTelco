// Numeración de los temas de una asignatura: huecos (1, 2, 4 → falta el 3) y números repetidos.
export function avisosNumeracion(temas) {
  const ns = temas.map((t) => Number(t.numero)).filter((n) => Number.isInteger(n));
  if (!ns.length) return { huecos: [], repetidos: [] };
  const vistos = new Set(), repetidos = new Set();
  for (const n of ns) (vistos.has(n) ? repetidos : vistos).add(n);
  const huecos = [];
  for (let n = Math.min(...ns); n <= Math.max(...ns); n++) if (!vistos.has(n)) huecos.push(n);
  return { huecos, repetidos: [...repetidos].sort((a, b) => a - b) };
}
