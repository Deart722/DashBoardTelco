// Nivel de preparación de un tema, un examen o una asignatura, a partir de las notas (solo lectura).
// Cada tema vale 0–100 %, a partes iguales:
//   - 1/3 apuntes: el campo `apuntes` del tema enlaza al menos una nota de wiki/ que existe. Un PDF o una foto
//     en `archivos` se muestra como apunte, pero no cuenta aquí: la wiki es lo que prueba que el tema está trabajado.
//   - 1/3 ejercicios: proporción de casillas marcadas en su sección «## Ejercicios». Sin ejercicios, 0.
//   - 1/3 preguntas: proporción de sus preguntas de repaso acertadas la última vez (`ultimo: acierto`;
//     las antiguas, sin `ultimo`, con intervalo > 1). Sin preguntas, 0.
// Un examen o una asignatura es la media de sus temas.
import { nombreDe } from "./formato.js";

const lista = (v) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]).map(nombreDe).filter(Boolean);

// ¿Se acertó la última vez? Las preguntas anteriores a `ultimo` se juzgan por su intervalo.
export const acertada = (p) => (p.ultimo === "acierto" || p.ultimo === "fallo" ? p.ultimo === "acierto" : Number(p.intervalo) > 1);
export const fallada = (p) => p.ultimo === "fallo";

// Destinos de los enlaces [[…]] de un campo del frontmatter (sin alias ni #ancla)
const destinos = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).flatMap((x) => [...String(x).matchAll(/\[\[([^\]\n]+)\]\]/g)].map((m) => m[1].split("|")[0].split("#")[0].trim()));

// Notas de wiki/ que existen y enlaza el campo `apuntes` del tema (no `archivos`)
export function apuntesWiki(t) {
  const propios = new Set(destinos(t.apuntes));
  return (t.recursos?.apuntes || []).filter((a) => a.ruta && a.ruta.startsWith("wiki/") && propios.has(a.nombre));
}

const HECHO = Object.freeze({ hecho: true }), PENDIENTE = Object.freeze({ hecho: false });

// Memoizado por objeto de datos y fecha: los datos se sustituyen enteros en cada carga, así que no se queda nada viejo. El resultado no se debe modificar.
const memo = new WeakMap();
export function prepararTemas(d, hoy) {
  let porHoy = memo.get(d);
  if (!porHoy) memo.set(d, (porHoy = new Map()));
  if (!porHoy.has(hoy)) porHoy.set(hoy, calcularTemas(d, hoy));
  return porHoy.get(hoy);
}

const agrupar = (xs, clave) => { const m = new Map(); for (const x of xs) { const k = clave(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); } return m; };

function calcularTemas(d, hoy) {
  // Un solo pase: preguntas y fichas por tema (antes se filtraba la lista entera por cada tema)
  const preguntasDe = agrupar(d.repaso.filter((p) => p.tipo === "pregunta"), (p) => nombreDe(p.tema));
  const fichasDe = agrupar((d.fichas || []).filter((f) => f.tipo === "ficha"), (f) => nombreDe(f.tema));
  const porTema = new Map();
  for (const t of d.temas.filter((x) => x.tipo === "tema")) {
    const apuntes = t.recursos?.apuntes || [];
    // Ejercicios del tema más los de las fichas de ese tema (se marcan igual desde la web; el detalle de las fichas se pide con leerFicha)
    const fichas = (fichasDe.get(t.archivo) || [])
      .map((f) => ({ archivo: f.archivo, total: f.nEjercicios ?? (f.ejercicios || []).length, hechos: f.nHechos ?? (f.ejercicios || []).filter((e) => e.hecho).length }));
    // /api/data no lleva el texto de los ejercicios de las fichas, solo sus contadores: cada uno cuenta como una casilla sin texto
    const deFicha = fichas.flatMap((f) => [...Array(f.hechos).fill(HECHO), ...Array(f.total - f.hechos).fill(PENDIENTE)]);
    const ejercicios = [...(t.recursos?.ejercicios || (t.ejercicios || [])), ...deFicha];
    const ps = [...(preguntasDe.get(t.archivo) || [])].sort((a, b) => String(a.proximo_repaso).localeCompare(String(b.proximo_repaso)));
    const acertadas = ps.filter(acertada).length, falladas = ps.filter(fallada).length;
    const hechos = ejercicios.filter((e) => e.hecho).length;
    const apuntesOk = apuntes.filter((a) => a.ruta), conWiki = apuntesWiki(t);
    const partes = [conWiki.length ? 1 : 0, ejercicios.length ? hechos / ejercicios.length : 0, ps.length ? acertadas / ps.length : 0];
    const flojo = t.flojo === true;
    // Por qué conviene reforzar el tema: marcado como flojo o con preguntas falladas la última vez
    const motivos = [flojo ? "tema marcado como flojo" : null, falladas ? falladas + (falladas === 1 ? " pregunta fallada" : " preguntas falladas") : null].filter(Boolean);
    porTema.set(t.archivo, {
      tema: t, asignatura: nombreDe(t.asignatura), apuntes, apuntesOk, apuntesWiki: conWiki, faltan: apuntes.filter((a) => !a.ruta),
      ejercicios, hechos, fichas, lista: ps, preguntas: ps.length, acertadas, falladas,
      vencidas: ps.filter((p) => p.proximo_repaso && p.proximo_repaso <= hoy).length, flojo, motivos,
      pct: partes.reduce((s, x) => s + x, 0) / 3,
    });
  }
  return porTema;
}

const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x.pct, 0) / xs.length : null);
const vacioTema = (n) => ({ tema: { archivo: n }, falta: true, apuntes: [], apuntesOk: [], apuntesWiki: [], faltan: [], ejercicios: [], hechos: 0, fichas: [], lista: [], preguntas: 0, acertadas: 0, falladas: 0, vencidas: 0, flojo: false, motivos: [], pct: 0 });

// Temas que cuenta una fecha (examen, entrega, práctica o laboratorio): los de su campo «temas».
// Sin temas no hay preparación por temas: se mide por su plan semanal.
export function temasDeExamen(e, porTema) {
  return lista(e.temas).map((n) => porTema.get(n) || vacioTema(n));
}

export const prepExamen = (e, porTema) => media(temasDeExamen(e, porTema));
export const prepAsignatura = (a, porTema) => {
  const ts = [...porTema.values()].filter((t) => t.asignatura === a);
  const suma = (k) => ts.reduce((s, t) => s + t[k], 0);
  return { pct: media(ts), temas: ts.length, conApuntes: ts.filter((t) => t.apuntesWiki.length).length,
    ejercicios: ts.reduce((s, t) => s + t.ejercicios.length, 0), hechos: suma("hechos"), preguntas: suma("preguntas"), acertadas: suma("acertadas") };
};

// Con muchas asignaturas «cursando» abrirlas todas pinta miles de nodos: pasado el límite solo se abren las del curso/cuatrimestre más reciente, y ninguna si siguen siendo demasiadas.
export const MAX_ABIERTAS = 8;
export function abiertasPorDefecto(asigs) {
  const cur = asigs.filter((a) => a.estado === "cursando");
  if (cur.length <= MAX_ABIERTAS) return { abrir: cur.map((a) => a.archivo), recortado: false };
  const clave = (a) => (Number(a.curso) || 0) * 10 + (Number(a.cuatrimestre) || 0), max = Math.max(...cur.map(clave));
  const rec = cur.filter((a) => clave(a) === max);
  return { abrir: rec.length <= MAX_ABIERTAS ? rec.map((a) => a.archivo) : [], recortado: true, total: cur.length };
}
