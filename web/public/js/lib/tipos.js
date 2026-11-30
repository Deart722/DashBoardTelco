// Tipos de fecha (notas de examenes/): nombre, icono con forma propia y leyenda común a Horizonte, Fechas y Calendario.
import { el } from "./dom.js";

export const TIPOS = { examen: "Examen", entrega: "Entrega", practica: "Práctica", laboratorio: "Laboratorio" };
export const esFecha = (e) => Object.hasOwn(TIPOS, e.tipo) && !!e.fecha;
export const nombreTipo = (t) => TIPOS[t] || "Examen";
// Forma: examen ◆ relleno, entrega ◇ hueco, práctica ● círculo, laboratorio ▲ triángulo. Toma el color de «color» o del texto.
export const icono = (tipo, color) => el("span", { class: "ti ti-" + (TIPOS[tipo] ? tipo : "examen"), "aria-hidden": "true", ...(color ? { style: "color:" + color } : {}) });
export const leyenda = () => el("div", { class: "leyenda-tipos" }, Object.entries(TIPOS).map(([k, v]) => el("span", {}, icono(k), v)));
