// U4: carga por semana mirando adelante.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "carga-semanas.js")).href);
const f = (archivo, fecha, extra) => ({ tipo: "entrega", archivo, fecha, estado: "pendiente", ...extra });
const HOY = "2026-11-16"; // lunes

test("reparte las fechas pendientes por semana, sin vencidas ni hechas ni lejanas", async () => {
  const { cargaSemanas } = await cargar();
  const r = cargaSemanas([f("a", "2026-11-15"), f("b", "2026-11-16"), f("c", "2026-11-22"), f("d", "2026-11-23"), f("e", "2026-11-24", { estado: "hecha" }), f("f", "2027-02-01")], [], HOY, 3);
  assert.deepEqual(r.map((s) => s.lunes), ["2026-11-16", "2026-11-23", "2026-11-30"]);
  assert.deepEqual(r.map((s) => s.fechas.map((e) => e.archivo)), [["b", "c"], ["d"], []]);
  assert.equal(r[0].actual, true); assert.equal(r[1].actual, false);
});

test("en la semana actual solo cuentan las fechas desde hoy", async () => {
  const { cargaSemanas } = await cargar();
  const r = cargaSemanas([f("pasada", "2026-11-17")], [], "2026-11-18", 1);
  assert.equal(r[0].fechas.length, 0);
});

test("pico con 2 o más fechas y aviso en lenguaje natural", async () => {
  const { cargaSemanas, resumenTipos } = await cargar();
  const r = cargaSemanas([f("a", "2026-11-17"), f("b", "2026-11-18"), f("c", "2026-11-19", { tipo: "examen" }), f("d", "2026-11-25")], [], HOY, 2);
  assert.equal(r[0].pico, true); assert.equal(r[0].aviso, "Semana cargada: 1 examen y 2 entregas");
  assert.equal(r[1].pico, false); assert.equal(r[1].aviso, "");
  assert.equal(resumenTipos([{ tipo: "practica" }, { tipo: "laboratorio" }, { tipo: "examen" }]), "1 examen, 1 práctica y 1 laboratorio");
  assert.equal(resumenTipos([]), "");
});

test("peso, casillas del plan y horas planificadas", async () => {
  const { cargaSemanas } = await cargar();
  const ex = [f("a", "2026-11-17", { peso: 0.2, plan: [{ sem: "2026-11-16", hecho: true }, { sem: "2026-11-16", hecho: false }, { sem: "2026-11-23", hecho: false }] }), f("b", "2026-11-18", { peso: "" })];
  const asig = [{ estado: "cursando", horas_semana_plan: 6 }, { estado: "cursando", horas_semana_plan: "4" }, { estado: "aprobada", horas_semana_plan: 9 }];
  const r = cargaSemanas(ex, asig, HOY, 2);
  assert.equal(r[0].peso, 0.2); assert.equal(r[0].sinPeso, 1);
  assert.deepEqual(r[0].tareas, { hechas: 1, total: 2 }); assert.deepEqual(r[1].tareas, { hechas: 0, total: 1 });
  assert.equal(r[0].horas, 10);
});

test("sin datos devuelve semanas vacías", async () => {
  const { cargaSemanas } = await cargar();
  const r = cargaSemanas(undefined, undefined, HOY, 2);
  assert.equal(r.length, 2); assert.equal(r[0].fechas.length, 0); assert.equal(r[0].horas, 0);
});
