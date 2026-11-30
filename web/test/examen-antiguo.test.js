// Examen antiguo: candidatos, marca de solución, idioma, propuesta y emparejado de la solución (lib/examen-antiguo.js, puro).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "examen-antiguo.js")).href);
const ficha = (origen, extra = {}) => ({ tipo: "ficha", archivo: "F " + origen, asignatura: "[[Señales y sistemas]]", origen: "[[" + origen + "]]", tipo_doc: "ejercicios", ejercicios: [], ...extra });
const S = "raw/Señales y sistemas/Moodle/Problemas de examen resueltos/";

test("esCandidata", async () => {
  const { esCandidata } = await cargar();
  for (const r of ["raw/Electromagnetismo/Moodle/Exámenes anteriores/Exámenes 2020_21/Examen ordinario.pdf", S + "problemas_p2_Ene25_SOL.pdf", "raw/Introducción al análisis de circuitos/Moodle/Exámenes con solución (parcial 1)/Octubre 2025.pdf"]) assert.equal(esCandidata(r), true, r);
  for (const r of ["raw/Señales y sistemas/Moodle/Presentación de la asignatura e instrucciones/Calendario_Examenes_26_27.pdf", "raw/Análisis y diseño de software/Wuolah/Chuleta-ADSW-1-parcial.pdf", "raw/Análisis y diseño de software/Moodle/General/Resumen primer parcial.pdf"]) assert.equal(esCandidata(r), false, r);
});

test("traeSolucion solo con la palabra entera", async () => {
  const { traeSolucion } = await cargar();
  for (const r of [S + "problemas_p2_Ene25_SOL.pdf", "raw/Algebra/Moodle/Soluciones de exámenes de cursos anteriores/x.pdf", "raw/I/Moodle/General/Resolución del Primer Parcial del 30 de octubre.pdf", "raw/E/Moodle/Exámenes anteriores/Enero2022_solución.pdf"]) assert.equal(traeSolucion(r), true, r);
  for (const r of ["raw/E/Moodle/Exámenes 2020_21/Examen ordinario.pdf", "raw/E/Moodle/Exámenes/Consola.pdf"]) assert.equal(traeSolucion(r), false, r);
});

test("esIngles", async () => {
  const { esIngles } = await cargar();
  assert.equal(esIngles(S + "problemas_p2_Ene25_Ing_SOL.pdf"), true);
  assert.equal(esIngles("raw/E/Moodle/Exámenes 2019_20/OrdinarioEnglish2019_2020.pdf"), true);
  assert.equal(esIngles("raw/E/Moodle/Exámenes 2019_20/Examen2020_Ordinario_Enero.pdf"), false);
});

test("candidatos agrupa la versión inglesa con la española", async () => {
  const { candidatos } = await cargar();
  const d = { fichas: [ficha(S + "problemas_p2_Ene25_SOL.pdf"), ficha(S + "problemas_p2_Ene25_Ing_SOL.pdf"), ficha(S + "problemas_p2_Ene24_Ing_SOL.pdf"), ficha("raw/Señales y sistemas/Moodle/Diapositivas/Capitulo 1.pdf"), ficha("raw/Otra/Moodle/Exámenes/Parcial 2024.pdf", { asignatura: "[[Otra]]" })] };
  const c = candidatos(d, "Señales y sistemas");
  assert.equal(c.length, 2);
  const e25 = c.find((x) => x.ruta.includes("Ene25"));
  assert.equal(e25.ruta, S + "problemas_p2_Ene25_SOL.pdf");
  assert.deepEqual(e25.alternativas, [S + "problemas_p2_Ene25_Ing_SOL.pdf"]);
  assert.equal(e25.conSolucion, true);
  const e24 = c.find((x) => x.ruta.includes("Ene24"));
  assert.equal(e24.ingles, true, "si solo hay inglesa, la entrada es la inglesa");
});

test("candidatos cuenta hechos y total y toma el curso del nombre", async () => {
  const { candidatos } = await cargar();
  const d = { fichas: [ficha("raw/Señales y sistemas/Moodle/Exámenes/Parcial 2023-24.pdf", { ejercicios: [{ hecho: true }, { hecho: false }, { hecho: true }] })] };
  const [x] = candidatos(d, "Señales y sistemas");
  assert.equal(x.hechos, 2); assert.equal(x.total, 3); assert.equal(x.curso, "2023/24"); assert.equal(x.conSolucion, false);
});

test("proponer: primero sin solución, luego menos hechos, luego más reciente", async () => {
  const { proponer } = await cargar();
  const a = { conSolucion: false, hechos: 3, total: 5, curso: "2019" }, b = { conSolucion: true, hechos: 0, total: 5, curso: "2025" }, c = { conSolucion: false, hechos: 0, total: 5, curso: "2018" }, e = { conSolucion: false, hechos: 0, total: 5, curso: "2020/21" };
  assert.equal(proponer([a, b, c]), c);
  assert.equal(proponer([a, b, c, e]), e);
  assert.equal(proponer([b]), b);
  assert.equal(proponer([]), null);
});

test("solucionDe: por clave, la misma carpeta primero", async () => {
  const { solucionDe } = await cargar();
  const raw = ["raw/A/Moodle/Exámenes/Parcial 1 2024 SOLUCION.pdf", "raw/A/Moodle/Otra/Parcial 1 2024_sol.pdf", "raw/A/Moodle/Exámenes/Parcial 2 2024 SOLUCION.pdf", "raw/A/Moodle/Exámenes/Parcial 1 2024.pdf", "raw/B/Moodle/Parcial 1 2024 SOLUCION.pdf"];
  assert.deepEqual(solucionDe("raw/A/Moodle/Exámenes/Parcial 1 2024.pdf", raw), ["raw/A/Moodle/Exámenes/Parcial 1 2024 SOLUCION.pdf", "raw/A/Moodle/Otra/Parcial 1 2024_sol.pdf"]);
  assert.deepEqual(solucionDe("raw/A/Moodle/Exámenes/Parcial 3 2019.pdf", raw), []);
});

test("solucionDe: si no hay clave igual, mismo año y convocatoria", async () => {
  const { solucionDe } = await cargar();
  const raw = ["raw/E/Moodle/Soluciones/Solucion_Enero_2021.pdf", "raw/E/Moodle/Soluciones/Solucion_Junio_2021.pdf"];
  assert.deepEqual(solucionDe("raw/E/Moodle/Exámenes 2020_21/Examen Enero 2021 ordinario.pdf", raw), ["raw/E/Moodle/Soluciones/Solucion_Enero_2021.pdf"]);
});

test("datos reales: solución pegada, avisos de convocatoria y laboratorio", async () => {
  const { traeSolucion, esCandidata } = await cargar();
  assert.equal(traeSolucion("raw/I/Moodle/Examenes INEL 2024-2025/INEL - Parcial ABRIL 2025_CONSOLUCION_ESP.pdf"), true);
  assert.equal(esCandidata("raw/Análisis vectorial/Moodle/Curso académico 2025-26/2026AVEC(1jul)-Convocatoria.pdf"), false);
  assert.equal(esCandidata("raw/Análisis vectorial/Moodle/Curso académico 2025-26/Instrucciones examen extraordinario AVEC.pdf"), false);
  assert.equal(esCandidata("raw/EINB/Moodle/Organización (Curso 26-27)/EINB - Laboratorio Liberado 7-9-2026 - Final.pdf"), false);
  assert.equal(esCandidata("raw/EINB/Moodle/Práctica 3/Operational_Amplifiers_Selection_Guide_2011-2012__FINAL.pdf"), false);
});

test("proponer prefiere la versión española aunque no se agrupe", async () => {
  const { proponer } = await cargar();
  const ing = { conSolucion: true, ingles: true, hechos: 0, total: 3, curso: "2026" }, es = { conSolucion: true, ingles: false, hechos: 0, total: 3, curso: "2025" };
  assert.equal(proponer([ing, es]), es);
});

test("candidatos usa nEjercicios/nHechos si la ficha no trae sus ejercicios (no es de tipo examen)", async () => {
  const { candidatos } = await cargar();
  const d = { fichas: [ficha(S + "problemas_p2_Ene25_SOL.pdf", { ejercicios: undefined, nEjercicios: 4, nHechos: 1 })] };
  const [x] = candidatos(d, "Señales y sistemas");
  assert.equal(x.total, 4); assert.equal(x.hechos, 1);
});
