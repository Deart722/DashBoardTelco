// Bloque de foco: estado del temporizador en localStorage (clave dbt.foco), con la hora de fin (Date.now()) para que sobreviva a recargas y pestañas dormidas.
// Al acabar: aviso en la página, pitido corto y el estado en el título de la pestaña (sin permiso de notificaciones). Un solo reloj para toda la web.
import { aviso } from "./dom.js";

const CLAVE = "dbt.foco";
export const MIN_DEF = 25, MIN_MAX = 180;
let memoria = null; // copia por si localStorage no está disponible (el bloque funciona, pero no sobrevive a una recarga)

// { asig, tema, min } = lo último elegido; { fin, dur, avisado } solo mientras hay un bloque en marcha o terminado sin cerrar
function leer() {
  try { const v = JSON.parse(localStorage.getItem(CLAVE)); return v && typeof v === "object" ? v : {}; }
  catch { return memoria || {}; }
}
function guardar(v) {
  memoria = v;
  try { localStorage.setItem(CLAVE, JSON.stringify(v)); } catch { /* sin almacenamiento: solo en memoria */ }
  window.dispatchEvent(new CustomEvent("dbt:foco"));
}

export const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

// Pausa obligatoria tras cada bloque terminado (no el cancelado): 5 min, o 15 cada 4 bloques del día. El recuento diario va en dbt.foco.bloques.AAAA-MM-DD.
export const PAUSA_CORTA = 5, PAUSA_LARGA = 15, CADA = 4;
const memBloques = {};
const diaDe = (ms) => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const claveDia = (ms) => CLAVE + ".bloques." + diaDe(ms);
export function bloquesHoy() {
  const k = claveDia(Date.now());
  try { return Math.max(0, parseInt(localStorage.getItem(k), 10) || 0); } catch { return memBloques[k] || 0; }
}
function contarBloque(ms) {
  const k = claveDia(ms);
  let n;
  try { n = Math.max(0, parseInt(localStorage.getItem(k), 10) || 0) + 1; localStorage.setItem(k, String(n)); }
  catch { n = (memBloques[k] || 0) + 1; memBloques[k] = n; }
  return n;
}

// fase: "libre" (nada en marcha), "corre", "fin" (terminó y falta registrarlo o descartarlo) o "pausa" (descanso obligatorio; dur = minutos de la pausa)
export function estado() {
  const v = leer();
  const base = { asig: v.asig || "", tema: v.tema || "", min: Number(v.min) || MIN_DEF };
  if (!v.fin) {
    const resto = (Number(v.pausaFin) || 0) - Date.now();
    if (resto > 0) return { ...base, fase: "pausa", restante: resto, dur: Number(v.pausaDur) || PAUSA_CORTA };
    return { ...base, fase: "libre", restante: 0, dur: 0 };
  }
  const restante = v.fin - Date.now();
  return { ...base, fase: restante > 0 ? "corre" : "fin", restante: Math.max(0, restante), dur: Number(v.dur) || base.min, avisado: !!v.avisado };
}
export function guardarConfig(asig, tema, min) { const v = leer(); if (!v.fin) guardar({ ...v, asig, tema, min }); }
export function iniciar(asig, tema, min) {
  if (estado().fase !== "libre") return; // sin saltarse la pausa
  prepararAudio(); guardar({ asig, tema, min, dur: min, fin: Date.now() + min * 60000, avisado: false }); tick();
}
export function cerrar() { const { asig, tema, min, pausaFin, pausaDur } = leer(); guardar(pausaFin ? { asig, tema, min, pausaFin, pausaDur } : { asig, tema, min }); tick(); } // cancelar, descartar o registrar (la pausa sigue)

let ctx = null;
function prepararAudio() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); } catch { /* sin audio */ } }
function pitido() {
  try {
    prepararAudio(); if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.value = 880; g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.4);
  } catch { /* sin audio */ }
}

// El título lo repone app.js al cambiar de vista; aquí solo se antepone o quita el estado del bloque
const PREFIJO = /^(⏱ \d+:\d\d · |☕ \d+:\d\d · |✔ Foco terminado · )/;
function titulo(pref) {
  const t = document.title, limpio = t.replace(PREFIJO, "");
  if (pref + limpio !== t) document.title = pref + limpio;
}

let previa = "libre";
function tick() {
  const e = estado();
  if (e.fase === "libre") { titulo(""); if (previa !== "libre") window.dispatchEvent(new CustomEvent("dbt:foco")); previa = "libre"; return; } // p. ej. acaba la pausa
  previa = e.fase;
  window.dispatchEvent(new CustomEvent("dbt:foco")); // la vista solo cambia lo que cambió
  if (e.fase === "corre") { titulo("⏱ " + fmt(e.restante) + " · "); return; }
  if (e.fase === "pausa") { titulo("☕ " + fmt(e.restante) + " · "); return; }
  titulo("✔ Foco terminado · ");
  if (!e.avisado) {
    const v = leer(), n = contarBloque(v.fin), pausaDur = n % CADA === 0 ? PAUSA_LARGA : PAUSA_CORTA;
    guardar({ ...v, avisado: true, pausaDur, pausaFin: v.fin + pausaDur * 60000 });
    pitido();
    aviso("Bloque de foco terminado: " + e.dur + " min en «" + e.tema + "». Registra la sesión en Hoy y descansa " + pausaDur + " min.");
  }
}
setInterval(tick, 1000);
window.addEventListener("storage", (ev) => { if (ev.key === CLAVE) { window.dispatchEvent(new CustomEvent("dbt:foco")); tick(); } }); // otra pestaña
tick();
