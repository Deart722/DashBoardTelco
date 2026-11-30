// P7 (#14): escritura atómica de notas existentes (temporal en la misma carpeta + rename).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { escribir } = require("../server/lib/vault");

const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), "dbt-escribir-"));

test("escribir reemplaza el contenido y no deja temporales", () => {
  const dir = carpeta();
  try {
    const ruta = path.join(dir, "N.md");
    fs.writeFileSync(ruta, "viejo");
    escribir(ruta, "nuevo\n");
    assert.equal(fs.readFileSync(ruta, "utf8"), "nuevo\n");
    assert.deepEqual(fs.readdirSync(dir), ["N.md"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("fallo a mitad de escritura: original intacto y sin temporales", () => {
  const dir = carpeta(), w = fs.writeFileSync;
  try {
    const ruta = path.join(dir, "N.md");
    fs.writeFileSync(ruta, "original");
    fs.writeFileSync = (p, t, o) => { w(p, String(t).slice(0, 2), o); throw new Error("disco lleno"); };
    try { assert.throws(() => escribir(ruta, "contenido nuevo largo"), /disco lleno/); } finally { fs.writeFileSync = w; }
    assert.equal(fs.readFileSync(ruta, "utf8"), "original");
    assert.deepEqual(fs.readdirSync(dir), ["N.md"]);
  } finally { fs.writeFileSync = w; fs.rmSync(dir, { recursive: true, force: true }); }
});

test("fallo al renombrar: original intacto y sin temporales", () => {
  const dir = carpeta(), r = fs.renameSync;
  try {
    const ruta = path.join(dir, "N.md");
    fs.writeFileSync(ruta, "original");
    fs.renameSync = () => { throw new Error("bloqueado"); };
    try { assert.throws(() => escribir(ruta, "nuevo"), /bloqueado/); } finally { fs.renameSync = r; }
    assert.equal(fs.readFileSync(ruta, "utf8"), "original");
    assert.deepEqual(fs.readdirSync(dir), ["N.md"]);
  } finally { fs.renameSync = r; fs.rmSync(dir, { recursive: true, force: true }); }
});
