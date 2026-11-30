// Utilidades sin estado: limpieza de textos, números y fechas.
const path = require("node:path");

// Máx. 80 caracteres (rutas largas de Windows): se recorta el final y se quitan espacios y puntos que Windows no admite al final
const MAX_NOMBRE = 80;
const sinProhibidos = (s) => String(s ?? "").replace(/[\\/:*?"<>|#^\[\]]/g, "").replace(/\s+/g, " ").trim();
const recortar = (t, max) => (t.length > max ? t.slice(0, max).replace(/[\s.]+$/, "") : t);
const limpio = (s) => recortar(sinProhibidos(s), MAX_NOMBRE);
// «<principio> - <final>» (p. ej. «Examen - Redes - 2026-11-20»): si no cabe en 80, se recorta el principio y el final (la fecha) se conserva
const limpioConFinal = (principio, final, sep = " - ") => {
  const f = sinProhibidos(final), p = sinProhibidos(principio), hueco = MAX_NOMBRE - f.length - sep.length;
  return hueco < 1 ? limpio(p + sep + f) : recortar(p, hueco) + sep + f;
};
// Nombre de archivo con extensión: el recorte a 80 respeta la extensión (si no, un nombre largo perdería el «.pdf»)
const limpioConExt = (s) => {
  const r = String(s ?? ""), ext = path.extname(r).toLowerCase(), cuerpo = sinProhibidos(r.slice(0, r.length - ext.length));
  return ext ? recortar(cuerpo, Math.max(1, MAX_NOMBRE - ext.length)) + ext : limpio(r);
};
const num = (v) => { const t = String(v ?? "").trim(); return t === "" ? "" : Number.isFinite(Number(t)) ? Number(t) : ""; };
const ymd = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
// «2026-11-18» → «18 nov», como `corta()` de la web
const corta = (s) => { const [, m, d] = s.split("-").map(Number); return d + " " + MESES[m - 1]; };
const lunesDe = (x) => { const y = new Date(x); y.setHours(0, 0, 0, 0); y.setDate(y.getDate() - ((y.getDay() + 6) % 7)); return y; };
// ¿La ruta queda dentro de la carpeta? Evita escapar con "..".
const dentro = (dir, ruta) => path.resolve(ruta).startsWith(path.resolve(dir) + path.sep);

module.exports = { limpio, limpioConFinal, limpioConExt, num, ymd, corta, lunesDe, dentro };
