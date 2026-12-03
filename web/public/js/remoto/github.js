// Cliente mínimo de la API de GitHub para la web remota: lee el JSON del panel y lee/escribe notas.
// Módulo de navegador (sin dependencias); también corre en Node con un fetch inyectado.
import { ErrorNota, CAMBIO } from "../nucleo/error.js";

const API = "https://api.github.com";
const MSG_TOKEN = "El token no es válido o no tiene permiso sobre el repositorio; vuelve a conectar este dispositivo.";
const MSG_RED = "No hay conexión con GitHub. Comprueba la conexión e inténtalo de nuevo.";
const MSG_EXISTE = "Ya existe; no se sobrescribe.";
const MSG_LIMITE = "GitHub limita las consultas ahora mismo.";
const MAX_COMPARE = 300; // GitHub no lista más archivos en un compare

const codificarRuta = (ruta) => String(ruta).split("/").map(encodeURIComponent).join("/");

// UTF-8 <-> base64 sin Buffer, por trozos para que los archivos grandes no revienten la pila.
function aBase64(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
function deBase64(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
}

export function crearClienteGitHub({ repo, token, fetch = globalThis.fetch }) {
  const base = `${API}/repos/${repo}`;

  // Una petición: errores de red y de token se traducen aquí; el resto de estados los decide quien llama.
  // limites: el sondeo rápido (refMain, comparar, leer en un commit) trata 403 y 429 como límite de la API (ErrorNota 429),
  // no como token rechazado. etag: petición condicional (If-None-Match); un 304 no gasta cupo.
  async function pedir(metodo, ruta, { cuerpo, accept = "application/vnd.github+json", limites = false, etag = null } = {}) {
    const cabeceras = {
      Authorization: `Bearer ${token}`,
      Accept: accept,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (etag) cabeceras["If-None-Match"] = etag;
    // no-cache: revalida siempre (el navegador no sirve refs/contents rancios tras el commit de este dispositivo).
    const opts = { method: metodo, headers: cabeceras, cache: "no-cache" };
    if (cuerpo !== undefined) {
      cabeceras["Content-Type"] = "application/json";
      opts.body = JSON.stringify(cuerpo);
    }
    let r;
    try { r = await fetch(base + ruta, opts); }
    catch { throw new ErrorNota(0, MSG_RED); }
    if (limites && (r.status === 403 || r.status === 429)) throw new ErrorNota(429, MSG_LIMITE);
    if (r.status === 401 || r.status === 403) throw new ErrorNota(401, MSG_TOKEN);
    return r;
  }

  async function mensajeDe(r) {
    try { const j = await r.json(); if (j && j.message) return String(j.message); } catch { /* sin cuerpo */ }
    return "";
  }
  async function fallar(r, contexto) {
    const m = await mensajeDe(r);
    throw new ErrorNota(r.status, `GitHub respondió ${r.status} al ${contexto}${m ? ": " + m : "."}`);
  }
  async function json(r, contexto) {
    if (!r.ok) await fallar(r, contexto);
    return r.json();
  }

  async function leerPanel(nombre) {
    const r = await pedir("GET", `/contents/${codificarRuta(nombre)}?ref=panel`, { accept: "application/vnd.github.raw" });
    if (r.status === 404) return null;
    if (!r.ok) await fallar(r, "leer el panel");
    return r.json();
  }

  // ref: un commit concreto (sondeo rápido; entonces 403/429 son límite, no token)
  async function leerArchivo(ruta, ref = null) {
    const url = `/contents/${codificarRuta(ruta)}` + (ref ? `?ref=${encodeURIComponent(ref)}` : "");
    const r = await pedir("GET", url, { limites: !!ref });
    if (r.status === 404) throw new ErrorNota(404, "No existe la nota.");
    const j = await json(r, "leer la nota");
    if (j.encoding === "base64" && typeof j.content === "string" && j.content !== "") return { texto: deBase64(j.content), sha: j.sha };
    // Más de 1 MB (o sin contenido): se vuelve a pedir en bruto; nunca se devuelve "" en silencio.
    const raw = await pedir("GET", url, { accept: "application/vnd.github.raw", limites: !!ref });
    if (!raw.ok) await fallar(raw, "leer la nota");
    return { texto: await raw.text(), sha: j.sha };
  }

  async function ponerArchivo(ruta, texto, sha, mensaje) {
    const cuerpo = { message: mensaje, content: aBase64(texto) };
    if (sha) cuerpo.sha = sha;
    const r = await pedir("PUT", `/contents/${codificarRuta(ruta)}`, { cuerpo });
    if (r.status === 409) throw new ErrorNota(409, sha ? CAMBIO : MSG_EXISTE);
    if (r.status === 422) {
      // Solo es «ya existe» si GitHub lo indica (pide el sha); cualquier otro 422 es un error genérico.
      const m = await mensajeDe(r);
      if (sha) throw new ErrorNota(409, CAMBIO);
      if (/sha/i.test(m)) throw new ErrorNota(409, MSG_EXISTE);
      throw new ErrorNota(422, `GitHub respondió 422 al guardar la nota${m ? ": " + m : "."}`);
    }
    const j = await json(r, "guardar la nota");
    return j.content.sha;
  }

  async function borrarArchivo(ruta, sha, mensaje) {
    const r = await pedir("DELETE", `/contents/${codificarRuta(ruta)}`, { cuerpo: { message: mensaje, sha } });
    if (r.status === 409 || r.status === 422) throw new ErrorNota(409, CAMBIO);
    await json(r, "borrar la nota");
  }

  // Un intento de commit atómico sobre la punta actual de main. Devuelve true si se actualizó la rama
  // y false si la rama había avanzado (la actualización de la referencia no fue de avance rápido).
  async function intentarCommit(cambios, mensaje) {
    const ref = await json(await pedir("GET", "/git/ref/heads/main"), "leer la rama");
    const punta = ref.object.sha;
    const commit = await json(await pedir("GET", `/git/commits/${punta}`), "leer el commit");
    // En cada intento, cada archivo debe estar en la punta tal como lo vio quien edita.
    for (const c of cambios) {
      if ((await shaEn(c.ruta, punta)) !== c.shaEsperado) throw new ErrorNota(409, CAMBIO);
    }
    const tree = cambios.map((c) => c.texto === null
      ? { path: c.ruta, mode: "100644", type: "blob", sha: null }
      : { path: c.ruta, mode: "100644", type: "blob", content: c.texto });
    const arbol = await json(await pedir("POST", "/git/trees", { cuerpo: { base_tree: commit.tree.sha, tree } }), "crear el árbol");
    const nuevo = await json(await pedir("POST", "/git/commits", { cuerpo: { message: mensaje, tree: arbol.sha, parents: [punta] } }), "crear el commit");
    const r = await pedir("PATCH", "/git/refs/heads/main", { cuerpo: { sha: nuevo.sha, force: false } });
    if (r.status === 409 || r.status === 422) return false;
    if (!r.ok) await fallar(r, "actualizar la rama");
    return true;
  }

  // sha del archivo en un commit concreto (null si no existe).
  async function shaEn(ruta, commitSha) {
    const r = await pedir("GET", `/contents/${codificarRuta(ruta)}?ref=${commitSha}`);
    if (r.status === 404) return null;
    const j = await json(r, "comprobar la nota");
    return j.sha;
  }

  // Si la rama avanzó entre medias se reconstruye una vez (con la comprobación de nuevo); si no, 409.
  async function commitVarios(cambios, mensaje) {
    if (await intentarCommit(cambios, mensaje)) return;
    if (!(await intentarCommit(cambios, mensaje))) throw new ErrorNota(409, CAMBIO);
  }

  // Punta de main con petición condicional: null si no cambió desde «etag» (304), si no { sha, etag }
  async function refMain(etag = null) {
    const r = await pedir("GET", "/git/ref/heads/main", { limites: true, etag });
    if (r.status === 304) return null;
    const j = await json(r, "leer la rama");
    return { sha: j.object.sha, etag: r.headers?.get?.("etag") || null };
  }

  // Archivos que cambian de «base» a «cabeza»: [{ ruta, estado (added|modified|removed|renamed…), sha, anterior }].
  // completo false si GitHub cortó la lista (300 archivos) o «base» no es antecesor de «cabeza».
  async function comparar(base, cabeza) {
    const j = await json(await pedir("GET", `/compare/${encodeURIComponent(base)}...${encodeURIComponent(cabeza)}`, { limites: true }), "comparar commits");
    const files = Array.isArray(j.files) ? j.files : [];
    return {
      archivos: files.map((f) => ({ ruta: f.filename, estado: f.status, sha: f.sha || null, anterior: f.previous_filename || null })),
      completo: (j.status === "ahead" || j.status === "identical") && files.length < MAX_COMPARE,
    };
  }

  return { leerPanel, leerArchivo, ponerArchivo, borrarArchivo, commitVarios, refMain, comparar };
}
