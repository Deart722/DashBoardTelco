// U1/U2: cálculo puro de la nota (public/js/lib/nota.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "nota.js")).href);
const cal = (prueba, nota, peso, extra) => ({ tipo: "calificacion", asignatura: "[[A]]", prueba, fecha: "2026-11-01", nota, nota_maxima: 10, peso, ...extra });
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " ≠ " + b);

test("sin calificaciones: sin datos, no calcula", async () => {
  const { estadoNota } = await cargar();
  const r = await estadoNota({ archivo: "A" }, []);
  assert.equal(r.situacion, "sin-datos"); assert.equal(r.calculable, false);
});

test("sin condiciones de asignatura: nota actual, nota necesaria y escenarios", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({ archivo: "A" }, [cal("parcial", 6, 0.3), cal("práctica", 8, 0.2)]);
  assert.equal(r.calculable, true);
  cerca(r.pesoEvaluado, 0.5); cerca(r.puntos, 0.3 * 6 + 0.2 * 8); cerca(r.notaActual, (1.8 + 1.6) / 0.5);
  cerca(r.pesoRestante, 0.5); cerca(r.necesaria, (5 - 3.4) / 0.5); assert.equal(r.situacion, "posible");
  const e = r.escenarios.find((x) => x.nota === 4); cerca(e.final, 3.4 + 2); assert.equal(e.aprueba, true);
  assert.equal(r.escenarios.find((x) => x.nota === 2).aprueba, false);
  assert.deepEqual(r.avisos, []);
});

test("normaliza la nota máxima y acepta peso total", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({}, [cal("examen", 29, 1, { nota_maxima: 60 })]);
  assert.equal(r.situacion, "terminada-suspensa"); cerca(r.puntos, 29 / 6);
  assert.equal(estadoNota({}, [cal("examen", 30, 1, { nota_maxima: 60 })]).situacion, "terminada-aprobada");
  assert.equal(estadoNota({}, [cal("examen", 30, 1, { nota_maxima: 50 })]).situacion, "terminada-aprobada");
});

test("ya aprobada por lo evaluado: necesaria 0; imposible: necesaria > 10", async () => {
  const { estadoNota } = await cargar();
  const a = estadoNota({}, [cal("parcial", 10, 0.6)]);
  assert.equal(a.situacion, "aprobada"); assert.equal(a.necesaria, 0);
  const b = estadoNota({}, [cal("parcial", 1, 0.7)]);
  assert.equal(b.situacion, "imposible"); assert.ok(b.necesaria > 10);
});

test("falta un peso: no calcula y dice qué falta", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({}, [cal("parcial", 6, 0.3), cal("práctica", 8, "")]);
  assert.equal(r.calculable, false); assert.equal(r.situacion, "incompleto");
  assert.equal(r.faltan.length, 1); assert.match(r.faltan[0], /peso de práctica/);
  assert.equal(r.necesaria, null); assert.deepEqual(r.escenarios, []);
});

test("pesos que suman más del 100 %: no calcula", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({}, [cal("parcial", 6, 0.6), cal("práctica", 8, 0.6)]);
  assert.equal(r.calculable, false); assert.match(r.faltan.join(" "), /120 %/);
});

test("nota mínima de examen: media > 5 pero no aprueba", async () => {
  const { estadoNota } = await cargar();
  const asig = { archivo: "A", peso_examen: 0.6, peso_practicas: 0.4, nota_minima_examen: 4 };
  // prácticas hechas (10 → 4 puntos) y examen final 3,8 → media 4 + 0,6·3,8 = 6,28 pero examen < 4
  const r = estadoNota(asig, [cal("práctica", 10, 0.4)]);
  assert.equal(r.necesaria, 4); // 4 por la mínima, pese a que la media pide 1,67
  assert.ok(r.avisos.some((x) => x.nivel === "alerta" && /al menos 4/.test(x.texto)));
  const e = r.escenarios.find((x) => x.nota === 2); assert.equal(e.aprueba, false); assert.match(e.motivo, /mínima de examen/);
  assert.equal(r.escenarios.find((x) => x.nota === 5).aprueba, true);
  // con el examen ya hecho en 3,8
  const t = estadoNota(asig, [cal("práctica", 10, 0.4), cal("examen", 3.8, 0.6)]);
  cerca(t.puntos, 4 + 0.6 * 3.8); assert.equal(t.situacion, "terminada-suspensa");
  assert.ok(t.avisos.some((x) => x.nivel === "alerta" && /no cumples la nota mínima/.test(x.texto)));
  assert.equal(t.bloques.examen.estado, "suspensa");
});

test("nota mínima de prácticas con examen pendiente", async () => {
  const { estadoNota } = await cargar();
  const asig = { peso_examen: 0.5, peso_practicas: 0.5, nota_minima_practicas: 5 };
  const r = estadoNota(asig, [cal("práctica", 3, 0.5)]);
  assert.equal(r.situacion, "imposible");
  assert.ok(r.avisos.some((x) => /por debajo de la mínima/.test(x.texto)));
});

test("mínima sin peso del bloque: avisa de que no se puede comprobar", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({ nota_minima_examen: 4 }, [cal("parcial", 6, 0.4)]);
  assert.equal(r.calculable, true);
  assert.ok(r.avisos.some((x) => /falta peso_examen/.test(x.texto)));
});

test("condiciones inválidas: lo dice en vez de calcular", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({ peso_examen: 0.7, peso_practicas: 0.5 }, [cal("parcial", 6, 0.4)]);
  assert.equal(r.calculable, false); assert.match(r.faltan.join(" "), /suman más de 1/);
});

test("ignora calificaciones de otra asignatura y avisa de fechas que no cuadran", async () => {
  const { estadoNota } = await cargar();
  const r = estadoNota({ archivo: "A" }, [cal("parcial", 6, 0.5), cal("parcial", 1, 0.5, { asignatura: "[[B]]" })], [{ fecha: "2026-12-20", peso: 0.3, estado: "pendiente" }], "2026-11-16");
  cerca(r.pesoEvaluado, 0.5);
  assert.ok(r.avisos.some((x) => x.nivel === "info" && /30 %/.test(x.texto)));
});

test("bloqueDe", async () => {
  const { bloqueDe } = await cargar();
  assert.equal(bloqueDe("práctica"), "practicas"); assert.equal(bloqueDe("Practica"), "practicas");
  assert.equal(bloqueDe("parcial"), "examen"); assert.equal(bloqueDe("examen"), "examen"); assert.equal(bloqueDe("otra"), null);
});
