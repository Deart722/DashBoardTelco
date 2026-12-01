// Tarea 4: detección de tema y número (nombre del archivo, primera página y enlaces existentes).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const d = require("../server/lib/detectar");
const { extraerPaginas } = require("../server/lib/pdf");
const vault = require("../server/lib/vault");
const { SIN_RAW } = require("./ayuda");

const VAULT = require("./ayuda").VAULT_REAL; // el vault real, solo lectura
const primeraDe = (archivo) => fs.readFileSync(path.join(__dirname, "datos", archivo), "utf8").split("\f")[0];

test("número por nombre", () => {
  assert.equal(d.numeroDeNombre("Tema_2_Conjuntos.pdf"), 2);
  assert.equal(d.numeroDeNombre("T1_codificacion_clase_1_2627.pdf"), 1);
  assert.equal(d.numeroDeNombre("Problemas_Tema_1_Codificacion_20_21.pdf"), 1);
  assert.equal(d.numeroDeNombre("Apuntes BCD.pdf"), null);
  assert.equal(d.numeroDeNombre("Teoria.pdf"), null);
});

test("tema por primera página", () => {
  assert.deepEqual(d.temaDePrimeraPagina(primeraDe("Tema_1_Logica.txt")), { numero: 1, titulo: "Lenguaje lógico-matemático. Demostraciones. Resolución de problemas" });
  assert.equal(d.temaDePrimeraPagina(primeraDe("Problemas_Tema_1.txt")).numero, 1);
  assert.equal(d.temaDePrimeraPagina("Codificación de la información y álgebra de conmutación\nEDIG"), null);
});

test("aFrase", () => {
  assert.equal(d.aFrase("TEORÍA DE CONJUNTOS"), "Teoría de conjuntos");
  assert.equal(d.aFrase("Codificación de la Información"), "Codificación de la Información");
});

test("proponer con los 8 PDF actuales", { skip: SIN_RAW }, async () => {
  await vault.iniciar();
  const temas = vault.leerCarpeta("temas");
  const casos = [
    ["Algebra", "raw/Algebra/Tema_1_Logica.pdf", "Algebra - Logica"],
    ["Algebra", "raw/Algebra/Tema_2_Conjuntos.pdf", "Algebra - Conjuntos"],
    ["Algebra", "raw/Algebra/Tema_3_Funciones.pdf", "Algebra - Funciones"],
    ["Algebra", "raw/Algebra/Tema_4_Sistemas_lineales.pdf", "Algebra - Sistemas lineales"],
    ["Electrónica digital", "raw/Electrónica digital/Apuntes BCD.pdf", "Electrónica digital - Codificación de la información"],
    ["Electrónica digital", "raw/Electrónica digital/T1_codificacion_clase_1_2627.pdf", "Electrónica digital - Codificación de la información"],
    ["Electrónica digital", "raw/Electrónica digital/T1_Algebra_Boole_clase_2_2627.pdf", "Electrónica digital - Codificación de la información"],
    ["Electrónica digital", "raw/Electrónica digital/Problemas_Tema_1_Codificacion_20_21.pdf", "Electrónica digital - Codificación de la información"],
  ];
  for (const [asignatura, rutaRel, esperado] of casos) {
    const { paginas } = await extraerPaginas(path.join(VAULT, rutaRel));
    const p = d.proponerTema({ asignatura, rutaRel, primeraPagina: paginas[0]?.texto || "", temas });
    assert.equal(p.accion, "enlazar", rutaRel);
    assert.equal(p.tema, esperado, rutaRel);
    if (rutaRel.endsWith("Apuntes BCD.pdf")) assert.equal(p.pista, "enlazado");
  }
});

const TEMAS = [{ archivo: "Algebra - Logica", asignatura: "[[Algebra]]", numero: 1, archivos: [], apuntes: [], ejercicios: [] }];

test("proponer crear", () => {
  const p = d.proponerTema({ asignatura: "Algebra", rutaRel: "raw/Algebra/Tema_5_Espacios.pdf", primeraPagina: "Tema 5. ESPACIOS VECTORIALES", temas: TEMAS });
  assert.deepEqual([p.accion, p.numero, p.titulo, p.pista], ["crear", 5, "Espacios vectoriales", "pagina"]);
});

test("proponer por nombre", () => {
  const p = d.proponerTema({ asignatura: "Algebra", rutaRel: "raw/Algebra/T1_extra.pdf", primeraPagina: "Sin título", temas: TEMAS });
  assert.deepEqual([p.accion, p.tema, p.pista], ["enlazar", "Algebra - Logica", "nombre"]);
});

test("discrepancia", () => {
  const p = d.proponerTema({ asignatura: "Algebra", rutaRel: "raw/Algebra/T2_algo.pdf", primeraPagina: "Tema 3. FUNCIONES", temas: TEMAS });
  assert.equal(p.numero, 3);
  assert.ok(p.aviso);
});

test("pista de una ficha anterior", () => {
  const fichas = [{ origen: "[[raw/Algebra/apuntes.pdf]]", tema: "[[Algebra - Logica]]" }];
  const p = d.proponerTema({ asignatura: "Algebra", rutaRel: "raw/Algebra/apuntes.pdf", primeraPagina: "Hola", temas: TEMAS, fichas });
  assert.deepEqual([p.accion, p.tema, p.pista], ["enlazar", "Algebra - Logica", "enlazado"]);
});

test("sin pistas", () => {
  const p = d.proponerTema({ asignatura: "Algebra", rutaRel: "raw/Algebra/apuntes.pdf", primeraPagina: "Hola", temas: TEMAS });
  assert.equal(p.accion, "ninguno");
});

test("avisosNumeracion", async () => {
  const { avisosNumeracion } = await import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "temas.js")).href);
  assert.deepEqual(avisosNumeracion([1, 2, 4, 4].map((numero) => ({ numero }))), { huecos: [3], repetidos: [4] });
  assert.deepEqual(avisosNumeracion([{ numero: 1 }, { numero: 2 }]), { huecos: [], repetidos: [] });
});
