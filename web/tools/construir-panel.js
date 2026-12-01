// Construye los JSON de la web remota (GitHub Pages) desde un vault, con el código del servidor y sin servidor ni IA.
// Uso: node tools/construir-panel.js --vault <dir> --salida <dir>
// Escribe datos.json, datos-archivo.json, grafo.json, papelera.json, fichas.json, raw.json y meta.json.
// El «mtime» de cada nota es el SHA de blob de Git de sus bytes (la versión que usa la API de GitHub al escribir).
// Solo imprime un resumen sin nombres de notas (los registros de Actions no deben llevar contenido).
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

function argumento(nombre) {
  const i = process.argv.indexOf("--" + nombre);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const blobSha = (buf) => crypto.createHash("sha1").update("blob " + buf.length + "\0").update(buf).digest("hex");

function commitActual(vault) {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try { return execFileSync("git", ["-C", vault, "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { return null; }
}

function main() {
  const vaultArg = argumento("vault"), salidaArg = argumento("salida");
  if (!vaultArg || !salidaArg) throw new Error("Uso: node tools/construir-panel.js --vault <dir> --salida <dir>");
  const vaultDir = path.resolve(vaultArg), salida = path.resolve(salidaArg);
  if (!fs.statSync(vaultDir, { throwIfNoEntry: false })?.isDirectory()) throw new Error("--vault no es una carpeta");
  // La configuración se lee de las variables de entorno al cargar el servidor: antes de cualquier require suyo
  process.env.DBT_VAULT = vaultDir;
  process.env.DBT_PANEL = "1";
  const { BASE, CARPETAS } = require("../server/config");
  const vault = require("../server/lib/vault");
  const enlaces = require("../server/lib/enlaces");
  const { construirDatos } = require("../server/routes/datos");
  const { detalleFicha } = require("../server/routes/ficha");

  // Sustituye el mtime de cada nota por el SHA de blob de su archivo
  const shaPorArchivo = new Map();
  const conSha = (d) => {
    for (const c of CARPETAS) {
      for (const n of d[c] || []) {
        const ruta = path.join(BASE, c, n.archivo + ".md");
        let sha = shaPorArchivo.get(ruta);
        if (sha === undefined) { try { sha = blobSha(fs.readFileSync(ruta)); } catch { sha = null; } shaPorArchivo.set(ruta, sha); }
        if (sha) n.mtime = sha;
      }
    }
    return d;
  };

  const datos = conSha(construirDatos({ archivo: false }));
  const datosArchivo = conSha(construirDatos({ archivo: true }));
  const grafo = enlaces.construir();
  const papelera = vault.leerPapelera();
  const fichas = {};
  for (const f of vault.leerCarpeta("fichas")) { const det = detalleFicha(f.archivo); if (det) fichas[f.archivo] = det.ejercicios; }
  const raw = enlaces.indexar().lista.filter((r) => r.startsWith("raw/")).sort();
  const meta = { commit: commitActual(vaultDir), construido: new Date().toISOString() };

  fs.mkdirSync(salida, { recursive: true });
  const escribir = (nombre, obj) => fs.writeFileSync(path.join(salida, nombre), JSON.stringify(obj));
  escribir("datos.json", datos);
  escribir("datos-archivo.json", datosArchivo);
  escribir("grafo.json", grafo);
  escribir("papelera.json", papelera);
  escribir("fichas.json", fichas);
  escribir("raw.json", raw);
  escribir("meta.json", meta);

  const nNotas = CARPETAS.reduce((s, c) => s + (datosArchivo[c] || []).length, 0);
  console.log("Panel: " + nNotas + " notas, " + Object.keys(fichas).length + " fichas, " + papelera.length + " en papelera");
}

try { main(); } catch (e) {
  // Sin el mensaje completo: puede incluir rutas con nombres de notas
  console.error("Error al construir el panel: " + (e.code || e.name) + (e.message && /^Uso:|^--vault/.test(e.message) ? " - " + e.message : ""));
  process.exit(1);
}
