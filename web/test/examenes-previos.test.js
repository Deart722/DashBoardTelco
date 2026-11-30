// U13: exámenes anteriores desde las fichas tipo_doc: examen.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "examenes-previos.js")).href);
const fi = (archivo, asig, tema, origen, tipo_doc, ej) => ({ tipo: "ficha", archivo, asignatura: "[[" + asig + "]]", tema: "[[" + tema + "]]", origen: "[[raw/" + asig + "/" + origen + "]]", tipo_doc, ejercicios: ej.map((h) => ({ hecho: h })) });

test("cursoDe", async () => {
  const { cursoDe } = await cargar();
  assert.equal(cursoDe("Examen_2020-21.pdf"), "2020/21");
  assert.equal(cursoDe("Problemas_Tema_1_20_21.pdf"), "2020/21");
  assert.equal(cursoDe("Final_2019.pdf"), "2019");
  assert.equal(cursoDe("T1_clase_2_2627.pdf"), "Sin año");
  assert.equal(cursoDe("Tema_12_15.pdf"), "Sin año"); // 12_15 no son cursos consecutivos
  assert.equal(cursoDe(undefined), "Sin año");
});

const d = { fichas: [
  fi("A - ex19", "A", "A - T1", "Examen_2019.pdf", "examen", [true, false]),
  fi("A - ex21", "A", "A - T2", "Examen_2021-22.pdf", "examen", [false, false, true]),
  fi("A - ex21b", "A", "A - T1", "Parcial_2021-22.pdf", "examen", [true]),
  fi("A - teo", "A", "A - T1", "Teoria.pdf", "teoria", [true]),
  fi("B - ex", "B", "B - T1", "Final.pdf", "examen", []),
] };

test("agrupa por asignatura y curso (reciente primero) y cuenta ejercicios", async () => {
  const { examenesAnteriores } = await cargar();
  const r = examenesAnteriores(d);
  assert.deepEqual(r.map((x) => x.asignatura), ["A", "B"]);
  assert.deepEqual(r[0].cursos.map((c) => c.curso), ["2021/22", "2019"]);
  assert.deepEqual(r[0].cursos[0].fichas.map((f) => f.ficha.archivo), ["A - ex21", "A - ex21b"]);
  assert.equal(r[0].total, 6); assert.equal(r[0].hechos, 3);
  assert.equal(r[1].total, 0); assert.equal(r[1].cursos[0].curso, "Sin año");
});

test("previosDeFecha: por temas o por asignatura", async () => {
  const { previosDeFecha } = await cargar();
  assert.deepEqual(previosDeFecha(d, "A", ["A - T1"]), { fichas: 2, ejercicios: 3, hechos: 2 });
  assert.deepEqual(previosDeFecha(d, "A", []), { fichas: 3, ejercicios: 6, hechos: 3 });
  assert.deepEqual(previosDeFecha(d, "Z", []), { fichas: 0, ejercicios: 0, hechos: 0 });
});

test("sin fichas devuelve lista vacía", async () => {
  const { examenesAnteriores } = await cargar();
  assert.deepEqual(examenesAnteriores({}), []);
});
