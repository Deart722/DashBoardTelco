// JSON pequeño y condicional: ETag de /api/data, /api/ficha, /api/raw y /api/papelera paginada.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, get, post } = require("./ayuda");

const ficha = (tipoDoc) => `---\ntipo: ficha\ntipo_doc: ${tipoDoc}\nasignatura: "[[A]]"\ntema: "[[A - T1]]"\norigen: "[[raw/A/x.md]]"\n---\n## Ejercicios\n- [x] Hecho uno [[raw/A/x.md]]\n- [ ] Pendiente dos\n`;

test("api condicional", async (t) => {
  const papelera = {};
  for (let i = 0; i < 3; i++) papelera[`DashBoardTelco/papelera/2026-01-0${i + 1} 100000 repaso - P${i}.md`] = "---\ntipo: pregunta\n---\nx\n";
  const raiz = vaultTemporal({ "DashBoardTelco/fichas/A - teoria.md": ficha("teoria"), "DashBoardTelco/fichas/A - ex.md": ficha("examen"), "raw/A/x.md": "# x\n", "raw/A/y.md": "# y\n", ...papelera });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const pedir = (cab = {}) => fetch(srv.url + "/api/data", { headers: cab });

  await t.test("ETag y 304", async () => {
    await (await pedir()).text(); await new Promise((k) => setTimeout(k, 500)); // calentar: al arrancar el vigilante puede mover la versión una vez
    const r = await pedir(), tag = r.headers.get("etag"), d = await r.json();
    assert.ok(tag);
    assert.equal(d.papelera, undefined); assert.equal(d.raw, undefined); assert.equal(d.sinAsignar, undefined);
    assert.equal(typeof d.nSinAsignar, "number");
    const r2 = await pedir({ "If-None-Match": tag });
    assert.equal(r2.status, 304);
    assert.equal(await r2.text(), "");
    assert.equal((await pedir({ "If-None-Match": '"otro"' })).status, 200);
    // un cambio en una nota cambia el ETag
    fs.writeFileSync(path.join(raiz, "DashBoardTelco", "repaso", "Q.md"), "---\ntipo: pregunta\n---\nq\n");
    let nuevo = tag;
    for (let i = 0; i < 50 && nuevo === tag; i++) { await new Promise((k) => setTimeout(k, 100)); nuevo = (await pedir()).headers.get("etag"); }
    assert.notEqual(nuevo, tag);
  });
  await t.test("fichas: solo contadores (salvo exámenes) y detalle en /api/ficha", async () => {
    const d = (await get(srv.url, "/api/data")).json;
    const teo = d.fichas.find((f) => f.archivo === "A - teoria"), ex = d.fichas.find((f) => f.archivo === "A - ex");
    assert.equal(teo.ejercicios, undefined);
    assert.deepEqual([teo.nEjercicios, teo.nHechos], [2, 1]);
    assert.equal(ex.ejercicios.length, 2); // las fichas de examen conservan los ejercicios
    const j = (await get(srv.url, "/api/ficha?archivo=" + encodeURIComponent("A - teoria"))).json;
    assert.equal(j.ejercicios.length, 2);
    assert.equal(j.ejercicios[0].recursos[0].ruta, "raw/A/x.md");
    assert.equal((await get(srv.url, "/api/ficha?archivo=" + encodeURIComponent("../../etc/x"))).status, 404);
    assert.equal((await get(srv.url, "/api/ficha")).status, 404);
  });
  await t.test("/api/raw", async () => {
    const j = (await get(srv.url, "/api/raw")).json;
    assert.deepEqual(j.raw, ["raw/A/x.md", "raw/A/y.md"]);
    assert.ok(j.sinAsignar.includes("raw/A/y.md"));
  });
  await t.test("/api/papelera paginada", async () => {
    const a = (await get(srv.url, "/api/papelera?tam=2")).json;
    assert.deepEqual([a.total, a.paginas, a.pagina, a.items.length], [3, 2, 0, 2]);
    const b = (await get(srv.url, "/api/papelera?tam=2&pagina=9")).json;
    assert.deepEqual([b.pagina, b.items.length], [1, 1]);
    assert.equal((await post(srv.url, "/api/papelera", {})).status, 404);
  });
});
