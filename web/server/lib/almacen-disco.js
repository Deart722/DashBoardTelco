// Almacen (public/js/nucleo/almacen.js) sobre el disco del vault: lo usan las rutas de escritura del servidor.
// Versión = mtime en ms. Las escrituras quedan dentro de DashBoardTelco/<carpeta>/ y los borrados, dentro de la papelera.
const fs = require("node:fs");
const path = require("node:path");
const { BASE, VAULT, PAPELERA } = require("../config");
const { dentro } = require("./util");
const vault = require("./vault");
const enlaces = require("./enlaces");
const { ErrorNota, CAMBIO } = require("../../public/js/nucleo/error.js");

const noValido = () => new ErrorNota(400, "Nombre no válido.");
// Ruta absoluta de «rel» (con «/»), siempre dentro del vault
function abs(rel) {
  const s = String(rel ?? "");
  if (!s || s.includes("\0")) throw noValido();
  const r = path.join(VAULT, ...s.split("/"));
  if (!dentro(VAULT, r)) throw noValido();
  return r;
}
// Nota escribible: exactamente DashBoardTelco/<carpeta>/<nombre>.md
function absNota(rel) {
  const r = abs(rel);
  if (!dentro(BASE, r) || path.dirname(path.dirname(r)) !== BASE || !r.endsWith(".md")) throw noValido();
  return r;
}
// Nota de la papelera: lo único que se puede borrar del disco
function absPapelera(rel) {
  const r = abs(rel);
  if (!dentro(PAPELERA, r) || path.dirname(r) !== PAPELERA || !r.endsWith(".md")) throw noValido();
  return r;
}
const noExiste = (rel) => new ErrorNota(404, /^DashBoardTelco\/.+\.md$/.test(rel) ? "No existe la nota " + rel.slice("DashBoardTelco/".length, -3) + "." : "No existe " + rel + ".");
function mtimeDe(r, rel) {
  try { return fs.statSync(r).mtimeMs; } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") throw noExiste(rel); throw e; }
}

const almacenDisco = {
  async leer(rel) {
    const r = abs(rel);
    const version = mtimeDe(r, rel); // antes de leer: si cambia durante la lectura, la escritura dará 409 en vez de pisar el cambio
    return { texto: fs.readFileSync(r, "utf8"), version };
  },
  async existe(rel) {
    try { return fs.statSync(abs(rel)).isFile(); } catch { return false; }
  },
  async listar(dirRel) {
    try { return fs.readdirSync(abs(dirRel)).filter((f) => f.toLowerCase().endsWith(".md")); } catch { return []; }
  },
  // Escritura atómica (vault.escribir: temporal + rename); 409 si la versión no es la actual
  async escribir(rel, texto, version) {
    const r = absNota(rel);
    if (mtimeDe(r, rel) !== version) throw new ErrorNota(409, CAMBIO);
    vault.escribir(r, texto);
    return fs.statSync(r).mtimeMs;
  },
  // Crea sin sobrescribir nunca («wx»)
  async crear(rel, texto) {
    const r = absNota(rel);
    try { fs.writeFileSync(r, texto, { flag: "wx" }); } catch (e) { if (e.code === "EEXIST") throw new ErrorNota(409, "Ya existe: " + path.basename(r, ".md")); throw e; }
    vault.invalidar(r, true);
    return fs.statSync(r).mtimeMs;
  },
  async mover(deRel, aRel, version) {
    const de = absNota(deRel), a = absNota(aRel);
    if (mtimeDe(de, deRel) !== version) throw new ErrorNota(409, CAMBIO);
    fs.mkdirSync(path.dirname(a), { recursive: true });
    if (fs.existsSync(a)) throw new ErrorNota(409, "Ya existe " + aRel + "; no se sobrescribe.");
    fs.renameSync(de, a);
    vault.invalidar(de, true); vault.invalidar(a, true);
  },
  async borrar(rel, version) {
    const r = absPapelera(rel);
    if (mtimeDe(r, rel) !== version) throw new ErrorNota(409, CAMBIO);
    fs.unlinkSync(r);
    vault.invalidar(r, true);
  },
  async borrarVarios(rels) {
    let n = 0;
    for (const rel of rels) {
      try { const r = absPapelera(rel); fs.unlinkSync(r); vault.invalidar(r, true); n++; } catch { /* se cuenta como no borrada */ }
    }
    return n;
  },
  async notas(carpeta) { return vault.leerCarpeta(carpeta); },
  // Notas (fuera de la propia) que enlazan a «rel», resolviendo los enlaces como Obsidian
  async enlazanA(rel) {
    return [...new Set(enlaces.construir().enlaces.filter((e) => e.destino === rel && e.origen !== rel).map((e) => e.origen))].sort();
  },
};

module.exports = { almacenDisco };
