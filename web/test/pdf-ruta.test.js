// GET /api/pdf: sirve solo PDFs de raw/ (para el visor del examen antiguo). Solo lectura.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, foto, arrancar } = require("./ayuda");

const ORIGEN = path.join(__dirname, "datos", "ejemplo.pdf"); // PDF mínimo escrito a mano, sin contenido de clase
const REL = "raw/Algebra/Exámenes 2020_21/Examen #1 50%.pdf";
const VENDOR = path.join(__dirname, "..", "public", "vendor", "pdfjs", "pdf.mjs");

test("GET /api/pdf", async (t) => {
  const v = vaultTemporal({ [REL]: { copiar: ORIGEN }, "raw/Algebra/nota.md": "x", "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\n---\n" });
  const antes = foto(path.join(v, "raw"));
  const s = await arrancar(v);
  t.after(async () => { await s.parar(); assert.equal(foto(path.join(v, "raw")), antes); });
  const pdf = (ruta, h = {}) => fetch(s.url + "/api/pdf" + (ruta == null ? "" : "?ruta=" + encodeURIComponent(ruta)), { headers: h });
  await t.test("sirve el PDF con acentos, espacios, # y %", async () => {
      const r = await pdf(REL);
      assert.equal(r.status, 200);
      assert.match(r.headers.get("content-type"), /^application\/pdf/);
      assert.deepEqual(Buffer.from(await r.arrayBuffer()), fs.readFileSync(ORIGEN));
    });
  await t.test("rechaza salir de raw/ con ..", async () => assert.equal((await pdf("raw/../DashBoardTelco/asignaturas/Algebra.md")).status, 400));
  await t.test("rechaza rutas fuera de raw/", async () => assert.equal((await pdf("DashBoardTelco/asignaturas/Algebra.md")).status, 400));
  await t.test("rechaza lo que no es PDF", async () => assert.equal((await pdf("raw/Algebra/nota.md")).status, 400));
  await t.test("404 si no existe", async () => assert.equal((await pdf("raw/Algebra/no-existe.pdf")).status, 404));
  await t.test("400 sin ruta", async () => assert.equal((await pdf(null)).status, 400));
  await t.test("403 desde otra web", async () => assert.equal((await pdf(REL, { "Sec-Fetch-Site": "cross-site" })).status, 403));
  await t.test(".mjs se sirve como JavaScript", { skip: !fs.existsSync(VENDOR) }, async () => {
      const r = await fetch(s.url + "/vendor/pdfjs/pdf.mjs");
      assert.match(r.headers.get("content-type"), /javascript/);
    });
});
