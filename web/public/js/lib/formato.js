// Formato de textos, números y fechas (AAAA-MM-DD en hora local).
export const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
// Quita los [[enlaces]] de Obsidian y deja el alias o el nombre de la nota
export const strip = (v) => Array.isArray(v) ? v.map(strip).join(", ") : String(v ?? "").replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (m, p, a) => a || p.split("/").pop());
export const nombreDe = (v) => strip(v).trim();
export const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const aDate = (s) => new Date(s + "T00:00:00");
export const lunesDe = (s) => { const d = aDate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
export const sumaDias = (s, n) => { const d = aDate(s); d.setDate(d.getDate() + n); return ymd(d); };
export const corta = (s) => { const [, m, d] = s.split("-").map(Number); return d + " " + MESES[m - 1]; };
// Texto de una casilla del plan semanal sin el «Semana de AAAA-MM-DD:» que pone la web al crearla; vacío = «sin detallar» (solo tiene la semana)
export const textoPlan = (t) => t.texto.replace(/^Semana de \d{4}-\d{2}-\d{2}:\s*/, "").trim();
export const r1 = (n) => Math.round(n * 10) / 10;
export const fmt = (n) => String(r1(n)).replace(".", ",");
export const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const tam = (b) => b < 1024 * 1024 ? fmt(b / 1024) + " KB" : fmt(b / 1024 / 1024) + " MB";
// Igual que el servidor, para saber cómo se llamará una nota recién creada
export const limpiar = (s) => String(s ?? "").replace(/[\\/:*?"<>|#^\[\]]/g, "").replace(/\s+/g, " ").trim();
