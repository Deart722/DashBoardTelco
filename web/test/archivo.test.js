// Archivado de cursos por marca (estado: archivada): /api/data lo excluye salvo ?archivo=1, el ETag distingue los modos y nada se mueve.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, foto, arrancar, get, post } = require("./ayuda");

const asig = (estado, extra = "") => `---\ntipo: asignatura\nnombre: "x"\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: ${estado}\nprofesor: "P"\nhoras_semana_plan: 4\n${extra}---\n# x\n`;
const tema = (a) => `---\ntipo: tema\nasignatura: "[[${a}]]"\nnumero: 1\napuntes: []\narchivos: ["[[raw/${a}/t.md]]"]\nflojo: false\n---\n# t\n`;
const sesion = (a) => `---\ntipo: sesion\nfecha: 2026-11-01\nasignatura: "[[${a}]]"\ntema: ""\nminutos: 30\npomodoros: 1\n---\n`;
const pregunta = (a) => `---\ntipo: pregunta\nasignatura: "[[${a}]]"\ntema: "[[T]]"\norigen: "[[raw/${a}/t.md]]"\n---\nq\n\n> [!question]- Respuesta\n> r\n`;
const D = "DashBoardTelco/";

test("archivar: excluye por defecto, ?archivo=1 incluye, ETag por modo, restaurar y 409", async (t) => {
  const raiz = vaultTemporal({
    [D + "asignaturas/Vieja.md"]: asig("archivada", 'curso_academico: "2025-26"\n'), [D + "asignaturas/Nueva.md"]: asig("cursando"),
    [D + "temas/Vieja - T1.md"]: tema("Vieja"), [D + "temas/Nueva - T1.md"]: tema("Nueva"),
    [D + "sesiones/s1.md"]: sesion("Vieja"), [D + "sesiones/s2.md"]: sesion("Nueva"),
    [D + "repaso/Vieja - P1.md"]: pregunta("Vieja"), [D + "repaso/Nueva - P1.md"]: pregunta("Nueva"),
    "raw/Vieja/t.md": "# t\n", "raw/Nueva/t.md": "# t\n",
  });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const rawAntes = foto(path.join(raiz, "raw"));

  const norm = (await get(srv.url, "/api/data")).json, todo = (await get(srv.url, "/api/data?archivo=1")).json;
  assert.deepEqual(norm.asignaturas.map((a) => a.archivo), ["Nueva"]);
  assert.equal(norm.temas.length, 1); assert.equal(norm.sesiones.length, 1); assert.equal(norm.repaso.length, 1);
  assert.equal(norm.nArchivadas, 1); assert.equal(norm.ocultos, undefined);
  assert.equal(norm.nSinAsignar, 0, "los archivos enlazados por temas archivados no pasan a «Sin asignar»");
  assert.deepEqual(todo.asignaturas.map((a) => a.archivo).sort(), ["Nueva", "Vieja"]);
  assert.equal(todo.temas.length, 2); assert.equal(todo.sesiones.length, 2); assert.equal(todo.repaso.length, 2);
  assert.equal(todo.asignaturas.find((a) => a.archivo === "Vieja").curso_academico, "2025-26");

  await t.test("ETag distinto por modo y 304 propio", async () => {
    const a = await fetch(srv.url + "/api/data"), b = await fetch(srv.url + "/api/data?archivo=1");
    const ea = a.headers.get("etag"), eb = b.headers.get("etag");
    assert.notEqual(ea, eb);
    assert.equal((await fetch(srv.url + "/api/data", { headers: { "If-None-Match": ea } })).status, 304);
    assert.equal((await fetch(srv.url + "/api/data?archivo=1", { headers: { "If-None-Match": eb } })).status, 304);
    assert.equal((await fetch(srv.url + "/api/data", { headers: { "If-None-Match": eb } })).status, 200);
    assert.equal((await fetch(srv.url + "/api/data?archivo=1", { headers: { "If-None-Match": ea } })).status, 200);
  });

  await t.test("archivar y restaurar reescriben solo estado y curso_academico", async () => {
    const ruta = path.join(raiz, D, "asignaturas", "Nueva.md");
    const antes = fs.readFileSync(ruta, "utf8");
    const mt = (await get(srv.url, "/api/data?archivo=1")).json.asignaturas.find((a) => a.archivo === "Nueva").mtime;
    assert.equal((await post(srv.url, "/api/archivar", { archivo: "Nueva", mtime: mt - 1000, archivar: true })).status, 409);
    assert.equal((await post(srv.url, "/api/archivar", { archivo: "Nueva", mtime: mt, archivar: true, curso_academico: "2026" })).status, 400);
    const r = await post(srv.url, "/api/archivar", { archivo: "Nueva", mtime: mt, archivar: true, curso_academico: "2026-27" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const despues = fs.readFileSync(ruta, "utf8");
    assert.equal(despues, antes.replace("estado: cursando", "estado: archivada").replace("horas_semana_plan: 4\n", 'horas_semana_plan: 4\ncurso_academico: "2026-27"\n'));
    assert.equal((await get(srv.url, "/api/data")).json.asignaturas.length, 0);
    const mt2 = (await get(srv.url, "/api/data?archivo=1")).json.asignaturas.find((a) => a.archivo === "Nueva").mtime;
    assert.equal((await post(srv.url, "/api/archivar", { archivo: "Nueva", mtime: mt2, archivar: false })).status, 200);
    assert.equal((await get(srv.url, "/api/data")).json.asignaturas.map((a) => a.archivo).join(), "Nueva");
    assert.match(fs.readFileSync(ruta, "utf8"), /estado: aprobada/);
  });

  await t.test("crear asignatura: curso académico, 409 con sugerencia, sin escribir en raw", async () => {
    const c = await post(srv.url, "/api/asignatura", { nombre: "Otra", curso: 1, cuatrimestre: 1, creditos: 6, estado: "cursando", curso_academico: "2026-27" });
    assert.equal(c.status, 200, JSON.stringify(c.json));
    assert.match(fs.readFileSync(path.join(raiz, D, "asignaturas", "Otra.md"), "utf8"), /curso_academico: "2026-27"/);
    const d = await post(srv.url, "/api/asignatura", { nombre: "Otra", curso: 1, cuatrimestre: 1, creditos: 6, curso_academico: "2027-28" });
    assert.equal(d.status, 409); assert.match(d.json.error, /Otra 2027-28/);
    assert.equal((await post(srv.url, "/api/asignatura", { nombre: "Mala", curso_academico: "26" })).status, 400);
    assert.equal(foto(path.join(raiz, "raw")), rawAntes);
  });
});
