// «Procesar archivos»: convierte los archivos de raw/<Asignatura>/ en fichas de DashBoardTelco/fichas/, sin IA ni tokens.
// GET /api/procesar/vista: vista previa (solo lee). POST /api/procesar: crea fichas, temas y preguntas confirmados.
// Nunca escribe en raw/ ni en wiki/, nunca sobrescribe y nunca crea nada que el usuario no haya confirmado.
const fs = require("node:fs");
const path = require("node:path");
const { BASE, VAULT, RAW, PAPELERA } = require("../config");
const { Err, responder, errorHttp, leerJSON } = require("../lib/http");
const { limpio, ymd, dentro } = require("../lib/util");
const vault = require("../lib/vault");
const eventos = require("../lib/eventos");
const enlaces = require("../lib/enlaces");
const { extraerPaginas, huella, CONCURRENCIA } = require("../lib/pdf");
const fichas = require("../lib/fichas");
const { proponerTema } = require("../lib/detectar");
const anadir = require("./anadir");

const IMAGEN = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const CAMBIO = "La nota cambió; recarga.";
const nombreDe = (v) => { const e = enlaces.enlacesDe(String(v ?? ""))[0]; return e ? enlaces.objetivoLimpio(e) : ""; };

// Archivos de raw/<a>/ (recursivo), sin LEEME.md: procesables (pdf, md, imagen) y no procesables
function archivosDe(a) {
  const base = path.join(RAW, a), out = { si: [], no: [] };
  const recorrer = (d) => {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es.sort((x, y) => x.name.localeCompare(y.name, "es"))) {
      const r = path.join(d, e.name);
      if (e.isDirectory()) { recorrer(r); continue; }
      if (/^LEEME\.md$/i.test(e.name)) continue;
      const rel = "raw/" + path.relative(RAW, r).split(path.sep).join("/"), ext = path.extname(e.name).toLowerCase();
      (ext === ".pdf" || ext === ".md" || IMAGEN.has(ext) ? out.si : out.no).push(rel);
    }
  };
  recorrer(base);
  return out;
}

// Origen «raw/…» → (huella → { archivo, tema }) de sus fichas actuales (sin contar la papelera)
function fichasPorOrigen(lista = vault.leerCarpeta("fichas")) {
  const m = new Map();
  for (const f of lista) {
    const o = nombreDe(f.origen);
    if (!o) continue;
    if (!m.has(o)) m.set(o, new Map());
    m.get(o).set(String(f.huella ?? ""), { archivo: f.archivo, tema: nombreDe(f.tema) });
  }
  return m;
}

// ¿El tema ya enlaza la ficha en «apuntes»?
const temaEnlaza = (t, ficha) => !!t && enlaces.valores(t.apuntes).flatMap(enlaces.enlacesDe).some((o) => enlaces.objetivoLimpio(o) === ficha);

const nombresWiki = () => { try { return fs.readdirSync(path.join(VAULT, "wiki")).filter((f) => f.toLowerCase().endsWith(".md")).map((f) => f.slice(0, -3)); } catch { return []; } };

// Partes de una página de OneNote importada: una por encabezado (el texto antes del primero va con el título de la página)
function seccionesMd(texto, nombre) {
  const sin = texto.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  const partes = [], secciones = [];
  let actual = { titulo: nombre, lineas: [] };
  for (const l of sin.split(/\r?\n/)) {
    const h = l.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (h) { if (actual.lineas.some((x) => x.trim())) { partes.push(actual.lineas.join("\n")); secciones.push(actual.titulo); } actual = { titulo: limpio(h[1]), lineas: [] }; }
    else actual.lineas.push(l);
  }
  if (actual.lineas.some((x) => x.trim())) { partes.push(actual.lineas.join("\n")); secciones.push(actual.titulo); }
  return { partes, secciones };
}

// Análisis de un archivo (sin escribir nada); se guarda en memoria por ruta y huella
// Caché LRU (tope TOPE_CACHE): guarda la promesa, así dos análisis a la vez del mismo archivo extraen una sola vez
const TOPE_CACHE = 200;
const cache = new Map();
async function baseDe(clave, abs, ext, nombre) {
  const hit = cache.get(clave);
  if (hit) { cache.delete(clave); cache.set(clave, hit); return hit; }
  const p = construirBase(abs, ext, nombre);
  cache.set(clave, p);
  while (cache.size > TOPE_CACHE) cache.delete(cache.keys().next().value);
  p.catch(() => { if (cache.get(clave) === p) cache.delete(clave); });
  return p;
}
async function construirBase(abs, ext, nombre) {
  const base = { paginas: [], imagen: [], motores: {}, esMd: false, secciones: null, aviso: undefined, error: false };
  if (ext === ".pdf") {
    const r = await extraerPaginas(abs);
    if (r.error) Object.assign(base, { aviso: nombre + ": " + r.error, error: true });
    base.paginas = r.paginas.map((p) => p.texto); base.imagen = r.imagen;
    for (const p of r.paginas) if (p.motor) (base.motores[p.motor] ||= []).push(p.n);
  } else if (ext === ".md") {
    const { partes, secciones } = seccionesMd(fs.readFileSync(abs, "utf8"), nombre.replace(/.md$/i, ""));
    Object.assign(base, { paginas: partes, secciones, esMd: true });
  } else base.aviso = "Es una imagen, sin texto: ábrela en el original.";
  return base;
}
async function analizar(a, rel, tipoPedido, temas, porOrigen, listaFichas) {
  const abs = path.join(VAULT, rel), ext = path.extname(rel).toLowerCase(), nombre = rel.split("/").pop();
  const h = await huella(abs);
  // Ya procesado y su ficha ya está enlazada en su tema: no hay nada que hacer, no se vuelve a extraer
  const previa = porOrigen.get(rel)?.get(h);
  if (previa?.tema) {
    const t = temas.find((x) => x.archivo === previa.tema);
    if (temaEnlaza(t, previa.archivo)) {
      return { ruta: rel, tipo: ["teoria", "ejercicios", "examen"].includes(tipoPedido) ? tipoPedido : fichas.tipoDoc(nombre), huella: h, estado: "procesado", completo: true, ficha: previa.archivo,
        propuesta: { accion: "enlazar", tema: previa.tema, numero: Number(t.numero) || null, pista: "enlazado", mtime: t.mtime }, error: false,
        cuentas: { definiciones: 0, resultados: 0, ejercicios: 0, imagen: 0 }, preguntas: [] };
    }
  }
  const clave = rel + "\n" + h;
  const base = await baseDe(clave, abs, ext, nombre);
  const tipo = ["teoria", "ejercicios", "examen"].includes(tipoPedido) ? tipoPedido : fichas.tipoDoc(nombre);
  const limpias = fichas.limpiar(base.paginas);
  const b = fichas.bloques(limpias, tipo);
  const propuesta = proponerTema({ asignatura: a, rutaRel: rel, primeraPagina: base.paginas[0] || "", temas, fichas: listaFichas });
  if (propuesta.tema) { const t = temas.find((x) => x.archivo === propuesta.tema); if (t) propuesta.mtime = t.mtime; }
  const previas = porOrigen.get(rel);
  const estado = !previas ? "nuevo" : previas.has(h) ? "procesado" : "cambiado";
  const preguntas = tipo === "teoria" ? fichas.preguntasDe(b.definiciones, rel) : [];
  return { ruta: rel, tipo, huella: h, estado, propuesta, aviso: base.aviso, error: base.error, ficha: previa?.archivo,
    cuentas: { definiciones: b.definiciones.length, resultados: b.resultados.length, ejercicios: b.ejercicios.length, imagen: base.imagen.length },
    preguntas, _base: base, _limpias: limpias, _bloques: b };
}

// Progreso de la vista previa en curso por asignatura (lo consulta la web mientras espera)
const progreso = new Map();

async function vistaPrevia(req, res, url) {
  const a = limpio(url.searchParams.get("asignatura"));
  try {
    if (!vault.existeAsig(a)) throw new Err(400, "Elige una asignatura que exista.");
    const soloNuevos = url.searchParams.get("solo") === "nuevos";
    const temas = vault.leerCarpeta("temas"), listaFichas = vault.leerCarpeta("fichas"), porOrigen = fichasPorOrigen(listaFichas), { si, no } = archivosDe(a);
    const estado = { hechos: 0, total: si.length };
    progreso.set(a, estado);
    const salida = new Array(si.length);
    let siguiente = 0;
    // Un archivo que no se puede leer (bloqueado, sin descargar…) sale con su aviso; el resto de la vista sigue
    const trabajar = async () => {
      while (siguiente < si.length) {
        const k = siguiente++, rel = si[k];
        try {
          const x = await analizar(a, rel, null, temas, porOrigen, listaFichas);
          salida[k] = { ruta: x.ruta, tipo: x.tipo, estado: x.estado, propuesta: x.propuesta, cuentas: x.cuentas, preguntas: x.preguntas.map((p) => ({ pregunta: p.pregunta, pag: p.pag })), ...(x.aviso ? { aviso: x.aviso } : {}), ...(x.error ? { error: true } : {}) };
        } catch (e) {
          salida[k] = { ruta: rel, tipo: fichas.tipoDoc(rel), estado: "nuevo", propuesta: { accion: "ninguno", pista: null }, cuentas: { definiciones: 0, resultados: 0, ejercicios: 0, imagen: 0 }, preguntas: [], aviso: rel.split("/").pop() + ": no se pudo leer (" + e.message + ")", error: true };
        }
        estado.hechos++;
      }
    };
    try { await Promise.all(Array.from({ length: Math.min(CONCURRENCIA, si.length) }, trabajar)); }
    finally { if (progreso.get(a) === estado) progreso.delete(a); }
    const archivos = soloNuevos ? salida.filter((x) => x.estado !== "procesado") : salida;
    responder(res, 200, { ok: true, archivos, noProcesables: no, ...(soloNuevos ? { omitidos: salida.length - archivos.length } : {}) });
  } catch (e) { errorHttp(res, e); }
}

// Solo lectura: cuántos archivos lleva analizados la vista previa de una asignatura
function estadoVista(req, res, url) {
  const e = progreso.get(limpio(url.searchParams.get("asignatura")));
  responder(res, 200, { ok: true, activo: !!e, hechos: e ? e.hechos : 0, total: e ? e.total : 0 });
}

// Crea la nota con «nombre», o «nombre (2)», «(3)»… si ya existe; nunca sobrescribe.
// Tampoco usa un nombre que ya tenga otra nota del vault (p. ej. un tema): [[nombre]] sería ambiguo en Obsidian.
function crearSinPisar(carpeta, nombre, texto) {
  const idx = enlaces.indexar();
  for (let n = 1; n <= 100; n++) {
    const k = nombre + (n > 1 ? " (" + n + ")" : "");
    if (idx.porNombre.has(k.toLowerCase())) continue;
    try { vault.crearNota(carpeta, k, texto); return k; } catch (e) { if (e.code !== 409) throw e; }
  }
  throw new Err(409, "Hay demasiadas versiones de " + nombre + ".");
}

// Ficha «cambiada» (el archivo de raw/ ya no coincide con su huella): la antigua se mueve a papelera/ (nunca se borra) con la
// convención «AAAA-MM-DD HHMMSS fichas - <nombre>.md», para que la nueva conserve el nombre y los [[enlaces]] de los temas.
// Devuelve los nombres movidos; si el destino ya existe en la papelera (409) o falla, esa ficha se queda donde está.
function archivarFichasAntiguas(nombres, avisos) {
  const movidas = [], d = new Date(), hms = [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, "0")).join("");
  for (const nombre of nombres) {
    const origen = path.join(BASE, "fichas", nombre + ".md"), destino = path.join(PAPELERA, ymd(d) + " " + hms + " fichas - " + nombre + ".md");
    try {
      if (!dentro(PAPELERA, destino) || !fs.existsSync(origen)) continue;
      fs.mkdirSync(PAPELERA, { recursive: true });
      if (fs.existsSync(destino)) throw new Err(409, "ya hay en la papelera una nota con ese nombre");
      fs.renameSync(origen, destino);
      vault.invalidar(origen, true);
      movidas.push(nombre);
    } catch (e) { avisos.push("No se movió la ficha antigua " + nombre + " a la papelera: " + e.message); }
  }
  return movidas;
}

// Tema elegido en la vista previa: enlazar a uno existente, crear uno nuevo o ninguno
async function resolverTema(a, t, avisos) {
  if (!t || t.accion === "ninguno") return null;
  if (t.accion === "enlazar") return { nombre: await anadir.temaDe(a, t.tema ?? t.nombre), mtime: t.mtime };
  if (t.accion === "crear") {
    const titulo = limpio(t.titulo || "Tema " + t.numero);
    const nombre = limpio(a + " - " + titulo);
    if (fs.existsSync(path.join(BASE, "temas", nombre + ".md"))) { avisos.push("Ya existía el tema " + nombre + "; se usa ese."); return { nombre }; }
    await anadir.crearTemas(a, [titulo], t.numero);
    return { nombre, nuevo: true };
  }
  throw new Err(400, "Acción de tema no válida.");
}

async function confirmar(req) {
  const b = await leerJSON(req);
  const a = limpio(b.asignatura);
  if (!vault.existeAsig(a)) throw new Err(400, "Elige una asignatura que exista.");
  if (!Array.isArray(b.archivos) || !b.archivos.length) throw new Err(400, "Elige al menos un archivo.");
  fs.mkdirSync(path.join(BASE, "fichas"), { recursive: true });
  const hechos = { fichas: [], temas: [], preguntas: [] }, avisos = [], wiki = nombresWiki(), hoy = ymd(new Date());
  const escritos = new Map(); // tema → mtime tras escribirlo en este lote (no es «la nota cambió»: la cambió el propio lote)
  for (const pedido of b.archivos) {
    const rel = String(pedido?.ruta ?? "").replace(/\\/g, "/"), nombreArchivo = rel.split("/").pop();
    try {
      const abs = path.join(VAULT, rel);
      if (!rel.startsWith("raw/" + a + "/") || !dentro(path.join(RAW, a), abs) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Err(400, "ruta no válida (no está en raw/" + a + "/)");
      const listaFichas = vault.leerCarpeta("fichas");
      const x = await analizar(a, rel, pedido.tipo, vault.leerCarpeta("temas"), fichasPorOrigen(listaFichas), listaFichas);
      if (x.completo) { avisos.push(nombreArchivo + ": ya estaba procesado"); continue; }
      if (x.error) { avisos.push(x.aviso); continue; }
      // Ya procesado pero sin enlazar (p. ej. tras un 409): no se crea otra ficha; se enlaza la que hay si se elige tema
      if (x.estado === "procesado" && (!pedido.tema || pedido.tema.accion === "ninguno")) { avisos.push(nombreArchivo + ": ya estaba procesado"); continue; }
      const tema = await resolverTema(a, pedido.tema, avisos);
      if (tema?.nuevo) hechos.temas.push(tema.nombre);
      let ficha = x.estado === "procesado" ? x.ficha : null;
      if (!ficha) {
        const relSinExt = path.relative(path.join(RAW, a), abs).split(path.sep).join("/").replace(/\.[^.\/]+$/, "");
        const md = fichas.fichaMarkdown({
          asignatura: a, tema: tema?.nombre || "", origen: rel, tipo: x.tipo, paginas: x._base.paginas.length, imagen: x._base.imagen, motores: x._base.motores,
          huella: x.huella, fecha: hoy, bloques: x._bloques, relacionadas: fichas.enlacesWiki(x._limpias.join("\n"), wiki),
          curso: x.tipo === "examen" ? fichas.cursoDe(x._base.paginas[0] || "", nombreArchivo) : null, esMd: x._base.esMd, secciones: x._base.secciones,
          textoPaginas: x._limpias, aviso: x._base.aviso,
        });
        if (x.estado === "cambiado") {
          const viejas = archivarFichasAntiguas([...(fichasPorOrigen(vault.leerCarpeta("fichas")).get(rel)?.values() ?? [])].map((f) => f.archivo), avisos);
          if (viejas.length) avisos.push(nombreArchivo + ": la ficha antigua (" + viejas.join(", ") + ") está en la papelera");
        }
        ficha = crearSinPisar("fichas", limpio(a + " - " + relSinExt.split("/").join(" - ")), md);
        hechos.fichas.push(ficha);
      }
      if (tema) {
        // Enlace en «apuntes» del tema: solo si no cambió desde la vista previa (los temas recién creados no tienen mtime).
        // Si falla, se dice y se sigue con las preguntas: la ficha ya está creada.
        const rutaTema = path.join(BASE, "temas", tema.nombre + ".md");
        const esperado = escritos.has(tema.nombre) ? escritos.get(tema.nombre) : tema.mtime;
        try {
          if (!tema.nuevo && typeof esperado === "number" && fs.statSync(rutaTema).mtimeMs !== esperado) throw new Error(CAMBIO);
          const texto = fs.readFileSync(rutaTema, "utf8");
          if (!texto.includes("[[" + ficha + "]]")) vault.escribir(rutaTema, vault.anadirALista(texto, "apuntes", "[[" + ficha + "]]"));
          escritos.set(tema.nombre, fs.statSync(rutaTema).mtimeMs);
        } catch (e) { avisos.push(tema.nombre + ": " + e.message + " La ficha " + ficha + " existe, pero no se enlazó en el tema; vuelve a procesar el archivo para enlazarla."); }
        // Preguntas confirmadas, sin repetir las que ya existen para ese tema y origen
        const existentes = vault.leerCarpeta("repaso").filter((p) => nombreDe(p.tema) === tema.nombre && nombreDe(p.origen) === rel.replace(/\.md$/i, "")).map((p) => p.texto);
        for (const i of Array.isArray(pedido.preguntas) ? pedido.preguntas : []) {
          const p = x.preguntas[i];
          if (!p || existentes.includes(p.pregunta)) continue;
          const cita = x._base.esMd ? (x._base.secciones?.[p.pag - 1] || "") : "pág. " + p.pag;
          hechos.preguntas.push(await anadir.crearPregunta(a, tema.nombre, rel.replace(/\.md$/i, ""), p.pregunta, p.respuesta + "\nFicha: [[" + ficha + "]], " + cita));
          existentes.push(p.pregunta);
        }
      } else if (Array.isArray(pedido.preguntas) && pedido.preguntas.length) avisos.push(nombreArchivo + ": sin tema, no se crean preguntas");
    } catch (e) { avisos.push(nombreArchivo + ": " + e.message); }
    eventos.avisar("procesar");
  }
  eventos.avisar("cambio");
  const partes = [hechos.fichas.length + (hechos.fichas.length === 1 ? " ficha" : " fichas"), hechos.temas.length + (hechos.temas.length === 1 ? " tema nuevo" : " temas nuevos"), hechos.preguntas.length + (hechos.preguntas.length === 1 ? " pregunta" : " preguntas")];
  return "Procesado: " + partes.join(", ") + "." + (avisos.length ? " Avisos: " + avisos.join(" · ") : "");
}

// U6: crea de una vez las preguntas de las definiciones de las fichas de un tema (sin leer los PDF otra vez).
// Máximo LIMITE_PREGUNTAS nuevas por pulsación; omite las que el tema ya tiene (misma pregunta). Mismo formato y mismo crearPregunta que «+ Añadir» → Pregunta.
const LIMITE_PREGUNTAS = 10;
async function crearPreguntasTema(req) {
  const b = await leerJSON(req);
  const a = limpio(b.asignatura);
  if (!vault.existeAsig(a)) throw new Err(400, "Elige una asignatura que exista.");
  const tema = await anadir.temaDe(a, b.tema);
  const existentes = new Set(vault.leerCarpeta("repaso").filter((p) => nombreDe(p.tema) === tema).map((p) => p.texto));
  const candidatas = [];
  for (const f of vault.leerCarpeta("fichas").filter((x) => nombreDe(x.tema) === tema)) {
    const origen = nombreDe(f.origen).replace(/\.md$/i, "");
    // El origen es obligatorio: sin él no se crea ninguna pregunta de esa ficha
    if (!origen.startsWith("raw/") || !(fs.existsSync(path.join(VAULT, origen)) || fs.existsSync(path.join(VAULT, origen + ".md")))) continue;
    let texto; try { texto = fs.readFileSync(path.join(BASE, "fichas", f.archivo + ".md"), "utf8"); } catch { continue; }
    for (const d of fichas.definicionesDeFicha(texto)) {
      const pregunta = "¿Qué es " + d.nombre + "?";
      if (existentes.has(pregunta)) continue;
      existentes.add(pregunta); // dos fichas con la misma definición: una sola pregunta
      candidatas.push({ pregunta, respuesta: d.texto + "\nFicha: [[" + f.archivo + "]]" + (d.cita ? ", " + d.cita : ""), origen });
    }
  }
  const crear = candidatas.slice(0, LIMITE_PREGUNTAS), quedan = candidatas.length - crear.length;
  const creadas = [];
  for (const c of crear) creadas.push(await anadir.crearPregunta(a, tema, c.origen, c.pregunta, c.respuesta)); // una a una: cada P<n> ve la anterior
  if (creadas.length) eventos.avisar("cambio");
  else return "No hay definiciones nuevas para " + tema + (vault.leerCarpeta("fichas").some((x) => nombreDe(x.tema) === tema) ? " (ya tiene una pregunta de cada una)." : ": ninguna ficha enlazada a este tema. Procesa antes sus archivos.");
  return creadas.length + (creadas.length === 1 ? " pregunta creada" : " preguntas creadas") + " en " + tema + " (tocan hoy)." + (quedan ? " Quedan " + quedan + " definiciones más: pulsa otra vez para crear las siguientes." : "");
}

module.exports = [
  { metodo: "GET", ruta: "/api/procesar/vista", manejar: vistaPrevia },
  { metodo: "GET", ruta: "/api/procesar/progreso", manejar: estadoVista },
  { metodo: "POST", ruta: "/api/procesar", escritura: true, manejar: confirmar },
  { metodo: "POST", ruta: "/api/procesar/preguntas", escritura: true, manejar: crearPreguntasTema },
];
