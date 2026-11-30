// Importar fechas de exámenes (.csv/.xlsx) y calendario académico: lectores puros, detección de cabeceras y servidor (vista sin escribir, crear sin sobrescribir).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");
const { leerCSV, leerXLSX, analizar, fechaDe, horaDe } = require("../server/lib/importar");
const { vaultTemporal, foto, arrancar, get } = require("./ayuda");

// zip mínimo (deflate) para fabricar un .xlsx sin dependencias
function zip(partes) {
  const locales = [], centrales = []; let off = 0;
  for (const [nombre, texto] of Object.entries(partes)) {
    const n = Buffer.from(nombre), d = zlib.deflateRawSync(Buffer.from(texto)), crc = zlib.crc32 ? zlib.crc32(Buffer.from(texto)) : 0;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(Buffer.byteLength(texto), 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(Buffer.byteLength(texto), 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locales.push(l, n, d); centrales.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrales), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(partes).length, 8); e.writeUInt16LE(Object.keys(partes).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locales, cd, e]);
}
const HOJA = (filas) => '<?xml version="1.0"?><worksheet><sheetData>' + filas.map((f, i) => '<row r="' + (i + 1) + '">' + f.map((c, j) => '<c r="' + "ABCDEF"[j] + (i + 1) + '"' + (c.t ? ' t="' + c.t + '"' : "") + "><v>" + c.v + "</v></c>").join("") + "</row>").join("") + "</sheetData></worksheet>";

test("fechaDe y horaDe", () => {
  assert.equal(fechaDe("30-oct", 2026), "2026-10-30");
  assert.equal(fechaDe("20-ene", 2026), "2027-01-20");
  assert.equal(fechaDe("03/11/2026", 2026), "2026-11-03");
  assert.equal(fechaDe("2026-11-03", 2026), "2026-11-03");
  assert.equal(fechaDe("46041", 2026), "2026-01-19");
  assert.equal(fechaDe("31-feb", 2026), null);
  assert.equal(fechaDe("hola", 2026), null);
  assert.equal(horaDe("8:15"), "08:15");
  assert.equal(horaDe("0.34375"), "08:15");
  assert.equal(horaDe(""), null);
});

test("leerCSV: «;», BOM, comillas y latin1", () => {
  assert.deepEqual(leerCSV(Buffer.from("﻿A;B\n\"x;y\";\"z\"\"q\"\r\n")), [["A", "B"], ["x;y", 'z"q'], ]);
  assert.deepEqual(leerCSV(Buffer.from("ASIGNATURA;DÍA\nÁLGEBRA;1", "latin1")), [["ASIGNATURA", "DÍA"], ["ÁLGEBRA", "1"]]);
});

test("leerXLSX: cadenas compartidas y números", () => {
  const ss = '<sst><si><t>ASIGNATURA</t></si><si><t>DÍA</t></si><si><t>ÁLGEBRA &amp; más</t></si></sst>';
  const hoja = HOJA([[{ t: "s", v: 0 }, { t: "s", v: 1 }], [{ t: "s", v: 2 }, { v: 46041 }]]);
  assert.deepEqual(leerXLSX(zip({ "xl/sharedStrings.xml": ss, "xl/worksheets/sheet1.xml": hoja })), [["ASIGNATURA", "DÍA"], ["ÁLGEBRA & más", "46041"]]);
  assert.throws(() => leerXLSX(Buffer.from("no es un zip")), /zip/);
});

const TABLA = [
  ["CONVOCATORIA DE PARCIAL DEL PRIMER SEMESTRE"],
  ["TITULACIÓN", "CURSO", "DÍA", "HORA DE COMIENZO", "HORA DE FINALIZACIÓN MODIFICADA", "ASIGNATURA"],
  ["GITST", "1º", "30-oct", "12:45", "14:45", "ÁLGEBRA"],
  ["GITST", "1º", "20-ene", "8:15", "10:15", "ÁLGEBRA"],
  ["GITST", "2º", "21-ene", "15:00", "17:00", "ELECTRÓNICA DIGITAL"],
  ["GIB", "1º", "22-ene", "15:00", "17:00", "FÍSICA"],
  ["GITST", "2º", "xx", "15:00", "17:00", "ELECTRÓNICA DIGITAL"],
];
test("analizar: cabeceras por nombre, año del curso y estados", () => {
  const r = analizar(TABLA, { asignaturas: ["Algebra", "Electrónica digital"], hoy: "2026-11-16", existe: (t) => t === "Parcial - Electrónica digital - 2027-01-21" });
  assert.equal(r.nombre, "Parcial");
  assert.deepEqual(r.filas.map((f) => [f.asignatura, f.fecha, f.hora, f.estado]), [
    ["Algebra", "2026-10-30", "12:45", "pasada"], ["Algebra", "2027-01-20", "08:15", "nueva"],
    ["Electrónica digital", "2027-01-21", "15:00", "existe"], ["", "2027-01-22", "15:00", "sin_asignatura"], ["Electrónica digital", "", "15:00", "sin_fecha"]]);
  assert.throws(() => analizar([["a", "b"]], { hoy: "2026-11-16" }), /cabeceras/);
});

test("curso.js: eventos, día y próximos", async () => {
  const { eventosCurso, eventosDelDia, proximosCurso } = await import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "curso.js")).href);
  const evs = eventosCurso([{ eventos: [{ tipo: "vacaciones", desde: "2026-12-23", hasta: "2027-01-07", nombre: "Navidad" }, { tipo: "rara", desde: "2026-12-01" }, { tipo: "festivo", desde: "2026-12-08", nombre: "Inmaculada" }, { tipo: "festivo", desde: "mal" }] }]);
  assert.deepEqual(evs.map((e) => e.nombre), ["Inmaculada", "Navidad"]);
  assert.equal(eventosDelDia(evs, "2027-01-01").length, 1);
  assert.equal(eventosDelDia(evs, "2027-01-08").length, 0);
  assert.deepEqual(proximosCurso(evs, "2026-12-05").map((x) => [x.e.nombre, x.dias, x.enCurso]), [["Inmaculada", 3, false]]);
  assert.deepEqual(proximosCurso(evs, "2026-12-30").map((x) => [x.e.nombre, x.enCurso]), [["Navidad", true]]);
});

test("servidor: vista previa sin escribir y creación sin sobrescribir", async (t) => {
  const raiz = vaultTemporal({ "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\n---\n# Algebra\n" });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const csv = "ASIGNATURA;DÍA;HORA DE COMIENZO;CURSO\nÁLGEBRA;2099-01-20;8:15;1º\nFÍSICA;2099-01-21;9:00;1º\n";
  const subir = (nombre, cuerpo, cab = {}) => fetch(srv.url + "/api/importar/vista?nombre=" + nombre, { method: "POST", headers: { "X-DBT": "1", Origin: srv.url, "Content-Type": "application/octet-stream", ...cab }, body: cuerpo }).then(async (r) => ({ status: r.status, json: await r.json() }));
  const antes = foto(path.join(raiz, "DashBoardTelco", "examenes"));

  await t.test("vista previa: solo lee", async () => {
    const r = await subir("e.csv", csv);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.mensaje.filas.map((f) => [f.asignatura, f.estado]), [["Algebra", "nueva"], ["", "sin_asignatura"]]);
    assert.equal(foto(path.join(raiz, "DashBoardTelco", "examenes")), antes);
  });
  await t.test("exige X-DBT y tipo de archivo", async () => {
    assert.equal((await subir("e.csv", csv, { "X-DBT": "0" })).status, 403);
    assert.equal((await subir("e.txt", csv)).status, 400);
  });
  const crear = (filas) => fetch(srv.url + "/api/importar", { method: "POST", headers: { "X-DBT": "1", Origin: srv.url, "Content-Type": "application/json" }, body: JSON.stringify({ filas }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
  const fila = { asignatura: "Algebra", fecha: "2099-01-20", hora: "08:15", nombre: "Parcial", peso: 0.3 };
  await t.test("crea la nota con el formato de examenes/", async () => {
    assert.equal((await crear([fila])).json.mensaje.startsWith("Creadas 1"), true);
    const txt = fs.readFileSync(path.join(raiz, "DashBoardTelco", "examenes", "Parcial - Algebra - 2099-01-20.md"), "utf8");
    assert.match(txt, /tipo: examen\nasignatura: "\[\[Algebra\]\]"\nfecha: 2099-01-20\nhora: "08:15"\npeso: 0.3/);
    assert.equal((await get(srv.url, "/api/data")).json.examenes.length, 1);
  });
  await t.test("no sobrescribe: repetir salta la fila", async () => {
    const f1 = foto(path.join(raiz, "DashBoardTelco", "examenes"));
    const r = await crear([fila, { ...fila, asignatura: "Inventada" }]);
    assert.match(r.json.mensaje, /Creadas 0 fechas\. Saltadas 2/);
    assert.match(r.json.mensaje, /ya existía/);
    assert.equal(foto(path.join(raiz, "DashBoardTelco", "examenes")), f1);
    assert.equal((await crear([])).status, 400);
  });
  await t.test("el calendario académico llega en /api/data", async () => {
    fs.mkdirSync(path.join(raiz, "DashBoardTelco", "calendario"), { recursive: true });
    fs.writeFileSync(path.join(raiz, "DashBoardTelco", "calendario", "Curso.md"), '---\ntipo: calendario\neventos:\n  - {tipo: festivo, desde: "2026-12-08", nombre: "Inmaculada"}\n---\n');
    await new Promise((x) => setTimeout(x, 700));
    const c = (await get(srv.url, "/api/data")).json.calendario;
    assert.equal(c[0].eventos[0].desde, "2026-12-08");
  });
});
