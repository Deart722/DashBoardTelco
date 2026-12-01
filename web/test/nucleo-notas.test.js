// Núcleo compartido: interpretar notas sin disco. Compara con una copia congelada de la lectura anterior (vault.leerNota).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const NUCLEO = path.join(__dirname, "..", "public", "js", "nucleo");
const { load, CORE } = require(path.join(NUCLEO, "frontmatter.js"));
const N = require(path.join(NUCLEO, "notas.js"));

const reTitulo = (t) => new RegExp("^##\\s+" + t + "\\s*$", "i");
function rango(lineas, titulo) {
  const re = reTitulo(titulo), i = lineas.findIndex((x) => re.test(x.trim()));
  if (i === -1) return [-1, -1];
  let j = i + 1; while (j < lineas.length && !/^#{1,2}\s/.test(lineas[j])) j++;
  return [i, j];
}
// Copia congelada de la interpretación que hacía vault.leerNota antes del núcleo
function referencia(texto, carpeta, archivo, mtime) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fm = m ? load(m[1], { schema: CORE }) || {} : {};
  const nota = { ...fm, archivo, mtime };
  if (carpeta === "examenes") {
    nota.plan = [];
    const lp = texto.split(/\r?\n/), [ini, fin] = rango(lp, "Plan semanal");
    for (let linea = ini + 1; ini !== -1 && linea < fin; linea++) {
      const l = lp[linea].match(/^\s*- \[( |x|X)\] (.*)$/);
      if (!l) continue;
      const sem = l[2].match(/\[sem::\s*(\d{4}-\d{2}-\d{2})\]/);
      nota.plan.push({ hecho: l[1] !== " ", texto: l[2].replace(/\[sem::[^\]]*\]/, "").trim(), sem: sem ? sem[1] : null, linea, bruto: l[2] });
    }
    const le = texto.split(/\r?\n/), [ie, fe] = rango(le, "Entregables");
    nota.entregables = [];
    for (let k = ie + 1; ie !== -1 && k < fe; k++) {
      const l = le[k].match(/^\s*[-*] \[( |x|X)\] (.*)$/);
      if (l) nota.entregables.push({ hecho: l[1] !== " ", texto: l[2].trim(), linea: k, bruto: l[2] });
    }
  }
  if (carpeta === "temas" || carpeta === "fichas") {
    const ls = texto.split(/\r?\n/), [ini, fin] = rango(ls, "Ejercicios");
    nota.ejercicios = [];
    for (let k = ini + 1; ini !== -1 && k < fin; k++) {
      const l = ls[k].match(/^\s*[-*] \[( |x|X)\] (.*)$/);
      if (l) nota.ejercicios.push({ hecho: l[1] !== " ", texto: l[2].trim(), linea: k, bruto: l[2] });
    }
  }
  if (carpeta === "fichas") {
    const ls = texto.split(/\r?\n/);
    for (const [clave, titulo] of [["definiciones", "Definiciones"], ["resultados", "Resultados"]]) {
      const [ini, fin] = rango(ls, titulo);
      nota[clave] = ini === -1 ? [] : ls.slice(ini + 1, fin).map((l) => l.match(/^\s*[-*] (.*)$/)).filter(Boolean).map((x) => x[1].trim());
    }
  }
  if (carpeta === "repaso") {
    const cuerpo = texto.replace(/^---[\s\S]*?\r?\n---\r?\n?/, "");
    const l = cuerpo.split(/\r?\n/).find((x) => x.trim() && !x.startsWith(">") && !/^Tras repasar/.test(x.trim()));
    nota.texto = l ? l.trim() : "";
    const ls = cuerpo.split(/\r?\n/), i = ls.findIndex((x) => /^>\s*\[!question\]/i.test(x));
    const resp = [];
    if (i !== -1) for (let j = i + 1; j < ls.length && ls[j].startsWith(">"); j++) resp.push(ls[j].replace(/^>\s?/, ""));
    nota.respuesta = resp.join("\n").trim();
  }
  return nota;
}

const CASOS = [
  ["examenes", "---\ntipo: examen\nfecha: 2026-06-01\n---\n# E\n\n## Plan semanal\n- [ ] Tema 1 [sem:: 2026-05-04]\n- [x] Tema 2\ntexto suelto\n\n## Entregables\n- [x] Informe\n* [ ] Código\n\n## Otra\n- [ ] no\n"],
  ["examenes", "---\r\ntipo: examen\r\n---\r\n## Plan semanal\r\n- [X] Algo [sem:: 2026-01-02]\r\n"],
  ["examenes", "---\ntipo: examen\n---\nsin secciones\n"],
  ["temas", "---\ntipo: tema\nnumero: 3\nasignatura: \"[[Redes]]\"\narchivos:\n  - \"[[raw/a]]\"\n---\n# T\n\n## Ejercicios\n- [ ] Ej 1\n- [x] Ej 2\n\n## Fin\n- [ ] no\n"],
  ["fichas", "---\ntipo: ficha\n---\n## Definiciones\n- Una cosa\n* Otra\n\n## Resultados\n- R1\n\n## Ejercicios\n- [ ] E1\n"],
  ["fichas", "sin frontmatter\n## Definiciones\n- X\n"],
  ["repaso", "---\ntipo: pregunta\nproximo_repaso: 2026-02-03\nfacilidad: 2.5\n---\n¿Qué es X?\n\n> [!question]- Respuesta\n> Es Y.\n> Y más.\n\nTras repasar, actualiza.\n"],
  ["repaso", "---\r\ntipo: pregunta\r\n---\r\nPregunta\r\n> [!question]- Respuesta\r\n> R\r\n"],
  ["asignaturas", "---\nnombre: Redes\ncreditos: 6\n---\ncuerpo\n"],
  ["notas", "sin cabecera"],
  ["sesiones", "---\n---\n"],
];

test("interpretarNota reproduce la lectura anterior para cada tipo de carpeta", () => {
  for (const [carpeta, texto] of CASOS) {
    assert.deepEqual(N.interpretarNota(texto, { carpeta, archivo: "N", version: 123.5 }), referencia(texto, carpeta, "N", 123.5), carpeta + ": " + JSON.stringify(texto.slice(0, 30)));
  }
});

test("interpretarNota usa version como mtime (número o SHA)", () => {
  assert.equal(N.interpretarNota("---\na: 1\n---\n", { carpeta: "notas", archivo: "x", version: "abc123" }).mtime, "abc123");
});

test("seccionDe, rangoSeccion y añadir exportados con sus firmas", () => {
  const t = "# T\n## Ejercicios\n- [ ] a\n\n## Otra\nz\n";
  assert.equal(N.seccionDe(t, "Ejercicios"), "- [ ] a\n");
  assert.deepEqual(N.rangoSeccion(t.split("\n"), "Ejercicios"), [1, 4]);
  assert.deepEqual(N.rangoSeccion(t.split("\n"), "Nada"), [-1, -1]);
  assert.equal(N.anadirEjercicio(t, "b"), "# T\n## Ejercicios\n- [ ] a\n- [ ] b\n\n## Otra\nz\n");
  assert.equal(N.anadirCasilla("# T\n", "Plan", "x"), "# T\n\n## Plan\n- [ ] x\n");
  assert.ok(N.anadirArchivo("---\narchivos: []\n---\n", "[[raw/a]]").includes("[[raw/a]]"));
});
