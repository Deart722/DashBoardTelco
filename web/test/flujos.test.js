// Flujos de GitHub Actions: Pages (repositorio público) y plantilla «panel» (repositorio de notas).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const PAGES = path.join(__dirname, "..", "..", ".github", "workflows", "pages.yml");
const PANEL = path.join(__dirname, "..", "remoto", "panel.yml");

async function leer(ruta) {
  const yaml = await import("../public/vendor/js-yaml/js-yaml.mjs");
  const texto = fs.readFileSync(ruta, "utf8");
  return { texto, doc: yaml.load(texto) };
}
// js-yaml (YAML 1.2 core) deja «on» como cadena; por si acaso se admite también true
const disparadores = (doc) => doc.on ?? doc[true];
const pasos = (doc) => Object.values(doc.jobs).flatMap((j) => j.steps);

test("panel.yml tiene concurrency panel sin cancelar, permisos contents write y no usa secrets", async () => {
  const { texto, doc } = await leer(PANEL);
  assert.deepEqual(doc.concurrency, { group: "panel", "cancel-in-progress": false });
  assert.deepEqual(doc.permissions, { contents: "write" });
  const on = disparadores(doc);
  assert.deepEqual(on.push.branches, ["main"]);
  assert.ok("workflow_dispatch" in on);
  assert.ok(!/secrets\./.test(texto), "no debe referenciar secrets.*");
  const runs = pasos(doc).map((p) => p.run || "");
  assert.ok(runs.some((r) => /sleep 45/.test(r)));
  assert.ok(runs.some((r) => /node herramienta\/web\/tools\/construir-panel\.js --vault notas --salida panel/.test(r)));
  assert.ok(runs.some((r) => /git push --force/.test(r) && /HEAD:panel/.test(r)));
  const usos = pasos(doc).filter((p) => p.uses);
  assert.ok(usos.some((p) => p.uses === "actions/checkout@v4" && p.with.path === "notas"));
  assert.ok(usos.some((p) => p.uses === "actions/checkout@v4" && p.with.path === "herramienta" && p.with.repository === "Deart722/DashBoardTelco"));
  const herr = usos.find((p) => p.with.path === "herramienta");
  assert.equal(herr.with.ref, "${{ vars.DBT_HERRAMIENTA_REF || 'main' }}", "la ref de la herramienta es configurable (variable del repositorio) y por defecto main");
  assert.ok(usos.some((p) => p.uses === "actions/setup-node@v4" && String(p.with["node-version"]) === "24"));
});

test("ningún paso hace echo ni cat de archivos de notas", async () => {
  const { texto, doc } = await leer(PANEL);
  for (const p of pasos(doc)) {
    const run = p.run || "";
    assert.ok(!/\bcat\b/.test(run), "sin cat: " + run);
    assert.ok(!/set -x|xtrace/.test(run), "sin set -x");
    for (const linea of run.split("\n")) {
      if (/\becho\b/.test(linea)) assert.ok(!/notas|\.md|\$\(/.test(linea), "echo sospechoso: " + linea);
    }
  }
  assert.ok(!/\bcat\b/.test(texto));
});

test("pages.yml solo publica web/public", async () => {
  const { doc } = await leer(PAGES);
  assert.deepEqual(doc.permissions, { contents: "read", pages: "write", "id-token": "write" });
  assert.equal(doc.concurrency.group, "pages");
  assert.deepEqual(disparadores(doc).push.branches, ["main"]);
  const usos = pasos(doc).filter((p) => p.uses);
  const subida = usos.find((p) => p.uses === "actions/upload-pages-artifact@v3");
  assert.equal(subida.with.path, "web/public");
  assert.ok(usos.some((p) => p.uses === "actions/deploy-pages@v4"));
  assert.equal(usos.filter((p) => /upload-pages-artifact/.test(p.uses)).length, 1);
});
