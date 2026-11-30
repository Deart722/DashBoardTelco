// U11: resumen semanal y mensual.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "periodo.js")).href);
const HOY = "2026-11-18"; // miércoles

test("periodos: semana y mes, también en enero y en febrero bisiesto", async () => {
  const { periodos } = await cargar();
  const p = Object.fromEntries(periodos(HOY).map((x) => [x.id, x]));
  assert.deepEqual([p["semana-pasada"].desde, p["semana-pasada"].hasta], ["2026-11-09", "2026-11-15"]);
  assert.deepEqual([p["esta-semana"].desde, p["esta-semana"].hasta], ["2026-11-16", "2026-11-22"]);
  assert.deepEqual([p["mes-pasado"].desde, p["mes-pasado"].hasta], ["2026-10-01", "2026-10-31"]);
  assert.deepEqual([p["este-mes"].desde, p["este-mes"].hasta], ["2026-11-01", "2026-11-30"]);
  const e = Object.fromEntries(periodos("2027-01-05").map((x) => [x.id, x]));
  assert.deepEqual([e["mes-pasado"].desde, e["mes-pasado"].hasta], ["2026-12-01", "2026-12-31"]);
  assert.equal(Object.fromEntries(periodos("2028-03-01").map((x) => [x.id, x]))["mes-pasado"].hasta, "2028-02-29");
});

test("fechaRespuesta = proximo_repaso - intervalo, solo con ultimo", async () => {
  const { fechaRespuesta } = await cargar();
  assert.equal(fechaRespuesta({ ultimo: "acierto", proximo_repaso: "2026-11-21", intervalo: 3 }), "2026-11-18");
  assert.equal(fechaRespuesta({ ultimo: "", proximo_repaso: "2026-11-21", intervalo: 3 }), null);
  assert.equal(fechaRespuesta({ ultimo: "fallo", proximo_repaso: "2026-11-19", intervalo: 1 }), "2026-11-18");
});

test("resumen: horas por asignatura, preguntas, plan, notas y lo que queda", async () => {
  const { resumenPeriodo } = await cargar();
  const d = {
    sesiones: [{ tipo: "sesion", fecha: "2026-11-10", asignatura: "[[A]]", minutos: 90, pomodoros: 3 }, { tipo: "sesion", fecha: "2026-11-10", asignatura: "[[B]]", minutos: 30 }, { tipo: "sesion", fecha: "2026-11-12", asignatura: "[[A]]", minutos: "30" }, { tipo: "sesion", fecha: "2026-11-17", asignatura: "[[A]]", minutos: 60 }],
    repaso: [{ tipo: "pregunta", ultimo: "acierto", proximo_repaso: "2026-11-13", intervalo: 3 }, { tipo: "pregunta", ultimo: "fallo", proximo_repaso: "2026-11-11", intervalo: 1 }, { tipo: "pregunta", ultimo: "", proximo_repaso: "2026-11-10", intervalo: 1 }],
    examenes: [
      { tipo: "entrega", archivo: "e1", fecha: "2026-11-20", estado: "pendiente", plan: [{ sem: "2026-11-09", hecho: true }, { sem: "2026-11-09", hecho: false }, { sem: "2026-11-16", hecho: false }] },
      { tipo: "examen", archivo: "e2", fecha: "2026-11-30", estado: "pendiente" }, { tipo: "examen", archivo: "e3", fecha: "2026-11-20", estado: "hecha" }, { tipo: "examen", archivo: "e4", fecha: "2026-11-12", estado: "pendiente" },
    ],
    notas: [{ tipo: "calificacion", fecha: "2026-11-11", nota: 6 }, { tipo: "calificacion", fecha: "2026-10-01" }],
  };
  const r = resumenPeriodo(d, { desde: "2026-11-09", hasta: "2026-11-15" }, HOY);
  assert.equal(r.horas, 2.5); assert.equal(r.sesiones, 3); assert.equal(r.dias, 2); assert.equal(r.pomodoros, 3);
  assert.deepEqual(r.porAsignatura, [{ asignatura: "A", horas: 2 }, { asignatura: "B", horas: 0.5 }]);
  assert.deepEqual(r.preguntas, { respondidas: 2, aciertos: 1, pct: 0.5 });
  assert.deepEqual(r.plan, { hechas: 1, total: 2 }); assert.equal(r.pendientesPlan, 1);
  assert.equal(r.calificaciones.length, 1);
  assert.deepEqual(r.proximas.map((e) => e.archivo), ["e1"]); // el periodo ya acabó: se mira desde hoy, 18–24 nov
  assert.equal(r.vencidas, 1); assert.equal(r.sinDatos, false);
});

test("periodo sin datos o futuro", async () => {
  const { resumenPeriodo } = await cargar();
  const r = resumenPeriodo({}, { desde: "2026-11-23", hasta: "2026-11-29" }, HOY);
  assert.equal(r.sinDatos, true); assert.equal(r.futuro, true); assert.equal(r.horas, 0); assert.equal(r.preguntas.pct, null);
});
