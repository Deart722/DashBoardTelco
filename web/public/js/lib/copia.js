// Aviso discreto de copia de seguridad: consulta /api/copia al cargar y cada hora.
// Se muestra si no existe estado, el resultado no es OK o hace más de 3 días. «Ocultar por hoy» se guarda en localStorage (dbt.copia.oculta).
import { el } from "./dom.js";

const CLAVE = "dbt.copia.oculta", UMBRAL_DIAS = 3, HORA = 3600000;
const hoy = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD local
const oculta = () => { try { return localStorage.getItem(CLAVE) === hoy(); } catch { return false; } };
const ocultar = () => { try { localStorage.setItem(CLAVE, hoy()); } catch { /* sin almacenamiento: solo esta página */ } };

// Texto del aviso, o null si todo está bien
export function textoAviso(c) {
  if (!c || !c.existe) return "La copia de seguridad no se ha hecho nunca (no hay registro).";
  if (String(c.resultado).toUpperCase() !== "OK") return "Última copia " + c.resultado + (c.mensaje ? ": " + c.mensaje : ".");
  if (c.dias == null || c.dias > UMBRAL_DIAS) return "La copia de seguridad no se hace desde hace " + (c.dias ?? "varios") + " días.";
  return null;
}

async function revisar() {
  const caja = document.getElementById("aviso-copia");
  try {
    const c = await (await fetch("/api/copia", { cache: "no-store" })).json();
    const t = textoAviso(c);
    if (!t || oculta()) { caja.hidden = true; caja.replaceChildren(); return; }
    const btn = el("button", { type: "button" }, "Ocultar por hoy");
    btn.addEventListener("click", () => { ocultar(); caja.hidden = true; caja.replaceChildren(); });
    caja.replaceChildren(el("span", {}, t), btn);
    caja.hidden = false;
  } catch { /* servidor caído: ya lo avisa el estado general */ }
}

export function iniciarCopia() { revisar(); setInterval(revisar, HORA); }
