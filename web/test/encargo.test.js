// U15: encargo para el agente generador-preguntas (texto, sin modelo).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "encargo.js")).href);
const t = { archivo: "A - Logica", asignatura: "[[A]]", recursos: { apuntes: [{ nombre: "Proposiciones", ruta: "wiki/Proposiciones.md" }, { nombre: "x.pdf", ruta: "raw/A/x.pdf" }, { nombre: "Rota", ruta: null }] } };
const d = { fichas: [{ tipo: "ficha", tema: "[[A - Logica]]", origen: "[[raw/A/Tema_1.pdf]]" }, { tipo: "ficha", tema: "[[Otro]]", origen: "[[raw/A/Otro.pdf]]" }],
  repaso: [{ tipo: "pregunta", tema: "[[A - Logica]]" }, { tipo: "pregunta", tema: "[[Otro]]" }] };

test("lista wiki y raw del tema, sin rotos ni de otros temas", async () => {
  const { origenesDeTema, encargoPreguntas } = await cargar();
  assert.deepEqual(origenesDeTema(t, d), ["[[Proposiciones]]", "[[raw/A/Tema_1.pdf]]"]);
  const e = encargoPreguntas(t, d);
  assert.match(e, /^Usa el agente generador-preguntas para crear hasta 10 preguntas de repaso del tema «A - Logica» de la asignatura «A»\./);
  assert.match(e, /- \[\[Proposiciones\]\]\n- \[\[raw\/A\/Tema_1\.pdf\]\]/);
  assert.match(e, /Ya existen 1 pregunta .*P2/);
  assert.doesNotMatch(e, /Otro/);
});

test("tema sin orígenes ni preguntas", async () => {
  const { encargoPreguntas } = await cargar();
  const e = encargoPreguntas({ archivo: "B - X", asignatura: "[[B]]" }, { fichas: [], repaso: [] }, 5);
  assert.match(e, /hasta 5 preguntas/); assert.match(e, /todavía no tiene notas de wiki/); assert.match(e, /empieza en P1/);
});
