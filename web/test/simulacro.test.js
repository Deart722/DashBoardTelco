// U5: selección y resultado del simulacro (lib/simulacro.js, puro).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "simulacro.js")).href);
const preg = (n, tema, extra) => ({ tipo: "pregunta", archivo: tema + " - P" + n, tema: `[[${tema}]]`, ...extra });

// Generador pseudoaleatorio determinista
const semilla = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };

test("cantidad: por defecto 20, entre 1 y el máximo", async () => {
  const { cantidad } = await cargar();
  assert.equal(cantidad("", 50), 20);
  assert.equal(cantidad("abc", 50), 20);
  assert.equal(cantidad("5", 50), 5);
  assert.equal(cantidad("0", 50), 20);
  assert.equal(cantidad("-3", 50), 20);
  assert.equal(cantidad("100", 8), 8);
  assert.equal(cantidad("", 8), 8);
});

test("preguntasDe: solo preguntas de los temas pedidos", async () => {
  const { preguntasDe } = await cargar();
  const d = { repaso: [preg(1, "A"), preg(1, "B"), { tipo: "otra", tema: "[[A]]" }, preg(2, "A")] };
  assert.deepEqual(preguntasDe(d, ["A"]).map((p) => p.archivo), ["A - P1", "A - P2"]);
  assert.deepEqual(preguntasDe(d, []), []);
});

test("peso: flojo, poca preparación, fallos y último fallo suben el peso", async () => {
  const { peso } = await cargar();
  const base = peso(preg(1, "A"), { pct: 1, flojo: false });
  assert.equal(base, 1);
  assert.ok(peso(preg(1, "A"), { pct: 1, flojo: true }) > base);
  assert.ok(peso(preg(1, "A"), { pct: 0, flojo: false }) > base);
  assert.ok(peso(preg(1, "A", { fallos: 3 }), { pct: 1 }) > base);
  assert.ok(peso(preg(1, "A", { ultimo: "fallo" }), { pct: 1 }) > base);
  assert.equal(peso(preg(1, "A", { fallos: 99 }), { pct: 1 }), peso(preg(1, "A", { fallos: 5 }), { pct: 1 }), "tope de 5 fallos");
  assert.equal(peso(preg(1, "A"), undefined), 1, "sin datos del tema no falla");
});

test("elegir: n preguntas distintas, sin pasarse del total y sin tocar la entrada", async () => {
  const { elegir } = await cargar();
  const ps = Array.from({ length: 10 }, (_, i) => preg(i, "A"));
  const copia = ps.map((p) => p.archivo);
  const r = elegir(ps, new Map(), 4, semilla(1));
  assert.equal(r.length, 4);
  assert.equal(new Set(r).size, 4);
  assert.equal(elegir(ps, new Map(), 50, semilla(2)).length, 10);
  assert.deepEqual(elegir([], new Map(), 5), []);
  assert.deepEqual(ps.map((p) => p.archivo), copia);
});

test("elegir: el orden sale mezclado", async () => {
  const { elegir } = await cargar();
  const ps = Array.from({ length: 12 }, (_, i) => preg(i, "A"));
  const ordenes = new Set([1, 2, 3, 4, 5].map((s) => elegir(ps, new Map(), 12, semilla(s)).map((p) => p.archivo).join()));
  assert.ok(ordenes.size > 1);
});

test("elegir: prioriza tema flojo y preguntas con más fallos", async () => {
  const { elegir } = await cargar();
  const flojas = Array.from({ length: 10 }, (_, i) => preg(i, "Flojo"));
  const firmes = Array.from({ length: 10 }, (_, i) => preg(i, "Firme"));
  const porTema = new Map([["Flojo", { flojo: true, pct: 0.1 }], ["Firme", { flojo: false, pct: 1 }]]);
  let deFlojo = 0;
  for (let s = 1; s <= 200; s++) deFlojo += elegir([...flojas, ...firmes], porTema, 5, semilla(s)).filter((p) => p.tema === "[[Flojo]]").length;
  assert.ok(deFlojo / 200 > 3.2, "de media más de 3,2 de 5 salen del tema flojo; salió " + deFlojo / 200);

  const normales = Array.from({ length: 10 }, (_, i) => preg(i, "T"));
  const falladas = Array.from({ length: 10 }, (_, i) => preg(100 + i, "T", { fallos: 5, ultimo: "fallo" }));
  let nf = 0;
  for (let s = 1; s <= 200; s++) nf += elegir([...normales, ...falladas], new Map(), 5, semilla(s)).filter((p) => p.fallos).length;
  assert.ok(nf / 200 > 3.2, "las muy falladas salen más; salió " + nf / 200);
});

test("resultado: nota sobre 10, aciertos por tema y temas con más fallos", async () => {
  const { resultado } = await cargar();
  const r = resultado([
    { p: preg(1, "A"), acierto: true }, { p: preg(2, "A"), acierto: false }, { p: preg(3, "A"), acierto: false },
    { p: preg(1, "B"), acierto: false }, { p: preg(1, "C"), acierto: true },
  ]);
  assert.equal(r.total, 5);
  assert.equal(r.aciertos, 2);
  assert.equal(r.nota, 4);
  assert.deepEqual(r.porTema.map((x) => [x.tema, x.aciertos, x.total]), [["A", 1, 3], ["B", 0, 1], ["C", 1, 1]]);
  assert.deepEqual(r.masFallos.map((x) => [x.tema, x.fallos]), [["A", 2], ["B", 1]]);
});

test("resultado: sin respuestas no hay nota; todo acertado no tiene temas con fallos", async () => {
  const { resultado } = await cargar();
  assert.equal(resultado([]).nota, null);
  const r = resultado([{ p: preg(1, "A"), acierto: true }]);
  assert.equal(r.nota, 10);
  assert.deepEqual(r.masFallos, []);
  assert.equal(resultado([{ p: preg(1, "A"), acierto: true }, { p: preg(2, "A"), acierto: false }, { p: preg(3, "A"), acierto: true }]).nota, 6.7);
});

test("reloj: mm:ss", async () => {
  const { reloj } = await cargar();
  assert.equal(reloj(0), "00:00");
  assert.equal(reloj(75), "01:15");
  assert.equal(reloj(3600), "60:00");
  assert.equal(reloj(-4), "00:00");
});

// Calendario: el botón de cada fecha ya no calcula al pintar; al pulsar da lo mismo que el cálculo anterior
test("temasDeFecha: igual que el filtrado anterior (existentes, en orden; sin temas = vacío)", async () => {
  const { temasDeFecha, preguntasDe } = await cargar();
  const prep = await import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "preparacion.js")).href);
  const d = { temas: ["A", "B", "C"].map((n) => ({ tipo: "tema", archivo: n, asignatura: "[[X]]" })), repaso: [], fichas: [] };
  for (let i = 0; i < 6; i++) d.repaso.push(preg(i, ["A", "B", "C"][i % 3], { fallos: i }));
  const porTema = prep.prepararTemas(d, "2026-11-16");
  const fechas = [{ temas: ["[[B]]", "[[Z]]", "[[A]]"] }, { temas: "[[C]]" }, { temas: [] }, {}, { temas: ["[[Z]]"] }];
  for (const e of fechas) {
    const antes = prep.temasDeExamen(e, porTema).filter((t) => !t.falta).map((t) => t.tema.archivo);
    assert.deepEqual(temasDeFecha(e, porTema), antes);
  }
  assert.deepEqual(temasDeFecha(fechas[0], porTema), ["B", "A"]);
  assert.deepEqual(temasDeFecha(fechas[2], porTema), []);
  assert.deepEqual(preguntasDe(d, temasDeFecha(fechas[0], porTema)).map((p) => p.archivo), ["B - P1", "A - P0", "A - P3", "B - P4"].sort((a, b) => d.repaso.findIndex((p) => p.archivo === a) - d.repaso.findIndex((p) => p.archivo === b)));
});
