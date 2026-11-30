// Semáforo de riesgo por asignatura (U10). Puro: sin DOM, sin red; solo lee los datos ya cargados.
// Reglas simples y visibles (cada una da un color y una línea que dice por qué):
//   1. Preparación de la próxima fecha pendiente (la media de los temas de su campo `temas`):
//      menos de 14 días y preparación < 50 % → ámbar; 7 días o menos → rojo.
//   2. Horas reales de los últimos 14 días frente al doble de `horas_semana_plan`:
//      < 60 % → ámbar; < 30 % → rojo. Solo si la asignatura tiene horas planificadas y alguna sesión.
//   3. Temas flojos (`flojo: true`) más preguntas falladas la última vez: 1 o más → ámbar; 5 o más → rojo.
//   4. Nota necesaria (U1, `lib/nota.js`): por encima de 7 → ámbar; por encima de 9 → rojo. Solo si se inyecta
//      `estadoNota`; si no existe aún, el criterio queda desactivado (ver `lib/riesgo-nota.js`).
// Color final = el peor de los criterios. Sin ninguna sesión, pregunta ni calificación de la asignatura
// no hay base para opinar: «sin datos suficientes», nunca un verde falso.
import { nombreDe, aDate, sumaDias, fmt } from "./formato.js";
import { prepExamen } from "./preparacion.js";

export const UMBRALES = { diasProxima: 14, diasUrgente: 7, prepMinima: 0.5, ventanaDias: 14, horasAmbar: 0.6, horasRojo: 0.3, flojosAmbar: 1, flojosRojo: 5, notaAmbar: 7, notaRojo: 9 };
export const TEXTO = { verde: "Sin riesgo", ambar: "Atención", rojo: "En riesgo", "sin-datos": "Sin datos suficientes" };
const ORDEN = { verde: 0, ambar: 1, rojo: 2 };

const pct = (x) => Math.round(x * 100) + " %";
const esFechaPendiente = (e, hoy) => ["examen", "entrega", "practica", "laboratorio"].includes(e.tipo) && e.fecha && e.estado === "pendiente" && String(e.fecha) >= hoy;

// d: datos de la web; porTema: resultado de prepararTemas(d, hoy); opts.estadoNota: función de U1 o null.
// Devuelve { nivel, texto, razon, motivos: [{ nivel, texto }] }.
export function riesgoAsignatura(a, d, hoy, porTema, opts = {}) {
  const nombre = a.archivo;
  const suya = (x) => nombreDe(x.asignatura) === nombre;
  const sesiones = (d.sesiones || []).filter((s) => s.tipo === "sesion" && suya(s));
  const preguntas = (d.repaso || []).filter((p) => p.tipo === "pregunta" && suya(p));
  const notas = (d.notas || []).filter(suya);
  if (!sesiones.length && !preguntas.length && !notas.length) {
    return { nivel: "sin-datos", texto: TEXTO["sin-datos"], razon: "Aún no hay sesiones, preguntas ni calificaciones de esta asignatura.", motivos: [] };
  }

  const motivos = []; // criterios que saltan
  const evaluados = []; // criterios con datos para opinar (para explicar el verde)
  const marca = (nivel, texto) => motivos.push({ nivel, texto });

  // 1. Preparación de la próxima fecha
  const proxima = (d.examenes || []).filter((e) => suya(e) && esFechaPendiente(e, hoy)).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)))[0];
  if (proxima) {
    const dias = Math.round((aDate(proxima.fecha) - aDate(hoy)) / 864e5);
    const prep = prepExamen(proxima, porTema);
    if (prep != null) {
      evaluados.push("preparación " + pct(prep) + " a " + dias + " d de «" + (proxima.titulo || proxima.archivo) + "»");
      if (dias < UMBRALES.diasProxima && prep < UMBRALES.prepMinima) {
        marca(dias <= UMBRALES.diasUrgente ? "rojo" : "ambar", "Preparación de la próxima fecha al " + pct(prep) + " y faltan " + dias + (dias === 1 ? " día" : " días") + ".");
      }
    }
  }

  // 2. Horas reales frente a las planificadas (últimos 14 días)
  const plan = Number(a.horas_semana_plan) || 0;
  if (plan > 0 && sesiones.length) {
    const desde = sumaDias(hoy, -(UMBRALES.ventanaDias - 1));
    const reales = sesiones.filter((s) => s.fecha >= desde && s.fecha <= hoy).reduce((t, s) => t + (Number(s.minutos) || 0) / 60, 0);
    const previstas = plan * (UMBRALES.ventanaDias / 7), r = reales / previstas;
    evaluados.push("horas " + fmt(reales) + " de " + fmt(previstas) + " h en 2 semanas");
    if (r < UMBRALES.horasAmbar) marca(r < UMBRALES.horasRojo ? "rojo" : "ambar", "Solo " + fmt(reales) + " h de " + fmt(previstas) + " h planificadas en las últimas 2 semanas (" + pct(r) + ").");
  }

  // 3. Temas flojos y preguntas falladas
  const temas = [...porTema.values()].filter((t) => t.asignatura === nombre);
  const flojos = temas.filter((t) => t.flojo).length, falladas = temas.reduce((s, t) => s + t.falladas, 0);
  if (temas.length || preguntas.length) {
    evaluados.push(flojos + " temas flojos y " + falladas + " preguntas falladas");
    const n = flojos + falladas;
    if (n >= UMBRALES.flojosAmbar) {
      const partes = [flojos ? flojos + (flojos === 1 ? " tema flojo" : " temas flojos") : null, falladas ? falladas + (falladas === 1 ? " pregunta fallada" : " preguntas falladas") : null].filter(Boolean);
      marca(n >= UMBRALES.flojosRojo ? "rojo" : "ambar", partes.join(" y ").replace(/^./, (c) => c.toUpperCase()) + ".");
    }
  }

  // 4. Nota necesaria (U1), solo si hay función que la calcule
  if (typeof opts.estadoNota === "function") {
    let e = null;
    try { e = opts.estadoNota(a, d.notas || [], d.examenes || []); } catch { e = null; }
    const nec = e && Number(e.necesaria);
    if (e && Number.isFinite(nec) && e.necesaria != null && e.necesaria !== "") {
      evaluados.push("nota necesaria " + fmt(nec));
      if (nec > UMBRALES.notaRojo) marca("rojo", nec > 10 ? "Aprobar ya no es posible: harían falta " + fmt(nec) + " sobre 10 en lo que queda." : "Necesitas un " + fmt(nec) + " en lo que queda para aprobar.");
      else if (nec > UMBRALES.notaAmbar) marca("ambar", "Necesitas un " + fmt(nec) + " en lo que queda para aprobar.");
    } else if (e && e.situacion === "terminada-suspensa") marca("rojo", "La asignatura está evaluada del todo y la nota no llega al aprobado.");
  }

  const nivel = motivos.reduce((p, m) => (ORDEN[m.nivel] > ORDEN[p] ? m.nivel : p), "verde");
  const razon = nivel === "verde"
    ? (evaluados.length ? "Sin alertas: " + evaluados.join("; ") + "." : "Sin alertas en los criterios con datos.")
    : motivos.filter((m) => m.nivel === nivel).map((m) => m.texto).join(" ");
  return { nivel, texto: TEXTO[nivel], razon, motivos };
}

// Riesgo de cada asignatura que cursas, ordenado de peor a mejor (para el aviso de Hoy)
export function riesgos(d, hoy, porTema, opts = {}) {
  return (d.asignaturas || []).filter((a) => a.tipo === "asignatura" && a.estado === "cursando")
    .map((a) => ({ asignatura: a.archivo, ...riesgoAsignatura(a, d, hoy, porTema, opts) }))
    .sort((x, y) => (ORDEN[y.nivel] ?? -1) - (ORDEN[x.nivel] ?? -1));
}
