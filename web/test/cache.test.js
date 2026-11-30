// Caché de notas del servidor: se invalida al editar, crear, borrar o renombrar fuera de la web, y el barrido corrige eventos perdidos.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, get, post } = require("./ayuda");

const pregunta = (n, texto) => `---\ntipo: pregunta\nasignatura: "[[A]]"\ntema: "[[T]]"\norigen: "[[raw/x.md]]"\n---\n${texto}\n\n> [!question]- Respuesta\n> r${n}\n`;
// Espera (hasta 5 s) a que /api/data cumpla la condición: el vigilante tarda unos milisegundos en avisar
async function hasta(url, cond, msg) {
  let ult;
  for (let i = 0; i < 50; i++) {
    ult = (await get(url, "/api/data")).json;
    if (cond(ult)) return ult;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(msg + " (la caché no se invalidó)");
}

test("caché: cambios hechos fuera de la web", async (t) => {
  const raiz = vaultTemporal({ "DashBoardTelco/repaso/T - P1.md": pregunta(1, "uno"), "raw/x.md": "# x\n" });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const rep = (...r) => path.join(raiz, "DashBoardTelco", "repaso", ...r);

  await t.test("segunda lectura idéntica", async () => {
    const a = (await get(srv.url, "/api/data")).json, b = (await get(srv.url, "/api/data")).json;
    assert.deepEqual(b.repaso, a.repaso);
    assert.equal(a.repaso[0].texto, "uno");
  });
  await t.test("editar", async () => {
    fs.writeFileSync(rep("T - P1.md"), pregunta(1, "uno editado"));
    const d = await hasta(srv.url, (x) => x.repaso[0]?.texto === "uno editado", "editar");
    assert.equal(d.repaso.length, 1);
  });
  await t.test("crear", async () => {
    fs.writeFileSync(rep("T - P2.md"), pregunta(2, "dos"));
    await hasta(srv.url, (x) => x.repaso.length === 2, "crear");
  });
  await t.test("renombrar", async () => {
    fs.renameSync(rep("T - P2.md"), rep("T - P3.md"));
    const d = await hasta(srv.url, (x) => x.repaso.some((p) => p.archivo === "T - P3"), "renombrar");
    assert.ok(!d.repaso.some((p) => p.archivo === "T - P2"));
  });
  await t.test("borrar", async () => {
    fs.unlinkSync(rep("T - P3.md"));
    await hasta(srv.url, (x) => x.repaso.length === 1, "borrar");
  });
  await t.test("archivo nuevo en raw/ aparece en sinAsignar (índice)", async () => {
    fs.writeFileSync(path.join(raiz, "raw", "nuevo.md"), "# n\n");
    await hasta(srv.url, (x) => x.nSinAsignar === 2, "raw nuevo (recuento)");
    assert.ok((await get(srv.url, "/api/raw")).json.sinAsignar.includes("raw/nuevo.md"));
    fs.unlinkSync(path.join(raiz, "raw", "nuevo.md"));
    await hasta(srv.url, (x) => x.nSinAsignar === 1, "raw borrado (recuento)");
    assert.ok(!(await get(srv.url, "/api/raw")).json.sinAsignar.includes("raw/nuevo.md"));
  });
  await t.test("grafo: una nota nueva con enlace aparece", async () => {
    const antes = (await get(srv.url, "/api/grafo")).json;
    fs.writeFileSync(path.join(raiz, "wiki", "Nueva.md"), "---\ntipo: concepto\n---\n[[Otra cosa]]\n");
    for (let i = 0; i < 50; i++) {
      const g = (await get(srv.url, "/api/grafo")).json;
      if (g.nodos.some((n) => n.id === "wiki/Nueva.md")) return assert.ok(g.nodos.length > antes.nodos.length);
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail("el grafo no se invalidó");
  });
  await t.test("escrituras de la web: crear y eliminar se ven de inmediato", async () => {
    const mtime = (await get(srv.url, "/api/data")).json.repaso.find((p) => p.archivo === "T - P1").mtime;
    const e = await post(srv.url, "/api/eliminar", { carpeta: "repaso", archivo: "T - P1", mtime, forzar: true });
    assert.equal(e.status, 200);
    const d = (await get(srv.url, "/api/data")).json;
    assert.ok(!d.repaso.some((p) => p.archivo === "T - P1"));
    assert.equal(d.papelera, undefined); // la papelera ya no va en /api/data
    assert.equal((await get(srv.url, "/api/papelera")).json.total, 1);
  });
});

test("caché: barrido y versión (sin vigilante)", async (t) => {
  const raiz = vaultTemporal({ "DashBoardTelco/repaso/T - P1.md": pregunta(1, "uno") });
  // vault.js lee DBT_VAULT al cargarse: cada archivo de prueba corre en su propio proceso
  process.env.DBT_VAULT = raiz;
  const vault = require("../server/lib/vault");
  await vault.iniciar();
  const ruta = path.join(raiz, "DashBoardTelco", "repaso", "T - P1.md");

  await t.test("lectura cacheada: misma nota sin releer", () => {
    const a = vault.leerCarpeta("repaso")[0];
    fs.writeFileSync(ruta, pregunta(1, "cambiada a mano")); // sin vigilante ni escribir(): la caché no se entera
    assert.equal(vault.leerCarpeta("repaso")[0].texto, a.texto);
  });
  await t.test("el barrido detecta el cambio perdido y sube la versión", () => {
    const v = vault.version();
    assert.equal(vault.barrer(), 1);
    assert.ok(vault.version() > v);
    assert.equal(vault.leerCarpeta("repaso")[0].texto, "cambiada a mano");
    assert.equal(vault.barrer(), 0);
  });
  await t.test("escribir y crearNota invalidan y suben la versión", () => {
    let v = vault.version();
    vault.escribir(ruta, pregunta(1, "por escribir"));
    assert.ok(vault.version() > v);
    assert.equal(vault.leerCarpeta("repaso")[0].texto, "por escribir");
    v = vault.version();
    vault.crearNota("repaso", "T - P2", pregunta(2, "dos"));
    assert.ok(vault.version() > v);
    assert.equal(vault.leerCarpeta("repaso").length, 2);
  });
  await t.test("borrar y renombrar sin evento: la lista se corrige con readdir", () => {
    fs.renameSync(ruta, path.join(path.dirname(ruta), "T - P9.md"));
    const nombres = vault.leerCarpeta("repaso").map((p) => p.archivo).sort();
    assert.deepEqual(nombres, ["T - P2", "T - P9"]);
    fs.unlinkSync(path.join(path.dirname(ruta), "T - P2.md"));
    assert.deepEqual(vault.leerCarpeta("repaso").map((p) => p.archivo), ["T - P9"]);
  });
  await t.test("el que recibe una nota puede modificarla sin ensuciar la caché", () => {
    vault.leerCarpeta("repaso")[0].recursos = "x";
    assert.equal(vault.leerCarpeta("repaso")[0].recursos, undefined);
  });
  await t.test("seccionDe y rangoSeccion siguen igual con títulos repetidos", () => {
    const l = ["# a", "## Plan semanal", "- [ ] x", "## Otra", "y"];
    assert.deepEqual(vault.rangoSeccion(l, "Plan semanal"), [1, 3]);
    assert.equal(vault.seccionDe(l.join("\n"), "otra"), "y");
  });
});
