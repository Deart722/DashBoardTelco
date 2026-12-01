// Utilidades puras (sin node:path ni disco) compartidas por el servidor y el navegador: limpieza de nombres, números y fechas.

// Máx. 80 caracteres (rutas largas de Windows): se recorta el final y se quitan espacios y puntos que Windows no admite al final
export const MAX_NOMBRE = 80;
export const sinProhibidos = (s) => String(s ?? "").replace(/[\\/:*?"<>|#^\[\]]/g, "").replace(/\s+/g, " ").trim();
export const recortar = (t, max) => (t.length > max ? t.slice(0, max).replace(/[\s.]+$/, "") : t);
export const limpio = (s) => recortar(sinProhibidos(s), MAX_NOMBRE);
// «<principio> - <final>» (p. ej. «Examen - Redes - 2026-11-20»): si no cabe en 80, se recorta el principio y el final (la fecha) se conserva
export const limpioConFinal = (principio, final, sep = " - ") => {
  const f = sinProhibidos(final), p = sinProhibidos(principio), hueco = MAX_NOMBRE - f.length - sep.length;
  return hueco < 1 ? limpio(p + sep + f) : recortar(p, hueco) + sep + f;
};
export const num = (v) => { const t = String(v ?? "").trim(); return t === "" ? "" : Number.isFinite(Number(t)) ? Number(t) : ""; };
export const ymd = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
// «2026-11-18» → «18 nov», como `corta()` de la web
export const corta = (s) => { const [, m, d] = s.split("-").map(Number); return d + " " + MESES[m - 1]; };
export const lunesDe = (x) => { const y = new Date(x); y.setHours(0, 0, 0, 0); y.setDate(y.getDate() - ((y.getDay() + 6) % 7)); return y; };
// ¿«AAAA-MM-DD» es un día que existe? (rechaza p. ej. el 31 de febrero, que JavaScript convertiría en otro día sin avisar)
export const fechaValida = (f) => /^\d{4}-\d{2}-\d{2}$/.test(String(f)) && ymd(new Date(f + "T00:00:00")) === f;
