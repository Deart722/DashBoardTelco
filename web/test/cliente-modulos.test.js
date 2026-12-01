// Cliente: cada .js de public/ es un módulo ES válido y sus import relativos existen y exportan lo que piden.
// Nace del incidente de asignaturas.js (salto de línea dentro de una cadena): ninguna prueba cargaba el cliente.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const PUBLIC = path.join(__dirname, "..", "public");

function listar(dir, recursivo) {
  const r = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (recursivo && e.name !== "vendor") r.push(...listar(p, true)); }
    else if (e.name.endsWith(".js")) r.push(p);
  }
  return r;
}

// Devuelve un texto de error (con archivo y línea) o null.
function sintaxis(archivo) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-mod-"));
  const copia = path.join(tmp, "m.mjs");
  try {
    fs.copyFileSync(archivo, copia);
    execFileSync(process.execPath, ["--check", copia], { stdio: "pipe" });
    return null;
  } catch (e) {
    const err = String(e.stderr || e.message);
    const m = err.match(/m\.mjs:(\d+)/);
    const linea = m ? m[1] : "?";
    const msg = (err.split(/\r?\n/).find((l) => /Error/.test(l)) || err.trim()).trim();
    return `${archivo}:${linea}: ${msg}`;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/^(\s*)\/\/.*$/gm, "$1");
const lineaDe = (src, i) => src.slice(0, i).split("\n").length;

function exportados(archivo) {
  const src = sinComentarios(fs.readFileSync(archivo, "utf8"));
  const nombres = new Set();
  let todo = false;
  let m;
  const decl = /^\s*export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm;
  while ((m = decl.exec(src))) {
    nombres.add(m[1]);
    // «export const A = 1, B = 2;»: nombres extra al mismo nivel de la declaración
    if (/^\s*export\s+(?:const|let|var)\b/.test(m[0])) {
      let prof = 0;
      for (let i = decl.lastIndex; i < src.length; i++) {
        const c = src[i];
        if ("([{".includes(c)) prof++;
        else if (")]}".includes(c)) prof--;
        else if (c === ";" && prof <= 0) break;
        else if (c === "\n" && prof <= 0 && /^\s*(export|import|function|const|let|var|class)\b/.test(src.slice(i + 1))) break;
        else if (c === "," && prof === 0) { const n = /^\s*([A-Za-z_$][\w$]*)\s*=/.exec(src.slice(i + 1)); if (n) nombres.add(n[1]); }
      }
    }
  }
  const lista = /^\s*export\s*\{([^}]*)\}/gm;
  while ((m = lista.exec(src))) for (const p of m[1].split(",")) { const t = p.trim().split(/\s+as\s+/).pop(); if (t) nombres.add(t); }
  if (/^\s*export\s+default\b/m.test(src)) nombres.add("default");
  if (/^\s*export\s*\*/m.test(src)) todo = true;
  return { nombres, todo };
}

// Devuelve lista de errores `archivo:línea: texto` de los import relativos.
function importes(archivo) {
  const errores = [];
  const src = sinComentarios(fs.readFileSync(archivo, "utf8"));
  const re = /^\s*import\s+([^"';]*?)\s*from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(src))) {
    const spec = m[2] || m[3];
    if (!spec.startsWith(".")) continue;
    const linea = lineaDe(src, m.index + (m[0].length - m[0].trimStart().length));
    const destino = path.resolve(path.dirname(archivo), spec);
    if (!fs.existsSync(destino) || !fs.statSync(destino).isFile()) { errores.push(`${archivo}:${linea}: import de «${spec}»: el archivo no existe`); continue; }
    const clausula = m[1];
    if (!clausula) continue;
    const ex = exportados(destino);
    const pedidos = [];
    const llaves = clausula.match(/\{([^}]*)\}/);
    if (llaves) for (const p of llaves[1].split(",")) { const t = p.trim().split(/\s+as\s+/)[0]; if (t) pedidos.push(t); }
    const porDefecto = clausula.replace(/\{[^}]*\}/, "").replace(/\*\s*as\s+\S+/, "").replace(/,/g, "").trim();
    if (porDefecto) pedidos.push("default");
    if (ex.todo) continue;
    for (const n of pedidos) if (!ex.nombres.has(n)) errores.push(`${archivo}:${linea}: «${spec}» no exporta «${n}»`);
  }
  return errores;
}

function revisar(archivos) {
  const errores = [];
  for (const a of archivos) {
    const e = sintaxis(a);
    if (e) errores.push(e); else errores.push(...importes(a));
  }
  return errores;
}

test("todos los .js del cliente son módulos ES válidos y sus import resuelven", () => {
  const archivos = [...listar(PUBLIC, false), ...listar(path.join(PUBLIC, "js"), true)];
  assert.ok(archivos.length > 20, "no se encontraron los módulos del cliente");
  const errores = revisar(archivos);
  assert.equal(errores.length, 0, "\n" + errores.join("\n"));
});

test("detecta un salto de línea dentro de una cadena (archivo y línea)", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-neg-"));
  try {
    const f = path.join(tmp, "malo.js");
    fs.writeFileSync(f, 'export const a = 1;\nexport const b = "hola\nmundo";\n');
    const errores = revisar([f]);
    assert.equal(errores.length, 1);
    assert.match(errores[0], /malo\.js:2: /);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("detecta import a archivo inexistente y nombre no exportado", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-neg-"));
  try {
    fs.writeFileSync(path.join(tmp, "a.js"), "export const uno = 1;\n");
    const f = path.join(tmp, "b.js");
    fs.writeFileSync(f, 'import { uno, dos } from "./a.js";\nimport { x } from "./nada.js";\nexport const y = uno;\n');
    const errores = revisar([f]);
    assert.equal(errores.length, 2);
    assert.match(errores[0], /b\.js:1: .*no exporta «dos»/);
    assert.match(errores[1], /b\.js:2: .*no existe/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// import("…") dinámicos (p. ej. lib/api.js carga el adaptador remoto solo fuera de casa): el archivo debe existir
function dinamicos(archivo) {
  const src = sinComentarios(fs.readFileSync(archivo, "utf8")), errores = [];
  const re = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
  let m;
  while ((m = re.exec(src))) {
    if (!m[1].startsWith(".")) continue;
    const destino = path.resolve(path.dirname(archivo), m[1]);
    if (!fs.existsSync(destino) || !fs.statSync(destino).isFile()) errores.push(`${archivo}:${lineaDe(src, m.index)}: import("${m[1]}"): el archivo no existe`);
  }
  return errores;
}

test("los import() dinámicos del cliente apuntan a archivos que existen", () => {
  const archivos = [...listar(PUBLIC, false), ...listar(path.join(PUBLIC, "js"), true)];
  const errores = archivos.flatMap(dinamicos);
  assert.equal(errores.length, 0, "\n" + errores.join("\n"));
  assert.ok(fs.readFileSync(path.join(PUBLIC, "js", "lib", "api.js"), "utf8").includes('import("../remoto/adaptador.js")'), "api.js debe cargar el adaptador remoto bajo demanda");
});

test("detecta un import() dinámico a un archivo inexistente", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-neg-"));
  try {
    const f = path.join(tmp, "c.js");
    fs.writeFileSync(f, 'export const c = () => import("./nada.js");\n');
    const errores = dinamicos(f);
    assert.equal(errores.length, 1);
    assert.match(errores[0], /c\.js:1: .*no existe/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
