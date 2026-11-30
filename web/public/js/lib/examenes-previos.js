// Exámenes anteriores (U13): fichas con `tipo_doc: examen` agrupadas por asignatura y curso, con sus ejercicios contados. Función pura, sin DOM.
import { nombreDe } from "./formato.js";

// Curso o año que sale del nombre del archivo de origen o de la ficha: «2020-21», «20_21» → «2020/21»; «2019» → «2019»; si no hay, «Sin año».
export function cursoDe(nombre) {
  const s = String(nombre ?? "");
  let m = s.match(/(?<!\d)(20\d{2})[_\/-](\d{2})(?!\d)/);
  if (m) return m[1] + "/" + m[2];
  m = s.match(/(?<!\d)(\d{2})[_-](\d{2})(?!\d)/);
  if (m && Number(m[2]) === (Number(m[1]) + 1) % 100) return "20" + m[1] + "/" + m[2];
  m = s.match(/(?<!\d)(20\d{2})(?!\d)/);
  return m ? m[1] : "Sin año";
}

const esExamen = (f) => f.tipo === "ficha" && String(f.tipo_doc ?? "").toLowerCase() === "examen";

// Devuelve [{ asignatura, total, hechos, cursos: [{ curso, fichas: [{ ficha, tema, ejercicios, hechos }] }] }], asignaturas por orden alfabético y cursos del más reciente al más antiguo.
export function examenesAnteriores(d) {
  const por = new Map();
  for (const f of (d.fichas || []).filter(esExamen)) {
    const a = nombreDe(f.asignatura) || "Sin asignatura", ej = f.ejercicios || [];
    const curso = cursoDe(nombreDe(f.origen).split("/").pop() || f.archivo);
    if (!por.has(a)) por.set(a, new Map());
    const cs = por.get(a);
    if (!cs.has(curso)) cs.set(curso, []);
    cs.get(curso).push({ ficha: f, tema: nombreDe(f.tema), ejercicios: ej.length, hechos: ej.filter((e) => e.hecho).length });
  }
  return [...por].sort((x, y) => x[0].localeCompare(y[0], "es")).map(([asignatura, cs]) => {
    const cursos = [...cs].sort((x, y) => y[0].localeCompare(x[0])).map(([curso, fichas]) => ({ curso, fichas: fichas.sort((x, y) => x.ficha.archivo.localeCompare(y.ficha.archivo, "es")) }));
    const todas = cursos.flatMap((c) => c.fichas);
    return { asignatura, total: todas.reduce((t, x) => t + x.ejercicios, 0), hechos: todas.reduce((t, x) => t + x.hechos, 0), cursos };
  });
}

// Ejercicios de exámenes anteriores que cuentan para una fecha: los de sus temas o, si no tiene temas, los de su asignatura.
// temas: nombres de los temas de la fecha ([] = todos los de la asignatura).
export function previosDeFecha(d, asignatura, temas = []) {
  const fichas = (d.fichas || []).filter((f) => esExamen(f) && nombreDe(f.asignatura) === asignatura && (!temas.length || temas.includes(nombreDe(f.tema))));
  const ej = fichas.flatMap((f) => f.ejercicios || []);
  return { fichas: fichas.length, ejercicios: ej.length, hechos: ej.filter((e) => e.hecho).length };
}
