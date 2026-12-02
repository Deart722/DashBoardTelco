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
    assert.match(r.salida, /gh run watch --exit-status/);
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

// Modo real contra un remoto desnudo local (insteadOf), sin gh, sin red y sin navegador
const ID = { GIT_AUTHOR_NAME: "Prueba", GIT_AUTHOR_EMAIL: "p@example.invalid", GIT_COMMITTER_NAME: "Prueba", GIT_COMMITTER_EMAIL: "p@example.invalid" };
function escenarioReal(prepararVault) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-cfg-real-"));
  const vault = path.join(raiz, "vault");
  const bare = path.join(raiz, "remoto.git");
  fs.mkdirSync(vault);
  spawnSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  const w = (rel, t) => { const p = path.join(vault, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
  w("DashBoardTelco/asignaturas/A.md", "a\n"); w("wiki/w.md", "w\n"); w("raw/r.md", "r\n"); w(".obsidian/c.json", "{}\n"); w("graphify-out/g.json", "{}\n");
  if (prepararVault) prepararVault(vault, w);
  const ejecutar = (respuestas) => {
    const env = { ...process.env, ...ID, GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: `url.${bare.replace(/\\/g, "/")}.insteadOf`, GIT_CONFIG_VALUE_0: "https://github.com/Deart722/dashboardtelco-notas.git" };
    const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-Vault", vault, "-SinGh", "-SinNavegador", "-Respuestas", respuestas], { encoding: "utf8", windowsHide: true, env, input: "" });
    return { codigo: r.status, salida: r.stdout + r.stderr };
  };
  const ficheros = () => { const r = spawnSync("git", ["--git-dir", bare, "ls-tree", "-r", "--name-only", "main"], { encoding: "utf8" }); return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : null; };
  return { vault, ejecutar, ficheros, limpiar: () => fs.rmSync(raiz, { recursive: true, force: true }) };
}
const git = (dir, ...a) => spawnSync("git", ["-c", "user.name=P", "-c", "user.email=p@example.invalid", "-C", dir, ...a], { encoding: "utf8" });

test("configurar real: sube al remoto y deja fuera raw/, .obsidian/ y graphify-out/", () => {
  const e = escenarioReal();
  try {
    const r = e.ejecutar("S,S,N");
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /Notas subidas/);
    assert.match(r.salida, /Comprobado: raw/);
    const f = e.ficheros();
    assert.ok(f, "el remoto tiene main");
    for (const p of ["DashBoardTelco/asignaturas/A.md", "wiki/w.md", ".github/workflows/panel.yml", ".gitignore", ".gitattributes"]) assert.ok(f.includes(p), p);
    assert.ok(!f.some((p) => /^(raw|\.obsidian|graphify-out)\//.test(p)), f.join(","));
    // idempotente: repetir no falla
    const r2 = e.ejecutar("S,S,N");
    assert.equal(r2.codigo, 0, r2.salida);
  } finally { e.limpiar(); }
});

test("configurar real: un .gitignore distinto conservado impide subir raw/", () => {
  const e = escenarioReal((v, w) => w(".gitignore", "*.tmp\n"));
  try {
    const r = e.ejecutar("S,N,N");
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /ERROR: Se iban a subir/);
    assert.match(r.salida, /raw/);
    assert.ok(!/Comprobado: raw/.test(r.salida));
    assert.equal(e.ficheros(), null, "no se ha subido nada");
  } finally { e.limpiar(); }
});

test("configurar real: raw/ ya rastreado impide subir", () => {
  const e = escenarioReal((v) => { git(v, "init", "-q", "-b", "main"); git(v, "add", "-f", "raw/r.md"); git(v, "commit", "-q", "-m", "x"); });
  try {
    const r = e.ejecutar("S,S,N");
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /ERROR: Se iban a subir 1 archivos de raw\//);
    assert.equal(e.ficheros(), null);
  } finally { e.limpiar(); }
});

test("configurar real: raw/ en el historial (ya no rastreado) impide subir", () => {
  const e = escenarioReal((v) => {
    git(v, "init", "-q", "-b", "main"); git(v, "add", "-f", "raw/r.md"); git(v, "commit", "-q", "-m", "x");
    git(v, "rm", "-q", "--cached", "raw/r.md"); git(v, "commit", "-q", "-m", "quita raw");
  });
  try {
    const r = e.ejecutar("S,S,N");
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /ERROR: Las carpetas raw, \.obsidian o graphify-out aparecen en el historial/);
    assert.ok(!/Notas subidas/.test(r.salida));
    assert.equal(e.ficheros(), null, "no se ha subido nada");
  } finally { e.limpiar(); }
});

test("configurar real: HEAD suelto da un mensaje claro y no crea commits", () => {
  const e = escenarioReal((v, w) => {
    git(v, "init", "-q", "-b", "main"); git(v, "add", "-f", "wiki/w.md"); git(v, "commit", "-q", "-m", "x"); git(v, "checkout", "-q", "--detach");
  });
  try {
    const antes = git(e.vault, "rev-parse", "HEAD").stdout;
    const r = e.ejecutar("S,S,N");
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.salida, /ERROR: El vault est. en HEAD suelto/);
    assert.equal(git(e.vault, "rev-parse", "HEAD").stdout, antes, "no se ha creado ningun commit");
    assert.equal(e.ficheros(), null);
  } finally { e.limpiar(); }
});

test("configurar -Simular: espera una ejecucion nueva del flujo y explica como fijar la herramienta", () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-cfg-vault-"));
  try {
    const r = simular(vault);
    assert.equal(r.codigo, 0, r.err);
    assert.match(r.salida, /anota el id de la ejecuci.n m.s reciente/);
    assert.match(r.salida, /hasta 60 s/);
    assert.match(r.salida, /gh variable set DBT_HERRAMIENTA_REF -R Deart722\/dashboardtelco-notas --body <sha>/);
    assert.match(r.salida, /MultipleInstances sea IgnoreNew/);
    assert.match(r.salida, /raw, \.obsidian o graphify-out aparecen en el historial/);
    assert.ok(!/autostash/.test(r.salida));
  } finally { fs.rmSync(vault, { recursive: true, force: true }); }
});

test("configurar real sin gh: imprime los pasos a mano para fijar la herramienta", () => {
  const e = escenarioReal();
  try {
    const r = e.ejecutar("S,S,N");
    assert.equal(r.codigo, 0, r.salida);
    assert.match(r.salida, /DBT_HERRAMIENTA_REF/);
    assert.match(r.salida, /New repository variable/);
  } finally { e.limpiar(); }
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
