// Esc-G: recorte de limpio() y enlaces ambiguos por nombre.
const test = require("node:test");
const assert = require("node:assert/strict");
const { limpio } = require("../server/lib/util");
const { vaultTemporal } = require("./ayuda");

test("limpio recorta a 80 sin romper nombres normales", () => {
  assert.equal(limpio("Algebra - Tema_1_Logica"), "Algebra - Tema_1_Logica");
  assert.equal(limpio("a".repeat(80)), "a".repeat(80));
  assert.equal(limpio("a".repeat(200)).length, 80);
  assert.equal(limpio("a".repeat(79) + " b"), "a".repeat(79)); // sin espacio final
  assert.equal(limpio("a".repeat(79) + ".b"), "a".repeat(79)); // sin punto final
  assert.equal(limpio('  x/y:"z"  '), "xyz");
  assert.equal(limpio(null), "");
});

test("ambiguos lista nombres repetidos y resolver no cambia", () => {
  const raiz = vaultTemporal({ "wiki/Duplicada.md": "---\ntipo: concepto\n---\n", "output/Duplicada.md": "x", "wiki/Unica.md": "x" });
  process.env.DBT_VAULT = raiz;
  const enlaces = require("../server/lib/enlaces");
  const idx = enlaces.indexar();
  const amb = enlaces.ambiguos(idx);
  assert.deepEqual(amb.map((x) => x.nombre), ["duplicada"]);
  assert.deepEqual(amb[0].rutas, ["output/Duplicada.md", "wiki/Duplicada.md"]);
  assert.equal(enlaces.resolver("Duplicada", idx), "output/Duplicada.md"); // sigue la primera alfabética
  assert.equal(enlaces.resolver("wiki/Duplicada", idx), "wiki/Duplicada.md");
  assert.equal(enlaces.resolver("Unica", idx), "wiki/Unica.md");
});
