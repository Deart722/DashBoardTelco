// Carga por semana mirando adelante (U4): por cada una de las próximas N semanas, las fechas pendientes que caen en ella,
// su peso, las casillas del plan y las horas planificadas. Función pura, sin DOM.
import { lunesDe, sumaDias } from "./formato.js";

export const SEMANAS = 6;
const TIPOS = ["examen", "entrega", "practica", "laboratorio"];
const PLURAL = { examen: ["examen", "exámenes"], entrega: ["entrega", "entregas"], practica: ["práctica", "prácticas"], laboratorio: ["laboratorio", "laboratorios"] };

// «2 entregas y el examen»: cuenta por tipo en lenguaje natural
export function resumenTipos(fechas) {
  const partes = TIPOS.map((t) => [t, fechas.filter((e) => e.tipo === t).length]).filter(([, n]) => n)
    .map(([t, n]) => (n === 1 ? (t === "examen" ? "1 examen" : "1 " + PLURAL[t][0]) : n + " " + PLURAL[t][1]));
  return partes.length > 1 ? partes.slice(0, -1).join(", ") + " y " + partes[partes.length - 1] : partes[0] || "";
}

// examenes: notas de examenes/; asignaturas: notas de asignaturas/. Devuelve una fila por semana desde la actual:
// { lunes, domingo, actual, fechas, peso (suma de `peso` de las que lo tienen), sinPeso, tareas {hechas, total}, horas, pico, aviso }
// «horas» = suma de horas_semana_plan de las asignaturas que cursas (la misma cada semana: no hay horario de clases, ver U9).
// «pico» = 2 o más fechas pendientes en la misma semana. Las vencidas no cuentan (las avisa «Esta semana vence»).
export function cargaSemanas(examenes, asignaturas, hoy, n = SEMANAS) {
  const horas = (asignaturas || []).filter((a) => a.estado === "cursando").reduce((t, a) => t + (Number(a.horas_semana_plan) || 0), 0);
  const pend = (examenes || []).filter((e) => TIPOS.includes(e.tipo) && e.fecha && e.estado === "pendiente" && e.fecha >= hoy);
  const lunes0 = lunesDe(hoy);
  return Array.from({ length: n }, (_, i) => {
    const lunes = sumaDias(lunes0, 7 * i), domingo = sumaDias(lunes, 6);
    const fechas = pend.filter((e) => e.fecha >= lunes && e.fecha <= domingo).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora || "").localeCompare(String(b.hora || "")) || a.archivo.localeCompare(b.archivo));
    const conPeso = fechas.filter((e) => e.peso !== "" && e.peso != null && !isNaN(Number(e.peso)));
    const casillas = pend.flatMap((e) => (e.plan || []).filter((t) => t.sem === lunes));
    const pico = fechas.length >= 2;
    return { lunes, domingo, actual: i === 0, fechas, peso: conPeso.reduce((t, e) => t + Number(e.peso), 0), sinPeso: fechas.length - conPeso.length,
      tareas: { hechas: casillas.filter((t) => t.hecho).length, total: casillas.length }, horas, pico,
      aviso: pico ? "Semana cargada: " + resumenTipos(fechas) : "" };
  });
}
