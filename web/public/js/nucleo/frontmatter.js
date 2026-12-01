// Frontmatter compartido por el servidor (require() de ESM síncrono) y el navegador: leer, reescribir claves y añadir a listas.
import * as yaml from "../../vendor/js-yaml/js-yaml.mjs";
import { ErrorNota } from "./error.js";

export const load = yaml.load || yaml.default.load;
export const CORE = yaml.CORE_SCHEMA || yaml.default.CORE_SCHEMA; // sin tipo fecha: las fechas se quedan como texto AAAA-MM-DD

// Separa el frontmatter (ya interpretado) del cuerpo de una nota
export function separar(texto) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return { fm: m ? load(m[1], { schema: CORE }) || {} : {}, cuerpo: m ? texto.slice(m[0].length) : texto };
}

// ---------- Reescribir solo unas claves, conservando todo lo demás tal cual ----------

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const SIN_COMILLAS = new Set(["acierto", "fallo", "cursando", "aprobada", "archivada"]); // `ultimo` (repaso) y `estado` de las asignaturas: sin comillas, como en las plantillas
const escalar = (v) => (typeof v === "string" ? (FECHA.test(v) || SIN_COMILLAS.has(v) ? v : JSON.stringify(v)) : String(v));
export function serializar(clave, v) {
  if (Array.isArray(v)) return v.length ? [clave + ":", ...v.map((x) => "  - " + escalar(x))] : [clave + ": []"];
  if (v === null) return [clave + ":"];
  return [clave + ": " + escalar(v)];
}

function cabecera(texto) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new ErrorNota(400, "La nota no tiene cabecera YAML.");
  return { m, ini: m[0].indexOf(m[1]) };
}

// Devuelve el texto con las claves de «cambios» reescritas; el resto de líneas del frontmatter y el cuerpo quedan igual.
// Con anadir = true, las claves que no estén se añaden al final del frontmatter (si no, es un error).
export function reescribir(texto, cambios, anadir = false) {
  const { m, ini } = cabecera(texto);
  const eol = m[1].includes("\r\n") ? "\r\n" : "\n";
  const l = m[1].split(/\r?\n/);
  for (const [clave, v] of Object.entries(cambios)) {
    const i = l.findIndex((x) => x.startsWith(clave + ":"));
    if (i === -1 && anadir) { l.push(...serializar(clave, v)); continue; }
    if (i === -1) throw new ErrorNota(400, "La clave «" + clave + "» no está en la nota.");
    // El valor de la clave ocupa sus líneas siguientes sangradas o de lista («- …»)
    let j = i + 1; while (j < l.length && (/^\s+\S/.test(l[j]) || /^-(\s|$)/.test(l[j]))) j++;
    l.splice(i, j - i, ...serializar(clave, v));
  }
  const nuevo = texto.slice(0, ini) + l.join(eol) + texto.slice(ini + m[1].length);
  // Comprobación: el YAML resultante se lee igual que lo que se quería escribir
  const fm = separar(nuevo).fm;
  for (const [clave, v] of Object.entries(cambios)) {
    if (JSON.stringify(fm[clave]) !== JSON.stringify(v)) throw new ErrorNota(400, "No se pudo guardar «" + clave + "» con ese valor.");
  }
  return nuevo;
}

// Añade un enlace a la lista «clave» (archivos, apuntes…) del frontmatter, conservando el resto del texto
export function anadirALista(texto, clave, enlace) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Error("la nota no tiene cabecera YAML");
  const item = "  - " + JSON.stringify(enlace);
  const l = m[1].split(/\r?\n/);
  const i = l.findIndex((x) => x.startsWith(clave + ":"));
  if (i === -1) l.push(clave + ":", item);
  else if (new RegExp("^" + clave + ":\\s*\\[\\s*\\]\\s*$").test(l[i])) l.splice(i, 1, clave + ":", item);
  else if (new RegExp("^" + clave + ":\\s*$").test(l[i])) { let j = i + 1; while (j < l.length && /^\s+-/.test(l[j])) j++; l.splice(j, 0, item); }
  else throw new Error("el campo " + clave + " tiene un formato no soportado");
  const ini = m[0].indexOf(m[1]);
  return texto.slice(0, ini) + l.join("\n") + texto.slice(ini + m[1].length);
}
