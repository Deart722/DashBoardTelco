// Borrado definitivo desde la Papelera: una nota (/api/papelera/borrar) o todas (/api/papelera/vaciar).
// Solo toca archivos de DashBoardTelco/papelera/, exige confirmar:true y vaciar comprueba el total que veía la web.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, foto, arrancar, get, post } = require("./ayuda");

const P = "DashBoardTelco/papelera/";
const nota = "---\ntipo: pregunta\n---\nx\n";

test("papelera: borrar una nota, vaciar y protecciones", async (t) => {
  const raiz = vaultTemporal({
    [P + "2026-01-01 100000 repaso - P1.md"]: nota,
    [P + "2026-01-02 100000 repaso - P2.md"]: nota,
    [P + "2026-01-03 100000 temas - T1.md"]: nota,
    "DashBoardTelco/repaso/Viva.md": nota,
    "raw/A/x.md": "# x\n",
  });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const rawAntes = foto(path.join(raiz, "raw"));
  const dir = path.join(raiz, P);
  const enPapelera = () => fs.readdirSync(dir).filter((f) => f.endsWith(".md")).length;

  await t.test("borrar exige confirmar y que la nota esté en la papelera", async () => {
    assert.equal((await post(srv.url, "/api/papelera/borrar", { archivo: "2026-01-01 100000 repaso - P1" })).status, 400);
    assert.equal((await post(srv.url, "/api/papelera/borrar", { archivo: "no existe", confirmar: true })).status, 404);
    assert.equal((await post(srv.url, "/api/papelera/borrar", { archivo: "../repaso/Viva", confirmar: true })).status, 404);
    assert.equal(enPapelera(), 3);
    assert.ok(fs.existsSync(path.join(raiz, "DashBoardTelco/repaso/Viva.md")));
  });

  await t.test("sin X-DBT no se borra (403)", async () => {
    const r = await fetch(srv.url + "/api/papelera/borrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archivo: "2026-01-01 100000 repaso - P1", confirmar: true }) });
    assert.equal(r.status, 403);
    assert.equal(enPapelera(), 3);
  });

  await t.test("borrar una nota la quita del disco", async () => {
    const r = await post(srv.url, "/api/papelera/borrar", { archivo: "2026-01-01 100000 repaso - P1", confirmar: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.ok(!fs.existsSync(path.join(dir, "2026-01-01 100000 repaso - P1.md")));
    assert.equal((await get(srv.url, "/api/papelera")).json.total, 2);
  });

  await t.test("vaciar con un total desfasado da 409 y no borra nada", async () => {
    assert.equal((await post(srv.url, "/api/papelera/vaciar", { total: 2 })).status, 400);
    assert.equal((await post(srv.url, "/api/papelera/vaciar", { total: 5, confirmar: true })).status, 409);
    assert.equal(enPapelera(), 2);
  });

  await t.test("vaciar borra todo lo de la papelera y nada más", async () => {
    const r = await post(srv.url, "/api/papelera/vaciar", { total: 2, confirmar: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(enPapelera(), 0);
    assert.ok(fs.existsSync(path.join(raiz, "DashBoardTelco/repaso/Viva.md")));
    assert.deepEqual(foto(path.join(raiz, "raw")), rawAntes);
    assert.equal((await post(srv.url, "/api/papelera/vaciar", { total: 0, confirmar: true })).status, 200);
  });
});
