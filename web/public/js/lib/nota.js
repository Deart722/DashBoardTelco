// Nota de una asignatura: nota ponderada actual, peso evaluado, nota necesaria para llegar a 5 y escenarios.
// Todo puro (sin DOM ni red): lo usan la vista Notas (U1) y, por `estadoNota`, el riesgo de la asignatura (U10).
// Las notas se normalizan a una escala de 0 a 10; los pesos son fracciones (0,3 = 30 %).
// Nunca inventa datos: si falta un peso o una nota, no calcula y dice qué falta (`faltan`).

export const APROBADO = 5;
const EPS = 1e-9;

// Número válido o null (acepta null, "", undefined y texto no numérico como «sin valor»)
const numero = (v) => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const sinEnlace = (v) => String(v ?? "").replace(/^\[\[|\]\]$/g, "").split("|").pop().split("/").pop().trim();

// Bloque de evaluación de una calificación según su `prueba`: las prácticas, por un lado; parciales y exámenes, por otro
export function bloqueDe(prueba) {
  const p = String(prueba ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  if (p === "practica" || p === "laboratorio") return "practicas";
  if (p === "parcial" || p === "examen") return "examen";
  return null;
}

// Condiciones de la asignatura (todas opcionales); null = no definido. Devuelve también los problemas de datos.
export function condiciones(asig) {
  const a = asig || {}, faltan = [];
  const c = { examen: { peso: numero(a.peso_examen), minima: numero(a.nota_minima_examen) }, practicas: { peso: numero(a.peso_practicas), minima: numero(a.nota_minima_practicas) } };
  for (const [b, v] of Object.entries(c)) {
    if (v.peso !== null && !(v.peso >= 0 && v.peso <= 1)) { faltan.push("peso_" + b + " no es válido (debe ser una fracción de 0 a 1)"); v.peso = null; }
    if (v.minima !== null && !(v.minima >= 0 && v.minima <= 10)) { faltan.push("nota_minima_" + b + " no es válida (de 0 a 10)"); v.minima = null; }
  }
  if ((c.examen.peso ?? 0) + (c.practicas.peso ?? 0) > 1 + EPS) faltan.push("peso_examen + peso_practicas suman más de 1");
  return { c, problemas: faltan };
}

/**
 * Estado de la nota de una asignatura.
 * @param {object} asignatura  frontmatter de la asignatura (usa peso_examen, peso_practicas, nota_minima_examen, nota_minima_practicas; todos opcionales).
 * @param {object[]} calificaciones  notas `tipo: calificacion` de ESA asignatura (se ignoran las de otra `asignatura` si la asignatura trae `archivo` o `nombre`).
 * @param {object[]} fechas  notas de examenes/ (opcional; se filtran por asignatura igual que las calificaciones); solo se usan las pendientes para avisar de pesos que no cuadran.
 * @param {string} [hoy]  AAAA-MM-DD, para saber qué fechas están pendientes (por defecto, hoy).
 * @returns {{
 *   calculable: boolean, faltan: string[], avisos: {nivel: "alerta"|"info", texto: string}[],
 *   pesoEvaluado: number, pesoRestante: number|null, puntos: number|null, notaActual: number|null,
 *   necesaria: number|null, situacion: "sin-datos"|"incompleto"|"aprobada"|"posible"|"imposible"|"terminada-aprobada"|"terminada-suspensa",
 *   bloques: {examen: object, practicas: object}, escenarios: {nota: number, final: number, aprueba: boolean, motivo: string}[]
 * }}
 * `notaActual` = media ponderada de lo ya evaluado (0–10); `puntos` = lo que ya aportan al final (0–10, = Σ peso·nota);
 * `necesaria` = nota media (0–10) a sacar en TODO lo que queda para llegar a 5 y cumplir las notas mínimas (puede ser > 10 = imposible).
 */
export function estadoNota(asignatura, calificaciones, fechas = [], hoy = null) {
  const nombre = asignatura ? sinEnlace(asignatura.archivo ?? asignatura.nombre) : "";
  const lista = (calificaciones || []).filter((n) => n && (n.tipo === undefined || n.tipo === "calificacion") && (!nombre || !n.asignatura || sinEnlace(n.asignatura) === nombre));
  const { c, problemas } = condiciones(asignatura);
  const faltan = [...problemas], avisos = [];
  const bl = { examen: { ...c.examen, evaluado: 0, puntos: 0 }, practicas: { ...c.practicas, evaluado: 0, puntos: 0 } };
  let W = 0, S = 0, n = 0;

  for (const x of lista) {
    const et = (x.prueba ? String(x.prueba) : "una calificación") + (x.fecha ? " del " + x.fecha : "");
    const max = numero(x.nota_maxima) ?? 10, nota = numero(x.nota), peso = numero(x.peso);
    if (nota === null || !(max > 0) || nota < 0 || nota > max) { faltan.push("la nota de " + et + " no es válida"); continue; }
    if (peso === null || peso < 0 || peso > 1) { faltan.push("el peso de " + et + (peso === null ? " (ponlo en % al apuntarla o en Editar)" : " no es válido: debe estar entre 0 y 100 %")); continue; }
    const v = nota / max * 10, b = bloqueDe(x.prueba);
    W += peso; S += peso * v; n++;
    if (b) { bl[b].evaluado += peso; bl[b].puntos += peso * v; }
  }

  const res = { calculable: false, faltan, avisos, pesoEvaluado: W, pesoRestante: null, puntos: null, notaActual: null, necesaria: null, situacion: "sin-datos", bloques: bl, escenarios: [] };
  if (W > 1 + EPS) faltan.push("los pesos de las calificaciones suman " + Math.round(W * 100) + " % (más del 100 %)");
  if (!lista.length) { res.situacion = "sin-datos"; return res; }
  if (faltan.length) { res.situacion = "incompleto"; return res; }

  const R = Math.max(0, 1 - W);
  res.calculable = true; res.pesoRestante = R < EPS ? 0 : R; res.puntos = S; res.notaActual = W > EPS ? S / W : null;

  // Bloques: media, y qué falta para su nota mínima
  let necesaria = (APROBADO - S) / (R || 1), imposibleBloque = false;
  const notaMin = [];
  for (const [b, v] of Object.entries(bl)) {
    v.media = v.evaluado > EPS ? v.puntos / v.evaluado : null;
    v.pendiente = v.peso !== null ? Math.max(0, v.peso - v.evaluado) : null;
    v.necesaria = null; v.estado = v.minima === null ? "sin-minima" : v.peso === null ? "sin-peso" : "ok";
    const nombreB = b === "examen" ? "examen" : "prácticas";
    if (v.minima !== null && v.peso === null) { avisos.push({ nivel: "alerta", texto: "Hay nota mínima de " + nombreB + " (" + dec(v.minima) + ") pero falta peso_" + b + ": no se puede comprobar si impide aprobar." }); continue; }
    if (v.minima === null || v.peso === null) continue;
    if (v.peso > EPS && v.evaluado > v.peso + EPS) { avisos.push({ nivel: "info", texto: "Ya has evaluado más del peso_" + b + " (" + Math.round(v.evaluado * 100) + " % de " + Math.round(v.peso * 100) + " %): revisa los pesos." }); }
    if (v.pendiente <= EPS) {
      const m = v.peso > EPS ? v.puntos / v.peso : v.media;
      v.media = m ?? v.media;
      if (m !== null && m < v.minima - EPS) { v.estado = "suspensa"; imposibleBloque = true; avisos.push({ nivel: "alerta", texto: "Nota de " + nombreB + " " + dec(m) + " por debajo de la mínima (" + dec(v.minima) + "): no apruebas aunque la media pase de 5." }); }
      else v.estado = "cumplida";
    } else {
      const falta = v.minima * v.peso - v.puntos; // puntos que aún necesita el bloque
      v.necesaria = Math.max(0, falta / v.pendiente);
      v.estado = v.necesaria > 10 + EPS ? "imposible" : "pendiente";
      if (v.estado === "imposible") { imposibleBloque = true; avisos.push({ nivel: "alerta", texto: "Para la nota mínima de " + nombreB + " (" + dec(v.minima) + ") necesitarías más de 10 en lo que queda: no llegas." }); }
      else notaMin.push(v.necesaria);
    }
  }

  if (R <= EPS) {
    res.situacion = S >= APROBADO - EPS && !imposibleBloque ? "terminada-aprobada" : "terminada-suspensa";
    if (S >= APROBADO - EPS && imposibleBloque) avisos.unshift({ nivel: "alerta", texto: "La media (" + dec(S) + ") pasa de 5, pero no cumples la nota mínima: suspensa." });
    res.necesaria = null;
  } else {
    necesaria = Math.max(necesaria, ...notaMin, 0);
    res.necesaria = necesaria;
    res.situacion = imposibleBloque || necesaria > 10 + EPS ? "imposible" : S >= APROBADO - EPS && !notaMin.some((x) => x > 0) ? "aprobada" : "posible";
    if (res.situacion === "aprobada") res.necesaria = 0;
    const m = notaMin.length ? Math.max(...notaMin) : 0, g = (APROBADO - S) / R;
    if (!imposibleBloque && m > g + EPS && m <= 10) avisos.push({ nivel: "alerta", texto: "Aunque la media pase de 5, necesitas al menos " + dec(m) + " en lo que queda por la nota mínima." });
    res.escenarios = [0, 2, 4, 5, 6, 7, 8, 10].map((x) => escenario(x, bl, S, R));
    // Avisos de coherencia con las fechas pendientes (solo informativos)
    const pend = (fechas || []).filter((f) => f && (!nombre || !f.asignatura || sinEnlace(f.asignatura) === nombre) && f.estado !== "hecho" && f.estado !== "hecha" && (!hoy || !f.fecha || String(f.fecha) >= hoy) && numero(f.peso) !== null);
    const sp = pend.reduce((s, f) => s + numero(f.peso), 0);
    if (pend.length && Math.abs(sp - R) > 0.005) avisos.push({ nivel: "info", texto: "Las fechas pendientes suman " + Math.round(sp * 100) + " % y a la asignatura le queda " + Math.round(R * 100) + " %: revisa los pesos." });
  }
  return res;
}

// Si en todo lo que queda saco `x` (0–10): nota final y si apruebo (media ≥ 5 y notas mínimas de cada bloque)
function escenario(x, bl, S, R) {
  const final = S + x * R;
  let motivo = "";
  for (const [b, v] of Object.entries(bl)) {
    if (v.minima === null || v.peso === null) continue;
    const prom = v.peso > EPS ? (v.puntos + x * (v.pendiente ?? 0)) / v.peso : null;
    if (prom !== null && prom < v.minima - EPS) motivo = "no llegas a la nota mínima de " + (b === "examen" ? "examen" : "prácticas") + " (" + dec(prom) + " < " + dec(v.minima) + ")";
  }
  if (!motivo && final < APROBADO - EPS) motivo = "la media no llega a 5";
  return { nota: x, final, aprueba: !motivo, motivo };
}

// Número con coma decimal y como mucho 2 decimales
export const dec = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
