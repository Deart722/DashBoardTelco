// U6 (preguntas de las definiciones de un tema) y U12 (registrar sin teclear). Servidor en el 3001 contra un vault temporal.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { vaultTemporal, arrancar, post } = require("./ayuda");
const fichas = require("../server/lib/fichas");

const ASIG = "---\ntipo: asignatura\nnombre: \"Algebra\"\nestado: cursando\n---\n# Algebra\n";
const TEMA = "---\ntipo: tema\nasignatura: \"[[Algebra]]\"\nnumero: 1\napuntes: []\narchivos: []\nflojo: false\n---\n# Algebra - Logica\n";
const defs = (n) => Array.from({ length: n }, (_, i) => "- **Concepto" + (i + 1) + "**: texto del concepto " + (i + 1) + " ([[raw/Algebra/x.pdf#page=" + (i + 1) + "|pág. " + (i + 1) + "]])");
const ficha = (n, extra = "") => "---\ntipo: ficha\nasignatura: \"[[Algebra]]\"\ntema: \"[[Algebra - Logica]]\"\norigen: \"[[raw/Algebra/x.pdf]]\"\ntipo_doc: teoria\n---\n\n# Ficha: x\n\n## Definiciones\n" + defs(n).join("\n") + "\n" + extra + "\n## Resultados\n- **Teorema 1**: no es definición ([[raw/Algebra/x.pdf#page=9|pág. 9]])\n\n## Relacionado\n- [[Algebra - Logica]]\n";
const base = (f) => ({ "DashBoardTelco/asignaturas/Algebra.md": ASIG, "DashBoardTelco/temas/Algebra - Logica.md": TEMA, "raw/Algebra/x.pdf": "no hace falta que sea un pdf", ...f });
const lista = (raiz) => fs.readdirSync(path.join(raiz, "DashBoardTelco", "repaso")).sort();

test("definicionesDeFicha: solo la sección Definiciones, con nombre, y la cita", () => {
  const r = fichas.definicionesDeFicha(ficha(2, "- sin nombre, no vale (pág. 3)\n"));
  assert.deepEqual(r, [{ nombre: "Concepto1", texto: "texto del concepto 1", cita: "pág. 1" }, { nombre: "Concepto2", texto: "texto del concepto 2", cita: "pág. 2" }]);
  assert.deepEqual(fichas.definicionesDeFicha("# nada"), []);
  // Página de OneNote: la cita es el encabezado
  assert.equal(fichas.definicionesDeFicha("## Definiciones\n- **Matriz**: tabla ([[raw/p#Repaso|Repaso]])\n")[0].cita, "Repaso");
});

test("U6: crea hasta 10 por pulsación, omite las existentes y usa el formato de la pregunta", async (t) => {
  const raiz = vaultTemporal(base({
    "DashBoardTelco/fichas/Algebra - x.md": ficha(12),
    "DashBoardTelco/repaso/Algebra - Logica - P1.md": "---\ntipo: pregunta\nasignatura: \"[[Algebra]]\"\ntema: \"[[Algebra - Logica]]\"\norigen: \"[[raw/Algebra/x.pdf]]\"\nproximo_repaso: 2026-11-16\nintervalo: 1\nfacilidad: 2.5\nultimo:\nrepasos: 0\n---\n¿Qué es Concepto1?\n\n> [!question]- Respuesta\n> a mano\n",
  }));
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const r1 = await post(srv.url, "/api/procesar/preguntas", { asignatura: "Algebra", tema: "Algebra - Logica" });
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.match(r1.json.mensaje, /^10 preguntas creadas/);
  assert.match(r1.json.mensaje, /Quedan 1 definiciones/);
  assert.equal(lista(raiz).length, 11); // la de mano + 10
  const p2 = fs.readFileSync(path.join(raiz, "DashBoardTelco", "repaso", "Algebra - Logica - P2.md"), "utf8");
  assert.match(p2, /^---\ntipo: pregunta\nasignatura: "\[\[Algebra\]\]"\ntema: "\[\[Algebra - Logica\]\]"\norigen: "\[\[raw\/Algebra\/x\.pdf\]\]"\nproximo_repaso: \d{4}-\d{2}-\d{2}\nintervalo: 1\nfacilidad: 2\.5\nultimo:\nrepasos: 0\n---\n¿Qué es Concepto2\?\n\n> \[!question\]- Respuesta\n> texto del concepto 2\n> Ficha: \[\[Algebra - x\]\], pág\. 2\n/);
  // Concepto1 ya existía a mano: no se repite
  assert.equal(lista(raiz).filter((f) => fs.readFileSync(path.join(raiz, "DashBoardTelco", "repaso", f), "utf8").includes("¿Qué es Concepto1?")).length, 1);
  // Segunda pulsación: la que quedaba; tercera: nada
  const r2 = await post(srv.url, "/api/procesar/preguntas", { asignatura: "Algebra", tema: "Algebra - Logica" });
  assert.match(r2.json.mensaje, /^1 pregunta creada/);
  assert.equal(lista(raiz).length, 12);
  const r3 = await post(srv.url, "/api/procesar/preguntas", { asignatura: "Algebra", tema: "Algebra - Logica" });
  assert.equal(r3.status, 200);
  assert.match(r3.json.mensaje, /No hay definiciones nuevas/);
  assert.equal(lista(raiz).length, 12);
});

test("U6: sin fichas, sin origen válido, tema inexistente y sin cabecera X-DBT", async (t) => {
  const raiz = vaultTemporal(base({ "DashBoardTelco/fichas/Algebra - sin origen.md": ficha(3).replace("[[raw/Algebra/x.pdf]]", "[[raw/Algebra/no-existe.pdf]]") }));
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const r = await post(srv.url, "/api/procesar/preguntas", { asignatura: "Algebra", tema: "Algebra - Logica" });
  assert.equal(r.status, 200);
  assert.match(r.json.mensaje, /No hay definiciones nuevas/);
  assert.equal(lista(raiz).length, 0, "el origen es obligatorio: sin él no se crea nada");
  assert.equal((await post(srv.url, "/api/procesar/preguntas", { asignatura: "Algebra", tema: "Nada" })).status, 400);
  assert.equal((await post(srv.url, "/api/procesar/preguntas", { asignatura: "Inventada", tema: "Algebra - Logica" })).status, 400);
  const sinX = await fetch(srv.url + "/api/procesar/preguntas", { method: "POST", headers: { "Content-Type": "application/json", Origin: srv.url }, body: "{}" });
  assert.notEqual(sinX.status, 200);
});

test("U12: valores de la sesión del foco y de la nota de una fecha", async () => {
  const u = await import(pathToFileURL(path.resolve(__dirname, "..", "public", "js", "lib", "u12.js")).href);
  assert.deepEqual(u.sesionDeFoco({ asig: "Algebra", tema: "Algebra - Logica", dur: 25 }, "2026-11-16"), { fecha: "2026-11-16", asignatura: "Algebra", tema: "Algebra - Logica", minutos: "25", pomodoros: "", comentario: "" });
  assert.deepEqual(u.notaDeFecha({ archivo: "Final 1 - Algebra - 2026-12-02", tipo: "examen", asignatura: "[[Algebra]]", fecha: "2026-12-02", peso: 0.8 }), { asignatura: "Algebra", prueba: "examen", fecha: "2026-12-02", peso: "80" });
  assert.equal(u.notaDeFecha({ archivo: "Parcial 1 - Algebra - 2026-11-20", tipo: "examen", asignatura: "[[Algebra]]", fecha: "2026-11-20", peso: "" }).prueba, "parcial");
  assert.deepEqual(u.notaDeFecha({ archivo: "Practica VHDL 2 - X - 2026-11-15", tipo: "practica", asignatura: "[[X]]", fecha: "2026-11-15", peso: 0.2 }), { asignatura: "X", prueba: "práctica", fecha: "2026-11-15", peso: "20" });
  assert.equal(u.notaDeFecha({ tipo: "entrega", asignatura: "[[X]]", fecha: "2026-11-15", peso: 0.125 }).peso, "12.5");
  assert.equal(u.notaDeFecha({ tipo: "laboratorio", asignatura: "[[X]]", fecha: "2026-11-15" }).peso, "");
});

test("U12: la sesión del foco se guarda con POST /api/sesion tal como la manda la web", async (t) => {
  const raiz = vaultTemporal(base({}));
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const u = await import(pathToFileURL(path.resolve(__dirname, "..", "public", "js", "lib", "u12.js")).href);
  const r = await post(srv.url, "/api/sesion", u.sesionDeFoco({ asig: "Algebra", tema: "Algebra - Logica", dur: 25 }, "2026-11-16"));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const nota = fs.readFileSync(path.join(raiz, "DashBoardTelco", "sesiones", "Sesion 2026-11-16 Algebra.md"), "utf8");
  assert.match(nota, /minutos: 25/);
  assert.match(nota, /tema: "\[\[Algebra - Logica\]\]"/);
});
