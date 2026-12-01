// AlmacenGitHub (navegador): Almacen sobre el cliente de GitHub con la superposición de los cambios propios.
// Se prueba con un repositorio falso en memoria y un localStorage falso, sin red. Nombres sintéticos.
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearAlmacenGitHub } = require("../public/js/remoto/almacen-github.js");
const { crearClienteGitHub } = require("../public/js/remoto/github.js");
const { interpretarNota } = require("../public/js/nucleo/notas.js");
const { ErrorNota, CAMBIO } = require("../public/js/nucleo/error.js");
const op = require("../public/js/nucleo/operaciones.js");

const CLAVE = "dbt.remoto.superpuestas";
const HOY = new Date(2026, 0, 10, 9, 0, 0);
const R = (c, a) => "DashBoardTelco/" + c + "/" + a + ".md";
const PREG = '---\ntipo: pregunta\nasignatura: "[[Asig X]]"\ntema: "[[Asig X - Tema X]]"\norigen: "[[Origen X]]"\nproximo_repaso: 2026-01-01\nintervalo: 1\nfacilidad: 2.5\nultimo:\nrepasos: 0\n---\n¿Pregunta X?\n\n> [!question]- Respuesta\n> r\n';
const P1 = "Asig X - Tema X - P1";

// localStorage falso
function almacenLocal() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), mapa: m };
}
const superpuestas = (g) => JSON.parse(g.getItem(CLAVE) || "[]");

// Repositorio falso: ruta -> { texto, sha }; mismas reglas que el cliente real (409 CAMBIO, «Ya existe»)
function repoFalso(archivos = {}) {
  const mapa = new Map(Object.entries(archivos));
  let n = 0;
  const llamadas = [];
  const nuevo = () => "s" + ++n;
  return {
    mapa, llamadas,
    async leerArchivo(ruta) {
      llamadas.push(["leerArchivo", ruta]);
      const e = mapa.get(ruta);
      if (!e) throw new ErrorNota(404, "No existe la nota.");
      return { texto: e.texto, sha: e.sha };
    },
    async ponerArchivo(ruta, texto, sha, mensaje) {
      llamadas.push(["ponerArchivo", ruta, sha, mensaje]);
      const e = mapa.get(ruta);
      if (sha ? !e || e.sha !== sha : e) throw new ErrorNota(409, sha ? CAMBIO : "Ya existe; no se sobrescribe.");
      const s = nuevo();
      mapa.set(ruta, { texto, sha: s });
      return s;
    },
    async borrarArchivo(ruta, sha, mensaje) {
      llamadas.push(["borrarArchivo", ruta, sha, mensaje]);
      const e = mapa.get(ruta);
      if (!e || e.sha !== sha) throw new ErrorNota(409, CAMBIO);
      mapa.delete(ruta);
    },
    async commitVarios(cambios, mensaje) {
      llamadas.push(["commitVarios", cambios.map((c) => [c.ruta, c.shaEsperado, c.texto === null]), mensaje]);
      for (const c of cambios) if ((mapa.get(c.ruta)?.sha ?? null) !== c.shaEsperado) throw new ErrorNota(409, CAMBIO);
      // Como en Git, el mismo contenido tiene el mismo sha de blob: una nota movida conserva su sha
      const previos = new Map(cambios.filter((c) => c.texto === null).map((c) => [mapa.get(c.ruta).texto, c.shaEsperado]));
      for (const c of cambios) {
        if (c.texto === null) mapa.delete(c.ruta);
        else mapa.set(c.ruta, { texto: c.texto, sha: previos.get(c.texto) ?? nuevo() });
      }
    },
  };
}

// Panel con la pregunta en la versión «B»
const panelCon = (mtime, texto = PREG) => ({
  repaso: [interpretarNota(texto, { carpeta: "repaso", archivo: P1, version: mtime })],
  temas: [], asignaturas: [], examenes: [], sesiones: [], notas: [], fichas: [], calendario: [],
});

test("tras responder una pregunta, superponer devuelve proximo_repaso nuevo aunque datos.json sea viejo", async () => {
  const cliente = repoFalso({ [R("repaso", P1)]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  const datos = panelCon("B");
  const al = crearAlmacenGitHub({ cliente, datos, grafo: { enlaces: [] }, papelera: [], guardar });
  await op.responderPregunta(al, { archivo: P1, mtime: "B", acierto: true }, { hoy: HOY });
  const sup = al.superponer(datos);
  assert.equal(sup.repaso.length, 1);
  assert.equal(sup.repaso[0].proximo_repaso, "2026-01-13");
  assert.equal(sup.repaso[0].repasos, 1);
  assert.equal(sup.repaso[0].mtime, "s1");
  assert.equal(datos.repaso[0].proximo_repaso, "2026-01-01", "no modifica los datos de entrada");
  // Tras recargar la página (otro almacén con el mismo localStorage y el mismo datos.json viejo), sigue superpuesta
  const al2 = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  assert.equal((await al2.notas("repaso"))[0].proximo_repaso, "2026-01-13");
  const e = superpuestas(guardar);
  assert.equal(e.length, 1);
  assert.deepEqual({ ...e[0], texto: undefined, t: undefined }, { rel: R("repaso", P1), carpeta: "repaso", archivo: P1, base: "B", sha: "s1", texto: undefined, escritos: ["s1"], t: undefined });
  assert.ok(e[0].t > 0);
  // El mensaje de commit es corto y sin contenido de la nota
  const msg = cliente.llamadas.find((l) => l[0] === "ponerArchivo")[3];
  assert.match(msg, /^web: /);
  assert.ok(!msg.includes("Pregunta X"));
});

test("una segunda escritura sobre la misma nota usa el sha escrito, no el del panel", async () => {
  const rel = R("repaso", P1);
  const cliente = repoFalso({ [rel]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  assert.equal(await al.escribir(rel, PREG + "uno\n", "B"), "s1");
  // La vista sigue con el mtime «B» del panel: se usa el sha que este dispositivo escribió
  assert.equal(await al.escribir(rel, PREG + "dos\n", "B"), "s2");
  const puts = cliente.llamadas.filter((l) => l[0] === "ponerArchivo");
  assert.deepEqual(puts.map((l) => l[2]), ["B", "s1"]);
  const e = superpuestas(guardar);
  assert.equal(e.length, 1);
  assert.equal(e[0].base, "B");
  assert.equal(e[0].sha, "s2");
  assert.equal(e[0].texto, PREG + "dos\n");
  // Con la versión superpuesta también vale
  assert.equal(await al.escribir(rel, PREG + "tres\n", "s2"), "s3");
});

test("cuando el panel trae otro mtime para la nota, la superposición se descarta", async () => {
  const rel = R("repaso", P1);
  const cliente = repoFalso({ [rel]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await op.responderPregunta(al, { archivo: P1, mtime: "B", acierto: false }, { hoy: HOY });
  assert.equal(superpuestas(guardar).length, 1);
  // El panel se reconstruyó: ya trae la nota con otro mtime (el nuevo); se usa el panel y la entrada se borra
  const nuevo = PREG.replace("2026-01-01", "2026-02-02");
  const sup = al.superponer(panelCon("s1", nuevo));
  assert.equal(sup.repaso[0].proximo_repaso, "2026-02-02");
  assert.equal(sup.repaso[0].mtime, "s1");
  assert.equal(superpuestas(guardar).length, 0);
});

test("si ponerArchivo falla, no se guarda nada en la superposición", async () => {
  const rel = R("repaso", P1);
  const cliente = repoFalso({ [rel]: { texto: PREG, sha: "B" } });
  cliente.ponerArchivo = async () => { throw new ErrorNota(0, "No hay conexión con GitHub."); };
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await assert.rejects(op.responderPregunta(al, { archivo: P1, mtime: "B", acierto: true }, { hoy: HOY }), (e) => e.estado === 0);
  assert.equal(guardar.getItem(CLAVE), null);
  assert.equal((await al.notas("repaso"))[0].proximo_repaso, "2026-01-01");
  await assert.rejects(al.crear(R("repaso", "Nueva X"), "x"), (e) => e.estado === 0);
  assert.equal(guardar.getItem(CLAVE), null);
});

test("escribir sobre una nota cambiada fuera (sha actual ≠ esperado) da 409 CAMBIO", async () => {
  // Cliente real con un fetch falso: GitHub responde 409 porque el sha del archivo ya no es «B»
  const llamadas = [];
  const fetch = async (url, opts = {}) => {
    llamadas.push({ url, metodo: opts.method || "GET", cuerpo: opts.body ? JSON.parse(opts.body) : null });
    return { ok: false, status: 409, json: async () => ({ message: "does not match" }), text: async () => "" };
  };
  const cliente = crearClienteGitHub({ repo: "x/y", token: "T", fetch });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await assert.rejects(al.escribir(R("repaso", P1), PREG + "x\n", "B"), (e) => e.estado === 409 && e.message === CAMBIO);
  assert.equal(llamadas[0].metodo, "PUT");
  assert.equal(llamadas[0].cuerpo.sha, "B");
  assert.equal(guardar.getItem(CLAVE), null);
  // Y con el núcleo: la versión que leyó la web no es la actual → 409 sin escribir
  const repo = repoFalso({ [R("repaso", P1)]: { texto: PREG, sha: "X" } });
  const al2 = crearAlmacenGitHub({ cliente: repo, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await assert.rejects(op.responderPregunta(al2, { archivo: P1, mtime: "B", acierto: true }, { hoy: HOY }), (e) => e.estado === 409 && e.message === CAMBIO);
  assert.ok(!repo.llamadas.some((l) => l[0] === "ponerArchivo"));
});

test("eliminar mueve a la papelera en un commit: la nota sale de su carpeta y aparece en la papelera", async () => {
  const rel = R("repaso", P1);
  const cliente = repoFalso({ [rel]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  const hoy = new Date(2026, 0, 10, 9, 5, 7);
  await op.eliminar(al, { carpeta: "repaso", archivo: P1, mtime: "B" }, { hoy });
  const destino = "DashBoardTelco/papelera/2026-01-10 090507 repaso - " + P1 + ".md";
  const c = cliente.llamadas.find((l) => l[0] === "commitVarios");
  assert.deepEqual(c[1].map((x) => x.slice(0, 2)).sort(), [[destino, null], [rel, "B"]].sort());
  assert.match(c[2], /^web: /);
  assert.equal((await al.notas("repaso")).length, 0);
  assert.deepEqual(await al.listar("DashBoardTelco/repaso"), []);
  assert.deepEqual(await al.listar("DashBoardTelco/papelera"), ["2026-01-10 090507 repaso - " + P1 + ".md"]);
  // Restaurar desde la papelera (vista con datos viejos): vuelve a su carpeta
  await op.restaurar(al, { archivo: "2026-01-10 090507 repaso - " + P1 });
  assert.equal((await al.notas("repaso")).length, 1);
  assert.deepEqual(await al.listar("DashBoardTelco/papelera"), []);
  // Cuando el panel lo refleja (nota con otro mtime), las entradas se descartan
  const sup = al.superponer(panelCon("otro"));
  assert.equal(sup.repaso[0].mtime, "otro");
});

test("crear registra la nota nueva; si ya existe da 409 «Ya existe: <nombre>»", async () => {
  const cliente = repoFalso({ [R("repaso", P1)]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await assert.rejects(al.crear(R("repaso", P1), "x"), (e) => e.estado === 409 && e.message === "Ya existe: " + P1);
  const v = await al.crear(R("repaso", "Asig X - Tema X - P2"), PREG);
  assert.equal(v, "s1");
  assert.deepEqual((await al.listar("DashBoardTelco/repaso")).sort(), [P1 + ".md", "Asig X - Tema X - P2.md"]);
  assert.equal((await al.notas("repaso")).find((n) => n.archivo === "Asig X - Tema X - P2").mtime, "s1");
});

test("existe: raw/ se responde con raw.json; lo demás con la API", async () => {
  const cliente = repoFalso({ "wiki/Origen X.md": { texto: "x", sha: "w" } });
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], raw: ["raw/Asig X/a.pdf"], guardar: almacenLocal() });
  assert.equal(await al.existe("raw/Asig X/a.pdf"), true);
  assert.equal(await al.existe("raw/Asig X/b.pdf"), false);
  assert.ok(!cliente.llamadas.length, "raw/ no llama a la API");
  assert.equal(await al.existe("wiki/Origen X.md"), true);
  assert.equal(await al.existe("wiki/Nada.md"), false);
});

test("borrar y vaciar la papelera; enlazanA sale del grafo", async () => {
  const p1 = "DashBoardTelco/papelera/2026-01-01 000000 repaso - A.md", p2 = "DashBoardTelco/papelera/2026-01-01 000001 repaso - B.md";
  const cliente = repoFalso({ [p1]: { texto: "a", sha: "pa" }, [p2]: { texto: "b", sha: "pb" } });
  const guardar = almacenLocal();
  const papelera = [{ archivo: "2026-01-01 000001 repaso - B" }, { archivo: "2026-01-01 000000 repaso - A" }];
  const grafo = { enlaces: [{ origen: "o1.md", destino: "d.md" }, { origen: "o1.md", destino: "d.md" }, { origen: "d.md", destino: "d.md" }, { origen: "o0.md", destino: "d.md" }] };
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo, papelera, guardar });
  assert.deepEqual(await al.enlazanA("d.md"), ["o0.md", "o1.md"]);
  await assert.rejects(al.borrar(R("repaso", P1), "B"), (e) => e.estado === 400);
  await al.borrar(p1, "pa");
  assert.deepEqual(await al.listar("DashBoardTelco/papelera"), ["2026-01-01 000001 repaso - B.md"]);
  assert.equal(await op.vaciarPapelera(al, { total: 1, confirmar: true }), "Papelera vaciada: 1 nota borrada definitivamente.");
  assert.deepEqual(await al.listar("DashBoardTelco/papelera"), []);
  assert.equal(cliente.mapa.size, 0);
});

test("un 404 de la API descarta la entrada superpuesta y da 404 (no resucita una nota borrada en otro sitio)", async () => {
  const rel = R("repaso", "Asig X - Tema X - P9");
  const cliente = repoFalso();
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await al.crear(rel, PREG);
  assert.equal((await al.notas("repaso")).length, 2);
  cliente.mapa.delete(rel); // otro dispositivo la borra antes de que el panel la liste
  await assert.rejects(al.leer(rel), (e) => e.estado === 404);
  assert.equal(guardar.getItem(CLAVE), null);
  assert.equal((await al.notas("repaso")).length, 1);
  assert.deepEqual(await al.listar("DashBoardTelco/repaso"), [P1 + ".md"]);
});

test("las entradas caducan a las TTL_SUPERPUESTAS aunque el panel no las refleje", async () => {
  const { TTL_SUPERPUESTAS } = require("../public/js/remoto/almacen-github.js");
  assert.equal(TTL_SUPERPUESTAS, 6 * 60 * 60 * 1000);
  let reloj = 1_000_000;
  const ahora = () => reloj;
  const cliente = repoFalso({ [R("repaso", P1)]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  // Datos sin la carpeta «repaso»: no se puede comprobar con el panel, solo caduca
  const al = crearAlmacenGitHub({ cliente, datos: { temas: [] }, grafo: { enlaces: [] }, papelera: [], guardar, ahora });
  await al.crear(R("repaso", "Asig X - Tema X - P2"), PREG);
  await al.escribir(R("repaso", P1), PREG + "x\n", "B");
  assert.equal(superpuestas(guardar).length, 2);
  reloj += TTL_SUPERPUESTAS - 1;
  assert.equal(al.superponer({ temas: [] }).temas.length, 0);
  assert.equal(superpuestas(guardar).length, 2);
  reloj += 1;
  al.superponer({ temas: [] });
  assert.equal(guardar.getItem(CLAVE), null);
});

test("s0→s1→s2 en la misma ventana: el panel con s1 mantiene la entrada; con s2 la descarta", async () => {
  const rel = R("repaso", P1);
  const cliente = repoFalso({ [rel]: { texto: PREG, sha: "s0" } });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("s0"), grafo: { enlaces: [] }, papelera: [], guardar });
  const t1 = PREG.replace("2026-01-01", "2026-03-01"), t2 = PREG.replace("2026-01-01", "2026-04-01");
  assert.equal(await al.escribir(rel, t1, "s0"), "s1");
  assert.equal(await al.escribir(rel, t2, "s1"), "s2");
  assert.deepEqual(superpuestas(guardar)[0].escritos, ["s1", "s2"]);
  // El panel se construyó con s1: la superposición (s2) sigue mandando
  const con1 = al.superponer(panelCon("s1", t1));
  assert.equal(con1.repaso[0].proximo_repaso, "2026-04-01");
  assert.equal(con1.repaso[0].mtime, "s2");
  assert.equal(superpuestas(guardar).length, 1);
  // Una vista con el panel de s1 escribe con el último sha
  assert.equal(await al.escribir(rel, t2 + "y\n", "s1"), "s3");
  assert.deepEqual(cliente.llamadas.filter((l) => l[0] === "ponerArchivo").map((l) => l[2]), ["s0", "s1", "s2"]);
  // El panel llega al último sha: se descarta
  const con3 = al.superponer(panelCon("s3", t2 + "y\n"));
  assert.equal(con3.repaso[0].mtime, "s3");
  assert.equal(guardar.getItem(CLAVE), null);
});

test("superponer comprueba la papelera con la lista que se le pasa", async () => {
  const rel = R("repaso", P1);
  const cliente = repoFalso({ [rel]: { texto: PREG, sha: "B" } });
  const guardar = almacenLocal();
  const al = crearAlmacenGitHub({ cliente, datos: panelCon("B"), grafo: { enlaces: [] }, papelera: [], guardar });
  await op.eliminar(al, { carpeta: "repaso", archivo: P1, mtime: "B" }, { hoy: new Date(2026, 0, 10, 9, 5, 7) });
  assert.equal(superpuestas(guardar).length, 2);
  // Panel recargado: la nota ya no está en repaso y papelera.json la lista → ambas entradas sobran
  const datosNuevos = { ...panelCon("B"), repaso: [] };
  al.superponer(datosNuevos, [{ archivo: "2026-01-10 090507 repaso - " + P1 }]);
  assert.equal(guardar.getItem(CLAVE), null);
});
