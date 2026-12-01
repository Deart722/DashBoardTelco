// Núcleo compartido: frontmatter (separar, reescribir, anadirALista) y ErrorNota.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const NUCLEO = path.join(__dirname, "..", "public", "js", "nucleo");
const { reescribir, anadirALista, separar } = require(path.join(NUCLEO, "frontmatter.js"));
const { ErrorNota, CAMBIO } = require(path.join(NUCLEO, "error.js"));

test("reescribir conserva orden, cuerpo y CRLF", () => {
  const e = "---\r\ntipo: tema\r\nnumero: 1\r\nflojo: false\r\nfecha: 2026-01-02\r\n---\r\n# T\r\ncuerpo\r\n";
  const s = reescribir(e, { flojo: true });
  assert.equal(s, e.replace("flojo: false", "flojo: true"));
  assert.ok(s.includes("\r\n") && !/[^\r]\n/.test(s));
});

test("reescribir con anadir añade al final del frontmatter", () => {
  const e = "---\ntipo: tema\n---\n# T\n";
  assert.equal(reescribir(e, { flojo: true }, true), "---\ntipo: tema\nflojo: true\n---\n# T\n");
});

test("clave ausente sin anadir lanza ErrorNota 400", () => {
  assert.throws(() => reescribir("---\ntipo: tema\n---\n", { flojo: true }), (e) => e instanceof ErrorNota && e.estado === 400 && e.message === "La clave «flojo» no está en la nota.");
  assert.throws(() => reescribir("sin cabecera", { a: 1 }), (e) => e instanceof ErrorNota && e.estado === 400);
});

test("anadirALista añade a una lista vacía []", () => {
  const s = anadirALista("---\ntipo: tema\narchivos: []\n---\ncuerpo\n", "archivos", "[[x]]");
  assert.equal(s, "---\ntipo: tema\narchivos:\n  - \"[[x]]\"\n---\ncuerpo\n");
  assert.deepEqual(separar(s).fm.archivos, ["[[x]]"]);
});

test("CAMBIO", () => assert.equal(CAMBIO, "La nota cambió; recarga."));
