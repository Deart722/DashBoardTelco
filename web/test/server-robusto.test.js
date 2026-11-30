// Robustez del servidor: URL mal formada, xlsx con filas/columnas absurdas, enlazar un tema de otra asignatura, GET de otro origen, 413.
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const zlib = require("node:zlib");
const fs = require("node:fs");
const path = require("node:path");
const { leerXLSX } = require("../server/lib/importar");
const { limpioConFinal, limpioConExt } = require("../server/lib/util");
const { vaultTemporal, arrancar, post, PUERTO } = require("./ayuda");

// zip mínimo con una sola hoja (deflate)
function xlsx(hojaXml) {
  const n = Buffer.from("xl/worksheets/sheet1.xml"), d = zlib.deflateRawSync(Buffer.from(hojaXml)), len = Buffer.byteLength(hojaXml);
  const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(len, 22); l.writeUInt16LE(n.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(len, 24); c.writeUInt16LE(n.length, 28);
  const off = 30 + n.length + d.length, cd = Buffer.concat([c, n]), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([l, n, d, cd, e]);
}
const hoja = (cuerpo) => '<?xml version="1.0"?><worksheet><sheetData>' + cuerpo + "</sheetData></worksheet>";

test("xlsx: rechaza filas y columnas fuera de rango (sin crear arrays enormes)", () => {
  assert.deepEqual(leerXLSX(xlsx(hoja('<row r="1"><c r="A1"><v>1</v></c></row>'))), [["1"]]);
  assert.throws(() => leerXLSX(xlsx(hoja('<row r="999999999"><c r="A1"><v>1</v></c></row>'))), /filas fuera de rango/);
  assert.throws(() => leerXLSX(xlsx(hoja('<row r="1"><c r="ZZZ1"><v>1</v></c></row>'))), /columnas fuera de rango/);
});

test("limpioConFinal y limpioConExt conservan la fecha y la extensión", () => {
  const largo = "x".repeat(200);
  const t = limpioConFinal("Examen - " + largo, "2026-11-20");
  assert.ok(t.length <= 80 && t.endsWith(" - 2026-11-20"));
  assert.equal(limpioConFinal("Examen - Redes", "2026-11-20"), "Examen - Redes - 2026-11-20");
  const f = limpioConExt(largo + ".pdf");
  assert.ok(f.length <= 80 && f.endsWith(".pdf"));
  assert.equal(limpioConExt("a/b:c.PDF"), "abc.pdf");
});

// Petición HTTP cruda: fetch() normaliza la URL y no deja mandar «/%»
const crudo = (linea, cabeceras = "") => new Promise((ok, fail) => {
  const s = net.connect(PUERTO, "127.0.0.1", () => s.write(linea + " HTTP/1.1\r\nHost: localhost:" + PUERTO + "\r\n" + cabeceras + "Connection: close\r\n\r\n"));
  let r = ""; s.on("data", (c) => { r += c; }); s.on("end", () => ok(r)); s.on("error", fail);
});

test("servidor: URL mal formada, GET de otro origen, tema ajeno y 413", async (t) => {
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\n---\n# Algebra\n",
    "DashBoardTelco/asignaturas/Fisica.md": "---\ntipo: asignatura\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\n---\n# Fisica\n",
    "DashBoardTelco/temas/Tema Fisica.md": '---\ntipo: tema\nasignatura: "[[Fisica]]"\narchivos: []\n---\n# Tema Fisica\n',
    "raw/Algebra/apunte.pdf": "x",
  });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());

  await t.test("GET /% responde 400 y el proceso sigue vivo", async () => {
    assert.match(await crudo("GET /%"), /^HTTP\/1\.1 400/);
    assert.match(await crudo("GET /%E0%A4%A"), /^HTTP\/1\.1 400/);
    assert.equal((await fetch(srv.url + "/api/copia")).status, 200);
  });
  await t.test("GET de API de otro origen (cross-site) → 403; same-origin y sin cabecera → 200", async () => {
    assert.match(await crudo("GET /api/raw", "Sec-Fetch-Site: cross-site\r\n"), /^HTTP\/1\.1 403/);
    assert.match(await crudo("GET /api/raw", "Sec-Fetch-Site: same-origin\r\n"), /^HTTP\/1\.1 200/);
    assert.match(await crudo("GET /api/raw"), /^HTTP\/1\.1 200/);
  });
  await t.test("asignar un archivo a un tema de otra asignatura → 400 y el tema no cambia", async () => {
    const tema = path.join(raiz, "DashBoardTelco", "temas", "Tema Fisica.md"), antes = fs.readFileSync(tema, "utf8");
    const r = await post(srv.url, "/api/asignar", { ruta: "raw/Algebra/apunte.pdf", tema: "Tema Fisica", tipo: "apuntes" });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /no es de Algebra/);
    assert.equal(fs.readFileSync(tema, "utf8"), antes);
  });
  await t.test("cuerpo JSON demasiado grande → el cliente recibe 413", async () => {
    const r = await post(srv.url, "/api/asignar", { x: "a".repeat(200 * 1024) });
    assert.equal(r.status, 413);
  });
});
