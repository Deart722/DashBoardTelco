// Datos derivados que comparten las vistas: fechas de la semana, colores por asignatura e índices.
import { el } from "./dom.js";
import { nombreDe, ymd, aDate, lunesDe, sumaDias } from "./formato.js";

export function contexto(d) {
  const hoy = ymd(new Date());
  const lunes = lunesDe(hoy), domingo = sumaDias(lunes, 6);
  const dias = (f) => Math.round((aDate(f) - aDate(hoy)) / 864e5);
  // El color sigue a la asignatura (orden alfabético), nunca a su posición en un filtro
  const nombres = [...new Set([...d.asignaturas.map((a) => a.archivo), ...d.sesiones.map((s) => nombreDe(s.asignatura)), ...d.notas.map((n) => nombreDe(n.asignatura))].filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const color = (n) => "var(--s" + ((Math.max(0, nombres.indexOf(n)) % 8) + 1) + ")";
  const punto = (n) => el("span", { class: "dot", style: "background:" + color(n) });
  const temaPor = Object.fromEntries(d.temas.map((t) => [t.archivo, t]));
  const asigPor = Object.fromEntries(d.asignaturas.map((a) => [a.archivo, a]));
  return { hoy, lunes, domingo, dias, nombres, color, punto, temaPor, asigPor };
}
