// Tarea 1: raíz configurable, carpeta «fichas», sus ejercicios y la papelera.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, post, get } = require("./ayuda");

const FICHA = "---\ntipo: ficha\nasignatura: \"[[A]]\"\ntema: \"\"\n---\n# X\n\n## Ejercicios\n- [ ] a\n";

test("anadirALista añade a apuntes: []", async () => {
  const vault = require("../server/lib/vault");
  const r = vault.anadirALista("---\napuntes: []\n---\n", "apuntes", "[[F]]");
  assert.match(r, /apuntes:\n  - "\[\[F\]\]"/);
});

test("servidor con ficha", async (t) => {
  const raiz = vaultTemporal({ "DashBoardTelco/fichas/X.md": FICHA });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());

  await t.test("una ficha expone sus ejercicios", async () => {
    const { json } = await get(srv.url, "/api/ficha?archivo=X");
    assert.equal(json.ejercicios[0].texto, "a");
    assert.equal((await get(srv.url, "/api/data")).json.fichas[0].ejercicios, undefined); // /api/data solo trae los contadores
  });

  await t.test("marcar ejercicio de ficha", async () => {
    const { json } = await get(srv.url, "/api/ficha?archivo=X");
    const e = json.ejercicios[0];
    const viejo = await post(srv.url, "/api/ejercicio/marcar", { carpeta: "fichas", archivo: "X", linea: e.linea, texto: "otro", hecho: true });
    assert.equal(viejo.status, 409);
    const r = await post(srv.url, "/api/ejercicio/marcar", { carpeta: "fichas", archivo: "X", linea: e.linea, texto: e.bruto, hecho: true });
    assert.equal(r.status, 200);
    assert.match(fs.readFileSync(path.join(raiz, "DashBoardTelco/fichas/X.md"), "utf8"), /- \[x\] a/);
  });

  await t.test("eliminar ficha va a la papelera", async () => {
    const { json } = await get(srv.url, "/api/data");
    const r = await post(srv.url, "/api/eliminar", { carpeta: "fichas", archivo: "X", mtime: json.fichas[0].mtime });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.ok(!fs.existsSync(path.join(raiz, "DashBoardTelco/fichas/X.md")));
    assert.ok(fs.readdirSync(path.join(raiz, "DashBoardTelco/papelera")).some((f) => / fichas - X\.md$/.test(f)));
  });
});
