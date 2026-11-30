// Simulacro (U5): selección y resultado, todo puro y sin red (la vista es views/simulacro.js).
// Elige N preguntas de unos temas dando más peso a los temas flojos, a los de menos preparación y a las preguntas con más fallos.
import { nombreDe } from "./formato.js";
import { temasDeExamen } from "./preparacion.js";

export const N_DEFECTO = 20;

// Número de preguntas pedido: entero entre 1 y `max`; si no es válido, el valor por defecto (sin pasar de `max`)
export function cantidad(valor, max) {
  const n = Math.floor(Number(valor));
  return Math.max(1, Math.min(max, Number.isFinite(n) && n >= 1 ? n : N_DEFECTO));
}

// Preguntas de repaso de los temas dados (nombres de nota de tema)
export function preguntasDe(d, temas) {
  const set = new Set(temas);
  return d.repaso.filter((p) => p.tipo === "pregunta" && set.has(nombreDe(p.tema)));
}

// Notas de tema que existen entre los temas de una fecha (las que faltan se descartan). Vacío = la fecha no tiene temas propios.
export const temasDeFecha = (e, porTema) => temasDeExamen(e, porTema).filter((t) => !t.falta).map((t) => t.tema.archivo);

// Peso de una pregunta: base 1; +2 si su tema está marcado flojo; hasta +1 según lo poco preparado que esté el tema;
// +0,5 por fallo registrado (tope 5 fallos); +1 si la última vez falló.
export function peso(p, tema) {
  const fallos = Math.min(5, Math.max(0, Math.floor(Number(p.fallos)) || 0));
  const prep = tema && Number.isFinite(tema.pct) ? 1 - Math.min(1, Math.max(0, tema.pct)) : 0;
  return 1 + (tema?.flojo ? 2 : 0) + prep + fallos * 0.5 + (p.ultimo === "fallo" ? 1 : 0);
}

// Elige `n` preguntas sin repetir, con probabilidad proporcional al peso (Efraimidis–Spirakis: clave = u^(1/peso)),
// y las devuelve en orden mezclado. `rnd` es inyectable para las pruebas.
export function elegir(preguntas, porTema, n, rnd = Math.random) {
  const claves = preguntas.map((p) => ({ p, k: Math.pow(Math.max(rnd(), 1e-12), 1 / peso(p, porTema.get(nombreDe(p.tema)))) }));
  const sel = claves.sort((a, b) => b.k - a.k).slice(0, Math.max(0, Math.min(n, claves.length))).map((x) => x.p);
  for (let i = sel.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [sel[i], sel[j]] = [sel[j], sel[i]]; }
  return sel;
}

// Resultado: `respuestas` = [{ p, acierto }] (solo las respondidas). Nota sobre 10 con un decimal (null si no hay ninguna),
// aciertos por tema y temas ordenados por más fallos (solo los que fallaron alguna).
export function resultado(respuestas) {
  const total = respuestas.length, aciertos = respuestas.filter((r) => r.acierto).length;
  const mapa = new Map();
  for (const r of respuestas) {
    const t = nombreDe(r.p.tema), x = mapa.get(t) || { tema: t, aciertos: 0, total: 0 };
    x.total++; if (r.acierto) x.aciertos++;
    mapa.set(t, x);
  }
  const porTema = [...mapa.values()].map((x) => ({ ...x, fallos: x.total - x.aciertos }));
  return {
    total, aciertos,
    nota: total ? Math.round((aciertos / total) * 100) / 10 : null,
    porTema: porTema.sort((a, b) => a.tema.localeCompare(b.tema, "es")),
    masFallos: porTema.filter((x) => x.fallos > 0).sort((a, b) => b.fallos - a.fallos || a.aciertos / a.total - b.aciertos / b.total || a.tema.localeCompare(b.tema, "es")),
  };
}

// mm:ss
export const reloj = (seg) => { const s = Math.max(0, Math.floor(seg)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
