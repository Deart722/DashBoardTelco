// Condiciones de evaluación opcionales de una asignatura (U2): notas mínimas (sobre 10) y pesos por bloque (fracción 0–1).
// Vacío = sin definir. Las usan «+ Añadir → Asignatura» y «Editar» (nucleo/operaciones.js). Puro: lo comparten servidor y navegador.
import { ErrorNota } from "./error.js";

export const CLAVES = ["nota_minima_examen", "nota_minima_practicas", "peso_examen", "peso_practicas"];
const MINIMAS = ["nota_minima_examen", "nota_minima_practicas"];

// Valor normalizado de una clave: "" / null → null; número → número; otra cosa → 400
export function valor(clave, v) {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
  const n = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
  if (!Number.isFinite(n)) throw new ErrorNota(400, "«" + clave + "» debe ser un número.");
  if (MINIMAS.includes(clave) && (n < 0 || n > 10)) throw new ErrorNota(400, "«" + clave + "» es una nota de 0 a 10.");
  if (!MINIMAS.includes(clave) && (n < 0 || n > 1)) throw new ErrorNota(400, "«" + clave + "» es una fracción de 0 a 1 (0,6 = 60 %).");
  return n;
}

// Valida las cuatro claves de «datos» (mezcla de lo actual y lo nuevo) y que los pesos sumen como mucho 1
export function validar(datos) {
  const r = {};
  for (const k of CLAVES) r[k] = valor(k, datos[k]);
  if (Math.round(((r.peso_examen ?? 0) + (r.peso_practicas ?? 0)) * 1e6) / 1e6 > 1) throw new ErrorNota(400, "peso_examen + peso_practicas no pueden sumar más de 1 (100 %).");
  return r;
}
