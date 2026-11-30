// Conmutador de tema: claro, oscuro o sistema. Se guarda en localStorage («dbt.tema») con try/catch; sin valor, manda el sistema.
// El atributo data-theme de <html> lo lee style.css; js/tema-inicial.js lo pone antes de pintar.
import { el } from "./dom.js";

const CLAVE = "dbt.tema";
const OPCIONES = [["light", "Claro"], ["dark", "Oscuro"], ["system", "Sistema"]];
const leer = () => { try { const t = localStorage.getItem(CLAVE); return t === "light" || t === "dark" ? t : "system"; } catch { return "system"; } };
const guardar = (t) => { try { if (t === "system") localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, t); } catch { /* sin almacenamiento: vale para esta página */ } };

// Color de la barra del navegador (meta theme-color): el del tema elegido, o el del sistema si no hay elección
const BARRA = { light: "#FFFFFF", dark: "#171A21" };
function colorBarra(t) {
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = BARRA[t === "system" ? (m.media.includes("dark") ? "dark" : "light") : t];
}
function aplicar(t) {
  colorBarra(t);
  if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  for (const b of document.querySelectorAll("[data-tema]")) b.setAttribute("aria-pressed", String(b.dataset.tema === t));
}

// Rellena cada contenedor «.tema-sel» (menú lateral y «Más» del móvil) con el grupo de tres botones
export function iniciarTema() {
  for (const c of document.querySelectorAll(".tema-sel")) {
    c.setAttribute("role", "group"); c.setAttribute("aria-label", "Tema de color");
    for (const [v, texto] of OPCIONES) {
      const b = el("button", { type: "button", "data-tema": v, "aria-pressed": "false" }, texto);
      b.addEventListener("click", () => { guardar(v); aplicar(v); });
      c.append(b);
    }
  }
  aplicar(leer());
}
