// Utilidades de prueba: vaults temporales fuera de C:\Vault y servidor de pruebas en el 3001.
// Nunca toca el vault real ni el servidor del 3000.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const SERVIDOR = path.resolve(__dirname, "..", "server", "server.js");
const PUERTO = Number(process.env.DBT_PUERTO_PRUEBA) || 3001; // DBT_PUERTO_PRUEBA: solo si otra sesión ya usa el 3001
// Algunas pruebas usan PDF reales de raw/ del vault (solo lectura). En un clon sin vault se saltan.
// No se carga server/config.js aquí: algunas pruebas fijan DBT_VAULT antes de cargarlo y debe leer el suyo.
const VAULT_REAL = path.resolve(process.env.DBT_VAULT || (process.platform === "win32" ? "C:\\Vault" : path.join(os.homedir(), "Vault"))); // el vault real, solo lectura
const RAW_REAL = path.join(VAULT_REAL, "raw");
const SIN_RAW = fs.existsSync(path.join(RAW_REAL, "Algebra", "Tema_1_Logica.pdf")) ? false : "necesita los PDF de raw/ del vault (no están en el repositorio)";
const CARPETAS = ["asignaturas", "temas", "examenes", "sesiones", "notas", "repaso", "fichas", "calendario"];

// Crea un vault temporal con la estructura mínima y los archivos indicados.
// estructura: { "ruta/relativa": "texto" | { copiar: "ruta absoluta" } }
function vaultTemporal(estructura = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-prueba-"));
  for (const c of CARPETAS) fs.mkdirSync(path.join(raiz, "DashBoardTelco", c), { recursive: true });
  fs.mkdirSync(path.join(raiz, "raw"), { recursive: true });
  fs.mkdirSync(path.join(raiz, "wiki"), { recursive: true });
  for (const [rel, v] of Object.entries(estructura)) {
    const destino = path.join(raiz, rel);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    if (typeof v === "string") fs.writeFileSync(destino, v);
    else fs.copyFileSync(v.copiar, destino);
  }
  return raiz;
}

// Listado «ruta tamaño mtime» de una carpeta, para comprobar que no cambió
function foto(dir) {
  const out = [];
  const recorrer = (d) => {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const r = path.join(d, e.name);
      if (e.isDirectory()) recorrer(r);
      else { const s = fs.statSync(r); out.push(path.relative(dir, r) + " " + s.size + " " + s.mtimeMs); }
    }
  };
  recorrer(dir);
  return out.sort().join("\n");
}

// Arranca el servidor en el 3001 contra el vault temporal; falla si el 3001 está ocupado
function arrancar(vault, entorno = {}) {
  return new Promise((ok, fail) => {
    const hijo = spawn(process.execPath, [SERVIDOR], { env: { ...process.env, PORT: String(PUERTO), DBT_VAULT: vault, DBT_COPIAS: path.join(vault, "DashBoardTelco", "web", ".copias"), ...entorno }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let salida = "";
    const t = setTimeout(() => { hijo.kill(); fail(new Error("El servidor de pruebas no arrancó: " + salida)); }, 15000);
    hijo.stdout.on("data", (c) => { salida += c; if (salida.includes("DashBoardTelco en")) { clearTimeout(t); ok({ url: "http://localhost:" + PUERTO, parar: () => new Promise((r) => { hijo.once("exit", r); hijo.kill(); }) }); } });
    hijo.stderr.on("data", (c) => { salida += c; });
    hijo.on("exit", (codigo) => { clearTimeout(t); if (!salida.includes("DashBoardTelco en")) fail(new Error("El servidor de pruebas terminó (" + codigo + "): " + salida)); });
  });
}

async function post(url, ruta, cuerpo, cabeceras = {}) {
  const r = await fetch(url + ruta, { method: "POST", headers: { "Content-Type": "application/json", "X-DBT": "1", Origin: url, ...cabeceras }, body: JSON.stringify(cuerpo) });
  return { status: r.status, json: await r.json().catch(() => null) };
}

async function get(url, ruta) {
  const r = await fetch(url + ruta);
  return { status: r.status, json: await r.json().catch(() => null) };
}

module.exports = { VAULT_REAL, RAW_REAL, SIN_RAW, vaultTemporal, foto, arrancar, post, get, PUERTO };
