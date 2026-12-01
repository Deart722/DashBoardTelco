// lib/api.js en modo remoto (web en GitHub Pages): lee el panel y escribe con las operaciones del núcleo sobre la API de GitHub.
// Se prueba con location, localStorage y fetch falsos, sin red. Nombres sintéticos.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const API = pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "api.js")).href;
const CONEXION = pathToFileURL(path.join(__dirname, "..", "public", "js", "remoto", "conexion.js")).href;
let n = 0;
const cargar = () => import(API + "?v=" + ++n); // instancia nueva del módulo en cada prueba

const PREPARANDO = "El panel se está preparando en GitHub; vuelve a intentarlo en un par de minutos.";
const SOLO_CASA = "Solo disponible en casa, con el PC.";
const P1 = "Asig X - Tema X - P1";
const REL_P1 = "DashBoardTelco/repaso/" + P1 + ".md";
const PREG = '---\ntipo: pregunta\nasignatura: "[[Asig X]]"\ntema: "[[Asig X - Tema X]]"\norigen: "[[Origen X]]"\nproximo_repaso: 2026-01-01\nintervalo: 1\nfacilidad: 2.5\nultimo:\nrepasos: 0\n---\n¿Pregunta X?\n';

function almacenLocal() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), mapa: m };
}
const resp = (estado, cuerpo) => ({ ok: estado >= 200 && estado < 300, status: estado, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) });
const b64 = (t) => Buffer.from(t, "utf8").toString("base64");

// GitHub falso: panel = { "meta.json": {...}, ... } en la rama panel; archivos = ruta -> { texto, sha } en main
function github({ panel = {}, archivos = {} } = {}) {
  const mapa = new Map(Object.entries(archivos)), llamadas = [];
  let s = 0;
  const fetch = async (url, opts = {}) => {
    const metodo = opts.method || "GET";
    llamadas.push({ url, metodo });
    const m = String(url).match(/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/contents\/([^?]+)(\?ref=panel)?$/);
    if (!m) return resp(404, { message: "Not Found" });
    const ruta = m[1].split("/").map(decodeURIComponent).join("/");
    if (m[2]) return Object.hasOwn(panel, ruta) ? resp(200, panel[ruta]) : resp(404, { message: "Not Found" });
    const e = mapa.get(ruta);
    if (metodo === "GET") return e ? resp(200, { encoding: "base64", content: b64(e.texto), sha: e.sha }) : resp(404, { message: "Not Found" });
    if (metodo === "PUT") {
      const c = JSON.parse(opts.body);
      if (c.sha ? !e || e.sha !== c.sha : e) return resp(409, { message: "conflict" });
      const sha = "nuevo" + ++s;
      mapa.set(ruta, { texto: Buffer.from(c.content, "base64").toString("utf8"), sha });
      return resp(200, { content: { sha } });
    }
    return resp(405, {});
  };
  return { fetch, mapa, llamadas };
}

function entorno({ conexion = { repo: "yo/notas", token: "T" + n }, gh = github() } = {}) {
  const ls = almacenLocal();
  if (conexion) ls.setItem("dbt.remoto.conexion", JSON.stringify(conexion));
  globalThis.location = { hostname: "usuario.github.io" };
  globalThis.localStorage = ls;
  globalThis.fetch = gh.fetch;
  return { ls, gh };
}
test.afterEach(() => { delete globalThis.location; delete globalThis.localStorage; delete globalThis.fetch; });

const PANEL = (repaso = []) => ({
  "meta.json": { commit: "c1" },
  "datos.json": { asignaturas: [], temas: [], examenes: [], sesiones: [], notas: [], repaso, fichas: [], calendario: [], errores: [] },
  "papelera.json": [], "grafo.json": { existe: true, nodos: [], enlaces: [] }, "raw.json": [],
});

test("modoRemoto: localhost y 127.0.0.1 son el servidor local; cualquier otro origen es remoto", async () => {
  const api = await cargar();
  for (const [h, r] of [["localhost", false], ["127.0.0.1", false], ["usuario.github.io", true]]) {
    globalThis.location = { hostname: h };
    assert.equal(api.modoRemoto(), r, h);
    assert.equal(api.soloCasa(), r, h);
  }
});

test("sin conexión guardada, leerDatos en remoto lanza un ErrorNota que app.js convierte en ir a #/conectar", async () => {
  entorno({ conexion: null });
  const api = await cargar();
  await api.reiniciarRemoto();
  let err = null;
  try { await api.leerDatos(); } catch (e) { err = e; }
  assert.ok(err, "debía lanzar");
  assert.equal(err.estado, 401);
  assert.equal(api.hayQueConectar(err), true);
  assert.equal(api.hayQueConectar(new Error("otra cosa")), false);
});

test("un token rechazado (401) también lleva a #/conectar", async () => {
  entorno({ gh: { fetch: async () => resp(401, { message: "Bad credentials" }) } });
  const api = await cargar();
  await api.reiniciarRemoto();
  await assert.rejects(api.leerDatos(), (e) => api.hayQueConectar(e) && /vuelve a conectar este dispositivo/.test(e.message));
});

test("un 401 en una llamada remota avisa una vez con «dbt:conectar» y su mensaje; probarConexion no avisa", async () => {
  entorno({ gh: { fetch: async () => resp(401, { message: "Bad credentials" }) } });
  const eventos = [];
  globalThis.dispatchEvent = (e) => { eventos.push(e); return true; };
  try {
    const api = await cargar();
    await api.reiniciarRemoto();
    await assert.rejects(api.leerDatos());
    assert.equal(eventos.length, 1);
    assert.equal(eventos[0].type, "dbt:conectar");
    assert.match(eventos[0].detail.mensaje, /vuelve a conectar este dispositivo/);
    await assert.rejects(api.probarConexion({ repo: "yo/notas", token: "malo" }), (e) => e.estado === 401);
    assert.equal(eventos.length, 1);
  } finally { delete globalThis.dispatchEvent; }
});

test("el motivo para ir a Conectar se conserva entre repintados hasta que se borra (no se pierde al pintar dos veces)", async () => {
  const c = await import(CONEXION);
  c.fijarMotivo("Token rechazado");
  assert.equal(c.motivoConexion(), "Token rechazado");
  assert.equal(c.motivoConexion(), "Token rechazado"); // leerlo no lo borra: un segundo repintado lo vuelve a mostrar
  c.fijarMotivo("");
  assert.equal(c.motivoConexion(), "");
});

test("rama panel inexistente da el aviso «El panel se está preparando en GitHub…»", async () => {
  entorno({ gh: github({ panel: {} }) });
  const api = await cargar();
  await api.reiniciarRemoto();
  await assert.rejects(api.leerDatos(), (e) => e.message === PREPARANDO && !api.hayQueConectar(e));
});

test("leerDatos en remoto devuelve el panel y cada llamada da un objeto nuevo", async () => {
  entorno({ gh: github({ panel: PANEL([{ archivo: P1, tipo: "pregunta", mtime: "sha1" }]) }) });
  const api = await cargar();
  await api.reiniciarRemoto();
  const a = await api.leerDatos();
  assert.equal(a.repaso[0].archivo, P1);
  a.repaso.length = 0;
  const b = await api.leerDatos();
  assert.equal(b.repaso.length, 1);
});

test("enviarJSON(\"procesar\") en remoto da «Solo disponible en casa, con el PC.»", async () => {
  entorno({ gh: github({ panel: PANEL() }) });
  const api = await cargar();
  await api.reiniciarRemoto();
  await assert.rejects(api.enviarJSON("procesar", { asignatura: "Asig X" }), (e) => e.message === SOLO_CASA && e.estado === 400);
  await assert.rejects(api.enviarJSON("asignar", {}), (e) => e.message === SOLO_CASA);
  await assert.rejects(api.leerRaw(), (e) => e.message === SOLO_CASA);
});

test("enviarJSON(\"repaso/responder\") en remoto llega a operaciones.responderPregunta y escribe con el sha del panel", async () => {
  const gh = github({ panel: PANEL([{ archivo: P1, tipo: "pregunta", mtime: "sha1" }]), archivos: { [REL_P1]: { texto: PREG, sha: "sha1" } } });
  entorno({ gh });
  const api = await cargar();
  await api.reiniciarRemoto();
  const msg = await api.enviarJSON("repaso/responder", { archivo: P1, mtime: "sha1", acierto: true });
  assert.match(msg, /^Acertada: vuelve el /);
  const nota = gh.mapa.get(REL_P1);
  assert.equal(nota.sha, "nuevo1");
  assert.match(nota.texto, /ultimo: acierto/);
  assert.match(nota.texto, /repasos: 1/);
  // La superposición hace que la siguiente lectura ya muestre la respuesta aunque el panel siga igual
  const d = await api.leerDatos();
  assert.equal(d.repaso[0].mtime, "nuevo1");
  assert.equal(d.repaso[0].ultimo, "acierto");
});

test("enviarJSON(\"ejercicio/marcar\") en remoto: la casilla sale marcada al releer, también en recursos.ejercicios (lo que pinta la vista)", async () => {
  const REL_T = "DashBoardTelco/temas/Asig X - Tema X.md";
  const TEMA = '---\ntipo: tema\nasignatura: "[[Asig X]]"\nnumero: 1\n---\n# T\n\n## Ejercicios\n- [ ] Uno [[Nota X]]\n- [ ] Dos\n';
  const ej = [{ hecho: false, texto: "Uno [[Nota X]]", linea: 8, bruto: "Uno [[Nota X]]" }, { hecho: false, texto: "Dos", linea: 9, bruto: "Dos" }];
  const panel = PANEL();
  panel["datos.json"].temas = [{ archivo: "Asig X - Tema X", tipo: "tema", mtime: "shaT", ejercicios: ej, recursos: { apuntes: [], ejercicios: ej.map((e, i) => ({ ...e, recursos: i ? [] : [{ nombre: "Nota X", ruta: "wiki/Nota X.md" }] })) } }];
  const gh = github({ panel, archivos: { [REL_T]: { texto: TEMA, sha: "shaT" } } });
  entorno({ gh });
  const api = await cargar();
  await api.reiniciarRemoto();
  assert.equal(await api.enviarJSON("ejercicio/marcar", { archivo: "Asig X - Tema X", linea: 8, texto: "Uno [[Nota X]]", hecho: true }), "Ejercicio hecho: Uno [[Nota X]]");
  const t = (await api.leerDatos()).temas[0];
  assert.equal(t.ejercicios[0].hecho, true);
  assert.equal(t.recursos.ejercicios[0].hecho, true);
  assert.deepEqual(t.recursos.ejercicios[0].recursos, [{ nombre: "Nota X", ruta: "wiki/Nota X.md" }]); // los enlaces resueltos del panel se conservan
  assert.equal(t.recursos.ejercicios[1].hecho, false);
});

test("comprobarPanel: solo avisa de cambio cuando meta.commit cambia", async () => {
  const panel = PANEL();
  entorno({ gh: github({ panel }) });
  const api = await cargar();
  await api.reiniciarRemoto();
  await api.leerDatos();
  assert.equal(await api.comprobarPanel(), false);
  panel["meta.json"] = { commit: "c2" };
  assert.equal(await api.comprobarPanel(), true);
  assert.equal(await api.comprobarPanel(), false);
});

test("olvidarConexion borra el token y la superposición de este dispositivo", async () => {
  const { ls } = entorno();
  ls.setItem("dbt.remoto.superpuestas", "[]");
  const c = await import(CONEXION);
  assert.deepEqual(c.leerConexion(), { repo: "yo/notas", token: "T" + n });
  c.olvidarConexion();
  assert.equal(c.leerConexion(), null);
  assert.equal(ls.getItem("dbt.remoto.superpuestas"), null);
  c.guardarConexion({ repo: "otra/cosa", token: "X" });
  assert.deepEqual(c.leerConexion(), { repo: "otra/cosa", token: "X" });
});

test("la clave de la superposición de conexion.js es la de almacen-github.js", async () => {
  const c = await import(CONEXION);
  const a = await import(pathToFileURL(path.join(__dirname, "..", "public", "js", "remoto", "almacen-github.js")).href);
  assert.equal(c.CLAVE_SUPERPUESTAS, a.CLAVE_SUPERPUESTAS);
});
