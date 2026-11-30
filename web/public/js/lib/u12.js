// U12: valores ya conocidos para registrar sin teclear (funciones puras, sin DOM; las prueba test/u6-u12.test.js).
import { nombreDe, ymd } from "./formato.js";

// Cuerpo de POST /api/sesion para el bloque de foco terminado: fecha de hoy, asignatura, tema y minutos del bloque
export function sesionDeFoco(e, hoy = ymd(new Date())) {
  return { fecha: hoy, asignatura: e.asig, tema: e.tema, minutos: String(e.dur), pomodoros: "", comentario: "" };
}

// Prueba de «Calificación» (parcial, examen o práctica) que corresponde a una fecha. Las entregas, prácticas y laboratorios cuentan como práctica.
export function pruebaDeFecha(f) {
  const nombre = String(f.archivo ?? "") + " " + String(f.nombre ?? "");
  if (f.tipo === "examen") return /parcial/i.test(nombre) ? "parcial" : "examen";
  return "práctica";
}

// Valores con los que abrir «+ Añadir» → Calificación al marcar una fecha como hecha: asignatura, prueba, fecha y peso (en %)
export function notaDeFecha(f) {
  const p = f.peso === "" || f.peso == null ? NaN : Number(f.peso);
  return { asignatura: nombreDe(f.asignatura), prueba: pruebaDeFecha(f), fecha: String(f.fecha ?? ""), peso: Number.isFinite(p) ? String(Math.round(p * 1000) / 10) : "" };
}
