// tools/sincronizar-notas.ps1 contra un «remoto» local (repositorio desnudo) y dos clones en os.tmpdir(); GET /api/sync.
// Sin red, sin tocar C:\Vault ni la configuración global de git.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { arrancar, get, vaultTemporal } = require("./ayuda");

const SCRIPT = path.resolve(__dirname, "..", "tools", "sincronizar-notas.ps1");
const ID = ["-c", "user.name=Prueba", "-c", "user.email=prueba@example.invalid"];
const git = (dir, ...a) => {
  const r = spawnSync("git", [...ID, "-C", dir, ...a], { encoding: "utf8" });
  assert.equal(r.status, 0, `git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout;
};
const leer = (p) => fs.readFileSync(p, "utf8");
const escribir = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };

// Remoto desnudo + clones «pc» (el vault) y «otro» (la web remota o el móvil), con identidad local en cada repositorio
function escenario() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-sync-"));
  const remoto = path.join(raiz, "remoto.git");
  const pc = path.join(raiz, "pc");
  const otro = path.join(raiz, "otro");
  const registro = path.join(raiz, "registro");
  fs.mkdirSync(remoto);
  git(remoto, "init", "--bare", "-b", "main");
  git(raiz, "clone", remoto, pc);
  git(pc, "config", "user.name", "Prueba"); git(pc, "config", "user.email", "prueba@example.invalid"); git(pc, "config", "core.autocrlf", "false");
  escribir(path.join(pc, "wiki", "Base.md"), "base\n");
  git(pc, "add", "-A"); git(pc, "commit", "-m", "inicial"); git(pc, "push", "-u", "origin", "main");
  git(raiz, "clone", remoto, otro);
  git(otro, "config", "user.name", "Otro"); git(otro, "config", "user.email", "otro@example.invalid"); git(otro, "config", "core.autocrlf", "false");
  return { raiz, remoto, pc, otro, registro, limpiar: () => fs.rmSync(raiz, { recursive: true, force: true }) };
}

function sincronizar(e, vault = e.pc) {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-Vault", vault, "-Registro", e.registro], { encoding: "utf8", windowsHide: true });
  let estado = null;
  try { estado = JSON.parse(leer(path.join(e.registro, "estado.json"))); } catch { /* sin estado */ }
  return { codigo: r.status, estado, log: (() => { try { return leer(path.join(e.registro, "sync.log")); } catch { return ""; } })() };
}

test("sync: sube un cambio local", () => {
  const e = escenario();
  try {
    escribir(path.join(e.pc, "wiki", "Nueva nota.md"), "hola\n");
    const r = sincronizar(e);
    assert.equal(r.codigo, 0);
    assert.equal(r.estado.resultado, "OK");
    assert.match(r.estado.fecha, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.match(r.log, /OK/);
    git(e.otro, "pull");
    assert.equal(leer(path.join(e.otro, "wiki", "Nueva nota.md")), "hola\n");
    const msg = git(e.pc, "log", "-1", "--format=%s").trim();
    assert.match(msg, /^pc: sincronización \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    // sin cambios: no crea otro commit
    const antes = git(e.pc, "rev-list", "--count", "HEAD").trim();
    assert.equal(sincronizar(e).estado.resultado, "OK");
    assert.equal(git(e.pc, "rev-list", "--count", "HEAD").trim(), antes);
  } finally { e.limpiar(); }
});

test("sync: baja un cambio remoto", () => {
  const e = escenario();
  try {
    escribir(path.join(e.otro, "wiki", "Desde la tablet.md"), "tablet\n");
    git(e.otro, "add", "-A"); git(e.otro, "commit", "-m", "web: nota"); git(e.otro, "push");
    const r = sincronizar(e);
    assert.equal(r.estado.resultado, "OK");
    assert.equal(leer(path.join(e.pc, "wiki", "Desde la tablet.md")), "tablet\n");
  } finally { e.limpiar(); }
});

test("sync: repara ORIG_HEAD y refs/remotes vacías o con ceros (apagado a mitad de git) y sincroniza; no toca refs/heads", () => {
  const e = escenario();
  try {
    escribir(path.join(e.otro, "wiki", "Tras el apagado.md"), "ok\n");
    git(e.otro, "add", "-A"); git(e.otro, "commit", "-m", "web: nota"); git(e.otro, "push");
    const gd = path.join(e.pc, ".git");
    const mainAntes = leer(path.join(gd, "refs", "heads", "main"));
    fs.writeFileSync(path.join(gd, "ORIG_HEAD"), " ".repeat(41));
    escribir(path.join(gd, "refs", "remotes", "origin", "panel"), "0".repeat(40) + "\n");
    const r = sincronizar(e);
    assert.equal(r.estado.resultado, "OK", r.log);
    assert.match(r.log, /AVISO Reparadas 2 referencias/);
    assert.equal(leer(path.join(e.pc, "wiki", "Tras el apagado.md")), "ok\n");
    assert.equal(fs.existsSync(path.join(gd, "refs", "remotes", "origin", "panel")), false);
    assert.notEqual(mainAntes, ""); // la rama propia sigue existiendo y avanzó con el pull
    assert.match(leer(path.join(gd, "refs", "heads", "main")), /^[0-9a-f]{40}\n$/);
    // sin daños: no avisa
    assert.doesNotMatch(sincronizar(e).log.split("\n").filter(Boolean).pop(), /AVISO/);
  } finally { e.limpiar(); }
});

test("sync: con conflicto no sube nada y escribe ERROR en estado.json", () => {
  const e = escenario();
  try {
    escribir(path.join(e.otro, "wiki", "Base.md"), "version remota\n");
    git(e.otro, "add", "-A"); git(e.otro, "commit", "-m", "remoto"); git(e.otro, "push");
    const remotoAntes = git(e.remoto, "rev-parse", "main").trim();
    escribir(path.join(e.pc, "wiki", "Base.md"), "version local\n");
    git(e.pc, "add", "-A"); git(e.pc, "commit", "-m", "local");
    const localAntes = git(e.pc, "rev-parse", "HEAD").trim();
    const r = sincronizar(e);
    assert.notEqual(r.codigo, 0);
    assert.equal(r.estado.resultado, "ERROR");
    assert.equal(r.estado.mensaje, "Conflicto al sincronizar con GitHub; no se ha subido nada. Abre el vault en Obsidian o git y resuélvelo.");
    assert.equal(git(e.remoto, "rev-parse", "main").trim(), remotoAntes);
    git(e.pc, "merge-base", "--is-ancestor", localAntes, "HEAD"); // el commit local sigue ahí (sin subir)
    assert.equal(git(e.pc, "status", "--porcelain").trim(), "", "vault limpio");
    assert.ok(!fs.existsSync(path.join(e.pc, ".git", "rebase-merge")) && !fs.existsSync(path.join(e.pc, ".git", "rebase-apply")), "rebase abortado");
    assert.ok(!/<<<<<<<|>>>>>>>/.test(leer(path.join(e.pc, "wiki", "Base.md"))), "sin marcadores");
    assert.equal(leer(path.join(e.pc, "wiki", "Base.md")), "version local\n");
    assert.ok(!/Base|wiki/.test(r.log + JSON.stringify(r.estado)), "ni el log ni el estado nombran notas");
  } finally { e.limpiar(); }
});

test("sync: con un rebase manual en curso o rutas sin fusionar, la guarda da ERROR sin abortar ni confirmar nada", () => {
  const e = escenario();
  try {
    escribir(path.join(e.otro, "wiki", "Base.md"), "version remota\n");
    git(e.otro, "add", "-A"); git(e.otro, "commit", "-m", "remoto"); git(e.otro, "push");
    escribir(path.join(e.pc, "wiki", "Base.md"), "version local\n");
    git(e.pc, "add", "-A"); git(e.pc, "commit", "-m", "local");
    const p = spawnSync("git", [...ID, "-C", e.pc, "pull", "--rebase"], { encoding: "utf8" });
    assert.notEqual(p.status, 0);
    assert.ok(fs.existsSync(path.join(e.pc, ".git", "rebase-merge")) || fs.existsSync(path.join(e.pc, ".git", "rebase-apply")));
    const remotoAntes = git(e.remoto, "rev-parse", "main").trim();
    const headAntes = git(e.pc, "rev-parse", "HEAD").trim();
    const r = sincronizar(e);
    assert.notEqual(r.codigo, 0);
    assert.equal(r.estado.resultado, "ERROR");
    assert.match(r.estado.mensaje, /^Hay un conflicto sin resolver en el vault; resuélvelo/);
    assert.ok(fs.existsSync(path.join(e.pc, ".git", "rebase-merge")) || fs.existsSync(path.join(e.pc, ".git", "rebase-apply")), "no aborta el rebase del usuario");
    assert.equal(git(e.pc, "rev-parse", "HEAD").trim(), headAntes, "nada confirmado");
    assert.ok(git(e.pc, "diff", "--name-only", "--diff-filter=U").includes("Base.md"), "siguen las rutas sin fusionar");
    assert.equal(git(e.remoto, "rev-parse", "main").trim(), remotoAntes);
    assert.ok(!fs.existsSync(path.join(e.pc, "DashBoardTelco", "raw-indice.json")), "no escribe el índice");
  } finally { e.limpiar(); }
});

test("sync: resuelto el conflicto, la siguiente ejecución sube el commit local pendiente", () => {
  const e = escenario();
  try {
    escribir(path.join(e.otro, "wiki", "Base.md"), "version remota\n");
    git(e.otro, "add", "-A"); git(e.otro, "commit", "-m", "remoto"); git(e.otro, "push");
    escribir(path.join(e.pc, "wiki", "Base.md"), "version local\n");
    git(e.pc, "add", "-A"); git(e.pc, "commit", "-m", "local");
    assert.equal(sincronizar(e).estado.resultado, "ERROR");
    const remotoAntes = git(e.remoto, "rev-parse", "main").trim();
    git(e.pc, "pull", "--rebase", "-X", "theirs"); // el usuario lo resuelve a mano (gana su versión local)
    assert.equal(sincronizar(e).estado.resultado, "OK");
    assert.notEqual(git(e.remoto, "rev-parse", "main").trim(), remotoAntes);
    assert.equal(git(e.remoto, "rev-parse", "main").trim(), git(e.pc, "rev-parse", "HEAD").trim());
    assert.equal(git(e.remoto, "show", "main:wiki/Base.md"), "version local\n");
  } finally { e.limpiar(); }
});

test("sync: un vault sin git da ERROR y no cambia nada", () => {
  const e = escenario();
  const sinGit = path.join(e.raiz, "sin-git");
  try {
    escribir(path.join(sinGit, "nota.md"), "x\n");
    const r = sincronizar(e, sinGit);
    assert.equal(r.estado.resultado, "ERROR");
    assert.equal(r.estado.mensaje, "El vault no es un repositorio git; ejecuta el configurador.");
    assert.deepEqual(fs.readdirSync(sinGit), ["nota.md"]);
  } finally { e.limpiar(); }
});

test("sync: escribe raw-indice.json ordenado, sin assets ni LEEME, y solo si cambia", () => {
  const e = escenario();
  try {
    escribir(path.join(e.pc, "raw", "b.md"), "b");
    escribir(path.join(e.pc, "raw", "Álgebra", "Tema 1.pdf"), "pdf");
    escribir(path.join(e.pc, "raw", "assets", "img.png"), "png");
    escribir(path.join(e.pc, "raw", "LEEME.md"), "leeme");
    escribir(path.join(e.pc, "raw", "a", "LEEME.txt"), "leeme");
    escribir(path.join(e.pc, "raw", "a", "c.md"), "c");
    assert.equal(sincronizar(e).estado.resultado, "OK");
    const idx = path.join(e.pc, "DashBoardTelco", "raw-indice.json");
    const bytes = fs.readFileSync(idx);
    assert.notEqual(bytes[0], 0xef, "sin BOM");
    const txt = bytes.toString("utf8");
    assert.ok(!txt.includes("\r"), "LF");
    assert.deepEqual(JSON.parse(txt), ["raw/a/c.md", "raw/b.md", "raw/Álgebra/Tema 1.pdf"]); // orden ordinal
    const m1 = fs.statSync(idx).mtimeMs;
    assert.equal(sincronizar(e).estado.resultado, "OK");
    assert.equal(fs.statSync(idx).mtimeMs, m1, "no se reescribe si no cambia");
    escribir(path.join(e.pc, "raw", "z.md"), "z");
    sincronizar(e);
    assert.deepEqual(JSON.parse(leer(idx)), ["raw/a/c.md", "raw/b.md", "raw/z.md", "raw/Álgebra/Tema 1.pdf"]); // orden ordinal
  } finally { e.limpiar(); }
});

test("sync: sin raw/ el índice es []", () => {
  const e = escenario();
  try {
    assert.equal(sincronizar(e).estado.resultado, "OK");
    assert.equal(leer(path.join(e.pc, "DashBoardTelco", "raw-indice.json")), "[]\n");
  } finally { e.limpiar(); }
});

test("aviso en la web local: caja en index.html, módulo cargado por app.js y solo con ERROR", () => {
  const pub = path.resolve(__dirname, "..", "public");
  assert.equal((leer(path.join(pub, "index.html")).match(/id="aviso-sync"/g) || []).length, 1);
  assert.match(leer(path.join(pub, "js", "app.js")), /import \{ iniciarSync \} from "\.\/lib\/sync\.js"/);
  const fuente = leer(path.join(pub, "js", "lib", "sync.js"));
  assert.match(fuente, /!== "ERROR"\) return null/);
  assert.match(fuente, /fetch\("\/api\/sync"/);
});

test("/api/sync devuelve el estado (solo el resumen) y, sin archivo, un estado neutro", async () => {
  const raiz = vaultTemporal({});
  const sync = path.join(raiz, "DashBoardTelco", "web", ".sync");
  const srv = await arrancar(raiz, { DBT_SYNC: sync });
  try {
    assert.deepEqual((await get(srv.url, "/api/sync")).json, { existe: false });
    escribir(path.join(sync, "estado.json"), JSON.stringify({ fecha: "2026-12-01 10:00:00", resultado: "ERROR", mensaje: "Conflicto", ruta: "C:\\secreto", extra: 1 }));
    const r = await get(srv.url, "/api/sync");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { existe: true, fecha: "2026-12-01 10:00:00", resultado: "ERROR", mensaje: "Conflicto" });
    assert.ok(!JSON.stringify(r.json).includes("secreto"));
    for (const p of ["/.sync/estado.json", "/.sync/"]) assert.notEqual((await fetch(srv.url + p)).status, 200, p);
    escribir(path.join(sync, "estado.json"), "{no es json");
    assert.deepEqual((await get(srv.url, "/api/sync")).json, { existe: false });
  } finally { await srv.parar(); fs.rmSync(raiz, { recursive: true, force: true }); }
});
