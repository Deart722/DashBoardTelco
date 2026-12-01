// Interfaz Almacen: dónde viven las notas. La implementan el servidor (server/lib/almacen-disco.js, sobre el disco) y, más
// adelante, el navegador (sobre la API de GitHub). Las operaciones de escritura (nucleo/operaciones.js) solo hablan con ella.
//
// Todo es async. Las rutas son relativas al vault y van con «/», p. ej. «DashBoardTelco/temas/X.md».
// La «version» es opaca (hoy el mtime en ms del disco; en GitHub, el SHA del blob): solo se compara con «!==».
//
//   leer(rel)                    -> { texto, version }   404 ErrorNota si no existe
//   existe(rel)                  -> boolean
//   listar(dirRel)               -> string[]             nombres de los .md de esa carpeta, sin la carpeta ([] si no existe)
//   escribir(rel, texto, version)-> versionNueva         409 CAMBIO si «version» no es la actual (no escribe)
//   crear(rel, texto)            -> version              409 «Ya existe: <nombre>» si ya existe (nunca sobrescribe)
//   mover(deRel, aRel, version)  -> void                 409 si el destino existe o la versión no es la actual
//   borrar(rel, version)         -> void                 solo notas de la papelera; 409 si la versión no es la actual
//   borrarVarios(rels)           -> number               cuántas se borraron (solo de la papelera)
//   notas(carpeta)               -> object[]             notas interpretadas (interpretarNota) de DashBoardTelco/<carpeta>/
//   enlazanA(rel)                -> string[]             rutas de las notas que enlazan a «rel» (sin ella misma)
import { ErrorNota } from "./error.js";

export const BASE = "DashBoardTelco";
export const PAPELERA = BASE + "/papelera";
// Carpetas de notas que lee la web (las mismas que CARPETAS de server/config.js)
export const CARPETAS = ["asignaturas", "temas", "examenes", "sesiones", "notas", "repaso", "fichas", "calendario"];
// Carpetas cuyas notas se pueden editar o eliminar desde la web
export const EDITABLES = ["asignaturas", "temas", "examenes", "repaso", "sesiones", "notas", "fichas"];

// Un nombre de nota no puede salir de su carpeta: sin «/», «\» ni el carácter nulo
export const nombreValido = (archivo) => typeof archivo === "string" && archivo !== "" && !/[\\/\0]/.test(archivo);

// Ruta relativa de una nota de una carpeta permitida («DashBoardTelco/<carpeta>/<archivo>.md»). No comprueba que exista.
export function rutaNota(carpeta, archivo, carpetas = EDITABLES) {
  if (!carpetas.includes(carpeta)) throw new ErrorNota(400, "Carpeta no permitida.");
  if (!archivo || !nombreValido(String(archivo))) throw new ErrorNota(400, "Nombre no válido.");
  return BASE + "/" + carpeta + "/" + archivo + ".md";
}

// Papelera: cada nota eliminada se guarda como «AAAA-MM-DD HHMMSS <carpeta> - <nombre>.md»; así se sabe a qué carpeta devolverla
const PAPELERA_RE = new RegExp("^(\\d{4}-\\d{2}-\\d{2}) (\\d{2})(\\d{2})(\\d{2}) (?:(" + CARPETAS.join("|") + ") - )?(.+)\\.md$");
const dos = (x) => String(x).padStart(2, "0");
// Nombre (sin .md) en la papelera de la nota «archivo» de «carpeta» eliminada en el instante «d»
export const nombrePapelera = (d, carpeta, archivo) =>
  d.getFullYear() + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate()) + " " + dos(d.getHours()) + dos(d.getMinutes()) + dos(d.getSeconds()) + " " + carpeta + " - " + archivo;
// Entrada de la papelera a partir del nombre de archivo («… .md»). Sin carpeta en el nombre (formato antiguo o puesto a mano):
// se lista, pero no se puede restaurar desde la web (carpeta: null)
export function entradaPapelera(f) {
  const m = f.match(PAPELERA_RE);
  return m ? { archivo: f.slice(0, -3), fecha: m[1] + " " + m[2] + ":" + m[3] + ":" + m[4], carpeta: m[5] || null, nombre: m[6] } : { archivo: f.slice(0, -3), fecha: "", carpeta: null, nombre: f.slice(0, -3) };
}
// Lista ordenada (más recientes primero) de las notas de la papelera
export async function leerPapelera(almacen) {
  return (await almacen.listar(PAPELERA)).filter((f) => f.toLowerCase().endsWith(".md")).map(entradaPapelera).sort((a, b) => b.archivo.localeCompare(a.archivo));
}
