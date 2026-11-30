// U3: fechas que vencen en 7 días y las vencidas aún pendientes.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "vence.js")).href);
const f = (archivo, fecha, extra) => ({ tipo: "entrega", archivo, fecha, estado: "pendiente", ...extra });

test("incluye vencidas pendientes y hasta hoy+7; excluye hechas, lejanas y otros tipos", async () => {
  const { calcularVence } = await cargar();
  const r = calcularVence([
    f("vencida", "2026-11-15"), f("hoy", "2026-11-16"), f("limite", "2026-11-23"), f("lejos", "2026-11-24"),
    f("hecha", "2026-11-17", { estado: "hecha" }), f("sesion", "2026-11-17", { tipo: "sesion" }), { tipo: "examen", archivo: "sinfecha", estado: "pendiente" },
  ], "2026-11-16");
  assert.deepEqual(r.map((x) => x.e.archivo), ["vencida", "hoy", "limite"]);
  assert.deepEqual(r.map((x) => x.dias), [-1, 0, 7]);
  assert.deepEqual(r.map((x) => x.vencida), [true, false, false]);
});

test("orden por fecha y hora; preparación, plan y archivos", async () => {
  const { calcularVence } = await cargar();
  const ex = [
    f("b", "2026-11-18", { hora: "16:00" }),
    f("a", "2026-11-18", { hora: "09:00", plan: [{ hecho: true }, { hecho: false }], recursos: { archivos: [{ ruta: "raw/x.pdf" }, { ruta: null }] } }),
    f("c", "2026-11-17"),
  ];
  const r = calcularVence(ex, "2026-11-16", (e) => (e.archivo === "a" ? 0.5 : null));
  assert.deepEqual(r.map((x) => x.e.archivo), ["c", "a", "b"]);
  const a = r[1];
  assert.equal(a.prep, 0.5); assert.deepEqual(a.plan, { hechas: 1, total: 2 });
  assert.equal(a.archivos, 1); assert.equal(a.faltan, 1);
  assert.equal(r[0].prep, null); assert.equal(r[0].archivos, 0);
});

test("sin datos devuelve lista vacía", async () => {
  const { calcularVence } = await cargar();
  assert.deepEqual(calcularVence(undefined, "2026-11-16"), []);
  assert.deepEqual(calcularVence([], "2026-11-16"), []);
});
