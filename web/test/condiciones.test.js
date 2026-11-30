// U2: condiciones de evaluación opcionales de la asignatura (crear, editar, validar)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, post } = require("./ayuda");

const ASIG = '---\ntipo: asignatura\nnombre: "Algebra"\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\nprofesor: ""\nhoras_semana_plan: 4\n---\n# Algebra\n';

test("crear asignatura: sin condiciones queda vacía; con ellas se validan y guardan", async () => {
  const raiz = vaultTemporal({});
  const s = await arrancar(raiz);
  const ruta = (n) => path.join(raiz, "DashBoardTelco", "asignaturas", n + ".md");
  try {
    let r = await post(s.url, "/api/asignatura", { nombre: "PRUEBA Sola", estado: "cursando" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const t = fs.readFileSync(ruta("PRUEBA Sola"), "utf8");
    for (const k of ["nota_minima_examen", "nota_minima_practicas", "peso_examen", "peso_practicas"]) assert.match(t, new RegExp("\n" + k + ": ?\n"));
    r = await post(s.url, "/api/asignatura", { nombre: "PRUEBA Con", nota_minima_examen: "4", peso_examen: "0.6", peso_practicas: "0.4" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const c = fs.readFileSync(ruta("PRUEBA Con"), "utf8");
    assert.match(c, /\nnota_minima_examen: 4\n/); assert.match(c, /\npeso_examen: 0\.6\n/); assert.match(c, /\npeso_practicas: 0\.4\n/);
    for (const mal of [{ peso_examen: "0.7", peso_practicas: "0.5" }, { nota_minima_examen: "11" }, { peso_examen: "1.5" }, { nota_minima_practicas: "abc" }]) {
      r = await post(s.url, "/api/asignatura", { nombre: "PRUEBA Mal", ...mal });
      assert.equal(r.status, 400, JSON.stringify(mal));
      assert.equal(fs.existsSync(ruta("PRUEBA Mal")), false);
    }
  } finally { await s.parar(); }
});

test("editar asignatura antigua: añade las claves que faltan, valida y conserva el resto", async () => {
  const raiz = vaultTemporal({ "DashBoardTelco/asignaturas/Algebra.md": ASIG });
  const s = await arrancar(raiz);
  const ruta = path.join(raiz, "DashBoardTelco", "asignaturas", "Algebra.md");
  const mt = () => fs.statSync(ruta).mtimeMs;
  try {
    let r = await post(s.url, "/api/editar", { carpeta: "asignaturas", archivo: "Algebra", mtime: mt(), cambios: { peso_examen: 0.7, peso_practicas: 0.5 } });
    assert.equal(r.status, 400); assert.equal(fs.readFileSync(ruta, "utf8"), ASIG);
    r = await post(s.url, "/api/editar", { carpeta: "asignaturas", archivo: "Algebra", mtime: mt(), cambios: { nota_minima_examen: 4, peso_examen: 0.6, peso_practicas: null } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const t = fs.readFileSync(ruta, "utf8");
    assert.ok(t.startsWith(ASIG.slice(0, ASIG.indexOf("\n---\n# Algebra"))));
    assert.match(t, /\nnota_minima_examen: 4\n/); assert.match(t, /\npeso_examen: 0\.6\n/); assert.match(t, /\npeso_practicas:\n/);
    assert.ok(t.endsWith("\n---\n# Algebra\n"));
    // una clave ajena que no existe sigue dando 400
    r = await post(s.url, "/api/editar", { carpeta: "asignaturas", archivo: "Algebra", mtime: mt(), cambios: { inventada: 1 } });
    assert.equal(r.status, 400);
    // sobre la nota ya con pesos: suma con lo existente
    r = await post(s.url, "/api/editar", { carpeta: "asignaturas", archivo: "Algebra", mtime: mt(), cambios: { peso_practicas: 0.5 } });
    assert.equal(r.status, 400);
  } finally { await s.parar(); }
});
