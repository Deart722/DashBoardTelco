// tools/construir-panel.js: genera los JSON de la web remota desde un vault (sin servidor, sin IA).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { vaultTemporal } = require("./ayuda");

const HERRAMIENTA = path.resolve(__dirname, "..", "tools", "construir-panel.js");
const ASIG = '---\ntipo: asignatura\nnombre: "Zafiro"\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\nprofesor: ""\nhoras_semana_plan: 4\n---\n# Zafiro\n';
const TEMA = '---\ntipo: tema\nasignatura: "[[Zafiro]]"\nnumero: 1\napuntes: []\narchivos: ["[[raw/A/t.pdf]]"]\nflojo: false\n---\n# Zafiro - Uno\n\n## Ejercicios\n';
const FICHA = '---\ntipo: ficha\nasignatura: "[[Zafiro]]"\ntema: "[[Zafiro - Uno]]"\norigen: "[[raw/A/t.pdf]]"\ntipo_doc: apuntes\n---\n# Ficha\n\n## Ejercicios\n- [ ] Resolver [[raw/A/t.pdf]]\n';

const blobSha = (buf) => crypto.createHash("sha1").update("blob " + buf.length + "\0").update(buf).digest("hex");

function ejecutar(vault, salida) {
  return spawnSync(process.execPath, [HERRAMIENTA, "--vault", vault, "--salida", salida], { encoding: "utf8", env: { ...process.env, GITHUB_SHA: "abc123" } });
}
const leer = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));

test("construir-panel escribe los 7 JSON con mtime = SHA de blob, soloPC en raw/ y sin nombres en la salida", () => {
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Zafiro.md": ASIG,
    "DashBoardTelco/temas/Zafiro - Uno.md": TEMA,
    "DashBoardTelco/fichas/Zafiro - t.md": FICHA,
    "DashBoardTelco/papelera/2030-01-01 101010 temas - Viejo.md": "---\ntipo: tema\n---\n# Viejo\n",
    "raw/A/t.pdf": "x",
  });
  fs.rmSync(path.join(raiz, "raw"), { recursive: true }); // en Actions no hay raw/
  const salida = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-panel-"));
  try {
    const r = ejecutar(raiz, salida);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "Panel: 3 notas, 1 fichas, 1 en papelera");
    assert.ok(!r.stdout.includes("Zafiro"));
    for (const f of ["datos.json", "datos-archivo.json", "grafo.json", "papelera.json", "fichas.json", "raw.json", "meta.json"]) assert.ok(fs.existsSync(path.join(salida, f)), f);
    const datos = leer(salida, "datos.json");
    const asig = datos.asignaturas.find((a) => a.archivo === "Zafiro");
    assert.equal(asig.mtime, blobSha(fs.readFileSync(path.join(raiz, "DashBoardTelco", "asignaturas", "Zafiro.md"))));
    assert.equal(leer(salida, "datos-archivo.json").asignaturas[0].mtime, asig.mtime);
    const fic = datos.fichas[0];
    assert.equal(fic.mtime, blobSha(fs.readFileSync(path.join(raiz, "DashBoardTelco", "fichas", "Zafiro - t.md"))));
    const rec = datos.temas[0].recursos.apuntes[0];
    assert.equal(rec.ruta, null); // sin raw/ no resuelve; el nombre se conserva
    assert.equal(rec.nombre, "raw/A/t.pdf");
    assert.equal(leer(salida, "papelera.json").length, 1);
    assert.deepEqual(leer(salida, "raw.json"), []);
    assert.deepEqual(Object.keys(leer(salida, "fichas.json")), ["Zafiro - t"]);
    assert.ok(leer(salida, "grafo.json").nodos.length > 0);
    assert.deepEqual(Object.keys(leer(salida, "meta.json")).sort(), ["commit", "construido"]);
    assert.equal(leer(salida, "meta.json").commit, "abc123");
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); fs.rmSync(salida, { recursive: true, force: true }); }
});

test("construir-panel sin raw/ usa DashBoardTelco/raw-indice.json para resolver enlaces y raw.json", () => {
  const TEMA2 = TEMA.replace('["[[raw/A/t.pdf]]"]', '["[[t.pdf]]"]').replace("Zafiro - Uno", "Zafiro - Dos");
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Zafiro.md": ASIG,
    "DashBoardTelco/temas/Zafiro - Uno.md": TEMA,
    "DashBoardTelco/temas/Zafiro - Dos.md": TEMA2,
    "DashBoardTelco/raw-indice.json": JSON.stringify(["raw/A/t.pdf"]),
  });
  fs.rmSync(path.join(raiz, "raw"), { recursive: true });
  const salida = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-panel-"));
  try {
    const r = ejecutar(raiz, salida);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "Panel: 3 notas, 0 fichas, 0 en papelera");
    const datos = leer(salida, "datos.json");
    for (const t of datos.temas) assert.deepEqual(t.recursos.apuntes[0], { nombre: t.archivo === "Zafiro - Uno" ? "raw/A/t.pdf" : "t.pdf", ruta: "raw/A/t.pdf", soloPC: true });
    assert.deepEqual(leer(salida, "raw.json"), ["raw/A/t.pdf"]);
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); fs.rmSync(salida, { recursive: true, force: true }); }
});

test("construir-panel marca soloPC los recursos de raw/ y lista raw.json cuando raw/ existe", () => {
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Zafiro.md": ASIG,
    "DashBoardTelco/temas/Zafiro - Uno.md": TEMA,
    "DashBoardTelco/fichas/Zafiro - t.md": FICHA,
    "raw/A/t.pdf": "x",
    "raw/A/b.png": "y",
  });
  const salida = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-panel-"));
  try {
    const r = ejecutar(raiz, salida);
    assert.equal(r.status, 0, r.stderr);
    const datos = leer(salida, "datos.json");
    assert.deepEqual(datos.temas[0].recursos.apuntes[0], { nombre: "raw/A/t.pdf", ruta: "raw/A/t.pdf", soloPC: true });
    assert.deepEqual(leer(salida, "raw.json"), ["raw/A/b.png", "raw/A/t.pdf"]);
    const ej = leer(salida, "fichas.json")["Zafiro - t"];
    assert.equal(ej[0].recursos[0].soloPC, true);
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); fs.rmSync(salida, { recursive: true, force: true }); }
});
