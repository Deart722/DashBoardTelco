// Propuesta 9: validador de solo lectura (tools/validar.js) con vaults temporales.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { vaultTemporal, foto } = require("./ayuda");

const SCRIPT = path.resolve(__dirname, "..", "tools", "validar.js");
const D = "DashBoardTelco/";
const ASIG = "---\ntipo: asignatura\nnombre: A\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\nprofesor: P\nhoras_semana_plan: 4\n---\n# A\n";
const TEMA = "---\ntipo: tema\nasignatura: \"[[A]]\"\nnumero: 1\napuntes: []\narchivos: []\nflojo: false\n---\n# T\n";
const PREG = "---\ntipo: pregunta\nasignatura: \"[[A]]\"\ntema: \"[[T]]\"\norigen: \"[[W]]\"\nproximo_repaso: 2026-12-01\nintervalo: 1\nfacilidad: 2.5\nultimo:\nrepasos: 0\nfallos: 0\n---\nQ\n";
const base = (extra = {}) => ({ [D + "asignaturas/A.md"]: ASIG, [D + "temas/T.md"]: TEMA, ...extra });

function ejecutar(raiz) {
  const r = spawnSync(process.execPath, [SCRIPT, raiz], { encoding: "utf8", env: { ...process.env, DBT_VAULT: "" } });
  return { codigo: r.status, salida: r.stdout, err: r.stderr };
}

test("vault correcto: código 0 y sin cambios en disco", () => {
  const raiz = vaultTemporal(base({ [D + "repaso/T - P1.md"]: PREG }));
  const antes = foto(raiz);
  const r = ejecutar(raiz);
  assert.equal(r.codigo, 0, r.salida + r.err);
  assert.match(r.salida, /Resultado: sin errores\./);
  assert.match(r.salida, /Notas leídas: 3/);
  assert.equal(foto(raiz), antes);
  fs.rmSync(raiz, { recursive: true, force: true });
});

test("detecta cada tipo de problema", () => {
  const raiz = vaultTemporal(base({
    [D + "asignaturas/Mala.md"]: ASIG.replace("curso: 1", "curso: uno").replace("profesor: P\n", "").replace("---\n# A", "extra: 1\n---\n# A"),
    [D + "repaso/Rota.md"]: PREG.replace("2026-12-01", "2026-13-45").replace("\"[[T]]\"", "\"[[NoExiste]]\""),
    [D + "repaso/Tipo.md"]: PREG.replace("tipo: pregunta", "tipo: tema"),
    [D + "repaso/Yaml.md"]: "---\ntipo: pregunta\nasignatura: [sin cerrar\n---\nQ\n",
    [D + "repaso/Sin.md"]: "solo texto\n",
    [D + "sesiones/S.md"]: "---\ntipo: sesion\nfecha: 2026-11-16\nasignatura: \"[[Fantasma]]\"\ntema: \"\"\nminutos:\npomodoros: \n---\n",
  }));
  const r = ejecutar(raiz);
  assert.equal(r.codigo, 1, r.salida);
  const s = r.salida;
  assert.match(s, /asignaturas\/Mala\.md: profesor/);
  assert.match(s, /asignaturas\/Mala\.md: extra/);
  assert.match(s, /asignaturas\/Mala\.md: curso: "uno" no es un número entero/);
  assert.match(s, /repaso\/Rota\.md: proximo_repaso: "2026-13-45" no es una fecha/);
  assert.match(s, /repaso\/Rota\.md: tema → \[\[NoExiste\]\] no existe en temas\//);
  assert.match(s, /repaso\/Tipo\.md: «tema» en «repaso\/»/);
  assert.match(s, /ERROR repaso\/Yaml\.md/);
  assert.match(s, /repaso\/Sin\.md: no tiene cabecera YAML/);
  assert.match(s, /sesiones\/S\.md: minutos/);
  assert.match(s, /sesiones\/S\.md: asignatura → \[\[Fantasma\]\]/);
  assert.match(s, /Resultado: \d+ error\(es\) y 1 aviso\(s\)\./);
  fs.rmSync(raiz, { recursive: true, force: true });
});

test("los avisos no cambian el código de salida", () => {
  const raiz = vaultTemporal(base({
    [D + "examenes/E.md"]: "---\ntipo: examen\nasignatura: \"[[A]]\"\nfecha: 2026-12-02\npeso: 0.5\ntemas: []\nestado: hecha\nnueva: 1\n---\n",
  }));
  const r = ejecutar(raiz);
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /sin errores \(2 aviso/);
  fs.rmSync(raiz, { recursive: true, force: true });
});

test("carpeta inexistente: código 2", () => {
  const r = ejecutar(path.join(require("node:os").tmpdir(), "dbt-no-existe-" + process.pid));
  assert.equal(r.codigo, 2);
});
