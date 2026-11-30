// Fichas de estudio sin IA: limpia el texto extraído, detecta bloques (definiciones, resultados, ejercicios)
// y escribe el Markdown de la ficha citando cada elemento a su página. Todo puro: sin leer ni escribir archivos.

const sinAcentos = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = (s) => sinAcentos(s).toLowerCase().replace(/\s+/g, " ").trim();
const una = (s) => String(s).replace(/\s+/g, " ").trim();

// Etiquetas de bloque (sin distinguir mayúsculas ni acentos). Grupos: 1 etiqueta, 2 número, 3 nombre, 4 resto de la línea.
const ETIQUETA = /^\s*(definici[oó]n|teorema|proposici[oó]n|lema|corolario|propiedad(?:es)?|observaci[oó]n|obs\.?|nota|ejemplo|ejercicio|problema)(?=[\s(:.\d]|$)\s*(\d+)?\s*(?:\(([^)]*)\))?\s*[:.]?\s*(.*)$/iu;
const WUOLAH = [/wuolah/i, /reservados todos los derechos/i, /explotaci[oó]n econ[oó]mica/i];
const NUMERO_PAGINA = /^\s*\d{1,3}\s*$/;
const NUMERADO = /^\s*(?:(?:ejercicio|problema)\s+)?\d+\s*[.)\-]\s*\S/i;

// Quita marcas de Wuolah, números de página sueltos, páginas contenidas en la siguiente y líneas repetidas
// en la mitad o más de las páginas (con 3 o más páginas; nunca las etiquetas de bloque). Conserva los índices.
function limpiar(paginas) {
  // Los caracteres de control (pdf.js los da en algunos símbolos de fórmulas) no pueden llegar a una nota
  // Letras matemáticas de Unicode (𝒅, 𝝋, 𝟐: las da pdf.js en fórmulas de Word) → letra normal; símbolos ilegibles («�») → un marcador
  let ps = paginas.map((p) => String(p ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, " ").replace(/[\u{1D400}-\u{1D7FF}]/gu, (c) => c.normalize("NFKC"))
    .replace(/�(?:�|[=+\-−()[\]·,;:/^|\s]+(?=�))*/g, "[fórmula]").split(/\r?\n/).filter((l) => !WUOLAH.some((r) => r.test(l)) && !NUMERO_PAGINA.test(l)));
  // Página cuyo texto está entero en la siguiente (animaciones de diapositivas): se vacía
  for (let i = 0; i < ps.length - 1; i++) {
    const a = una(ps[i].join(" ")), b = una(ps[i + 1].join(" "));
    if (a && b.includes(a)) ps[i] = [];
  }
  const conTexto = ps.filter((l) => l.some((x) => x.trim())).length;
  if (conTexto >= 3) {
    const cuenta = new Map();
    for (const l of ps) for (const x of new Set(l.map((y) => y.trim()).filter(Boolean))) cuenta.set(x, (cuenta.get(x) || 0) + 1);
    const repetida = (x) => { const t = x.trim(); return t && (cuenta.get(t) || 0) * 2 >= conTexto && !ETIQUETA.test(t); };
    ps = ps.map((l) => l.filter((x) => !repetida(x)));
  }
  return ps.map((l) => (l.some((x) => x.trim()) ? l.join("\n").replace(/^\s*\n|\n\s*$/g, "") : ""));
}

function tipoDoc(nombre) {
  const n = norm(nombre);
  if (/calendario|horario|guia|planificacion|plan de trabajo/.test(n)) return "teoria"; // «Calendario de exámenes» no es un examen
  if (/problemas|ejercicios|hoja|boletin/.test(n)) return "ejercicios";
  if (/examen|parcial|final|simulacro/.test(n)) return "examen";
  return "teoria";
}

const categoria = (etq) => { const e = norm(etq); return e.startsWith("definicion") ? "definiciones" : /^(ejercicio|problema|ejemplo)/.test(e) ? "ejercicios" : "resultados"; };
const etiquetaBonita = (etq) => { const e = norm(etq).replace(/\.$/, ""); return { definicion: "Definición", proposicion: "Proposición", observacion: "Observación", obs: "Observación" }[e] || e.charAt(0).toUpperCase() + e.slice(1); };

// Bloques por etiqueta (teoría) o enunciados numerados (ejercicios y exámenes); pag empieza en 1
function bloques(paginas, tipo) {
  const out = { definiciones: [], resultados: [], ejercicios: [], sinEtiquetas: false };
  const porEtiquetas = () => {
    let n = 0;
    paginas.forEach((p, i) => {
      let actual = null;
      const cerrar = () => { if (!actual) return; const texto = una(actual.lineas.join(" ")); if (actual.cat === "definiciones") out.definiciones.push({ nombre: actual.nombre, texto, pag: i + 1 }); else if (actual.cat === "ejercicios") out.ejercicios.push({ texto: (actual.etiqueta + (actual.nombre ? " (" + actual.nombre + ")" : "") + ": " + texto).replace(/: $/, ""), pag: i + 1 }); else out.resultados.push({ etiqueta: actual.etiqueta, nombre: actual.nombre, texto, pag: i + 1 }); actual = null; };
      for (const l of String(p).split(/\r?\n/)) {
        const m = l.match(ETIQUETA);
        if (m) { cerrar(); n++; actual = { etiqueta: etiquetaBonita(m[1]) + (m[2] ? " " + m[2] : ""), cat: categoria(m[1]), nombre: una(m[3] || ""), lineas: [m[4] || ""] }; }
        else if (actual && l.trim()) actual.lineas.push(l.trim());
      }
      cerrar();
    });
    return n;
  };
  if (tipo === "teoria") { out.sinEtiquetas = porEtiquetas() === 0; return out; }
  paginas.forEach((p, i) => {
    let actual = null;
    const cerrar = () => { if (actual) out.ejercicios.push({ texto: una(actual.join(" ")), pag: i + 1 }); actual = null; };
    for (const l of String(p).split(/\r?\n/)) {
      if (NUMERADO.test(l)) { cerrar(); actual = [l.trim()]; }
      else if (actual && l.trim()) actual.push(l.trim());
    }
    cerrar();
  });
  if (!out.ejercicios.length) out.sinEtiquetas = porEtiquetas() === 0;
  return out;
}

// Curso o año: «Curso 2014-15» en la primera página, o «20_21» en el nombre del archivo
function cursoDe(primeraPagina, nombre) {
  const m = String(primeraPagina || "").match(/curso\s*(\d{4})\s*[-‐‑–—\/]\s*(\d{2,4})/i);
  if (m) return m[1] + "-" + m[2];
  const n = String(nombre || "").match(/(?:^|[^\d])(\d{2})_(\d{2})(?:[^\d]|$)/);
  return n ? n[1] + "-" + n[2] : null;
}

// Notas de wiki/ cuyo nombre aparece como frase completa en el texto (sin mayúsculas ni acentos)
function enlacesWiki(texto, nombres) {
  const t = " " + norm(texto).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  return nombres.filter((n) => !/^(index|log)$/i.test(n) && !/^EJEMPLO/i.test(n) && !/^Fuente - /i.test(n))
    .filter((n) => { const k = norm(n).replace(/[^\p{L}\p{N}]+/gu, " ").trim(); return k && t.includes(" " + k + " "); });
}

function fichaMarkdown(o) {
  const origenSinMd = o.origen.replace(/\.md$/i, "");
  const cita = (pag) => o.esMd
    ? "([[" + origenSinMd + "#" + (o.secciones?.[pag - 1] || "") + "|" + (o.secciones?.[pag - 1] || "") + "]])"
    : "([[" + o.origen + "#page=" + pag + "|pág. " + pag + "]])";
  const b = o.bloques;
  const yaml = ["---", "tipo: ficha", "asignatura: " + JSON.stringify("[[" + o.asignatura + "]]"), "tema: " + JSON.stringify(o.tema ? "[[" + o.tema + "]]" : ""),
    "origen: " + JSON.stringify("[[" + o.origen + "]]"), "tipo_doc: " + o.tipo, "paginas: " + o.paginas, "paginas_imagen: " + JSON.stringify(o.imagen || []),
    "motores: " + JSON.stringify(o.motores || {}), "huella: " + JSON.stringify(o.huella), "generado: " + o.fecha, "---"];
  const nombre = o.origen.split("/").pop().replace(/\.[^.]+$/, "");
  const c = ["", "# Ficha: " + nombre, "", "> Ficha generada sin IA a partir de [[" + o.origen + "]]: el texto es el del documento, sin reescribir. Las páginas imagen hay que mirarlas en el original."];
  if (o.curso) c.push("", "Curso: " + o.curso);
  if (o.aviso) c.push("", "> [!warning] " + o.aviso);
  if (b.definiciones.length) c.push("", "## Definiciones", ...b.definiciones.map((d) => "- " + (d.nombre ? "**" + d.nombre + "**: " : "") + d.texto + " " + cita(d.pag)));
  if (b.resultados.length) c.push("", "## Resultados", ...b.resultados.map((r) => "- **" + r.etiqueta + (r.nombre ? " (" + r.nombre + ")" : "") + "**" + (r.texto ? ": " + r.texto : "") + " " + cita(r.pag)));
  if (b.ejercicios.length) c.push("", "## Ejercicios", ...b.ejercicios.map((e) => "- [ ] " + e.texto + " " + cita(e.pag)));
  if (b.sinEtiquetas && o.textoPaginas) {
    c.push("", "## Texto por página");
    o.textoPaginas.forEach((t, i) => { if (t.trim()) c.push("", "### " + (o.esMd ? o.secciones?.[i] || "Sección " + (i + 1) : "Pág. " + (i + 1)) + " " + cita(i + 1), "", t.trim()); });
  }
  if (o.imagen?.length) c.push("", "## Páginas imagen", "Poco o ningún texto extraíble (imágenes, tablas, fórmulas o portadas); míralas en el original: " + o.imagen.map(cita).join(", ") + ".");
  const rel = [...(o.tema ? ["[[" + o.tema + "]]"] : []), "[[" + o.origen + "]]", ...(o.relacionadas || []).map((n) => "[[" + n + "]]")];
  c.push("", "## Relacionado", ...rel.map((r) => "- " + r), "");
  return yaml.join("\n") + "\n" + c.join("\n");
}

const preguntasDe = (definiciones, origen) => definiciones.filter((d) => d.nombre && d.texto).map((d) => ({ pregunta: "¿Qué es " + d.nombre + "?", respuesta: d.texto, pag: d.pag, origen }));

// Definiciones con nombre de una ficha ya escrita (sección «## Definiciones»): [{ nombre, texto, cita }].
// Sirve para crear preguntas desde el tema sin volver a leer el PDF. «cita» es la etiqueta de la cita final («pág. 3» o el encabezado).
function definicionesDeFicha(markdown) {
  const out = [], ls = String(markdown).split(/\r?\n/);
  const i = ls.findIndex((l) => /^##\s+Definiciones\s*$/i.test(l.trim()));
  if (i === -1) return out;
  for (let k = i + 1; k < ls.length && !/^#{1,2}\s/.test(ls[k]); k++) {
    const m = ls[k].match(/^- \*\*(.+?)\*\*: (.+?)(?: \(\[\[[^\]|]*\|([^\]]*)\]\]\))?\s*$/);
    if (m && una(m[1]) && una(m[2])) out.push({ nombre: una(m[1]), texto: una(m[2]), cita: m[3] || "" });
  }
  return out;
}

module.exports = { limpiar, tipoDoc, bloques, cursoDe, enlacesWiki, fichaMarkdown, preguntasDe, definicionesDeFicha, norm };
