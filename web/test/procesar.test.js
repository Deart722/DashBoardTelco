// Tarea 6: rutas de procesar (vista previa y confirmación) contra un vault temporal en el 3001.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, foto, arrancar, post, get, SIN_RAW } = require("./ayuda");
if (SIN_RAW) { test("procesar con PDF reales", { skip: SIN_RAW }, () => {}); return; }

const RAW = path.resolve(__dirname, "..", "..", "..", "raw"); // solo lectura
const TEMA = "---\ntipo: tema\nasignatura: \"[[Algebra]]\"\nnumero: 1\napuntes: []\narchivos:\n  - \"[[raw/Algebra/Tema_1_Logica.pdf]]\"\nflojo: false\n---\n# Algebra - Logica\n";

function nuevoVault() {
  return vaultTemporal({
    "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\nnombre: \"Algebra\"\nestado: cursando\n---\n# Algebra\n",
    "DashBoardTelco/temas/Algebra - Logica.md": TEMA,
    "raw/Algebra/Tema_1_Logica.pdf": { copiar: path.join(RAW, "Algebra", "Tema_1_Logica.pdf") },
    "raw/Algebra/Tema_5_Espacios.pdf": { copiar: path.join(RAW, "Algebra", "Tema_2_Conjuntos.pdf") },
    "raw/Algebra/roto.pdf": "esto no es un pdf",
    "raw/Algebra/OneNote/Pagina.md": "# Página\n\n## Repaso\nDefinición (Matriz) Tabla de números.\n",
    "raw/Algebra/foto.png": "bytes cualquiera",
    "raw/Algebra/trabajo.docx": "bytes cualquiera",
    "wiki/Tautología.md": "---\ntipo: concepto\n---\n# Tautología\n",
  });
}

const vista = async (url) => (await get(url, "/api/procesar/vista?asignatura=" + encodeURIComponent("Algebra"))).json;
const elegir = (v, ruta) => v.archivos.find((a) => a.ruta === ruta);
const pedido = (v, rutas, extra = {}) => ({ asignatura: "Algebra", archivos: rutas.map((r) => { const a = elegir(v, r); return { ruta: r, tipo: a.tipo, tema: a.propuesta, preguntas: [], ...(extra[r] || {}) }; }) });
const leer = (raiz, rel) => fs.readFileSync(path.join(raiz, rel), "utf8");
const lista = (raiz, carpeta) => fs.readdirSync(path.join(raiz, "DashBoardTelco", carpeta)).sort();

test("varios archivos del mismo tema en un lote", async (t) => {
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\nnombre: \"Algebra\"\nestado: cursando\n---\n# Algebra\n",
    "DashBoardTelco/temas/Algebra - Logica.md": TEMA.replace("archivos:\n", "archivos:\n  - \"[[raw/Algebra/Otro.pdf]]\"\n"),
    "raw/Algebra/Tema_1_Logica.pdf": { copiar: path.join(RAW, "Algebra", "Tema_1_Logica.pdf") },
    "raw/Algebra/Otro.pdf": { copiar: path.join(RAW, "Algebra", "Tema_2_Conjuntos.pdf") },
  });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const v = await vista(srv.url);
  const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Otro.pdf", "raw/Algebra/Tema_1_Logica.pdf"]));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.doesNotMatch(r.json.mensaje, /cambió/);
  const tema = leer(raiz, "DashBoardTelco/temas/Algebra - Logica.md");
  assert.match(tema, /\[\[Algebra - Otro\]\]/);
  assert.match(tema, /\[\[Algebra - Tema_1_Logica\]\]/);
});

test("nombre de ficha igual que un tema y apuntes en línea", async (t) => {
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Algebra.md": "---\ntipo: asignatura\nnombre: \"Algebra\"\nestado: cursando\n---\n# Algebra\n",
    "DashBoardTelco/temas/Algebra - Conjuntos.md": "---\ntipo: tema\nasignatura: \"[[Algebra]]\"\nnumero: 2\napuntes: [\"[[x]]\"]\narchivos: []\nflojo: false\n---\n# Algebra - Conjuntos\n",
    // Copia del PDF de Lógica (tiene definiciones con nombre, así que da preguntas) con nombre «Conjuntos»
    "raw/Algebra/Conjuntos.pdf": { copiar: path.join(RAW, "Algebra", "Tema_1_Logica.pdf") },
  });
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const v = await vista(srv.url);
  const { json: d } = await get(srv.url, "/api/data");
  const tema = { accion: "enlazar", tema: "Algebra - Conjuntos", mtime: d.temas.find((x) => x.archivo === "Algebra - Conjuntos").mtime };
  const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Conjuntos.pdf"], { "raw/Algebra/Conjuntos.pdf": { tema, preguntas: [0] } }));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // La ficha no puede llamarse igual que el tema (enlace ambiguo en Obsidian)
  assert.deepEqual(lista(raiz, "fichas"), ["Algebra - Conjuntos (2).md"]);
  // El enlace falla (apuntes en línea), pero se dice y las preguntas se crean igual
  assert.match(r.json.mensaje, /no se enlazó/);
  assert.equal(lista(raiz, "repaso").length, 1);
});

test("procesar", async (t) => {
  const raiz = nuevoVault();
  const srv = await arrancar(raiz);
  t.after(() => srv.parar());
  const fotoRaw = foto(path.join(raiz, "raw")), fotoWiki = foto(path.join(raiz, "wiki"));

  await t.test("vista sin escribir", async () => {
    const antes = foto(raiz);
    const v = await vista(srv.url);
    assert.equal(v.ok, true);
    assert.deepEqual(v.noProcesables, ["raw/Algebra/trabajo.docx"]);
    assert.equal(elegir(v, "raw/Algebra/Tema_1_Logica.pdf").propuesta.accion, "enlazar");
    assert.ok(elegir(v, "raw/Algebra/Tema_1_Logica.pdf").cuentas.definiciones >= 3);
    assert.ok(elegir(v, "raw/Algebra/roto.pdf").aviso);
    assert.equal(foto(raiz), antes);
  });

  await t.test("tema editado entre medias", async () => {
    const v = await vista(srv.url);
    const rutaTema = path.join(raiz, "DashBoardTelco/temas/Algebra - Logica.md");
    const futuro = new Date(Date.now() + 5000);
    fs.utimesSync(rutaTema, futuro, futuro);
    const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Tema_1_Logica.pdf"]));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(r.json.mensaje, /cambió/);
    assert.ok(fs.existsSync(path.join(raiz, "DashBoardTelco/fichas/Algebra - Tema_1_Logica.md")));
    assert.match(leer(raiz, "DashBoardTelco/temas/Algebra - Logica.md"), /apuntes: \[\]/);
  });

  await t.test("confirmar crea ficha enlazada", async () => {
    const v = await vista(srv.url);
    assert.equal(elegir(v, "raw/Algebra/Tema_1_Logica.pdf").estado, "procesado");
    const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/roto.pdf", "raw/Algebra/OneNote/Pagina.md", "raw/Algebra/foto.png"]));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(r.json.mensaje, /roto\.pdf/);
    const ficha = leer(raiz, "DashBoardTelco/fichas/Algebra - Tema_1_Logica.md");
    assert.match(ficha, /^tipo: ficha$/m);
    assert.match(ficha, /## Relacionado[\s\S]*\[\[Tautología\]\]/);
    assert.match(leer(raiz, "DashBoardTelco/fichas/Algebra - OneNote - Pagina.md"), /\[\[raw\/Algebra\/OneNote\/Pagina#Repaso\|Repaso\]\]/);
    assert.match(leer(raiz, "DashBoardTelco/fichas/Algebra - foto.md"), /imagen, sin texto/i);
    assert.equal(foto(path.join(raiz, "raw")), fotoRaw);
    assert.equal(foto(path.join(raiz, "wiki")), fotoWiki);
  });

  await t.test("enlaza la ficha en el tema", async () => {
    // Tema_1 ya está procesado pero su ficha quedó sin enlazar por el 409: al confirmar de nuevo (tras recargar) se enlaza
    const v = await vista(srv.url);
    assert.equal(elegir(v, "raw/Algebra/Tema_1_Logica.pdf").estado, "procesado");
    const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Tema_1_Logica.pdf"], { "raw/Algebra/Tema_1_Logica.pdf": { preguntas: [0] } }));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(leer(raiz, "DashBoardTelco/temas/Algebra - Logica.md"), /apuntes:\n  - "\[\[Algebra - Tema_1_Logica\]\]"/);
    const p = leer(raiz, "DashBoardTelco/repaso/Algebra - Logica - P1.md");
    assert.match(p, /^tipo: pregunta$/m);
    assert.match(p, /^origen: "\[\[raw\/Algebra\/Tema_1_Logica\.pdf\]\]"$/m);
    assert.match(p, /> \[!question\]- Respuesta/);
  });

  await t.test("idempotente", async () => {
    const antesF = lista(raiz, "fichas"), antesR = lista(raiz, "repaso"), antesT = lista(raiz, "temas");
    const v = await vista(srv.url);
    const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Tema_1_Logica.pdf"], { "raw/Algebra/Tema_1_Logica.pdf": { preguntas: [0] } }));
    assert.equal(r.status, 200);
    assert.deepEqual([lista(raiz, "fichas"), lista(raiz, "repaso"), lista(raiz, "temas")], [antesF, antesR, antesT]);
  });

  await t.test("crear tema propuesto", async () => {
    const v = await vista(srv.url);
    const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Tema_5_Espacios.pdf"], { "raw/Algebra/Tema_5_Espacios.pdf": { tema: { accion: "crear", numero: 5, titulo: "Espacios" } } }));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(leer(raiz, "DashBoardTelco/temas/Algebra - Espacios.md"), /^numero: 5$/m);
    assert.match(leer(raiz, "DashBoardTelco/fichas/Algebra - Tema_5_Espacios.md"), /^tema: "\[\[Algebra - Espacios\]\]"$/m);
  });

  await t.test("procesado con tema sale de Sin asignar", async () => {
    const { json } = await get(srv.url, "/api/raw");
    assert.ok(!json.sinAsignar.includes("raw/Algebra/Tema_5_Espacios.pdf"));
    assert.ok(json.sinAsignar.includes("raw/Algebra/foto.png")); // procesada sin tema: sigue sin asignar
  });

  await t.test("cambiado: la ficha antigua va a papelera y la nueva conserva el nombre", async () => {
    const antes = leer(raiz, "DashBoardTelco/fichas/Algebra - Tema_5_Espacios.md");
    fs.copyFileSync(path.join(RAW, "Algebra", "Tema_3_Funciones.pdf"), path.join(raiz, "raw/Algebra/Tema_5_Espacios.pdf"));
    const v = await vista(srv.url);
    assert.equal(elegir(v, "raw/Algebra/Tema_5_Espacios.pdf").estado, "cambiado");
    const r = await post(srv.url, "/api/procesar", pedido(v, ["raw/Algebra/Tema_5_Espacios.pdf"]));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.ok(!fs.existsSync(path.join(raiz, "DashBoardTelco/fichas/Algebra - Tema_5_Espacios (2).md")));
    assert.notEqual(leer(raiz, "DashBoardTelco/fichas/Algebra - Tema_5_Espacios.md"), antes);
    const pap = fs.readdirSync(path.join(raiz, "DashBoardTelco/papelera")).filter((f) => /^\d{4}-\d{2}-\d{2} \d{6} fichas - Algebra - Tema_5_Espacios\.md$/.test(f));
    assert.equal(pap.length, 1);
    assert.equal(leer(raiz, "DashBoardTelco/papelera/" + pap[0]), antes); // nada se borra: la antigua está intacta
    assert.match(r.json.mensaje, /papelera/);
    assert.match(leer(raiz, "DashBoardTelco/temas/Algebra - Espacios.md"), /\[\[Algebra - Tema_5_Espacios\]\]/);
  });

  await t.test("protecciones", async () => {
    const sin = await fetch(srv.url + "/api/procesar", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(sin.status, 403);
    const ajeno = await post(srv.url, "/api/procesar", {}, { Origin: "http://evil.example" });
    assert.equal(ajeno.status, 403);
    const fuera = await post(srv.url, "/api/procesar", { asignatura: "Algebra", archivos: [{ ruta: "raw/../wiki/Tautología.md", tipo: "teoria", tema: { accion: "ninguno" }, preguntas: [] }] });
    assert.match(fuera.json.mensaje || fuera.json.error, /no válid|no está/i);
  });
});
