// Vista previa por dentro (sin servidor HTTP): un archivo que falla no tumba la vista, y lo ya procesado y enlazado no se vuelve a extraer.
// Se sustituyen huella y extraerPaginas de lib/pdf antes de cargar la ruta, para provocar el fallo y contar extracciones.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { Readable } = require("node:stream");
const { vaultTemporal, SIN_RAW } = require("./ayuda");
if (SIN_RAW) { test("vista previa por dentro", { skip: SIN_RAW }, () => {}); return; }

const RAW = path.resolve(__dirname, "..", "..", "..", "raw");
const raiz = vaultTemporal({
  "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\nnombre: \"Algebra\"\nestado: cursando\n---\n# Algebra\n",
  "DashBoardTelco/temas/Algebra - Logica.md": "---\ntipo: tema\nasignatura: \"[[Algebra]]\"\nnumero: 1\napuntes: []\narchivos:\n  - \"[[raw/Algebra/Tema_1_Logica.pdf]]\"\nflojo: false\n---\n# Algebra - Logica\n",
  "raw/Algebra/Tema_1_Logica.pdf": { copiar: path.join(RAW, "Algebra", "Tema_1_Logica.pdf") },
  "raw/Algebra/bloqueado.pdf": "x",
});
process.env.DBT_VAULT = raiz;

const pdf = require("../server/lib/pdf");
const huellaReal = pdf.huella, extraerReal = pdf.extraerPaginas;
let extracciones = 0;
pdf.huella = (ruta) => (ruta.endsWith("bloqueado.pdf") ? Promise.reject(Object.assign(new Error("EBUSY: archivo bloqueado"), { code: "EBUSY" })) : huellaReal(ruta));
pdf.extraerPaginas = (ruta) => { extracciones++; return extraerReal(ruta); };
const vault = require("../server/lib/vault");
const rutas = require("../server/routes/procesar");
const manejar = (metodo, ruta) => rutas.find((r) => r.metodo === metodo && r.ruta === ruta).manejar;

function vistaPrevia() {
  return new Promise((ok) => {
    const res = { writeHead(code) { this.code = code; }, end(cuerpo) { ok({ code: this.code, json: JSON.parse(cuerpo) }); } };
    manejar("GET", "/api/procesar/vista")({}, res, new URL("http://localhost/api/procesar/vista?asignatura=Algebra"));
  });
}
const confirmar = (cuerpo) => manejar("POST", "/api/procesar")(Readable.from([Buffer.from(JSON.stringify(cuerpo))]));

test("vista previa por dentro", async (t) => {
  await vault.iniciar();

  await t.test("un archivo que falla no tumba la vista", async () => {
    const r = await vistaPrevia();
    assert.equal(r.code, 200, JSON.stringify(r.json));
    const malo = r.json.archivos.find((a) => a.ruta === "raw/Algebra/bloqueado.pdf");
    assert.equal(malo.error, true);
    assert.match(malo.aviso, /EBUSY/);
  });

  await t.test("lo procesado y enlazado no se vuelve a extraer", async () => {
    const v = (await vistaPrevia()).json;
    const a = v.archivos.find((x) => x.ruta === "raw/Algebra/Tema_1_Logica.pdf");
    await confirmar({ asignatura: "Algebra", archivos: [{ ruta: a.ruta, tipo: a.tipo, tema: a.propuesta, preguntas: [] }] });
    extracciones = 0;
    const otra = (await vistaPrevia()).json;
    assert.equal(otra.archivos.find((x) => x.ruta === a.ruta).estado, "procesado");
    assert.equal(extracciones, 0);
  });
});
