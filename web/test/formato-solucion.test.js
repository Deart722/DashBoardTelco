// Solución detectada por el formato del PDF (lib/formato-solucion.js, puro): en rojo, o texto normal tras un enunciado en negrita.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "formato-solucion.js")).href);
const L = (y, texto, negrita = 0, rojo = 0) => ({ y, texto, negrita, rojo });
const enunciado = (y) => L(y, "1. Calcule la densidad superficial de corriente que se genera en todos los puntos del cono", 1);
const normal = (y) => L(y, "Situando el vértice del cono en el origen del sistema de coordenadas", 0);

test("negrita: la zona empieza en la primera línea normal tras el enunciado", async () => {
  const { inicioNegrita } = await cargar();
  const lineas = [enunciado(0.1), L(0.13, "o", 0), L(0.15, "y el eje del cono con velocidad constante", 0.9), normal(0.2), normal(0.3)];
  assert.equal(inicioNegrita(lineas), 0.2);
});

test("negrita: una cabecera corta o un enunciado sin nada detrás no tapan", async () => {
  const { inicioNegrita } = await cargar();
  assert.equal(inicioNegrita([L(0.1, "Ejercicio 1 (2 puntos)", 1), normal(0.2)]), null);
  assert.equal(inicioNegrita([enunciado(0.1)]), null);
  assert.equal(inicioNegrita([normal(0.1), enunciado(0.2), normal(0.3)]), null);
});

test("negrita: solo vale si la mayoría de los ejercicios del PDF siguen ese patrón", async () => {
  const { usaNegrita } = await cargar();
  const si = [enunciado(0.1), normal(0.2)], no = [normal(0.1), normal(0.2)];
  assert.equal(usaNegrita([si, si, si, no]), true);
  assert.equal(usaNegrita([si, si, no, no]), false);
  assert.equal(usaNegrita([si, si]), false);
});

test("rojo: desde la primera línea roja, si hay rojo de sobra para ser una solución", async () => {
  const { inicioRojo } = await cargar();
  const roja = (y) => L(y, "assertEquals(paredes.size(), size); la pared no se ha añadido", 0, 1);
  assert.equal(inicioRojo([normal(0.1), roja(0.4), roja(0.5), roja(0.6)]), 0.4);
  assert.equal(inicioRojo([L(0.1, "Importante", 0, 1), normal(0.2)]), null);
});

test("letras matemáticas en negrita cuentan como negrita", async () => {
  const { fraccionNegrita } = await cargar();
  assert.equal(fraccionNegrita([{ str: "𝒅𝒍", negrita: false }]), 1);
  assert.equal(fraccionNegrita([{ str: "𝑑𝑙", negrita: false }]), 0);
  assert.equal(fraccionNegrita([{ str: "ab", negrita: true }, { str: "cd", negrita: false }]), 0.5);
});

test("negrita: enunciado de una línea con límites de integral encima", async () => {
  const { inicioNegrita } = await cargar();
  const lineas = [L(0.206, "𝝋 =", 0.5), L(0.22, "1. Calcule 𝒅𝒍 a lo largo de la curva 𝝆 = 𝐜𝐨𝐬 𝝋 , situada en el plano 𝒛 = 𝟎", 0.91), L(0.245, "𝑑𝑙 = | 𝑑𝑙 | = | 𝑑𝜌 + 𝑑𝑧 |", 0)];
  assert.equal(inicioNegrita(lineas), 0.245);
});

test("el velo empieza por debajo de la línea anterior, sin morder el enunciado", async () => {
  const { bordeVelo } = await cargar();
  assert.ok(Math.abs(bordeVelo(0.417, 0.401) - 0.406) < 1e-9); // líneas juntas
  assert.ok(Math.abs(bordeVelo(0.5, 0.4) - 0.484) < 1e-9);   // con hueco: el margen normal
  assert.ok(Math.abs(bordeVelo(0.3, null) - 0.284) < 1e-9);
});
