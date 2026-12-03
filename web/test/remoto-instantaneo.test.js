// Web remota: cambios de otros dispositivos en ~10 s (comprobarMain). Se mira la punta de main con ETag (un 304 no gasta cupo),
// se compara con el commit del panel y se superponen solo las notas que cambiaron. location, localStorage y fetch falsos.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const API = pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", "api.js")).href;
let n = 0;
const cargar = () => import(API + "?v=i" + ++n);

const P1 = "Asig X - Tema X - P1";
const REL_P1 = "DashBoardTelco/repaso/" + P1 + ".md";
const preg = (ultimo) => '---\ntipo: pregunta\nasignatura: "[[Asig X]]"\ntema: "[[Asig X - Tema X]]"\norigen: "[[Origen X]]"\nproximo_repaso: 2026-01-01\nintervalo: 1\nfacilidad: 2.5\nultimo: ' + ultimo + "\nrepasos: 0\n---\n¿Pregunta X?\n";
const AJENAS = "dbt.remoto.ajenas";

function almacenLocal() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), mapa: m };
}
const resp = (estado, cuerpo, cab = {}) => ({ ok: estado >= 200 && estado < 300, status: estado, headers: { get: (k) => cab[k.toLowerCase()] ?? null }, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) });
const b64 = (t) => Buffer.from(t, "utf8").toString("base64");

// GitHub falso: panel (rama panel), archivos de main (ruta -> { texto, sha }), punta de main (head) y archivos del compare
function github({ panel, archivos = {} }) {
  const g = { panel, mapa: new Map(Object.entries(archivos)), head: panel["meta.json"].commit, compara: [], limite: 0, llamadas: [] };
  let s = 0;
  g.fetch = async (url, opts = {}) => {
    const metodo = opts.method || "GET";
    g.llamadas.push({ url, metodo, inm: opts.headers?.["If-None-Match"] });
    const u = String(url).replace(/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+/, "");
    if (u === "/git/ref/heads/main") {
      if (g.limite) return resp(g.limite, { message: "rate limit" });
      const etag = '"e-' + g.head + '"';
      if (opts.headers?.["If-None-Match"] === etag) return resp(304, null);
      return resp(200, { object: { sha: g.head } }, { etag });
    }
    const cmp = u.match(/^\/compare\/([^.]+)\.\.\.(.+)$/);
    if (cmp) return resp(200, { status: "ahead", files: g.compara });
    const m = u.match(/^\/contents\/([^?]+)(?:\?ref=(.+))?$/);
    if (!m) return resp(404, { message: "Not Found" });
    const ruta = m[1].split("/").map(decodeURIComponent).join("/");
    if (m[2] === "panel") return Object.hasOwn(g.panel, ruta) ? resp(200, g.panel[ruta]) : resp(404, {});
    const e = g.mapa.get(ruta);
    if (metodo === "GET") return e ? resp(200, { encoding: "base64", content: b64(e.texto), sha: e.sha }) : resp(404, {});
    if (metodo === "PUT") {
      const c = JSON.parse(opts.body);
      if (c.sha ? !e || e.sha !== c.sha : e) return resp(409, {});
      const sha = "nuevo" + ++s;
      g.mapa.set(ruta, { texto: Buffer.from(c.content, "base64").toString("utf8"), sha });
      return resp(200, { content: { sha } });
    }
    return resp(405, {});
  };
  return g;
}

const PANEL = (commit = "c1", repaso = [{ archivo: P1, tipo: "pregunta", mtime: "sha1", proximo_repaso: "2026-01-01" }]) => ({
  "meta.json": { commit },
  "datos.json": { asignaturas: [], temas: [], examenes: [], sesiones: [], notas: [], repaso, fichas: [], calendario: [], errores: [] },
  "papelera.json": [], "grafo.json": { existe: true, nodos: [], enlaces: [] }, "raw.json": [],
});

async function preparar(gh) {
  const ls = almacenLocal();
  ls.setItem("dbt.remoto.conexion", JSON.stringify({ repo: "yo/notas", token: "T" }));
  globalThis.location = { hostname: "usuario.github.io" };
  globalThis.localStorage = ls;
  globalThis.fetch = gh.fetch;
  const api = await cargar();
  await api.reiniciarRemoto();
  await api.leerDatos(); // el panel en memoria
  return { api, ls };
}
test.afterEach(() => { delete globalThis.location; delete globalThis.localStorage; delete globalThis.fetch; });
const refs = (gh) => gh.llamadas.filter((l) => l.url.endsWith("/git/ref/heads/main"));

test("main sin cambios: la segunda consulta va con If-None-Match, el 304 no repinta y no se compara nada", async () => {
  const gh = github({ panel: PANEL() });
  const { api } = await preparar(gh);
  assert.equal(await api.comprobarMain(), false); // main = commit del panel
  assert.equal(await api.comprobarMain(), false);
  const r = refs(gh);
  assert.equal(r.length, 2);
  assert.equal(r[0].inm, undefined);
  assert.equal(r[1].inm, '"e-c1"');
  assert.ok(!gh.llamadas.some((l) => l.url.includes("/compare/")));
});

test("un commit ajeno se aplica: se lee solo la nota cambiada en el commit nuevo y leerDatos ya la muestra", async () => {
  const gh = github({ panel: PANEL(), archivos: { [REL_P1]: { texto: preg("acierto"), sha: "sha2" } } });
  const { api, ls } = await preparar(gh);
  gh.head = "c2";
  gh.compara = [{ filename: REL_P1, status: "modified", sha: "sha2" }, { filename: "wiki/Otra.md", status: "added", sha: "w1" }];
  assert.equal(await api.comprobarMain(), true);
  assert.ok(gh.llamadas.some((l) => l.url.endsWith("/compare/c1...c2")));
  const leidas = gh.llamadas.filter((l) => /\/contents\/.*\?ref=c2$/.test(l.url));
  assert.equal(leidas.length, 1); // wiki/ no se lee: no es una nota del panel
  const d = await api.leerDatos();
  assert.equal(d.repaso[0].mtime, "sha2");
  assert.equal(d.repaso[0].ultimo, "acierto");
  assert.ok(ls.getItem(AJENAS));
  assert.equal(await api.comprobarMain(), false); // 304: nada nuevo, no se repinta otra vez
});

test("un commit propio ya superpuesto se ignora: ni se lee la nota ni se repinta", async () => {
  const gh = github({ panel: PANEL(), archivos: { [REL_P1]: { texto: preg(""), sha: "sha1" } } });
  const { api } = await preparar(gh);
  await api.enviarJSON("repaso/responder", { archivo: P1, mtime: "sha1", acierto: true }); // escribe nuevo1
  gh.head = "c2";
  gh.compara = [{ filename: REL_P1, status: "modified", sha: "nuevo1" }];
  assert.equal(await api.comprobarMain(), false);
  assert.ok(!gh.llamadas.some((l) => /\?ref=c2$/.test(l.url)));
  assert.equal((await api.leerDatos()).repaso[0].mtime, "nuevo1");
});

test("cuando el panel alcanza el commit, la superposición ajena se descarta y manda el panel", async () => {
  const gh = github({ panel: PANEL(), archivos: { [REL_P1]: { texto: preg("acierto"), sha: "sha2" } } });
  const { api, ls } = await preparar(gh);
  gh.head = "c2";
  gh.compara = [{ filename: REL_P1, status: "modified", sha: "sha2" }];
  assert.equal(await api.comprobarMain(), true);
  gh.panel = PANEL("c2", [{ archivo: P1, tipo: "pregunta", mtime: "sha2", ultimo: "acierto", del_panel: true }]);
  assert.equal(await api.comprobarPanel(), true);
  const d = await api.leerDatos();
  assert.equal(d.repaso[0].del_panel, true);
  assert.equal(ls.getItem(AJENAS), null);
  assert.equal(await api.comprobarMain(), false);
});

for (const estado of [403, 429]) {
  test(`un ${estado} al mirar main no lleva a Conectar: se vuelve en silencio al sondeo de 60 s (pausa sin peticiones)`, async () => {
    const gh = github({ panel: PANEL() });
    const eventos = [];
    globalThis.dispatchEvent = (e) => { eventos.push(e); return true; };
    try {
      const { api } = await preparar(gh);
      gh.limite = estado;
      assert.equal(await api.comprobarMain(), false);
      gh.limite = 0;
      gh.head = "c2";
      assert.equal(await api.comprobarMain(), false); // en pausa: ni siquiera pregunta
      assert.equal(refs(gh).length, 1);
      assert.equal(eventos.length, 0);
      assert.equal(await api.comprobarPanel(), false); // el sondeo de meta.json sigue funcionando
    } finally { delete globalThis.dispatchEvent; }
  });
}

test("un 401 al mirar main sí lleva a Conectar", async () => {
  const gh = github({ panel: PANEL() });
  const { api } = await preparar(gh);
  gh.limite = 401;
  await assert.rejects(api.comprobarMain(), (e) => api.hayQueConectar(e));
});

test("una nota borrada en otro dispositivo desaparece sin esperar al panel", async () => {
  const gh = github({ panel: PANEL() });
  const { api } = await preparar(gh);
  gh.head = "c2";
  gh.compara = [{ filename: REL_P1, status: "removed", sha: "sha1" }];
  assert.equal(await api.comprobarMain(), true);
  assert.deepEqual((await api.leerDatos()).repaso, []);
});

test("una nota movida a la papelera en otro dispositivo (renombrada) sale de su carpeta", async () => {
  const gh = github({ panel: PANEL(), archivos: { ["DashBoardTelco/papelera/" + P1 + ".md"]: { texto: preg(""), sha: "sha1" } } });
  const { api } = await preparar(gh);
  gh.head = "c2";
  gh.compara = [{ filename: "DashBoardTelco/papelera/" + P1 + ".md", previous_filename: REL_P1, status: "renamed", sha: "sha1" }];
  assert.equal(await api.comprobarMain(), true);
  assert.deepEqual((await api.leerDatos()).repaso, []);
});

test("editar aquí una nota que cambió en otro dispositivo: tras el commit propio se sigue viendo la edición propia", async () => {
  const gh = github({ panel: PANEL(), archivos: { [REL_P1]: { texto: preg(""), sha: "sha2" } } });
  const { api } = await preparar(gh);
  gh.head = "c2";
  gh.compara = [{ filename: REL_P1, status: "modified", sha: "sha2" }];
  assert.equal(await api.comprobarMain(), true);
  assert.equal((await api.leerDatos()).repaso[0].mtime, "sha2");
  await api.enviarJSON("repaso/responder", { archivo: P1, mtime: "sha2", acierto: true }); // escribe nuevo1 sobre la versión ajena
  gh.head = "c3";
  gh.compara = [{ filename: REL_P1, status: "modified", sha: "nuevo1" }];
  assert.equal(await api.comprobarMain(), false); // commit propio: no se repinta
  const d = await api.leerDatos();
  assert.equal(d.repaso[0].mtime, "nuevo1");
  assert.equal(d.repaso[0].ultimo, "acierto");
});

test("si el panel salta a un commit posterior al de la superposición ajena, se descarta y manda el panel", async () => {
  const gh = github({ panel: PANEL(), archivos: { [REL_P1]: { texto: preg("acierto"), sha: "sha2" } } });
  const { api, ls } = await preparar(gh);
  gh.head = "c2";
  gh.compara = [{ filename: REL_P1, status: "modified", sha: "sha2" }];
  assert.equal(await api.comprobarMain(), true);
  gh.head = "c3";
  gh.panel = PANEL("c3", [{ archivo: P1, tipo: "pregunta", mtime: "sha3", del_panel: true }]);
  assert.equal(await api.comprobarPanel(), true);
  const d = await api.leerDatos();
  assert.equal(d.repaso[0].mtime, "sha3");
  assert.equal(ls.getItem(AJENAS), null);
  const antes = refs(gh).length;
  assert.equal(await api.comprobarMain(), false);
  assert.equal(refs(gh)[antes].inm, undefined); // ETag olvidado al cambiar el panel: se revalida
});

test("con meta.json sin commit no se consulta main ni se hace compare/null", async () => {
  const gh = github({ panel: PANEL(null) });
  const { api } = await preparar(gh);
  assert.equal(await api.comprobarMain(), false);
  assert.equal(refs(gh).length, 0);
});
