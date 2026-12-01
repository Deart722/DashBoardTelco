// Importar fechas de exámenes desde un .csv o .xlsx (sin dependencias, sin tokens): vista previa (solo lee) y creación de lo confirmado.
// Crea notas de examenes/ con el mismo formato que «+ Añadir» → Fechas; nunca sobrescribe (si existe, se salta y se cuenta).
const fs = require("node:fs");
const path = require("node:path");
const { BASE } = require("../config");
const { Err, leerJSON } = require("../lib/http");
const { limpio, limpioConExt } = require("../lib/util");
const vault = require("../lib/vault");
const { leerTabla, analizar } = require("../lib/importar");
const { examen } = require("./anadir");

const MAX_ARCHIVO = 5 * 1024 * 1024;
const hoyLocal = () => { const x = new Date(); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };

function leerCuerpo(req) {
  return new Promise((ok, fail) => {
    let n = 0, excedido = false; const trozos = [];
    // Al pasarse se descarta el resto sin cortar la conexión, para que el cliente reciba el 413
    req.on("data", (c) => { if (excedido) return; n += c.length; if (n > MAX_ARCHIVO) { excedido = true; trozos.length = 0; fail(new Err(413, "El archivo pesa más de 5 MB.")); req.resume(); } else trozos.push(c); });
    req.on("end", () => { if (!excedido) ok(Buffer.concat(trozos)); });
    req.on("error", fail);
  });
}

// Solo lee: analiza el archivo subido y devuelve las filas con su estado. No escribe nada.
async function vista(req, url) {
  const nombre = limpioConExt(url.searchParams.get("nombre")) || "archivo";
  if (!/\.(csv|xlsx)$/i.test(nombre)) throw new Err(400, "Usa un archivo .csv o .xlsx (en Excel: Guardar como → CSV UTF-8).");
  const buf = await leerCuerpo(req);
  if (!buf.length) throw new Err(400, "El archivo está vacío.");
  let tabla;
  try { tabla = leerTabla(nombre, buf); } catch (e) { throw new Err(400, "No he podido leer el archivo: " + e.message); }
  const asignaturas = vault.leerCarpeta("asignaturas").map((a) => a.archivo);
  const existe = (titulo) => fs.existsSync(path.join(BASE, "examenes", titulo + ".md"));
  try { return { asignaturas, ...analizar(tabla, { asignaturas, hoy: hoyLocal(), existe }) }; } catch (e) { throw new Err(400, e.message); }
}

// Crea solo lo que el usuario confirmó: [{ asignatura, fecha, hora, nombre, peso }]. Cada fila se valida como en /api/examen; una que falla no impide las demás.
async function crear(req) {
  const b = await leerJSON(req), filas = Array.isArray(b.filas) ? b.filas.slice(0, 200) : [];
  if (!filas.length) throw new Err(400, "No hay filas que crear.");
  let creadas = 0; const saltadas = [];
  for (const f of filas) {
    try { await examen({ tipo: "examen", asignatura: f.asignatura, fecha: f.fecha, hora: f.hora, nombre: f.nombre, peso: f.peso }); creadas++; }
    catch (e) { saltadas.push((limpio(f.asignatura) || "?") + " " + f.fecha + ": " + ((e.estado ?? e.code) === 409 ? "ya existía" : e.message)); }
  }
  return "Creadas " + creadas + " fechas" + (saltadas.length ? ". Saltadas " + saltadas.length + " (" + saltadas.slice(0, 5).join(" · ") + (saltadas.length > 5 ? " …" : "") + ")" : "") + ".";
}

module.exports = [
  { metodo: "POST", ruta: "/api/importar/vista", escritura: true, manejar: vista },
  { metodo: "POST", ruta: "/api/importar", escritura: true, manejar: crear },
];
