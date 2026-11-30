// Calendario académico (notas de calendario/): eventos del curso (festivos, periodos, límites…). Funciones puras, sin DOM.
import { sumaDias } from "./formato.js";

export const TIPOS_CURSO = {
  festivo: "Festivo", sin_docencia: "Sin docencia", examenes_parciales: "Exámenes parciales", examenes_ordinarios: "Exámenes ordinarios",
  limite: "Fecha límite", vacaciones: "Vacaciones", inicio_fin: "Inicio o fin",
};
// Los periodos con banda de color en el calendario; el resto (festivo, límite, inicio_fin) va como marca en su día
export const BANDAS = new Set(["sin_docencia", "examenes_parciales", "examenes_ordinarios", "vacaciones"]);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const numDias = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5);

// d.calendario: notas de calendario/. Devuelve [{ tipo, desde, hasta, nombre }] ordenados; ignora los eventos mal formados
export function eventosCurso(notas) {
  const out = [];
  for (const n of notas || []) {
    for (const e of Array.isArray(n.eventos) ? n.eventos : []) {
      if (!e || !Object.hasOwn(TIPOS_CURSO, e.tipo) || !FECHA.test(String(e.desde))) continue;
      const desde = String(e.desde), hasta = FECHA.test(String(e.hasta)) && String(e.hasta) >= desde ? String(e.hasta) : desde;
      out.push({ tipo: e.tipo, desde, hasta, nombre: String(e.nombre ?? TIPOS_CURSO[e.tipo]) });
    }
  }
  return out.sort((a, b) => a.desde.localeCompare(b.desde) || a.hasta.localeCompare(b.hasta));
}

export const eventosDelDia = (evs, dia) => evs.filter((e) => e.desde <= dia && dia <= e.hasta);

// Qué viene en los próximos `ventana` días (o está en curso hoy), sin las pasadas. dias: 0 = hoy o en curso, n = empieza en n días.
export function proximosCurso(evs, hoy, ventana = 7) {
  const limite = sumaDias(hoy, ventana);
  return evs
    .filter((e) => e.hasta >= hoy && e.desde <= limite)
    .map((e) => ({ e, enCurso: e.desde < hoy, dias: Math.max(0, numDias(hoy, e.desde)) }));
}
