// Operaciones de escritura del núcleo sobre la interfaz Almacen, probadas con AlmacenMemoria (sin disco ni servidor).
const test = require("node:test");
const assert = require("node:assert/strict");
const { AlmacenMemoria } = require("./ayuda-almacen");
const op = require("../public/js/nucleo/operaciones.js");
const { separar } = require("../public/js/nucleo/frontmatter.js");
const { CAMBIO } = require("../public/js/nucleo/error.js");

const HOY = new Date(2026, 11, 1, 9, 5, 7); // 1 dic 2026, 09:05:07
const ASIG = '---\ntipo: asignatura\nnombre: "Algebra"\nestado: cursando\n---\n# Algebra\n';
const TEMA = '---\ntipo: tema\nasignatura: "[[Algebra]]"\nnumero: 1\napuntes: []\narchivos: []\nflojo: false\n---\n# Algebra - Logica\n';
const PREG = (n) => '---\ntipo: pregunta\nasignatura: "[[Algebra]]"\ntema: "[[Algebra - Logica]]"\norigen: "[[Logica]]"\nproximo_repaso: 2026-11-30\nintervalo: 2\nfacilidad: 2.5\nultimo:\nrepasos: 0\n---\n¿Pregunta ' + n + '?\n\n> [!question]- Respuesta\n> r\n';
const R = (c, a) => "DashBoardTelco/" + c + "/" + a + ".md";

test("responderPregunta acierto escribe proximo_repaso, intervalo, facilidad, ultimo, repasos", async () => {
  const al = new AlmacenMemoria({ [R("repaso", "Algebra - Logica - P1")]: PREG(1) });
  const rel = R("repaso", "Algebra - Logica - P1");
  const msg = await op.responderPregunta(al, { archivo: "Algebra - Logica - P1", mtime: al.version(rel), acierto: true }, { hoy: HOY });
  const fm = separar(al.texto(rel)).fm;
  assert.equal(fm.intervalo, 5);
  assert.equal(fm.facilidad, 2.6);
  assert.equal(fm.proximo_repaso, "2026-12-06");
  assert.equal(fm.ultimo, "acierto");
  assert.equal(fm.repasos, 1);
  assert.match(msg, /^Acertada: vuelve el 6 dic \(intervalo 5 días\)\.$/);
});

test("editar con versión vieja lanza 409 CAMBIO y no escribe", async () => {
  const rel = R("temas", "Algebra - Logica");
  const al = new AlmacenMemoria({ [rel]: TEMA });
  const antes = al.texto(rel);
  await assert.rejects(op.editar(al, { carpeta: "temas", archivo: "Algebra - Logica", mtime: "v-vieja", cambios: { flojo: true } }), (e) => e.estado === 409 && e.message === CAMBIO);
  assert.equal(al.texto(rel), antes);
  // Con la versión buena sí escribe
  await op.editar(al, { carpeta: "temas", archivo: "Algebra - Logica", mtime: al.version(rel), cambios: { flojo: true } });
  assert.equal(separar(al.texto(rel)).fm.flojo, true);
});

test("eliminar mueve a papelera con el nombre AAAA-MM-DD HHMMSS carpeta - nombre.md", async () => {
  const rel = R("repaso", "Algebra - Logica - P1");
  const al = new AlmacenMemoria({ [rel]: PREG(1) });
  const msg = await op.eliminar(al, { carpeta: "repaso", archivo: "Algebra - Logica - P1", mtime: al.version(rel) }, { hoy: HOY });
  assert.equal(await al.existe(rel), false);
  assert.equal(al.texto("DashBoardTelco/papelera/2026-12-01 090507 repaso - Algebra - Logica - P1.md"), PREG(1));
  assert.match(msg, /Movida a DashBoardTelco\/papelera\/2026-12-01 090507 repaso - Algebra - Logica - P1\.md/);
  // Restaurar la devuelve a su carpeta
  await op.restaurar(al, { archivo: "2026-12-01 090507 repaso - Algebra - Logica - P1" });
  assert.equal(al.texto(rel), PREG(1));
});

test("pregunta numera P<n> como el mayor + 1", async () => {
  const al = new AlmacenMemoria({
    [R("asignaturas", "Algebra")]: ASIG, [R("temas", "Algebra - Logica")]: TEMA,
    [R("repaso", "Algebra - Logica - P1")]: PREG(1), [R("repaso", "Algebra - Logica - P3")]: PREG(3), "wiki/Logica.md": "# Logica\n",
  });
  const msg = await op.pregunta(al, { asignatura: "Algebra", tema: "Algebra - Logica", origen: "Logica", pregunta: "¿Qué es?", respuesta: "Esto." }, { hoy: HOY });
  assert.equal(msg, "Pregunta creada: Algebra - Logica - P4 (toca repasarla hoy)");
  const fm = separar(al.texto(R("repaso", "Algebra - Logica - P4"))).fm;
  assert.equal(fm.proximo_repaso, "2026-12-01");
  assert.equal(fm.origen, "[[Logica]]");
});

test("vaciarPapelera con total distinto lanza 409", async () => {
  const p = (n) => "DashBoardTelco/papelera/2026-01-01 10000" + n + " repaso - P" + n + ".md";
  const al = new AlmacenMemoria({ [p(1)]: "uno", [p(2)]: "dos" });
  await assert.rejects(op.vaciarPapelera(al, { total: 3, confirmar: true }), (e) => e.estado === 409);
  assert.equal((await al.listar("DashBoardTelco/papelera")).length, 2);
  assert.match(await op.vaciarPapelera(al, { total: 2, confirmar: true }), /2 notas borradas/);
  assert.equal((await al.listar("DashBoardTelco/papelera")).length, 0);
});
