// Resumen semanal y mensual (U11): qué se hizo en un periodo y qué queda. Se calcula al abrir la vista; no guarda nada. Función pura, sin DOM.
import { lunesDe, sumaDias, ymd, nombreDe } from "./formato.js";

const TIPOS = ["examen", "entrega", "practica", "laboratorio"];

// Los 4 periodos que ofrece la vista, con sus límites inclusivos (AAAA-MM-DD)
export function periodos(hoy) {
  const lun = lunesDe(hoy), [a, m] = hoy.split("-").map(Number);
  const mes = (y, mm) => ({ desde: ymd(new Date(y, mm - 1, 1)), hasta: ymd(new Date(y, mm, 0)) });
  const prev = m === 1 ? mes(a - 1, 12) : mes(a, m - 1);
  return [
    { id: "semana-pasada", etiqueta: "Semana pasada", desde: sumaDias(lun, -7), hasta: sumaDias(lun, -1) },
    { id: "esta-semana", etiqueta: "Esta semana", desde: lun, hasta: sumaDias(lun, 6) },
    { id: "mes-pasado", etiqueta: "Mes pasado", ...prev },
    { id: "este-mes", etiqueta: "Este mes", ...mes(a, m) },
  ];
}

// Fecha en que se respondió por última vez una pregunta: el servidor guarda proximo_repaso = ese día + intervalo.
// Solo se conoce la última respuesta de cada pregunta (no hay historial): una pregunta respondida en el periodo y otra vez después ya no cuenta en él.
export const fechaRespuesta = (p) => ((p.ultimo === "acierto" || p.ultimo === "fallo") && p.proximo_repaso && Number(p.intervalo) > 0 ? sumaDias(p.proximo_repaso, -Number(p.intervalo)) : null);

// d: datos de /api/data; per: { desde, hasta }; hoy: AAAA-MM-DD
export function resumenPeriodo(d, per, hoy) {
  const { desde, hasta } = per, dentro = (f) => !!f && f >= desde && f <= hasta;
  const ses = (d.sesiones || []).filter((s) => s.tipo === "sesion" && dentro(s.fecha));
  const por = new Map();
  for (const s of ses) { const a = nombreDe(s.asignatura) || "Sin asignatura"; por.set(a, (por.get(a) || 0) + (Number(s.minutos) || 0)); }
  const porAsignatura = [...por].map(([asignatura, minutos]) => ({ asignatura, horas: minutos / 60 })).sort((x, y) => y.horas - x.horas || x.asignatura.localeCompare(y.asignatura, "es"));
  const minutos = ses.reduce((t, s) => t + (Number(s.minutos) || 0), 0);
  const resp = (d.repaso || []).filter((p) => p.tipo === "pregunta" && dentro(fechaRespuesta(p)));
  const aciertos = resp.filter((p) => p.ultimo === "acierto").length;
  const casillas = (d.examenes || []).filter((e) => TIPOS.includes(e.tipo)).flatMap((e) => (e.plan || []).filter((t) => t.sem && t.sem >= desde && t.sem <= hasta));
  const califs = (d.notas || []).filter((n) => n.tipo === "calificacion" && dentro(n.fecha)).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
  // Lo que queda: fechas pendientes en los 7 días siguientes al periodo (o desde hoy si el periodo aún no acabó)
  const ini = sumaDias(hasta, 1) > hoy ? sumaDias(hasta, 1) : hoy, fin = sumaDias(ini, 6);
  const pend = (d.examenes || []).filter((e) => TIPOS.includes(e.tipo) && e.fecha && e.estado === "pendiente");
  return {
    desde, hasta, futuro: desde > hoy, sinDatos: !ses.length && !resp.length && !califs.length && !casillas.length,
    horas: minutos / 60, sesiones: ses.length, dias: new Set(ses.map((s) => s.fecha)).size, porAsignatura,
    pomodoros: ses.reduce((t, s) => t + (Number(s.pomodoros) || 0), 0),
    preguntas: { respondidas: resp.length, aciertos, pct: resp.length ? aciertos / resp.length : null },
    plan: { hechas: casillas.filter((t) => t.hecho).length, total: casillas.length },
    calificaciones: califs, ventanaProximas: { desde: ini, hasta: fin },
    proximas: pend.filter((e) => e.fecha >= ini && e.fecha <= fin).sort((x, y) => x.fecha.localeCompare(y.fecha) || x.archivo.localeCompare(y.archivo)),
    vencidas: pend.filter((e) => e.fecha < hoy).length,
    pendientesPlan: casillas.filter((t) => !t.hecho).length,
  };
}
