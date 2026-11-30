// Fechas que vencen pronto (U3): pendientes vencidas y las de los próximos 7 días, ordenadas por fecha y hora. Función pura, sin DOM.
import { sumaDias } from "./formato.js";

export const VENTANA_DIAS = 7;
const TIPOS_FECHA = ["examen", "entrega", "practica", "laboratorio"];
const numDias = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5);

// d.examenes: notas de examenes/. prep(e) devuelve la preparación 0–1 o null (sin temas).
// Cada elemento: { e, dias (negativo = vencida), vencida, prep, plan: {hechas, total}, archivos (enlaces que existen), faltan (enlaces rotos) }
export function calcularVence(examenes, hoy, prep = () => null, ventana = VENTANA_DIAS) {
  const limite = sumaDias(hoy, ventana);
  return (examenes || [])
    .filter((e) => TIPOS_FECHA.includes(e.tipo) && e.fecha && e.estado === "pendiente" && e.fecha <= limite)
    .map((e) => {
      const rs = e.recursos?.archivos || [], plan = e.plan || [];
      return { e, dias: numDias(hoy, e.fecha), vencida: e.fecha < hoy, prep: prep(e), plan: { hechas: plan.filter((t) => t.hecho).length, total: plan.length },
        archivos: rs.filter((r) => r.ruta).length, faltan: rs.filter((r) => !r.ruta).length };
    })
    .sort((a, b) => a.e.fecha.localeCompare(b.e.fecha) || String(a.e.hora || "").localeCompare(String(b.e.hora || "")) || a.e.archivo.localeCompare(b.e.archivo));
}
