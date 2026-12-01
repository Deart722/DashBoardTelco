// tools/configurar-remoto.ps1 con -Simular (solo imprime; no crea nada) y las plantillas de remoto/.
// Nunca toca C:\Vault ni la red.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const WEB = path.resolve(__dirname, "..");
const SCRIPT = path.join(WEB, "tools", "configurar-remoto.ps1");
const PLANTILLA = (n) => path.join(WEB, "remoto", n);

function listar(dir) {
  const salida = [];
  const rec = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === ".copias") continue;
      const p = path.join(d, e.name);
      salida.push(path.relative(dir, p));
      if (e.isDirectory()) rec(p);
    }
  };
  if (fs.existsSync(dir)) rec(dir);
  return salida.sort();
}

function simular(vault, extra = []) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-cfg-cwd-"));
  const antesWeb = JSON.stringify(listar(WEB));
  const antesVault = JSON.stringify(listar(vault));
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-Simular", "-Vault", vault, ...extra], { encoding: "utf8", windowsHide: true, cwd, input: "" });
  const res = {
    codigo: r.status, salida: r.stdout, err: r.stderr, resto: listar(cwd),
    webIgual: antesWeb === JSON.stringify(listar(WEB)), vaultIgual: antesVault === JSON.stringify(listar(vault)),
  };
  fs.rmSync(cwd, { recursive: true, force: true });
  return res;
}

test("configurar -Simular: lista las acciones en orden y no crea nada", () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-cfg-vault-"));
  try {
    fs.mkdirSync(path.join(vault, "raw"));
    fs.writeFileSync(path.join(vault, "raw", "a.md"), "x");
    const r = simular(vault);
    assert.equal(r.codigo, 0, r.err + r.salida);
    const orden = [
      "Comprobar herramientas",
      "Crear el repositorio privado de notas",
      "Inicializar el vault con la lista blanca",
      "Subir las notas",
      "Activar GitHub Pages",
      "Lanzar el flujo panel",
      "Crear la tarea programada SincronizarNotas",
      "Instrucciones del token",
    ];
    let desde = 0;
    orden.forEach((t, i) => {
      const pos = r.salida.indexOf(`Paso ${i + 1}/8: ${t}`, desde);
      assert.ok(pos >= 0, `falta o desordenado: ${t}\n${r.salida}`);
      desde = pos;
    });
    assert.match(r.salida, /SIMULACI.N/);
    assert.match(r.salida, /gh repo create Deart722\/dashboardtelco-notas --private/);
    assert.match(r.salida, /gh workflow run panel\.yml -R Deart722\/dashboardtelco-notas/);
    assert.match(r.salida, /sincronizar-notas\.ps1"? -Vault .*-Registro .*\.sync/);
    assert.match(r.salida, /https:\/\/deart722\.github\.io\/DashBoardTelco\//);
    assert.match(r.salida, /https:\/\/github\.com\/settings\/personal-access-tokens\/new/);
    assert.match(r.salida, /Solo el repositorio dashboardtelco-notas/);
    assert.match(r.salida, /Contents: Read and write/);
    assert.match(r.salida, /Metadata: Read/);
    assert.match(r.salida, /Conectar/);
    assert.ok(!/push --force|push -f/.test(r.salida), "no debe usar --force");
    assert.equal(r.vaultIgual, true, "el vault no cambia");
    assert.equal(r.webIgual, true, "web/ no cambia");
    assert.deepEqual(r.resto, [], "nada fuera del vault temporal");
    assert.ok(!fs.existsSync(path.join(vault, ".git")));
  } finally { fs.rmSync(vault, { recursive: true, force: true }); }
});

test("configurar -Simular: respeta -RepoNotas", () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-cfg-vault-"));
  try {
    const r = simular(vault, ["-RepoNotas", "Otro/notas-x"]);
    assert.equal(r.codigo, 0, r.err);
    assert.match(r.salida, /gh repo create Otro\/notas-x --private/);
  } finally { fs.rmSync(vault, { recursive: true, force: true }); }
});

// Comprueba la plantilla con git de verdad (check-ignore) en un repositorio temporal
test("gitignore-notas: lista blanca de la spec", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-cfg-ign-"));
  try {
    spawnSync("git", ["-C", repo, "init", "-q"]);
    fs.copyFileSync(PLANTILLA("gitignore-notas.txt"), path.join(repo, ".gitignore"));
    const ignorado = (p) => spawnSync("git", ["-C", repo, "check-ignore", "-q", "--no-index", p]).status === 0;
    for (const p of ["raw/a.pdf", "raw/assets/i.png", ".obsidian/app.json", "graphify-out/graph.json", "web/x.js", "node_modules/x/y.js",
      "DashBoardTelco/web/server.js", "DashBoardTelco/node_modules/x.js", "CLAUDE.md", ".claude/a.md", "Claude outputs/a.md", "otra/cosa.md", "x.base", "wiki/raw/a.md"]) {
      assert.equal(ignorado(p), true, `debe ignorarse: ${p}`);
    }
    for (const p of ["DashBoardTelco/raw-indice.json", ".github/workflows/panel.yml", "DashBoardTelco/asignaturas/A.md", "DashBoardTelco/plantillas/p.md",
      "DashBoardTelco/Dashboard.md", "wiki/index.md", "output/2026-01-01 X.md", "Bienvenido.md", ".gitignore", ".gitattributes"]) {
      assert.equal(ignorado(p), false, `debe incluirse: ${p}`);
    }
  } finally { fs.rmSync(repo, { recursive: true, force: true }); }
});

test("gitattributes-notas: LF y binarios", () => {
  const t = fs.readFileSync(PLANTILLA("gitattributes-notas.txt"), "utf8");
  assert.ok(!t.includes("\r"));
  const lineas = t.split("\n").map((l) => l.trim());
  for (const l of ["* text=auto eol=lf", "*.md text eol=lf", "*.json text eol=lf"]) assert.ok(lineas.includes(l), l);
  for (const e of ["pdf", "png", "jpg", "jpeg", "gif", "webp", "zip", "docx", "pptx", "xlsx"]) assert.ok(lineas.includes(`*.${e} binary`), e);
});

test("el script del configurador no tiene errores de sintaxis (modo real incluido)", () => {
  const cmd = `$e=$null;$t=$null;[void][Management.Automation.Language.Parser]::ParseFile('${SCRIPT}',[ref]$t,[ref]$e);exit $e.Count`;
  const r = spawnSync("powershell", ["-NoProfile", "-Command", cmd], { encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("plantillas y script: LF, y el script es solo ASCII", () => {
  for (const f of ["gitignore-notas.txt", "gitattributes-notas.txt", "panel.yml"]) assert.ok(!fs.readFileSync(PLANTILLA(f), "utf8").includes("\r"), f);
  const s = fs.readFileSync(SCRIPT);
  assert.ok(![...s].some((b) => b > 127), "solo ASCII");
});
