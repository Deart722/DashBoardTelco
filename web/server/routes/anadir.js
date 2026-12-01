// Escritura desde la web: asignaturas, temas, exámenes/entregas, subida de archivos a raw/ y asignación de archivos de raw/ a temas.
// Nunca sobrescribe nada: si ya existe, responde 409. Crear notas vive en public/js/nucleo/operaciones.js (compartido con el
// navegador) y aquí se ejecuta sobre el disco (almacenDisco); subir y asignar archivos de raw/ solo existen en el servidor.
const fs = require("node:fs");
const path = require("node:path");
const { BASE, RAW } = require("../config");
const { Err, leerJSON } = require("../lib/http");
const { limpio, limpioConExt, dentro } = require("../lib/util");
const vault = require("../lib/vault");
const { almacenDisco } = require("../lib/almacen-disco");
const operaciones = require("../../public/js/nucleo/operaciones.js");
const { CAMBIO, ErrorNota } = require("../../public/js/nucleo/error.js");

const MAX_ARCHIVO = 500 * 1024 * 1024;
const EXT_OK = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".md", ".txt", ".docx", ".pptx", ".xlsx", ".zip"]);
const relNota = (carpeta, nombre) => "DashBoardTelco/" + carpeta + "/" + nombre + ".md";

// Lee la nota y comprueba que su versión (mtime) es la que la web leyó; si no, 409
async function leerVersion(rel, mtime) {
  const r = await almacenDisco.leer(rel);
  if (r.version !== mtime) throw new ErrorNota(409, CAMBIO);
  return r;
}

// Sube un archivo a raw/<Asignatura>/ y, opcionalmente, lo enlaza en un tema (?tema=) o en una fecha (?fecha=<nota de examenes/>).
// Los de una fecha van a raw/<Asignatura>/<Título de la nota>/.
async function subirArchivo(req, url) {
  const a = limpio(url.searchParams.get("asignatura")), t = limpio(url.searchParams.get("tema")), f = limpio(url.searchParams.get("fecha")), nombreBruto = String(url.searchParams.get("nombre") ?? "");
  // La extensión se valida sobre el nombre completo, antes de que el recorte a 80 caracteres la pueda comer
  const nombre = limpioConExt(nombreBruto).replace(/^\.+/, "");
  if (!vault.existeAsig(a)) throw new Err(400, "Elige una asignatura que exista.");
  if (!nombre || !EXT_OK.has(path.extname(nombreBruto).toLowerCase()) || path.extname(nombre).toLowerCase() !== path.extname(nombreBruto).toLowerCase()) throw new Err(400, "Tipo de archivo no permitido. Admitidos: " + [...EXT_OK].join(" "));
  const mtime = url.searchParams.has("mtime") ? Number(url.searchParams.get("mtime")) : undefined; // mtime de la nota (tema o fecha) donde se enlaza
  const rutaFecha = f ? path.join(BASE, "examenes", f + ".md") : null;
  if (f && (!dentro(path.join(BASE, "examenes"), rutaFecha) || !fs.existsSync(rutaFecha))) throw new Err(400, "Esa fecha no existe: " + f);
  const carpeta = f ? path.join(RAW, a, f) : path.join(RAW, a), destino = path.join(carpeta, nombre);
  if (!dentro(RAW, destino)) throw new Err(400, "Nombre no válido.");
  fs.mkdirSync(carpeta, { recursive: true });
  const enlace = "raw/" + a + "/" + (f ? f + "/" : "") + nombre;
  if (fs.existsSync(destino)) throw new Err(409, "Ya existe " + enlace + " (no se sobrescribe).");
  await new Promise((ok, fail) => {
    let n = 0, cortado = false; const out = fs.createWriteStream(destino, { flags: "wx" });
    // Solo se borra el archivo a medio escribir que ha creado esta subida, nunca uno que ya existía
    const abortar = (e, propio = true) => { out.destroy(); if (propio) fs.unlink(destino, () => {}); fail(e); };
    out.on("error", (e) => (e.code === "EEXIST" ? abortar(new Err(409, "Ya existe ese archivo."), false) : abortar(e)));
    // Al pasarse se descarta el resto con req.resume() (sin req.destroy) para que el cliente reciba el 413
    req.on("data", (c) => { n += c.length; if (n > MAX_ARCHIVO && !cortado) { cortado = true; req.unpipe(out); abortar(new Err(413, "El archivo supera 500 MB.")); req.resume(); } });
    req.on("aborted", () => { if (!cortado) abortar(new Err(400, "Subida interrumpida.")); });
    out.on("finish", () => (cortado ? null : n === 0 ? abortar(new Err(400, "El archivo está vacío.")) : ok()));
    req.pipe(out);
  });
  let extra = "";
  if (f) {
    try {
      const destinoEnlace = "[[" + enlace.replace(/\.md$/i, "") + "]]", rel = relNota("examenes", f);
      const { texto, version } = await leerVersion(rel, mtime);
      if (!texto.includes(destinoEnlace)) await almacenDisco.escribir(rel, vault.anadirArchivo(texto, destinoEnlace), version);
      extra = " y enlazado en " + f;
    } catch (e) { extra = ". Aviso: no se pudo enlazar en la fecha (" + e.message + ")"; }
  } else if (t) {
    try { extra = " y " + (await enlazarEnTema(a, t, enlace, url.searchParams.get("tipo"), mtime)); }
    catch (e) { extra = ". Aviso: no se pudo enlazar al tema (" + e.message + ")"; }
  }
  return "Guardado en " + enlace + extra;
}

// Enlaza un archivo de raw/ en un tema: como apunte (campo «archivos») o como ejercicio (casilla en «## Ejercicios»)
async function enlazarEnTema(asignatura, t, ruta, tipo, mtime) {
  const tema = await operaciones.temaDe(almacenDisco, asignatura, t); // 400 si el tema no existe o es de otra asignatura
  const rel = relNota("temas", tema);
  const { texto, version } = await leerVersion(rel, mtime);
  const destino = "[[" + ruta.replace(/\.md$/i, "") + "]]";
  if (texto.includes(destino)) throw new Err(409, "Ya estaba enlazado en el tema " + tema + ".");
  if (tipo === "ejercicios") { await almacenDisco.escribir(rel, vault.anadirEjercicio(texto, destino), version); return "añadido a los ejercicios del tema " + tema; }
  await almacenDisco.escribir(rel, vault.anadirArchivo(texto, destino), version);
  return "enlazado como apunte en el tema " + tema;
}

// Asignar a un tema un archivo que ya está en raw/ (p. ej. una página importada de OneNote)
async function asignar(b) {
  const ruta = String(b.ruta ?? "").replace(/\\/g, "/");
  const abs = path.join(RAW, ruta.replace(/^raw\//, ""));
  if (!ruta.startsWith("raw/") || !dentro(RAW, abs) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Err(400, "Ese archivo no está en raw/.");
  const t = limpio(b.tema); if (!t) throw new Err(400, "Elige un tema.");
  const tipo = b.tipo === "ejercicios" ? "ejercicios" : "apuntes";
  return ruta.split("/").pop() + ": " + (await enlazarEnTema(ruta.split("/")[1], t, ruta, tipo, b.mtime)) + ".";
}

// «escritura: true» hace que el router exija origen local y cabecera X-DBT; el resultado es el mensaje para la web
const json = (fn) => async (req) => fn(await leerJSON(req));
const op = (nombre) => json((b) => operaciones[nombre](almacenDisco, b));
module.exports = [
  { metodo: "POST", ruta: "/api/asignatura", escritura: true, manejar: op("asignatura") },
  { metodo: "POST", ruta: "/api/tema", escritura: true, manejar: op("tema") },
  { metodo: "POST", ruta: "/api/examen", escritura: true, manejar: op("examen") },
  { metodo: "POST", ruta: "/api/archivo", escritura: true, manejar: subirArchivo },
  { metodo: "POST", ruta: "/api/asignar", escritura: true, manejar: json(asignar) },
  { metodo: "POST", ruta: "/api/pregunta", escritura: true, manejar: op("pregunta") },
  { metodo: "POST", ruta: "/api/sesion", escritura: true, manejar: op("sesion") },
  { metodo: "POST", ruta: "/api/calificacion", escritura: true, manejar: op("calificacion") },
];
// Para routes/procesar.js e importar.js (todas async, sobre el disco); el router solo usa el array
module.exports.crearTemas = (a, lista, numero) => operaciones.crearTemas(almacenDisco, a, lista, numero);
module.exports.crearPregunta = (a, t, enlace, q, r) => operaciones.crearPregunta(almacenDisco, a, t, enlace, q, r);
module.exports.temaDe = (a, t) => operaciones.temaDe(almacenDisco, a, t);
module.exports.examen = (b) => operaciones.examen(almacenDisco, b);
