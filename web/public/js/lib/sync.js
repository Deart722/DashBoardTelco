// Aviso discreto de la sincronización con GitHub: consulta /api/sync al cargar y cada 10 minutos.
// Solo se muestra si el último resultado es ERROR. «Ocultar por hoy» se guarda en localStorage (dbt.sync.oculta).
import { el } from "./dom.js";

const CLAVE = "dbt.sync.oculta", MINUTOS = 600000;
const hoy = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD local
const oculta = () => { try { return localStorage.getItem(CLAVE) === hoy(); } catch { return false; } };
const ocultar = () => { try { localStorage.setItem(CLAVE, hoy()); } catch { /* sin almacenamiento: solo esta página */ } };

// Texto del aviso, o null si todo está bien (o aún no hay registro)
export function textoAviso(s) {
  if (!s || !s.existe || String(s.resultado).toUpperCase() !== "ERROR") return null;
  return "Sincronización con GitHub fallida" + (s.mensaje ? ": " + s.mensaje : ".");
}

async function revisar() {
  const caja = document.getElementById("aviso-sync");
  try {
    const s = await (await fetch("/api/sync", { cache: "no-store" })).json();
    const t = textoAviso(s);
    if (!t || oculta()) { caja.hidden = true; caja.replaceChildren(); return; }
    const btn = el("button", { type: "button" }, "Ocultar por hoy");
    btn.addEventListener("click", () => { ocultar(); caja.hidden = true; caja.replaceChildren(); });
    caja.replaceChildren(el("span", {}, t), btn);
    caja.hidden = false;
  } catch { /* servidor caído: ya lo avisa el estado general */ }
}

export function iniciarSync() { revisar(); setInterval(revisar, MINUTOS); }
