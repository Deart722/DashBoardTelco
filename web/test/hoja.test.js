// U7: hoja de repaso imprimible desde las fichas.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "hoja.js")).href);
const L = "**Tautología**: Siempre es V. ([[raw/Algebra/Tema_1.pdf#page=9|pág. 9]])";

test("parsearItem separa nombre, texto y cita", async () => {
  const { parsearItem } = await cargar();
  assert.deepEqual(parsearItem(L), { nombre: "Tautología", texto: "Siempre es V.", pag: 9, origen: "Tema_1.pdf" });
  assert.deepEqual(parsearItem("Sin nombre ni cita"), { nombre: "", texto: "Sin nombre ni cita", pag: null, origen: "" });
  assert.equal(parsearItem("**Nota**: ver [[Otra nota]] ([[raw/a.pdf#page=2|pág. 2]])").texto, "ver Otra nota");
});

const d = {
  temas: [{ tipo: "tema", archivo: "A - Logica", asignatura: "[[A]]" }, { tipo: "tema", archivo: "A - Conj", asignatura: "[[A]]" }, { tipo: "tema", archivo: "B - X", asignatura: "[[B]]" }],
  fichas: [{ tipo: "ficha", archivo: "A - f1", tema: "[[A - Logica]]", origen: "[[raw/A/Tema_1.pdf]]", definiciones: [L], resultados: [] }, { tipo: "ficha", archivo: "A - f2", tema: "[[A - Conj]]", definiciones: [], resultados: ["**Prop**: x"] }],
  examenes: [{ archivo: "Final", asignatura: "[[A]]", temas: ["[[A - Logica]]"] }, { archivo: "SinTemas", asignatura: "[[A]]", temas: [] }],
};
const porTema = new Map([["A - Logica", { flojo: true, falladas: 0, motivos: ["tema marcado como flojo"] }], ["A - Conj", { flojo: false, falladas: 0, motivos: [] }]]);

test("por tema y por fecha", async () => {
  const { hojaRepaso } = await cargar();
  const t = hojaRepaso(d, { tipo: "tema", clave: "A - Logica" }, porTema);
  assert.equal(t.secciones.length, 1); assert.equal(t.secciones[0].fichas[0].definiciones[0].nombre, "Tautología"); assert.equal(t.secciones[0].fichas[0].origen, "Tema_1.pdf");
  const f = hojaRepaso(d, { tipo: "fecha", clave: "Final" }, porTema);
  assert.deepEqual(f.secciones.map((s) => s.tema), ["A - Logica"]); assert.equal(f.todosAsignatura, false);
});

test("fecha sin temas usa los de la asignatura; solo flojo filtra", async () => {
  const { hojaRepaso } = await cargar();
  const f = hojaRepaso(d, { tipo: "fecha", clave: "SinTemas" }, porTema);
  assert.equal(f.todosAsignatura, true); assert.deepEqual(f.secciones.map((s) => s.tema), ["A - Logica", "A - Conj"]);
  const s = hojaRepaso(d, { tipo: "fecha", clave: "SinTemas" }, porTema, true);
  assert.deepEqual(s.secciones.map((x) => x.tema), ["A - Logica"]); assert.equal(s.omitidos, 1);
});

test("selección inexistente da hoja vacía", async () => {
  const { hojaRepaso } = await cargar();
  assert.deepEqual(hojaRepaso(d, { tipo: "fecha", clave: "no" }, porTema).secciones, []);
  assert.deepEqual(hojaRepaso(d, null, porTema).secciones, []);
});
