// Detección del tema y su número a partir de un archivo de raw/: enlaces que ya existen, primera página y nombre.
// Solo propone: crear o enlazar lo confirma el usuario en la web.
const enlaces = require("./enlaces");

const sinMd = (s) => String(s).replace(/\.md$/i, "");
const nombreDe = (v) => { const e = enlaces.enlacesDe(String(v ?? ""))[0]; return e ? enlaces.objetivoLimpio(e) : String(v ?? "").trim(); };

// Número de tema en el nombre del archivo: Tema_2, T1_, Problemas_Tema_1… (no la «t» dentro de una palabra)
function numeroDeNombre(nombre) {
  const m = String(nombre).split("/").pop().match(/(?:^|[^a-z])(?:tema|t)[ _-]?(\d+)/i);
  return m ? Number(m[1]) : null;
}

// Mayúsculas a frase: «TEORÍA DE CONJUNTOS» → «Teoría de conjuntos». Si no está todo en mayúsculas, se deja igual.
function aFrase(s) {
  const t = String(s).replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|[.:]\s+)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

// «Tema N. Título», «Tema N: Título» o «Problemas Tema N. …» en la primera página; une las líneas siguientes en mayúsculas
function temaDePrimeraPagina(texto) {
  const ls = String(texto).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < ls.length; i++) {
    const m = ls[i].match(/^(?:problemas\s+|ejercicios\s+)?tema\s+(\d+)\s*[.:\-]\s*(.*)$/i);
    if (!m) continue;
    const partes = [m[2]];
    const mayus = (x) => /\p{L}/u.test(x) && x === x.toUpperCase();
    if (mayus(m[2])) for (let j = i + 1; j < ls.length && mayus(ls[j]); j++) partes.push(ls[j]);
    return { numero: Number(m[1]), titulo: aFrase(partes.join(" ")) };
  }
  return null;
}

// ¿El tema ya enlaza este archivo (en archivos, apuntes o sus ejercicios)?
function enlaza(t, rutaRel) {
  const objetivos = [rutaRel, sinMd(rutaRel)];
  const textos = [...enlaces.valores(t.archivos), ...enlaces.valores(t.apuntes), ...(t.ejercicios || []).map((e) => e.texto)];
  return textos.some((x) => enlaces.enlacesDe(x).some((o) => objetivos.includes(enlaces.objetivoLimpio(o))));
}

function proponerTema({ asignatura, rutaRel, primeraPagina, temas, fichas }) {
  const propios = (temas || []).filter((t) => nombreDe(t.asignatura) === asignatura && (t.tipo === undefined || t.tipo === "tema"));
  // Pista 1: un tema ya enlaza el archivo, o una ficha anterior de ese archivo ya tiene tema
  const porFicha = (fichas || []).find((f) => nombreDe(f.origen) === rutaRel && nombreDe(f.tema));
  const ya = propios.find((t) => enlaza(t, rutaRel)) || (porFicha && propios.find((t) => t.archivo === nombreDe(porFicha.tema))) || (porFicha && { archivo: nombreDe(porFicha.tema) });
  if (ya) return { accion: "enlazar", tema: ya.archivo, numero: Number(ya.numero) || null, pista: "enlazado" };
  const pag = temaDePrimeraPagina(primeraPagina || ""), num = numeroDeNombre(rutaRel);
  const numero = pag ? pag.numero : num;
  if (numero == null) return { accion: "ninguno", pista: null };
  const pista = pag ? "pagina" : "nombre";
  const aviso = pag && num != null && num !== pag.numero ? "El nombre del archivo dice tema " + num + " y la primera página, tema " + pag.numero + "; se usa el de la página." : undefined;
  const existente = propios.find((t) => Number(t.numero) === numero);
  if (existente) return { accion: "enlazar", tema: existente.archivo, numero, pista, ...(aviso ? { aviso } : {}) };
  return { accion: "crear", numero, titulo: pag?.titulo || "Tema " + numero, pista, ...(aviso ? { aviso } : {}) };
}

module.exports = { numeroDeNombre, temaDePrimeraPagina, aFrase, proponerTema };
