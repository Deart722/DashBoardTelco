// Tarea 3: ficha (limpieza, bloques, Markdown y preguntas), con textos de ejemplo escritos a mano en test/datos/ (mismo formato que pdftotext: páginas separadas por un salto de página).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const f = require("../server/lib/fichas");

const paginasDe = (archivo) => { const p = fs.readFileSync(path.join(__dirname, "datos", archivo), "utf8").split("\f"); if (p[p.length - 1].trim() === "") p.pop(); return p; };
const LOGICA = paginasDe("Tema_1_Logica.txt");

test("limpiar quita pies repetidos", () => {
  const r = f.limpiar(["Uno uno\nEDIG", "Dos dos\nEDIG", "Tres tres\nEDIG"]);
  assert.ok(r.every((p) => !p.includes("EDIG")));
  assert.match(r[1], /Dos dos/);
});

test("limpiar conserva etiquetas repetidas", () => {
  const r = f.limpiar(["Ejercicio\nA", "Ejercicio\nB", "Ejercicio\nC"]);
  assert.ok(r.every((p) => p.includes("Ejercicio")));
});

test("limpiar quita Wuolah", () => {
  const r = f.limpiar(["Reservados todos los derechos. wuolah.com\nTexto útil", "wuolah.com"]);
  assert.equal(r[0].trim(), "Texto útil");
  assert.equal(r[1], "");
});

test("limpiar quita caracteres de control", () => {
  const r = f.limpiar(["(p ⇔ q) equivale a \u0000 [ p ⇒ q ] \u0001 .\fotra"]);
  assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(r.join("")));
  assert.match(r[0], /equivale a/);
});

test("limpiar une páginas contenidas en la siguiente", () => {
  const r = f.limpiar(["Hola mundo", "Hola mundo\ny más"]);
  assert.equal(r[0], "");
  assert.match(r[1], /y más/);
});

test("tipoDoc", () => {
  assert.equal(f.tipoDoc("Problemas_Tema_1_Codificacion_20_21.pdf"), "ejercicios");
  assert.equal(f.tipoDoc("Parcial 2023.pdf"), "examen");
  assert.equal(f.tipoDoc("T1_codificacion_clase_1_2627.pdf"), "teoria");
});

test("bloques en Lógica", () => {
  const b = f.bloques(f.limpiar(LOGICA), "teoria");
  const def = (n) => b.definiciones.find((d) => d.nombre === n);
  assert.equal(def("Tautología").pag, 9);
  assert.equal(def("Contradicción").pag, 9);
  assert.equal(def("Proposición matemática").pag, 2);
  assert.match(def("Tautología").texto, /siempre es V/);
  assert.ok(b.ejercicios.some((e) => e.pag === 9 && /tautologías/.test(e.texto)));
  assert.equal(b.sinEtiquetas, false);
});

test("bloques en hoja de problemas", () => {
  const b = f.bloques(["1. Calcular x.\n2. Probar y."], "ejercicios");
  assert.deepEqual(b.ejercicios.map((e) => e.texto), ["1. Calcular x.", "2. Probar y."]);
});

test("bloques sin etiquetas", () => {
  const b = f.bloques(["Texto suelto de una diapositiva"], "teoria");
  assert.equal(b.sinEtiquetas, true);
});

test("cursoDe", () => {
  const p = paginasDe("Problemas_Tema_1.txt");
  assert.equal(f.cursoDe(p[0], "Problemas_Tema_1_Codificacion_20_21.pdf"), "2014-15");
  assert.equal(f.cursoDe("", "Examen_20_21.pdf"), "20-21");
  assert.equal(f.cursoDe("", "Tema_1.pdf"), null);
});

test("enlacesWiki palabra completa", () => {
  assert.deepEqual(f.enlacesWiki("las leyes de morgan y BCDs", ["Leyes de Morgan", "BCD", "index"]), ["Leyes de Morgan"]);
  assert.deepEqual(f.enlacesWiki("tautologías y contradicciones", ["Tautologías y contradicciones", "Fuente - X", "EJEMPLO Y", "log"]), ["Tautologías y contradicciones"]);
});

const ORIGEN = "raw/Algebra/Tema_1_Logica.pdf";
const fichaLogica = () => f.fichaMarkdown({
  asignatura: "Algebra", tema: "Algebra - Logica", origen: ORIGEN, tipo: "teoria", paginas: 19, imagen: [1],
  motores: { pdftotext: [2, 9], pdfjs: [] }, huella: "abc", fecha: "2026-11-12",
  bloques: f.bloques(f.limpiar(LOGICA), "teoria"), relacionadas: ["Tautologías y contradicciones"], curso: null, esMd: false,
});

test("ficha cita páginas", () => {
  const md = fichaLogica();
  assert.ok(md.includes("[[raw/Algebra/Tema_1_Logica.pdf#page=9|pág. 9]]"));
  const ej = md.split("## Ejercicios")[1].split("\n## ")[0];
  assert.match(ej, /^- \[ \] .+/m);
  assert.ok(md.includes("[[Tautologías y contradicciones]]"));
});

test("frontmatter legible", async () => {
  const vault = require("../server/lib/vault");
  await vault.iniciar();
  const { fm } = vault.separar(fichaLogica());
  assert.equal(fm.tipo, "ficha");
  assert.equal(typeof fm.paginas, "number");
  assert.deepEqual(fm.paginas_imagen, [1]);
  assert.equal(fm.origen, "[[" + ORIGEN + "]]");
  assert.equal(fm.tema, "[[Algebra - Logica]]");
});

test("ficha de OneNote cita el encabezado", () => {
  const md = f.fichaMarkdown({
    asignatura: "Algebra", tema: "", origen: "raw/Algebra/OneNote/Pagina.md", tipo: "teoria", paginas: 1, imagen: [], motores: {}, huella: "h", fecha: "2026-11-12",
    bloques: { definiciones: [{ nombre: "Matriz", texto: "Tabla de números.", pag: 1 }], resultados: [], ejercicios: [], sinEtiquetas: false },
    relacionadas: [], curso: null, esMd: true, secciones: ["Repaso"],
  });
  assert.ok(md.includes("[[raw/Algebra/OneNote/Pagina#Repaso|Repaso]]"));
});

test("preguntasDe", () => {
  const p = f.preguntasDe([{ nombre: "Tautología", texto: "Siempre V.", pag: 9 }, { nombre: "", texto: "Sin nombre", pag: 3 }], ORIGEN);
  assert.equal(p.length, 1);
  assert.equal(p[0].pregunta, "¿Qué es Tautología?");
  assert.equal(p[0].respuesta, "Siempre V.");
  assert.equal(p[0].pag, 9);
});

test("limpiar normaliza las letras matemáticas de Unicode", () => {
  const r = f.limpiar(["Calcule ∫ 𝒅𝒍 con 𝝋 = 𝝅 / 𝟐 y 𝑑𝜌"]);
  assert.equal(r[0], "Calcule ∫ dl con φ = π / 2 y dρ");
});

test("limpiar junta los símbolos ilegibles (�) en un marcador", () => {
  const r = f.limpiar(["Calcule ∫���==�� �� a lo largo de la curva ��� = 0"]);
  assert.equal(r[0], "Calcule ∫[fórmula] a lo largo de la curva [fórmula] = 0");
  assert.ok(!r[0].includes("�"));
});

test("tipoDoc: calendarios, horarios y guías no son exámenes", () => {
  assert.equal(f.tipoDoc("Calendario_Examenes_26_27.pdf"), "teoria");
  assert.equal(f.tipoDoc("Calendario de pruebas de evaluación.pdf"), "teoria");
  assert.equal(f.tipoDoc("Guía de aprendizaje - examen final.pdf"), "teoria");
});
