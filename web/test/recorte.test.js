// Región del PDF que ocupa cada ejercicio de una ficha (lib/recorte.js, puro).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = () => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "recorte.js")).href);
const L = (y, texto) => ({ y, texto });
const E = (texto, pag) => texto + " ([[raw/A/x.pdf#page=" + pag + "|pág. " + pag + "]])";

test("cita: saca el PDF y la página; sin PDF no hay cita", async () => {
  const { cita } = await cargar();
  assert.deepEqual(cita(E("1. Calcule", 3)), { ruta: "raw/A/x.pdf", pag: 3 });
  assert.equal(cita("1. Calcule ([[raw/A/x.md#Uno|Uno]])"), null);
  assert.equal(cita("Hacer el boletín"), null);
});

test("de la línea del enunciado a la del siguiente", async () => {
  const { region } = await cargar();
  const p1 = [L(0.05, "Examen"), L(0.1, "1. Calcule ∫ dl"), L(0.2, "dl = 0"), L(0.5, "2. Razone si el campo"), L(0.7, "puede ser")];
  const textos = [E("1. Calcule ∫ dl dl = 0", 1), E("2. Razone si el campo puede ser", 1)];
  assert.deepEqual(region([p1], textos, 0), [{ pag: 1, desde: 0.1 - 0.016, hasta: 0.5 - 0.016 }]);
  assert.deepEqual(region([p1], textos, 1), [{ pag: 1, desde: 0.5 - 0.016, hasta: 1 }]);
});

test("si el siguiente está en otra página, incluye el final de una y el principio de otra", async () => {
  const { region } = await cargar();
  const p1 = [L(0.8, "1. Calcule la carga")], p2 = [L(0.1, "que continúa aquí"), L(0.4, "2. Razone el flujo")];
  const textos = [E("1. Calcule la carga", 1), E("2. Razone el flujo", 2)];
  assert.deepEqual(region([p1, p2], textos, 0), [{ pag: 1, desde: 0.8 - 0.016, hasta: 1 }, { pag: 2, desde: 0, hasta: 0.4 - 0.016 }]);
});

test("enunciado partido en varias líneas y con letras matemáticas", async () => {
  const { region } = await cargar();
  const p1 = [L(0.1, "3."), L(0.11, "Sea 𝐸 el campo"), L(0.9, "fin")];
  assert.deepEqual(region([p1], [E("3. Sea E el campo", 1)], 0), [{ pag: 1, desde: 0.1 - 0.016, hasta: 1 }]);
});

test("si no se encuentra el enunciado, la página entera", async () => {
  const { region } = await cargar();
  assert.deepEqual(region([[L(0.5, "otra cosa")]], [E("4. No está en la página", 1)], 0), [{ pag: 1, desde: 0, hasta: 1 }]);
});

test("velos: la parte de cada zona de solución que cae en el trozo, en fracciones del trozo", async () => {
  const { velos } = await cargar();
  const trozo = { pag: 2, desde: 0.2, hasta: 0.6 };
  const zonas = [{ pag: 1, desde: 0, hasta: 1 }, { pag: 2, desde: 0.416, hasta: 1 }];
  const [v, ...resto] = velos(trozo, zonas);
  assert.equal(resto.length, 0);
  assert.ok(Math.abs(v.desde - 0.5) < 1e-9 && v.hasta === 1, JSON.stringify(v));
});

test("velos: una zona que acaba antes del trozo o apenas lo roza no tapa nada", async () => {
  const { velos } = await cargar();
  assert.deepEqual(velos({ pag: 1, desde: 0.5, hasta: 0.8 }, [{ pag: 1, desde: 0.1, hasta: 0.516 }]), []);
});

test("velos: dos zonas que se pisan salen como una", async () => {
  const { velos } = await cargar();
  const v = velos({ pag: 1, desde: 0, hasta: 1 }, [{ pag: 1, desde: 0.516, hasta: 1 }, { pag: 1, desde: 0.216, hasta: 1 }]);
  assert.equal(v.length, 1);
  assert.ok(Math.abs(v[0].desde - 0.2) < 1e-9 && v[0].hasta === 1, JSON.stringify(v));
});

test("cubrir: desde que empieza la solución se tapa hasta el final del ejercicio, aunque la zona se cierre antes", async () => {
  const { cubrir } = await cargar();
  const trozos = [{ pag: 1, desde: 0, hasta: 1 }, { pag: 2, desde: 0, hasta: 0.5 }, { pag: 3, desde: 0, hasta: 0.5 }];
  const [a, b, c] = cubrir(trozos, [{ pag: 2, desde: 0.116, hasta: 0.3 }]);
  assert.deepEqual(a, []);
  assert.equal(b.length, 1);
  assert.ok(Math.abs(b[0].desde - 0.2) < 1e-9 && b[0].hasta === 1, JSON.stringify(b));
  assert.deepEqual(c, [{ desde: 0, hasta: 1 }]);
  assert.deepEqual(cubrir(trozos, []), [[], [], []]);
});
