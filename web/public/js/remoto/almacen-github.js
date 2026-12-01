// AlmacenGitHub: la interfaz Almacen (nucleo/almacen.js) en el navegador, sobre el cliente de la API de GitHub (remoto/github.js).
// Las lecturas de conjunto (notas, listar, enlazanA) salen de los JSON del panel; leer y las escrituras van a la API.
// La «version» de cada nota es el SHA del blob de Git.
//
// Superposición: el panel (datos.json…) tarda un par de minutos en rehacerse tras cada escritura. Cada escritura correcta de este
// dispositivo se guarda en localStorage («dbt.remoto.superpuestas»: [{ rel, carpeta, archivo, base, sha, texto }]; sha y texto null
// = la nota ya no está ahí) y se aplica sobre los datos del panel hasta que el panel la refleja, es decir, hasta que la versión
// del panel para «rel» deja de ser «base» (la que tenía el panel cuando se escribió); entonces se descarta.
// Una escritura que falla no registra nada. Los mensajes de commit son cortos y no llevan contenido de notas.
import { ErrorNota, CAMBIO } from "../nucleo/error.js";
import { BASE, PAPELERA, CARPETAS } from "../nucleo/almacen.js";
import { interpretarNota } from "../nucleo/notas.js";

export const CLAVE_SUPERPUESTAS = "dbt.remoto.superpuestas";
const EN_PAPELERA = "papelera"; // «base» de una nota que el panel lista en la papelera (papelera.json no lleva sha)

// «DashBoardTelco/<carpeta>/<archivo>.md» -> { carpeta, archivo } (carpeta de notas o «papelera»); null para cualquier otra ruta
function partes(rel) {
  const m = String(rel).match(/^([^/]+)\/([^/]+)\/([^/]+)\.md$/i);
  if (!m || m[1] !== BASE || !(CARPETAS.includes(m[2]) || m[2] === "papelera")) return null;
  return { carpeta: m[2], archivo: m[3] };
}
const nombreDe = (rel) => String(rel).split("/").pop().replace(/\.md$/i, "");

export function crearAlmacenGitHub({ cliente, datos = {}, grafo = { enlaces: [] }, papelera = [], raw = [], guardar = globalThis.localStorage }) {
  const rawSet = new Set(raw);

  // ---------- Superposición en localStorage ----------
  function cargar() {
    try {
      const v = JSON.parse(guardar?.getItem(CLAVE_SUPERPUESTAS) || "[]");
      return Array.isArray(v) ? v.filter((e) => e && typeof e.rel === "string") : [];
    } catch { return []; }
  }
  function salvar(lista) {
    try {
      if (lista.length) guardar?.setItem(CLAVE_SUPERPUESTAS, JSON.stringify(lista));
      else guardar?.removeItem(CLAVE_SUPERPUESTAS);
    } catch { /* sin almacenamiento: la superposición dura lo que la página */ }
  }

  // Versión que tiene el panel para «rel»: el mtime (sha) de la nota en «d», EN_PAPELERA si papelera.json la lista, o null
  function versionPanel(e, d = datos) {
    if (e.carpeta === "papelera") return papelera.some((p) => p.archivo === e.archivo) ? EN_PAPELERA : null;
    const n = (d[e.carpeta] || []).find((x) => x.archivo === e.archivo);
    return n ? n.mtime ?? null : null;
  }
  // Entradas vigentes: descarta (y borra del almacenamiento) las que el panel ya refleja
  function vigentes(d = datos) {
    const todas = cargar();
    const quedan = todas.filter((e) => (e.carpeta !== "papelera" && !Array.isArray(d[e.carpeta])) || versionPanel(e, d) === e.base);
    if (quedan.length !== todas.length) salvar(quedan);
    return quedan;
  }
  const entrada = (rel) => vigentes().find((e) => e.rel === rel);

  // Registra el resultado de una escritura correcta: sha/texto null = la nota ya no está en «rel»
  function registrar(rel, sha, texto) {
    const p = partes(rel);
    if (!p) return;
    const lista = vigentes(), i = lista.findIndex((e) => e.rel === rel);
    const base = i !== -1 ? lista[i].base : versionPanel(p);
    const e = { rel, carpeta: p.carpeta, archivo: p.archivo, base, sha, texto };
    if (i !== -1) lista.splice(i, 1);
    // Si el resultado es lo que ya dice el panel (creada y borrada antes de que el panel la viera), no hace falta entrada
    if (!(base === null && sha === null)) lista.push(e);
    salvar(lista);
  }

  // Versión con la que escribir: si la vista pasa la versión del panel de una nota que este dispositivo ya reescribió, la suya
  function versionReal(rel, version) {
    const e = entrada(rel);
    return e && e.sha && version === e.base ? e.sha : version;
  }

  // Aplica las entradas vigentes a unos datos del panel (por carpeta); devuelve una copia y no toca «d»
  function superponer(d) {
    const lista = vigentes(d), out = { ...d };
    for (const e of lista) {
      if (!Array.isArray(d[e.carpeta])) continue;
      if (out[e.carpeta] === d[e.carpeta]) out[e.carpeta] = [...d[e.carpeta]];
      const arr = out[e.carpeta], i = arr.findIndex((n) => n.archivo === e.archivo);
      if (e.sha === null) { if (i !== -1) arr.splice(i, 1); continue; }
      // Se reinterpreta la nota escrita; los agregados del panel (recursos…) se conservan aunque queden desfasados
      const nota = { ...(i !== -1 ? arr[i] : {}), ...interpretarNota(e.texto, { carpeta: e.carpeta, archivo: e.archivo, version: e.sha }) };
      if (i !== -1) arr[i] = nota; else arr.push(nota);
    }
    return out;
  }

  // ---------- Interfaz Almacen ----------
  async function leer(rel) {
    let r;
    try { r = await cliente.leerArchivo(rel); }
    catch (err) {
      const e = err.estado === 404 && entrada(rel);
      if (e && e.sha) return { texto: e.texto, version: e.sha };
      throw err;
    }
    // Si la API devuelve aún la versión anterior a la que escribió este dispositivo (caché), vale la superpuesta
    const e = entrada(rel);
    if (e && r.sha === e.base && e.sha !== e.base) {
      if (e.sha === null) throw new ErrorNota(404, "No existe la nota.");
      return { texto: e.texto, version: e.sha };
    }
    return { texto: r.texto, version: r.sha };
  }

  async function existe(rel) {
    if (String(rel).startsWith("raw/")) return rawSet.has(rel);
    try { await cliente.leerArchivo(rel); return true; }
    catch (e) { if (e.estado === 404) return false; throw e; }
  }

  async function listar(dirRel) {
    const dir = String(dirRel).replace(/\/$/, "");
    let nombres;
    if (dir === PAPELERA) nombres = papelera.map((p) => p.archivo + ".md");
    else {
      const c = dir.startsWith(BASE + "/") ? dir.slice(BASE.length + 1) : null;
      if (!c || !CARPETAS.includes(c)) return [];
      nombres = (datos[c] || []).map((n) => n.archivo + ".md");
    }
    const set = new Set(nombres);
    for (const e of vigentes()) {
      if (e.rel.slice(0, e.rel.lastIndexOf("/")) !== dir) continue;
      if (e.sha === null) set.delete(e.archivo + ".md"); else set.add(e.archivo + ".md");
    }
    return [...set];
  }

  async function escribir(rel, texto, version) {
    if (!version) throw new ErrorNota(409, CAMBIO);
    const sha = await cliente.ponerArchivo(rel, texto, versionReal(rel, version), "web: editar " + nombreDe(rel));
    registrar(rel, sha, texto);
    return sha;
  }

  async function crear(rel, texto) {
    let sha;
    try { sha = await cliente.ponerArchivo(rel, texto, null, "web: crear " + nombreDe(rel)); }
    catch (e) { if (e.estado === 409) throw new ErrorNota(409, "Ya existe: " + nombreDe(rel)); throw e; }
    registrar(rel, sha, texto);
    return sha;
  }

  // Un solo commit: el destino nuevo y el origen borrado. El blob del destino tiene los mismos bytes, así que su sha es el del origen.
  async function mover(deRel, aRel, version) {
    const v = versionReal(deRel, version);
    const { texto, version: actual } = await leer(deRel);
    if (actual !== v) throw new ErrorNota(409, CAMBIO);
    const que = aRel.startsWith(PAPELERA + "/") ? "a la papelera " : deRel.startsWith(PAPELERA + "/") ? "desde la papelera " : "";
    await cliente.commitVarios([{ ruta: aRel, texto, shaEsperado: null }, { ruta: deRel, texto: null, shaEsperado: v }], "web: mover " + que + nombreDe(deRel));
    registrar(deRel, null, null);
    registrar(aRel, v, texto);
  }

  async function borrar(rel, version) {
    if (!String(rel).startsWith(PAPELERA + "/")) throw new ErrorNota(400, "Solo se pueden borrar notas de la papelera.");
    await cliente.borrarArchivo(rel, versionReal(rel, version), "web: borrar de la papelera " + nombreDe(rel));
    registrar(rel, null, null);
  }

  // Un solo commit con todos los borrados (solo de la papelera); las que ya no existen no cuentan
  async function borrarVarios(rels) {
    const cambios = [];
    for (const rel of rels) {
      if (!String(rel).startsWith(PAPELERA + "/")) continue;
      try { cambios.push({ ruta: rel, texto: null, shaEsperado: (await leer(rel)).version }); }
      catch (e) { if (e.estado !== 404) throw e; }
    }
    if (!cambios.length) return 0;
    await cliente.commitVarios(cambios, "web: vaciar la papelera (" + cambios.length + (cambios.length === 1 ? " nota)" : " notas)"));
    for (const c of cambios) registrar(c.ruta, null, null);
    return cambios.length;
  }

  async function notas(carpeta) {
    return superponer(datos)[carpeta] || [];
  }

  async function enlazanA(rel) {
    return [...new Set((grafo?.enlaces || []).filter((e) => e.destino === rel && e.origen !== rel).map((e) => e.origen))].sort();
  }

  return { leer, existe, listar, escribir, crear, mover, borrar, borrarVarios, notas, enlazanA, superponer };
}
