// Tarea 2: motores de extracción (pdftotext + pdf.js), combinados página a página.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { combinar, extraerPaginas, huella, necesitaPdfjs } = require("../server/lib/pdf");
const { SIN_RAW } = require("./ayuda");

const RAW = path.resolve(__dirname, "..", "..", "..", "raw"); // solo lectura
const CONJUNTOS = path.join(RAW, "Algebra", "Tema_2_Conjuntos.pdf");
const BCD = path.join(RAW, "Electrónica digital", "Apuntes BCD.pdf");

test("combinar elige el texto más largo por página", () => {
  const r = combinar(["a ".repeat(25), ""], ["", "x ".repeat(25)]);
  assert.deepEqual(r.paginas.map((p) => [p.n, p.motor]), [[1, "pdftotext"], [2, "pdfjs"]]);
  assert.deepEqual(r.imagen, []);
});

test("combinar solo usa pdf.js en páginas pobres de pdftotext", () => {
  const r = combinar(["bien ".repeat(25)], ["mas ".repeat(60)]);
  assert.equal(r.paginas[0].motor, "pdftotext");
});

test("combinar marca página imagen", () => {
  const r = combinar(["a b c", "d e f"], ["a b c", "d e f"]);
  assert.deepEqual(r.imagen, [1, 2]);
});

test("combinar con motor ausente", () => {
  const b = ["uno ".repeat(30), "dos ".repeat(30)];
  const r = combinar(null, b);
  assert.deepEqual(r.paginas.map((p) => p.motor), ["pdfjs", "pdfjs"]);
  assert.equal(r.paginas[1].texto, b[1]);
});

test("extrae Tema_2_Conjuntos", { skip: SIN_RAW }, async () => {
  const r = await extraerPaginas(CONJUNTOS);
  assert.equal(r.paginas.length, 11);
  assert.match(r.paginas[0].texto, /TEORÍA DE CONJUNTOS/);
});

test("ruta con acentos", { skip: SIN_RAW }, async () => {
  const r = await extraerPaginas(BCD);
  assert.equal(r.paginas.length, 2);
  assert.match(r.paginas[0].texto, /BCD/);
});

test("pdf corrupto", async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "dbt-pdf-")), "roto.pdf");
  fs.writeFileSync(f, "no es pdf");
  const r = await extraerPaginas(f);
  assert.deepEqual(r.paginas, []);
  assert.ok(r.error && r.error.length > 0);
});

test("huella sha256", { skip: SIN_RAW }, async () => {
  const h = await huella(BCD);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, await huella(BCD));
});

test("sin pdftotext", { skip: SIN_RAW }, () => {
  const codigo = "require(" + JSON.stringify(path.resolve(__dirname, "..", "server", "lib", "pdf.js")) + ").extraerPaginas(" + JSON.stringify(CONJUNTOS) + ").then((r) => console.log(JSON.stringify({ n: r.paginas.length, motores: [...new Set(r.paginas.map((p) => p.motor))] })))";
  const out = JSON.parse(execFileSync(process.execPath, ["-e", codigo], { env: { ...process.env, DBT_PDFTOTEXT: "no-existe" }, encoding: "utf8" }));
  assert.equal(out.n, 11);
  assert.deepEqual(out.motores, ["pdfjs"]);
});

test("combinar usa pdf.js en páginas con símbolos ilegibles (�) de pdftotext", () => {
  const malo = "Calcule ∫���� a lo largo de la curva �� = ��� situada en el plano " + "texto ".repeat(25);
  const bueno = "Calcule ∫ dl φ = π a lo largo de la curva ρ = cos φ situada en el plano " + "texto ".repeat(25);
  const r = combinar([malo], [bueno]);
  assert.equal(r.paginas[0].motor, "pdfjs");
  assert.equal(r.paginas[0].texto, bueno);
});

test("combinar se queda con pdftotext si pdf.js tiene tantos � como él", () => {
  const t = "texto ".repeat(30) + "����";
  assert.equal(combinar([t], [t + " más"]).paginas[0].motor, "pdftotext");
});

test("necesitaPdfjs: también con páginas largas pero con símbolos ilegibles (�)", () => {
  const largo = "texto ".repeat(40);
  assert.equal(necesitaPdfjs([largo, largo]), false);
  assert.equal(necesitaPdfjs([largo, "corto"]), true);
  assert.equal(necesitaPdfjs([largo, largo + "���"]), true);
  assert.equal(necesitaPdfjs(null), true);
  assert.equal(necesitaPdfjs([]), true);
});
