// Examen antiguo: qué PDFs de raw/ son exámenes, cuáles traen la solución, cuál proponer y dónde está su solución.
// Todo puro, sin DOM ni red (la vista es views/examen-antiguo.js).
import { nombreDe } from "./formato.js";
import { cursoDe } from "./examenes-previos.js";

const sinAcentos = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Ruta de un enlace «[[raw/…|alias]]» (nombreDe se queda solo con el nombre)
const rutaDe = (v) => String(Array.isArray(v) ? v[0] : v ?? "").replace(/^\s*\[\[|\]\]\s*$/g, "").split("|")[0].trim();
const base = (ruta) => String(ruta ?? "").split("/").pop();
const carpeta = (ruta) => String(ruta ?? "").split("/").slice(0, -1).join("/");
const asigDe = (ruta) => String(ruta ?? "").split("/")[1] || "";
const separado = (s) => sinAcentos(s).replace(/\.pdf$/i, "").replace(/[_\-.()[\],]+/g, " ");

const ES_EXAMEN = /examen|parcial|final|ordinari|extraordinari|problemas p\d/;
// Lo que no es un examen aunque lo parezca: calendarios, chuletas, avisos de convocatoria, instrucciones, notas, laboratorio liberado…
const NO_EXAMEN = /calendario|chuleta|resumen|apuntes|formulario|guia|guide|apendice|tutorial|test|convocatoria|instrucciones|calificacion|liberado|revision/;
// «sol» solo como palabra (no «Consola»); «solución», «resuelto», «corregido»… también pegados («_CONSOLUCION_»)
const SOLUCION = /(^|[^a-z])sol([^a-z]|$)|solucion|resuelt[oa]|resolucion|correg|correccion/;
const PALABRAS_FUERA = /(^| )(sol|soluciones|solucion|resuelt[oa]s?|resolucion|correg[a-z]*|correccion|ing|english)(?= |$)/g;

// ¿El nombre o la carpeta dicen que es un examen (y el nombre no es un calendario, una chuleta…)?
export const esCandidata = (ruta) => /\.pdf$/i.test(String(ruta)) && ES_EXAMEN.test(separado(ruta)) && !NO_EXAMEN.test(separado(base(ruta)));
// ¿Trae la solución? «sol», «solución», «resuelto», «resolución», «corregido» como palabra, en el nombre o en la carpeta
export const traeSolucion = (ruta) => SOLUCION.test(separado(ruta));
export const esIngles = (ruta) => /english/.test(sinAcentos(base(ruta))) || /(^| )ing( |$)/.test(separado(base(ruta)));

// Nombre normalizado sin marcas de solución ni de idioma ni separadores: une un examen con su solución y su versión inglesa
export const clave = (ruta) => separado(base(ruta)).replace(/english/g, " ").replace(PALABRAS_FUERA, " ").replace(PALABRAS_FUERA, " ").replace(/\s+/g, "");

// Un examen por clave: se queda la versión española y, si la hay, la que no trae la solución; las demás van en `alternativas`.
export function candidatos(d, asignatura) {
  const grupos = new Map();
  for (const f of d.fichas || []) {
    if (f.tipo !== "ficha" || nombreDe(f.asignatura) !== asignatura) continue;
    const ruta = rutaDe(f.origen);
    const examen = esCandidata(ruta) || (String(f.tipo_doc ?? "").toLowerCase() === "examen" && /\.pdf$/i.test(ruta) && !NO_EXAMEN.test(separado(base(ruta))));
    if (!examen) continue;
    // /api/data solo trae el texto de los ejercicios de las fichas de examen; las demás, sus contadores
    const ej = f.ejercicios;
    const hechos = Array.isArray(ej) ? ej.filter((e) => e.hecho).length : Number(f.nHechos) || 0, total = Array.isArray(ej) ? ej.length : Number(f.nEjercicios) || 0;
    const x = { ficha: f, ruta, curso: cursoDe(base(ruta)) !== "Sin año" ? cursoDe(base(ruta)) : cursoDe(ruta), hechos, total, conSolucion: traeSolucion(ruta), ingles: esIngles(ruta), alternativas: [] };
    const k = clave(ruta);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(x);
  }
  return [...grupos.values()].map((g) => {
    g.sort((a, b) => a.ingles - b.ingles || a.conSolucion - b.conSolucion || a.ruta.localeCompare(b.ruta, "es"));
    return { ...g[0], alternativas: g.slice(1).map((y) => y.ruta) };
  });
}

const reciente = (c) => (c === "Sin año" ? "" : String(c ?? ""));
// Propuesta: primero sin solución dentro; luego en español; luego menos ejercicios marcados; luego el curso más reciente
export function proponer(lista) {
  if (!lista || !lista.length) return null;
  return [...lista].sort((a, b) => a.conSolucion - b.conSolucion || !!a.ingles - !!b.ingles || a.hechos - b.hechos || reciente(b.curso).localeCompare(reciente(a.curso)))[0];
}

const anios = (s) => new Set(sinAcentos(s).match(/20\d{2}/g) || []);
function convocatorias(s) {
  const t = separado(s), out = new Set();
  for (const m of ["enero", "junio", "julio"]) if (t.includes(m)) out.add(m);
  if (/extraordinari/.test(t)) out.add("extra"); else if (/ordinari/.test(t)) out.add("ord");
  if (/parcial ?1|(^| )p1( |$)|primer parcial/.test(t)) out.add("p1");
  if (/parcial ?2|(^| )p2( |$)|segundo parcial/.test(t)) out.add("p2");
  return out;
}
const comparten = (a, b) => [...a].some((x) => b.has(x));

// PDFs de solución de la misma asignatura para un examen: primero por clave igual; si no hay, mismo año y convocatoria.
// Los de la misma carpeta van primero.
export function solucionDe(ruta, rawLista) {
  const a = asigDe(ruta), k = clave(ruta), dir = carpeta(ruta);
  const sols = (rawLista || []).filter((r) => r !== ruta && asigDe(r) === a && /\.pdf$/i.test(r) && traeSolucion(r));
  let elegidas = sols.filter((r) => clave(r) === k);
  if (!elegidas.length) {
    const an = anios(base(ruta)), cv = convocatorias(base(ruta));
    if (an.size && cv.size) elegidas = sols.filter((r) => comparten(an, anios(base(r))) && comparten(cv, convocatorias(base(r))));
  }
  return elegidas.map((r, i) => [r, i]).sort((x, y) => (carpeta(y[0]) === dir) - (carpeta(x[0]) === dir) || x[1] - y[1]).map((x) => x[0]);
}
