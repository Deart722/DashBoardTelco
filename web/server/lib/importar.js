// Lectura de tablas de exámenes (.csv y .xlsx) sin dependencias y detección de columnas por cabecera. Todo puro: no toca el disco.
// .xlsx = zip con XML: se lee el directorio central del zip, se inflan las partes con node:zlib y se recorren hoja y cadenas compartidas.
const zlib = require("node:zlib");
const { limpio, limpioConFinal } = require("./util");

const MAX_FILAS = 500, MAX_COLUMNAS = 100;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

function decodificar(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); } catch { return buf.toString("latin1"); }
}

// CSV: separador «;», «,» o tabulador (el más frecuente en la primera línea), comillas dobles con «""» escapado
function leerCSV(buf) {
  const t = decodificar(buf), l1 = t.split(/\r?\n/, 1)[0] || "";
  const sep = [";", "\t", ","].map((s) => [s, l1.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = []; let fila = [], campo = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += c; }
    else if (c === '"') q = true;
    else if (c === sep) { fila.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; fila.push(campo); filas.push(fila); fila = []; campo = ""; }
    else campo += c;
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

// Partes del zip que hacen falta: Map nombre → Buffer
function leerZip(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("No es un archivo .xlsx válido (no es un zip).");
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16);
  const partes = new Map();
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10), comp = buf.readUInt32LE(p + 20), ln = buf.readUInt16LE(p + 28), le = buf.readUInt16LE(p + 30), lc = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nombre = buf.toString("utf8", p + 46, p + 46 + ln);
    p += 46 + ln + le + lc;
    if (!/^xl\/(worksheets\/[^/]+\.xml|sharedStrings\.xml)$/.test(nombre)) continue;
    const ds = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), datos = buf.subarray(ds, ds + comp);
    partes.set(nombre, metodo === 0 ? datos : zlib.inflateRawSync(datos, { maxOutputLength: 50 * 1024 * 1024 }));
  }
  return partes;
}

const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const desescapar = (s) => s.replace(/&(amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, a, d, h) => (a ? ENT[m] : String.fromCodePoint(d ? +d : parseInt(h, 16))));
const textosDe = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => desescapar(m[1])).join("");
const colNum = (ref) => ref.replace(/\d+/g, "").split("").reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// Primera hoja (la de nombre de parte más bajo, normalmente la primera del libro). Devuelve filas de texto; los números quedan como texto.
function leerXLSX(buf) {
  const z = leerZip(buf);
  const compartidas = z.has("xl/sharedStrings.xml") ? [...z.get("xl/sharedStrings.xml").toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => textosDe(m[1] || "")) : [];
  const hojas = [...z.keys()].filter((k) => k.startsWith("xl/worksheets/")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!hojas.length) throw new Error("El .xlsx no tiene hojas.");
  const xml = z.get(hojas[0]).toString("utf8"), filas = [];
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ri = (r[1].match(/\br="(\d+)"/) || [])[1], i = ri ? Number(ri) - 1 : filas.length;
    // Un r="999999999" crearía un array disperso enorme: una hoja de exámenes real cabe de sobra en estos límites
    if (i < 0 || i > MAX_FILAS + 20) throw new Error("La hoja tiene filas fuera de rango (más allá de la " + (MAX_FILAS + 20) + ").");
    const fila = filas[i] = filas[i] || [];
    for (const c of (r[2] || "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (c[1].match(/\br="([A-Z]+\d*)"/) || [])[1], t = (c[1].match(/\bt="(\w+)"/) || [])[1], cuerpo = c[2] || "";
      const v = (cuerpo.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = "";
      if (t === "s") val = compartidas[Number(v)] ?? "";
      else if (t === "inlineStr") val = textosDe(cuerpo);
      else if (v != null) val = desescapar(v);
      const j = ref ? colNum(ref) : fila.length;
      if (j < 0 || j >= MAX_COLUMNAS) throw new Error("La hoja tiene columnas fuera de rango (más allá de la " + MAX_COLUMNAS + ").");
      fila[j] = val;
    }
  }
  return Array.from(filas, (f) => Array.from(f || [], (x) => x ?? ""));
}

const leerTabla = (nombre, buf) => {
  if (/\.xlsx$/i.test(nombre)) return leerXLSX(buf);
  if (/\.csv$/i.test(nombre)) return leerCSV(buf);
  throw new Error("Usa un archivo .csv o .xlsx.");
};

// ---- Detección de columnas y filas ----
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const pad = (n) => String(n).padStart(2, "0");
const valida = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d; };

// Fecha → «AAAA-MM-DD» o null. Admite «30-oct», «30/10», «30/10/2026», «2026-10-30» y números de serie de Excel.
// Sin año, de agosto a diciembre es el año de inicio del curso y de enero a julio el siguiente.
function fechaDe(v, anioCurso) {
  const s = norm(v);
  let m;
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 70000) { const x = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5); return x.getUTCFullYear() + "-" + pad(x.getUTCMonth() + 1) + "-" + pad(x.getUTCDate()); }
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return valida(+m[1], +m[2], +m[3]) ? m[1] + "-" + pad(m[2]) + "-" + pad(m[3]) : null;
  if ((m = s.match(/^(?:[a-z]+\.?,? )?(\d{1,2})[-\/ .]+([a-z]{3,}|\d{1,2})\.?(?:[-\/ .]+(\d{2,4}))?$/))) {
    const mes = /^\d+$/.test(m[2]) ? +m[2] : MESES[m[2].slice(0, 3)];
    if (!mes) return null;
    let y = m[3] ? +m[3] : mes >= 8 ? anioCurso : anioCurso + 1;
    if (y < 100) y += 2000;
    return valida(y, mes, +m[1]) ? y + "-" + pad(mes) + "-" + pad(m[1]) : null;
  }
  return null;
}
// Hora → «HH:MM» o null. Admite «8:15», «08:15», «8.15» y fracciones de día de Excel (0.34375).
function horaDe(v) {
  const s = String(v ?? "").trim();
  let m;
  if (/^0?\.\d+$/.test(s)) { const min = Math.round(Number(s) * 1440); return pad(Math.floor(min / 60) % 24) + ":" + pad(min % 60); }
  if ((m = s.match(/^(\d{1,2})[:.h](\d{2})/))) return +m[1] < 24 && +m[2] < 60 ? pad(m[1]) + ":" + m[2] : null;
  return null;
}

const CABECERAS = { asignatura: /^asignatura/, dia: /^(dia|fecha)\b/, inicio: /^hora( de)? (comienzo|inicio)|^hora$/, fin: /^hora( de)? fin/, curso: /^curso/, titulacion: /^titulacion/, tipo: /^(tipo|prueba|convocatoria)\b/, peso: /^peso/ };

function columnas(filas) {
  for (let i = 0; i < Math.min(filas.length, 20); i++) {
    const cab = {};
    (filas[i] || []).forEach((c, j) => { const t = norm(c); for (const [k, re] of Object.entries(CABECERAS)) if (cab[k] == null && re.test(t)) cab[k] = j; });
    if (cab.asignatura != null && cab.dia != null) return { fila: i, cab };
  }
  return null;
}

// Nombre del examen cuando no hay columna de tipo: la convocatoria que dice el título de la hoja
function nombreHoja(filas) {
  const t = norm(filas.slice(0, 6).flat().join(" "));
  return /parcial/.test(t) ? "Parcial" : /final|ordinari|extraordinari/.test(t) ? "Final" : "Examen";
}

// filas: tabla de leerTabla. opciones: { asignaturas: [nombres], hoy: "AAAA-MM-DD", existe: (titulo) => bool }
// Devuelve { columnas, nombre, filas: [{ fila, titulacion, curso, asignaturaHoja, asignatura, fecha, hora, nombre, peso, estado }] }
// estado: nueva | pasada | existe | sin_asignatura | sin_fecha. No lee ni escribe el vault por sí misma.
function analizar(filas, { asignaturas = [], hoy, existe = () => false } = {}) {
  const c = columnas(filas);
  if (!c) throw new Error("No encuentro las cabeceras. Necesito al menos «ASIGNATURA» y «DÍA» (o «FECHA») en las primeras filas.");
  const [ay, am] = hoy.split("-").map(Number), anioCurso = am >= 8 ? ay : ay - 1;
  const porNombre = new Map(asignaturas.map((a) => [norm(a), a]));
  const buscar = (t) => {
    const n = norm(t);
    if (porNombre.has(n)) return porNombre.get(n);
    if (n.length >= 4) for (const [k, a] of porNombre) if (k.length >= 4 && (n.includes(k) || k.includes(n))) return a;
    return "";
  };
  const base = nombreHoja(filas), out = [];
  for (let i = c.fila + 1; i < filas.length && out.length < MAX_FILAS; i++) {
    const f = filas[i] || [], g = (k) => (c.cab[k] == null ? "" : String(f[c.cab[k]] ?? "").trim());
    const hoja = limpio(g("asignatura"));
    if (!hoja || !g("dia")) continue;
    const fecha = fechaDe(g("dia"), anioCurso), hora = horaDe(g("inicio")) || "", asignatura = buscar(hoja);
    const t = g("tipo") ? (/parcial/i.test(g("tipo")) ? "Parcial" : /final|ordinari/i.test(g("tipo")) ? "Final" : limpio(g("tipo"))) : base;
    const peso = g("peso").replace(",", "."), pesoN = peso !== "" && Number.isFinite(Number(peso)) ? (Number(peso) > 1 ? Number(peso) / 100 : Number(peso)) : "";
    const estado = !fecha ? "sin_fecha" : !asignatura ? "sin_asignatura" : fecha < hoy ? "pasada" : existe(limpioConFinal(t + " - " + asignatura, fecha)) ? "existe" : "nueva";
    out.push({ fila: i + 1, titulacion: g("titulacion"), curso: g("curso"), asignaturaHoja: hoja, asignatura, fecha: fecha || "", hora, nombre: t, peso: pesoN, estado });
  }
  return { columnas: Object.fromEntries(Object.entries(c.cab).map(([k, j]) => [k, norm(filas[c.fila][j])])), nombre: base, filas: out };
}

module.exports = { leerCSV, leerXLSX, leerTabla, analizar, fechaDe, horaDe, norm, MAX_FILAS };
