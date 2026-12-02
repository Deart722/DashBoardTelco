// Cliente de la API de GitHub (navegador): se prueba con un fetch falso, sin red.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const RUTA = path.join(__dirname, "..", "public", "js", "remoto", "github.js");
const cargar = () => import(pathToFileURL(RUTA).href);
const CAMBIO = "La nota cambió; recarga.";

function resp(estado, cuerpo, texto) {
  return {
    ok: estado >= 200 && estado < 300,
    status: estado,
    json: async () => cuerpo,
    text: async () => (texto !== undefined ? texto : JSON.stringify(cuerpo ?? null)),
  };
}
// Respuestas guionizadas en orden; cada una puede ser una función (url, opts) -> respuesta.
function falso(guion) {
  const llamadas = [];
  const fetch = async (url, opts = {}) => {
    llamadas.push({ url, cache: opts.cache, metodo: opts.method || "GET", cabeceras: opts.headers || {}, cuerpo: opts.body ? JSON.parse(opts.body) : null });
    if (!guion.length) throw new Error("fetch sin guion para " + url);
    const s = guion.shift();
    return typeof s === "function" ? s(url, opts) : s;
  };
  return { fetch, llamadas };
}
const b64 = (t) => Buffer.from(t, "utf8").toString("base64");

test("ponerArchivo con sha viejo da 409 CAMBIO", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch } = falso([resp(409, { message: "sha does not match" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await assert.rejects(c.ponerArchivo("a.md", "x", "viejo", "m"), (e) => e.estado === 409 && e.message === CAMBIO);
});

test("ponerArchivo sin sha que ya existe da 409 'Ya existe'", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch } = falso([resp(422, { message: "sha not supplied" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await assert.rejects(c.ponerArchivo("a.md", "x", null, "m"), (e) => e.estado === 409 && e.message === "Ya existe; no se sobrescribe.");
});

test("ponerArchivo sin sha: un 422 que no habla del sha es un error genérico, no 'Ya existe'", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch } = falso([resp(422, { message: "Invalid request. content is not valid Base64" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await assert.rejects(c.ponerArchivo("a.md", "x", null, "m"), (e) => e.estado === 422 && /GitHub respondió 422/.test(e.message) && !/Ya existe/.test(e.message));
});

test("todas las peticiones a la API se hacen con cache no-cache", async () => {
  const { crearClienteGitHub } = await cargar();
  const f = falso([resp(200, { content: b64("x"), encoding: "base64", sha: "s" }), resp(200, { content: { sha: "n" } })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: f.fetch });
  await c.leerArchivo("a.md");
  await c.ponerArchivo("a.md", "x", "s", "m");
  assert.equal(f.llamadas.length, 2);
  for (const l of f.llamadas) assert.equal(l.cache, "no-cache");
});

test("ponerArchivo devuelve el sha nuevo y envía cabeceras y cuerpo", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch, llamadas } = falso([resp(200, { content: { sha: "nuevo" } })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "TOK", fetch });
  assert.equal(await c.ponerArchivo("a.md", "hola", "viejo", "msg"), "nuevo");
  const l = llamadas[0];
  assert.equal(l.metodo, "PUT");
  assert.equal(l.url, "https://api.github.com/repos/yo/notas/contents/a.md");
  assert.equal(l.cabeceras.Authorization, "Bearer TOK");
  assert.equal(l.cabeceras["X-GitHub-Api-Version"], "2022-11-28");
  assert.deepEqual(l.cuerpo, { message: "msg", content: b64("hola"), sha: "viejo" });
});

test("ruta con tildes, espacios y # se codifica por segmento", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch, llamadas } = falso([resp(200, { content: b64("x"), encoding: "base64", sha: "s" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await c.leerArchivo("temas/Álgebra (1) #2.md");
  assert.equal(llamadas[0].url, "https://api.github.com/repos/yo/notas/contents/temas/" + encodeURIComponent("Álgebra (1) #2.md"));
  assert.ok(llamadas[0].url.includes("%C3%81lgebra%20(1)%20%232.md"));
});

test("texto con CRLF y tildes ida y vuelta por base64 sin cambios", async () => {
  const { crearClienteGitHub } = await cargar();
  const texto = "---\r\nt: ñandú áéíóú €\r\n---\r\ncuerpo 😀\r\n" + "línea larga ".repeat(20000);
  let enviado;
  const { fetch } = falso([
    (u, o) => { enviado = JSON.parse(o.body).content; return resp(200, { content: { sha: "s1" } }); },
    () => {
      // GitHub parte el base64 en líneas de 60 caracteres.
      const partido = enviado.replace(/(.{60})/g, "$1\n");
      return resp(200, { content: partido, sha: "s1", encoding: "base64" });
    },
  ]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await c.ponerArchivo("a.md", texto, null, "m");
  const r = await c.leerArchivo("a.md");
  assert.equal(r.texto, texto);
  assert.equal(r.sha, "s1");
  assert.equal(enviado, Buffer.from(texto, "utf8").toString("base64"));
});

test("401 da el mensaje de token", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch } = falso([resp(401, { message: "Bad credentials" }), resp(403, {})]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  const msg = "El token no es válido o no tiene permiso sobre el repositorio; vuelve a conectar este dispositivo.";
  await assert.rejects(c.leerArchivo("a.md"), (e) => e.estado === 401 && e.message === msg);
  await assert.rejects(c.leerArchivo("a.md"), (e) => e.estado === 401 && e.message === msg);
});

test("fetch que lanza da el mensaje de conexión", async () => {
  const { crearClienteGitHub } = await cargar();
  const fetch = async () => { throw new TypeError("Failed to fetch"); };
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await assert.rejects(c.leerPanel("panel.json"), (e) => e.estado === 0 && e.message === "No hay conexión con GitHub. Comprueba la conexión e inténtalo de nuevo.");
});

test("leerPanel pide la rama panel con media type raw y 404 da null", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch, llamadas } = falso([resp(200, { a: 1 }), resp(404, { message: "Not Found" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  assert.deepEqual(await c.leerPanel("panel.json"), { a: 1 });
  assert.equal(llamadas[0].url, "https://api.github.com/repos/yo/notas/contents/panel.json?ref=panel");
  assert.equal(llamadas[0].cabeceras.Accept, "application/vnd.github.raw");
  assert.equal(await c.leerPanel("otro.json"), null);
});

test("borrarArchivo envía sha y mensaje; 409 da CAMBIO", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch, llamadas } = falso([resp(200, {}), resp(409, {})]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await c.borrarArchivo("a.md", "s", "borra");
  assert.equal(llamadas[0].metodo, "DELETE");
  assert.deepEqual(llamadas[0].cuerpo, { message: "borra", sha: "s" });
  await assert.rejects(c.borrarArchivo("a.md", "s", "borra"), (e) => e.estado === 409 && e.message === CAMBIO);
});

const URL_REPO = "https://api.github.com/repos/yo/notas";

test("commitVarios hace ref, commit, árbol, commit nuevo y PATCH", async () => {
  const { crearClienteGitHub } = await cargar();
  const { fetch, llamadas } = falso([
    resp(200, { object: { sha: "C0" } }),
    resp(200, { tree: { sha: "T0" } }),
    resp(404, { message: "Not Found" }),      // a b/ñ.md no existe en la punta
    resp(200, { content: b64("x"), sha: "x" }), // viejo.md tiene el sha esperado
    resp(201, { sha: "T1" }),
    resp(201, { sha: "C1" }),
    resp(200, {}),
  ]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch });
  await c.commitVarios([
    { ruta: "a b/ñ.md", texto: "hola", shaEsperado: null },
    { ruta: "viejo.md", texto: null, shaEsperado: "x" },
  ], "msg");
  assert.equal(llamadas[0].url, URL_REPO + "/git/ref/heads/main");
  assert.equal(llamadas[1].url, URL_REPO + "/git/commits/C0");
  assert.equal(llamadas[2].url, URL_REPO + "/contents/" + encodeURIComponent("a b") + "/" + encodeURIComponent("ñ.md") + "?ref=C0");
  assert.equal(llamadas[3].url, URL_REPO + "/contents/viejo.md?ref=C0");
  assert.equal(llamadas[4].url, URL_REPO + "/git/trees");
  assert.deepEqual(llamadas[4].cuerpo, { base_tree: "T0", tree: [
    { path: "a b/ñ.md", mode: "100644", type: "blob", content: "hola" },
    { path: "viejo.md", mode: "100644", type: "blob", sha: null },
  ] });
  assert.deepEqual(llamadas[5].cuerpo, { message: "msg", tree: "T1", parents: ["C0"] });
  assert.equal(llamadas[6].metodo, "PATCH");
  assert.equal(llamadas[6].url, URL_REPO + "/git/refs/heads/main");
  assert.deepEqual(llamadas[6].cuerpo, { sha: "C1", force: false });
});

// Un intento completo: ref, commit, comprobaciones de sha en la punta, árbol, commit y PATCH.
function guionCommit(punta, comprobaciones, ultimo) {
  return [resp(200, { object: { sha: punta } }), resp(200, { tree: { sha: "Ta" } }), ...comprobaciones, resp(201, { sha: "Tb" }), resp(201, { sha: "Cb" }), ultimo];
}
const noEscribio = (llamadas) => llamadas.every((l) => l.metodo === "GET");

test("commitVarios con la punta sin cambios pero el sha del archivo distinto da 409 sin escribir", async () => {
  const { crearClienteGitHub } = await cargar();
  const g = falso([resp(200, { object: { sha: "C0" } }), resp(200, { tree: { sha: "T0" } }), resp(200, { content: b64("ajeno"), sha: "ajeno" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: g.fetch });
  await assert.rejects(
    c.commitVarios([{ ruta: "a.md", texto: null, shaEsperado: "x" }], "m"),
    (e) => e.estado === 409 && e.message === CAMBIO);
  assert.ok(noEscribio(g.llamadas));
  assert.equal(g.llamadas.length, 3);
});

test("commitVarios con shaEsperado null pero el archivo existe da 409 sin escribir", async () => {
  const { crearClienteGitHub } = await cargar();
  const g = falso([resp(200, { object: { sha: "C0" } }), resp(200, { tree: { sha: "T0" } }), resp(200, { content: b64("x"), sha: "s" })]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: g.fetch });
  await assert.rejects(
    c.commitVarios([{ ruta: "b.md", texto: "n", shaEsperado: null }], "m"),
    (e) => e.estado === 409 && e.message === CAMBIO);
  assert.ok(noEscribio(g.llamadas));
});

test("leerArchivo de más de 1 MB vuelve a pedir en bruto y no devuelve vacío", async () => {
  const { crearClienteGitHub } = await cargar();
  const grande = "á".repeat(10) + "\r\nfin";
  const g = falso([resp(200, { content: "", encoding: "none", sha: "S" }), resp(200, null, grande)]);
  const c = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: g.fetch });
  assert.deepEqual(await c.leerArchivo("g.md"), { texto: grande, sha: "S" });
  assert.equal(g.llamadas[1].cabeceras.Accept, "application/vnd.github.raw");
});

test("commitVarios reintenta una vez si la rama avanzó y falla con 409 si un shaEsperado cambió", async () => {
  const { crearClienteGitHub } = await cargar();
  // La rama avanzó pero los archivos siguen igual: reconstruye sobre la punta nueva y acaba bien.
  const hoy = () => [resp(200, { content: b64("x"), sha: "x" }), resp(404, { message: "Not Found" })]; // a.md = x, b.md no existe
  const ok = falso([
    ...guionCommit("Ca", hoy(), resp(422, { message: "Update is not a fast forward" })),
    ...guionCommit("Cn", hoy(), resp(200, {})),
  ]);
  const c1 = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: ok.fetch });
  await c1.commitVarios([
    { ruta: "a.md", texto: "n", shaEsperado: "x" },
    { ruta: "b.md", texto: "n", shaEsperado: null },
  ], "m");
  assert.equal(ok.llamadas.length, 7 + 7);
  assert.deepEqual(ok.llamadas[ok.llamadas.length - 2].cuerpo, { message: "m", tree: "Tb", parents: ["Cn"] });

  // La rama avanzó y en la punta nueva a.md cambió: 409 CAMBIO sin reconstruir.
  const malo = falso([
    ...guionCommit("Ca", [resp(200, { content: b64("x"), sha: "x" })], resp(422, { message: "not a fast forward" })),
    resp(200, { object: { sha: "Cn" } }), resp(200, { tree: { sha: "Tn" } }),
    resp(200, { content: b64("otro"), sha: "distinto" }),
  ]);
  const c2 = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: malo.fetch });
  await assert.rejects(
    c2.commitVarios([{ ruta: "a.md", texto: "n", shaEsperado: "x" }], "m"),
    (e) => e.estado === 409 && e.message === CAMBIO);
  assert.equal(malo.llamadas.length, 6 + 3);
  assert.equal(malo.llamadas.filter((l) => l.metodo !== "GET").length, 3); // solo el primer intento escribió

  // Un archivo que debía no existir y ahora existe también es un cambio (rama que avanzó).
  const existe = falso([
    ...guionCommit("Ca", [resp(404, {})], resp(409, { message: "conflict" })),
    resp(200, { object: { sha: "Cn" } }), resp(200, { tree: { sha: "Tn" } }),
    resp(200, { content: b64("x"), sha: "s" }),
  ]);
  const c3 = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: existe.fetch });
  await assert.rejects(
    c3.commitVarios([{ ruta: "b.md", texto: "n", shaEsperado: null }], "m"),
    (e) => e.estado === 409 && e.message === CAMBIO);

  // Un segundo fallo tras reconstruir da 409 CAMBIO.
  const dos = falso([
    ...guionCommit("Ca", [resp(200, { content: b64("x"), sha: "x" })], resp(422, { message: "not a fast forward" })),
    ...guionCommit("Cn", [resp(200, { content: b64("x"), sha: "x" })], resp(422, { message: "not a fast forward" })),
  ]);
  const c4 = crearClienteGitHub({ repo: "yo/notas", token: "T", fetch: dos.fetch });
  await assert.rejects(
    c4.commitVarios([{ ruta: "a.md", texto: "n", shaEsperado: "x" }], "m"),
    (e) => e.estado === 409 && e.message === CAMBIO);
});
