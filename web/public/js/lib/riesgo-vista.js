// Piezas visuales del semáforo de riesgo (U10): insignia con texto + símbolo (no solo color) y su razón en una línea.
import { el } from "./dom.js";

const SIMBOLO = { verde: "✔", ambar: "▲", rojo: "✖", "sin-datos": "○" };

export const insigniaRiesgo = (r) => el("span", { class: "riesgo riesgo-" + r.nivel }, el("span", { "aria-hidden": "true" }, SIMBOLO[r.nivel] + " "), r.texto);

// Insignia y, debajo, por qué (una línea)
export const bloqueRiesgo = (r) => el("div", { class: "riesgo-bloque" }, insigniaRiesgo(r), el("small", { class: "riesgo-razon" }, r.razon));
