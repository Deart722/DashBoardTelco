// U8: avance de entregables y su servidor (lectura, marcar, añadir, plantilla por tipo).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

test("avanceEntregables", async () => {
  const { avanceEntregables } = await import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "entregables.js")).href);
  assert.deepEqual(avanceEntregables({ entregables: [{ hecho: true, texto: "A" }, { hecho: false, texto: "B" }] }), { total: 2, hechos: 1, faltan: ["B"], completo: false });
  assert.equal(avanceEntregables({ entregables: [{ hecho: true, texto: "A" }] }).completo, true);
  assert.deepEqual(avanceEntregables({}), { total: 0, hechos: 0, faltan: [], completo: false });
});

const fs = require("node:fs");
const { vaultTemporal, arrancar, post, get } = require("./ayuda");
const ASIG = '---\ntipo: asignatura\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\n---\n# Algebra\n';
const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

test("servidor: plantilla por tipo, marcar y añadir entregables", async (t) => {
  const raiz = vaultTemporal({ "DashBoardTelco/asignaturas/Algebra.md": ASIG });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const fecha = ymd(new Date(Date.now() + 10 * 864e5));
  const datos = async (n) => (await get(srv.url, "/api/data")).json.examenes.find((e) => e.archivo === n);
  for (const tipo of ["practica", "examen"]) assert.equal((await post(srv.url, "/api/examen", { asignatura: "Algebra", tipo, nombre: tipo, fecha, peso: "" })).status, 200);
  const nP = "practica - Algebra - " + fecha, nE = "examen - Algebra - " + fecha;

  await t.test("la práctica trae casillas; el examen no", async () => {
    assert.deepEqual((await datos(nP)).entregables.map((x) => x.texto), ["Enunciado leído", "Código", "Informe", "Subido al aula"]);
    assert.deepEqual((await datos(nE)).entregables, []);
    assert.ok((await datos(nP)).plan.length >= 1); // el plan semanal no se mezcla con los entregables
    assert.ok((await datos(nP)).plan.every((p) => !/Código/.test(p.texto)));
  });

  await t.test("marcar un entregable cambia solo su línea", async () => {
    const x = (await datos(nP)).entregables[1];
    const r = await post(srv.url, "/api/ejercicio/marcar", { carpeta: "examenes", archivo: nP, linea: x.linea, texto: x.bruto, hecho: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(fs.readFileSync(path.join(raiz, "DashBoardTelco", "examenes", nP + ".md"), "utf8"), /- \[x\] Código/);
  });

  await t.test("marcar una casilla del plan con la ruta de entregables da 409", async () => {
    const p = (await datos(nP)).plan[0];
    const r = await post(srv.url, "/api/ejercicio/marcar", { carpeta: "examenes", archivo: nP, linea: p.linea, texto: p.bruto, hecho: true });
    assert.equal(r.status, 409);
  });

  await t.test("añadir: funciona, exige texto y da 409 si cambió la nota", async () => {
    const e = await datos(nP);
    assert.equal((await post(srv.url, "/api/entregable/anadir", { archivo: nP, mtime: e.mtime, texto: "  Memoria  en PDF " })).status, 200);
    assert.equal((await datos(nP)).entregables.at(-1).texto, "Memoria en PDF");
    assert.equal((await post(srv.url, "/api/entregable/anadir", { archivo: nP, mtime: e.mtime, texto: "x" })).status, 409);
    assert.equal((await post(srv.url, "/api/entregable/anadir", { archivo: nP, mtime: (await datos(nP)).mtime, texto: " " })).status, 400);
  });

  await t.test("añadir en una nota sin la sección la crea", async () => {
    const e = await datos(nE);
    assert.equal((await post(srv.url, "/api/entregable/anadir", { archivo: nE, mtime: e.mtime, texto: "Algo" })).status, 200);
    assert.deepEqual((await datos(nE)).entregables.map((x) => x.texto), ["Algo"]);
  });
});
