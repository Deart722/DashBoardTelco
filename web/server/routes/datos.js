// Lectura: todos los datos de las notas y el canal de avisos de cambios.
const path = require("node:path");
const { VAULT } = require("../config");
const { responder } = require("../lib/http");
const vault = require("../lib/vault");
const eventos = require("../lib/eventos");
const enlaces = require("../lib/enlaces");

// Archivos de raw/ que no se ofrecen para asignar a un tema
const NO_ASIGNABLE = (r) => r.startsWith("raw/assets/") || /(^|\/)LEEME\.md$/i.test(r);

// Añade a cada tema sus recursos resueltos como Obsidian (¿existe el archivo enlazado?)
// y las listas de archivos de raw/ (todos y los que ningún tema usa todavía). /api/data solo lleva el recuento de los sin asignar.
function enriquecer(d) {
  const idx = enlaces.indexar();
  const usados = new Set();
  const resolver = (o) => { const r = enlaces.recurso(o, idx); if (r.ruta) usados.add(r.ruta); return r; };
  const de = (v) => enlaces.valores(v).flatMap(enlaces.enlacesDe);
  // Cursos archivados (excluidos de d): lo que enlazan sus notas sigue contando como asignado
  const oc = d.ocultos;
  if (oc) {
    for (const t of oc.temas) for (const o of [...de(t.archivos), ...de(t.apuntes), ...(t.ejercicios || []).flatMap((e) => enlaces.enlacesDe(e.texto))]) resolver(o);
    for (const f of oc.fichas) if (de(f.tema).length) for (const o of de(f.origen)) resolver(o);
    for (const e of oc.examenes) for (const o of de(e.archivos)) resolver(o);
  }
  for (const t of d.temas) {
    t.recursos = {
      apuntes: [...de(t.archivos), ...de(t.apuntes)].map(resolver),
      ejercicios: (t.ejercicios || []).map((e) => ({ ...e, recursos: enlaces.enlacesDe(e.texto).map(resolver) })),
    };
  }
  // Fichas: /api/data solo lleva los contadores de ejercicios (nEjercicios, nHechos); el detalle va en /api/ficha?archivo=.
  // Excepción: las fichas de examen (tipo_doc: examen) conservan sus ejercicios, que pinta la sección «Exámenes anteriores».
  for (const f of d.fichas || []) {
    const ej = f.ejercicios || [];
    f.nEjercicios = ej.length; f.nHechos = ej.filter((e) => e.hecho).length;
    if (String(f.tipo_doc ?? "").toLowerCase() !== "examen") delete f.ejercicios;
  }
  // Pero una ficha con tema sí asigna su archivo de origen a ese tema: deja de estar «Sin asignar»
  for (const f of d.fichas || []) if (enlaces.valores(f.tema).flatMap(enlaces.enlacesDe).length) for (const o of enlaces.valores(f.origen).flatMap(enlaces.enlacesDe)) resolver(o);
  // Archivos subidos a cada fecha (examen, entrega, práctica o laboratorio)
  for (const e of d.examenes) e.recursos = { archivos: de(e.archivos).map(resolver) };
  // Lo que enlaza una página de raw/ (p. ej. las imágenes de una página de OneNote importada) va con ella
  for (const r of idx.lista) {
    if (!r.startsWith("raw/") || !r.toLowerCase().endsWith(".md")) continue;
    try { for (const o of enlaces.enlacesDeArchivo(path.join(VAULT, r))) { const x = enlaces.resolver(o, idx); if (x && x !== r) usados.add(x); } } catch { /* ilegible: se ignora */ }
  }
  const sinAsignar = idx.lista.filter((r) => r.startsWith("raw/") && !NO_ASIGNABLE(r) && !usados.has(r));
  // Todos los archivos de raw/ (para elegir el origen de una pregunta de repaso)
  const raw = idx.lista.filter((r) => r.startsWith("raw/") && !NO_ASIGNABLE(r));
  return { d, sinAsignar, raw };
}

const TAM_PAPELERA = 50;
const entero = (v, def, max) => { const n = Number.parseInt(v, 10); return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : def; };
const ETAG_BASE = Date.now().toString(36); // un reinicio del servidor invalida los ETag anteriores
// El ETag distingue los dos modos (con «a» = con los cursos archivados): el mismo If-None-Match no vale para ambos cuerpos
const etag = (archivo) => '"' + ETAG_BASE + "-" + vault.version() + (archivo ? "a" : "") + '"';

// Lo que devuelve /api/data: las notas enriquecidas y el recuento de archivos sin asignar
function construirDatos({ archivo = false } = {}) {
  const { d, sinAsignar } = enriquecer(vault.datos({ archivo }));
  d.nSinAsignar = sinAsignar.length;
  return d;
}

function datosCondicionales(req, res, url) {
  const archivo = url.searchParams.get("archivo") === "1";
  // Si la versión no cambió desde la que tiene el cliente, 304 sin leer ni serializar nada
  if (req.headers["if-none-match"] === etag(archivo)) { res.writeHead(304, { ETag: etag(archivo), "Cache-Control": "no-cache" }); return res.end(); }
  const d = construirDatos({ archivo });
  const tag = etag(archivo); // después de leer: leer las notas por primera vez ya mueve la versión
  const cuerpo = JSON.stringify(d);
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache", ETag: tag });
  res.end(cuerpo);
}

module.exports = [
  { metodo: "GET", ruta: "/api/data", manejar: datosCondicionales },
  // Listas de raw/: solo se piden al abrir «Sin asignar» o el formulario de pregunta
  { metodo: "GET", ruta: "/api/raw", manejar: (req, res) => { const { sinAsignar, raw } = enriquecer(vault.datos()); responder(res, 200, { sinAsignar, raw }); } },
  // Papelera paginada: ?pagina=0&tam=50
  { metodo: "GET", ruta: "/api/papelera", manejar: (req, res, url) => {
    const todas = vault.leerPapelera(), tam = Math.max(1, entero(url.searchParams.get("tam"), TAM_PAPELERA, 200));
    const paginas = Math.max(1, Math.ceil(todas.length / tam)), pagina = Math.min(entero(url.searchParams.get("pagina"), 0, 1e6), paginas - 1);
    responder(res, 200, { total: todas.length, pagina, paginas, tam, items: todas.slice(pagina * tam, (pagina + 1) * tam) });
  } },
  { metodo: "GET", ruta: "/api/events", manejar: (req, res) => eventos.suscribir(req, res) },
];
module.exports.construirDatos = construirDatos;
