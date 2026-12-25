// Zonas de solución que el visor tapa en los exámenes que traen la solución (lib/tapar.js, puro).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "tapar.js")).href);
const L = (y, texto) => ({ y, texto });

test("tapa desde «Solución» hasta el siguiente enunciado y hasta el final si no hay más", async () => {
  const { zonasSolucion } = await cargar();
  const p1 = [L(0.1, "1. Calcule la integral"), L(0.3, "Solución: aplicando Stokes"), L(0.45, "= 2π"), L(0.6, "2. Razone si el campo"), L(0.8, "Solution. The field")];
  assert.deepEqual(zonasSolucion([p1]), [{ pag: 1, desde: 0.3, hasta: 0.6 }, { pag: 1, desde: 0.8, hasta: 1 }]);
});

test("la zona sigue en la página siguiente hasta el próximo enunciado", async () => {
  const { zonasSolucion } = await cargar();
  const p1 = [L(0.1, "Ejercicio 1. Sea A"), L(0.5, "SOLUCIÓN")], p2 = [L(0.05, "luego det(A) = 0"), L(0.4, "Ejercicio 2 Sea B"), L(0.7, "Resolución: …")];
  assert.deepEqual(zonasSolucion([p1, p2]), [{ pag: 1, desde: 0.5, hasta: 1 }, { pag: 2, desde: 0, hasta: 0.4 }, { pag: 2, desde: 0.7, hasta: 1 }]);
});

test("una página entera de solución entre dos enunciados", async () => {
  const { zonasSolucion } = await cargar();
  const p1 = [L(0.2, "Problema 1 Un circuito"), L(0.7, "Respuesta:")], p2 = [L(0.3, "Vo = 5 V"), L(0.6, "Ic = 1 mA")], p3 = [L(0.1, "Problema 2 Un diodo")];
  assert.deepEqual(zonasSolucion([p1, p2, p3]), [{ pag: 1, desde: 0.7, hasta: 1 }, { pag: 2, desde: 0, hasta: 1 }]);
});

test("sin ninguna línea de solución no se tapa nada", async () => {
  const { zonasSolucion } = await cargar();
  assert.deepEqual(zonasSolucion([[L(0.1, "1. Calcule"), L(0.5, "2. Razone")]]), []);
  assert.deepEqual(zonasSolucion([]), []);
});

test("un título como «Soluciones de exámenes» no abre zona", async () => {
  const { zonasSolucion } = await cargar();
  assert.deepEqual(zonasSolucion([[L(0.05, "Soluciones de exámenes de cursos anteriores"), L(0.2, "1. Calcule")]]), []);
});

test("«respuesta al impulso» es parte del enunciado; solo «Respuesta:» abre una zona", async () => {
  const { zonasSolucion } = await cargar();
  assert.deepEqual(zonasSolucion([[L(0.1, "1. Sea el sistema cuya"), L(0.2, "respuesta al impulso es h(t)"), L(0.3, "Respuesta en frecuencia H")]]), []);
  assert.deepEqual(zonasSolucion([[L(0.4, "Respuesta: 3")]]), [{ pag: 1, desde: 0.4, hasta: 1 }]);
  assert.deepEqual(zonasSolucion([[L(0.5, "RESPUESTA")]]), [{ pag: 1, desde: 0.5, hasta: 1 }]);
});
