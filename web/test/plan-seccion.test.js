// #15: el plan semanal solo cuenta las casillas de «## Plan semanal», no las de otras secciones de la nota.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, post, get } = require("./ayuda");

const CAB = '---\ntipo: examen\nasignatura: "[[Algebra]]"\nfecha: 2030-01-10\npeso: 0.5\ntemas: []\narchivos: []\nestado: pendiente\n---\n# Parcial\n\n';
const CON = CAB + "- [ ] Antes del plan\n\n## Plan semanal\n- [ ] Dentro [sem:: 2030-01-07]\n- [x] Hecha [sem:: 2030-01-14]\n\n## Notas\n- [ ] Despues del plan\n";
const SIN = CAB + "## Notas\n- [ ] Suelta\n";

test("plan: solo cuentan las casillas de ## Plan semanal", async (t) => {
  const raiz = vaultTemporal({ "DashBoardTelco/examenes/Con.md": CON, "DashBoardTelco/examenes/Sin.md": SIN });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const ruta = path.join(raiz, "DashBoardTelco", "examenes", "Con.md");
  const datos = async (n) => (await get(srv.url, "/api/data")).json.examenes.find((e) => e.archivo === n);

  await t.test("fuera de la sección se ignoran; dentro se cuentan", async () => {
    const e = await datos("Con");
    assert.deepEqual(e.plan.map((p) => [p.texto, p.hecho]), [["Dentro", false], ["Hecha", true]]);
  });

  await t.test("sin la sección, el plan queda vacío", async () => {
    assert.deepEqual((await datos("Sin")).plan, []);
  });

  await t.test("marcar una casilla del plan funciona", async () => {
    const e = await datos("Con"), p = e.plan[0];
    const r = await post(srv.url, "/api/plan/marcar", { archivo: "Con", mtime: e.mtime, linea: p.linea, texto: p.bruto, hecho: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(fs.readFileSync(ruta, "utf8"), /- \[x\] Dentro/);
  });

  await t.test("marcar una casilla fuera de la sección da 409 y no escribe", async () => {
    const antes = fs.readFileSync(ruta, "utf8"), lineas = antes.split("\n");
    for (const texto of ["Antes del plan", "Despues del plan"]) {
      const linea = lineas.findIndex((l) => l.endsWith(texto)), mtime = (await datos("Con")).mtime;
      const r = await post(srv.url, "/api/plan/marcar", { archivo: "Con", mtime, linea, texto, hecho: true });
      assert.equal(r.status, 409, texto);
      assert.equal(fs.readFileSync(ruta, "utf8"), antes);
    }
  });

  await t.test("añadir tarea cae dentro de la sección", async () => {
    const e = await datos("Con");
    const r = await post(srv.url, "/api/plan/tarea", { archivo: "Con", mtime: e.mtime, texto: "Nueva", sem: "2030-01-07" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual((await datos("Con")).plan.map((p) => p.texto), ["Dentro", "Hecha", "Nueva"]);
  });
});
