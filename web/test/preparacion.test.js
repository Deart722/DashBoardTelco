// Tarea 5: los ejercicios de las fichas cuentan en la preparación de su tema.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "preparacion.js")).href);
const tema = (extra) => ({ tipo: "tema", archivo: "A - T1", asignatura: "[[A]]", ejercicios: [], recursos: { apuntes: [], ejercicios: [] }, ...extra });
const wiki = { nombre: "Nota", ruta: "wiki/Nota.md" };
const pdf = { nombre: "raw/A/x.pdf", ruta: "raw/A/x.pdf" };

test("apuntes: solo cuenta una nota de wiki/ en el campo apuntes, no un PDF en archivos", async () => {
  const { prepararTemas } = await cargar();
  const pct = (t) => prepararTemas({ temas: [t], repaso: [] }, "2026-11-12").get("A - T1");
  assert.equal(pct(tema({ archivos: ["[[raw/A/x.pdf]]"], recursos: { apuntes: [pdf], ejercicios: [] } })).pct, 0);
  assert.equal(pct(tema({ archivos: ["[[Nota]]"], recursos: { apuntes: [wiki], ejercicios: [] } })).pct, 0); // wiki, pero en archivos
  assert.equal(pct(tema({ apuntes: ["[[Nota]]"], recursos: { apuntes: [{ nombre: "Nota", ruta: null }], ejercicios: [] } })).pct, 0); // no existe
  const ok = pct(tema({ apuntes: ["[[Nota|alias]]"], archivos: ["[[raw/A/x.pdf]]"], recursos: { apuntes: [pdf, wiki], ejercicios: [] } }));
  assert.equal(ok.pct, 1 / 3);
  assert.equal(ok.apuntesWiki.length, 1);
  assert.equal(ok.apuntesOk.length, 2); // el PDF sigue mostrándose como apunte
});

test("preguntas: ultimo manda; sin ultimo, el intervalo (preguntas antiguas)", async () => {
  const { prepararTemas } = await cargar();
  const q = (n, extra) => ({ tipo: "pregunta", archivo: "Q" + n, tema: "[[A - T1]]", proximo_repaso: "2026-11-20", ...extra });
  const d = { temas: [tema({})], repaso: [q(1, { ultimo: "acierto", intervalo: 1 }), q(2, { ultimo: "fallo", intervalo: 9 }), q(3, { intervalo: 5 }), q(4, { intervalo: 1 })] };
  const t = prepararTemas(d, "2026-11-12").get("A - T1");
  assert.equal(t.preguntas, 4);
  assert.equal(t.acertadas, 2); // Q1 (acierto) y Q3 (antigua, intervalo > 1)
  assert.equal(t.falladas, 1);
  assert.equal(t.pct, (2 / 4) / 3);
});

test("motivos: tema flojo o con preguntas falladas lo indican", async () => {
  const { prepararTemas } = await cargar();
  const q = (n, ultimo) => ({ tipo: "pregunta", archivo: "Q" + n, tema: "[[A - T1]]", ultimo, intervalo: 1 });
  const sano = prepararTemas({ temas: [tema({})], repaso: [q(1, "acierto")] }, "2026-11-12").get("A - T1");
  assert.deepEqual(sano.motivos, []);
  const flojo = prepararTemas({ temas: [tema({ flojo: true })], repaso: [] }, "2026-11-12").get("A - T1");
  assert.deepEqual(flojo.motivos, ["tema marcado como flojo"]);
  const malo = prepararTemas({ temas: [tema({ flojo: true })], repaso: [q(1, "fallo"), q(2, "fallo")] }, "2026-11-12").get("A - T1");
  assert.deepEqual(malo.motivos, ["tema marcado como flojo", "2 preguntas falladas"]);
});

test("cuenta ejercicios de fichas", async () => {
  const { prepararTemas } = await cargar();
  const d = {
    temas: [{ tipo: "tema", archivo: "A - T1", asignatura: "[[A]]", ejercicios: [], recursos: { apuntes: [], ejercicios: [] } }],
    repaso: [],
    fichas: [
      { tipo: "ficha", archivo: "A - doc", tema: "[[A - T1]]", ejercicios: [{ hecho: true, texto: "x" }, { hecho: false, texto: "y" }] },
      { tipo: "ficha", archivo: "A - otro", tema: "", ejercicios: [{ hecho: true, texto: "z" }] },
    ],
  };
  const t = prepararTemas(d, "2026-11-12").get("A - T1");
  assert.equal(t.ejercicios.length, 2);
  assert.equal(t.hechos, 1);
  assert.equal(t.pct, 0.5 / 3);
  assert.deepEqual(t.fichas.map((f) => [f.archivo, f.total]), [["A - doc", 2]]);
});

// Rendimiento: memoizado e índices por tema; los resultados no cambian respecto al cálculo directo (filtrando por tema).
test("prepararTemas: memoiza por datos y fecha, y coincide con el cálculo por filtrado", async () => {
  const { prepararTemas, acertada, fallada } = await cargar();
  const temas = Array.from({ length: 30 }, (_, i) => tema({ archivo: "A - T" + i, asignatura: "[[A" + (i % 3) + "]]", flojo: i % 7 === 0, ejercicios: [{ hecho: true }, { hecho: false }], recursos: { apuntes: [wiki], ejercicios: [{ hecho: i % 2 === 0 }] }, apuntes: i % 2 ? ["[[Nota]]"] : [] }));
  const repaso = Array.from({ length: 200 }, (_, i) => ({ tipo: i % 17 === 0 ? "otro" : "pregunta", archivo: "Q" + i, tema: "[[A - T" + (i % 30) + "]]", proximo_repaso: "2026-11-" + String(5 + (i % 20)).padStart(2, "0"), ultimo: ["acierto", "fallo", undefined][i % 3], intervalo: i % 4 }));
  const fichas = Array.from({ length: 40 }, (_, i) => ({ tipo: "ficha", archivo: "F" + i, tema: "[[A - T" + (i % 30) + "]]", nEjercicios: 3, nHechos: i % 4 }));
  const d = { temas, repaso, fichas };
  const r = prepararTemas(d, "2026-11-12");
  assert.equal(prepararTemas(d, "2026-11-12"), r); // misma carga y fecha: no se recalcula
  assert.notEqual(prepararTemas(d, "2026-11-13"), r);
  assert.notEqual(prepararTemas({ ...d }, "2026-11-12"), r); // otra carga de datos: se recalcula
  for (const t of temas) { // referencia: lo que hacía la versión sin índices
    const x = r.get(t.archivo), ps = repaso.filter((p) => p.tipo === "pregunta" && p.tema === "[[" + t.archivo + "]]").sort((a, b) => String(a.proximo_repaso).localeCompare(String(b.proximo_repaso)));
    assert.deepEqual(x.lista, ps);
    assert.equal(x.acertadas, ps.filter(acertada).length);
    assert.equal(x.falladas, ps.filter(fallada).length);
    assert.equal(x.vencidas, ps.filter((p) => p.proximo_repaso <= "2026-11-12").length);
    assert.deepEqual(x.fichas.map((f) => f.archivo), fichas.filter((f) => f.tema === "[[" + t.archivo + "]]").map((f) => f.archivo));
  }
});

test("apuntes: con más de 8 asignaturas cursando se abre solo el curso más reciente, o ninguna", async () => {
  const { abiertasPorDefecto } = await cargar();
  const a = (n, curso, cuatrimestre, estado = "cursando") => ({ archivo: "X" + n, curso, cuatrimestre, estado });
  assert.deepEqual(abiertasPorDefecto([a(1, 1, 1), a(2, 2, 1), a(3, 3, 1, "aprobada")]).abrir, ["X1", "X2"]);
  const muchas = Array.from({ length: 10 }, (_, i) => a(i, i < 3 ? 4 : 1, 1));
  const r = abiertasPorDefecto(muchas);
  assert.deepEqual(r.abrir, ["X0", "X1", "X2"]); assert.equal(r.recortado, true);
  assert.deepEqual(abiertasPorDefecto(Array.from({ length: 10 }, (_, i) => a(i, 2, 1))).abrir, []);
});
