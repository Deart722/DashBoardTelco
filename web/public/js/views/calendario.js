// Vista Calendario: rejilla mensual (empieza en lunes) con las fechas de los 4 tipos y, opcionalmente, las tareas del plan semanal.
// En móvil (≤ 560 px) la rejilla se muestra como lista por días (solo CSS).
import { el, archivoPC, seccion, ico } from "../lib/dom.js";
import { nombreDe, ymd, aDate, lunesDe, sumaDias, mayus, textoPlan } from "../lib/formato.js";
import { esFecha, nombreTipo, icono, leyenda } from "../lib/tipos.js";
import { acciones } from "../editar.js";
import { TIPOS_CURSO, BANDAS, eventosCurso, eventosDelDia } from "../lib/curso.js";
import { panelImportar } from "../importar.js";

const CLAVE_MES = "dbt.calendario.mes", CLAVE_PLAN = "dbt.calendario.plan";
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento: no se recuerda */ } };
const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

// Estado de la vista: sobrevive a que app.js repinte todo cuando cambian las notas
let mes = /^\d{4}-\d{2}$/.test(leer(CLAVE_MES) || "") ? leer(CLAVE_MES) : ymd(new Date()).slice(0, 7);
let mostrarPlan = leer(CLAVE_PLAN) !== "0";
let elegido = null; // nombre de la nota de la fecha cuyo panel está abierto

const uri = (vault, ruta) => "obsidian://open?vault=" + encodeURIComponent(vault || "Vault") + "&file=" + encodeURIComponent(ruta);
const moverMes = (m, n) => { const [y, mm] = m.split("-").map(Number), x = new Date(y, mm - 1 + n, 1); return ymd(x).slice(0, 7); };
const textoTarea = (t) => mayus(textoPlan(t));
const fechaLarga = (k) => aDate(k).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const claveEv = (e, t) => "ev:" + e.archivo + (t ? ":" + textoTarea(t) : "");

function panelFecha(e, d, { color, punto }) {
  const a = nombreDe(e.asignatura), plan = e.plan || [], hechas = plan.filter((x) => x.hecho).length;
  const archivos = e.recursos?.archivos || [];
  const peso = e.peso !== "" && e.peso != null && !isNaN(Number(e.peso)) ? Math.round(Number(e.peso) * 100) + " %" : "—";
  return el("div", { class: "cal-panel" },
    el("div", { class: "cal-panel-cab" }, el("h3", {}, icono(e.tipo, color(a)), e.archivo), el("button", { type: "button", class: "cerrar", "aria-label": "Cerrar detalles", "data-cerrar": "" }, ico("x"))),
    el("dl", {},
      el("dt", {}, "Tipo"), el("dd", {}, nombreTipo(e.tipo)),
      el("dt", {}, "Asignatura"), el("dd", {}, punto(a), a || "—"),
      el("dt", {}, "Fecha"), el("dd", {}, mayus(aDate(e.fecha).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" })) + (e.hora ? " a las " + e.hora : "")),
      el("dt", {}, "Estado"), el("dd", {}, e.estado || "—"),
      el("dt", {}, "Peso"), el("dd", {}, peso),
      el("dt", {}, "Plan semanal"), el("dd", {}, plan.length ? hechas + " de " + plan.length + " hechas" : "Sin casillas"),
      el("dt", {}, "Archivos"), el("dd", {}, archivos.length ? archivos.flatMap((r, i) => [i ? ", " : "", r.soloPC ? archivoPC(r.nombre.split("/").pop()) : r.ruta ? el("a", { href: uri(d.vault, r.ruta) }, r.nombre.split("/").pop()) : r.nombre.split("/").pop() + " (no existe)"]) : "Ninguno")),
    el("div", { class: "cal-acciones" }, el("a", { class: "btn-sec", href: uri(d.vault, "DashBoardTelco/examenes/" + e.archivo) }, "Abrir en Obsidian"), acciones("examenes", e)));
}

export default function calendario(d, ctx) {
  const { hoy, color } = ctx;
  const fechas = d.examenes.filter(esFecha);
  const curso = eventosCurso(d.calendario); // calendario académico: bandas (periodos) y marcas (festivos, límites)
  const cont = el("div", {}), imp = panelImportar(); // el panel de importar se crea una vez: conserva la vista previa al cambiar de mes

  // pintar(clave): al reconstruir la vista el foco vuelve al control con ese data-clave (si no existe, a la tarjeta del evento abierto)
  const pintar = (clave) => {
    // Eventos por día: las fechas en su día; las tareas del plan en el lunes de su semana
    const porDia = new Map(), poner = (k, x) => { if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(x); };
    for (const e of fechas) poner(e.fecha, { e });
    if (mostrarPlan) for (const e of fechas) for (const t of e.plan || []) if (t.sem && textoPlan(t)) poner(lunesDe(t.sem), { e, t });
    for (const xs of porDia.values()) xs.sort((x, y) => (x.t ? 1 : 0) - (y.t ? 1 : 0) || String(x.e.hora || "").localeCompare(String(y.e.hora || "")));

    const [y, m] = mes.split("-").map(Number);
    const primero = mes + "-01", ultimo = ymd(new Date(y, m, 0));
    const titulo = mayus(new Date(y, m - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" }));
    const dias = [];
    for (let k = lunesDe(primero); k <= ultimo || aDate(k).getDay() !== 1; k = sumaDias(k, 1)) dias.push(k);

    const boton = (txt, etq, fn, id) => { const b = el("button", { type: "button", class: "btn-sec", "aria-label": etq, "data-clave": id }, txt); b.addEventListener("click", fn); return b; };
    const ir = (nuevo, id) => { mes = nuevo; guardar(CLAVE_MES, mes); pintar(id); };
    const chk = el("input", { type: "checkbox", "data-clave": "plan", ...(mostrarPlan ? { checked: "" } : {}) });
    chk.addEventListener("change", () => { mostrarPlan = chk.checked; guardar(CLAVE_PLAN, mostrarPlan ? "1" : "0"); pintar("plan"); });

    let hayEnMes = false;
    const celdas = dias.map((k) => {
      const dentroMes = k.slice(0, 7) === mes, xs = porDia.get(k) || [], ec = eventosDelDia(curso, k);
      if (dentroMes && (xs.length || ec.length)) hayEnMes = true;
      const f = aDate(k), banda = ec.find((x) => BANDAS.has(x.tipo));
      return el("div", { role: "group", "aria-label": fechaLarga(k) + (k === hoy ? " (hoy)" : ""), class: "cal-dia" + (dentroMes ? "" : " fuera") + (k === hoy ? " hoy" : "") + (xs.length || ec.length ? "" : " vacio") + (banda ? " cal-b-" + banda.tipo : "") },
        el("div", { class: "cal-num" }, el("span", { class: "cal-sem" }, DIAS[(f.getDay() + 6) % 7] + " "), String(f.getDate())),
        // Marcas del curso: festivos y límites siempre con su texto; el periodo con nombre el primer día, los lunes y el día 1 (el resto, solo en la lista móvil)
        ec.map((x) => {
          const periodo = BANDAS.has(x.tipo), visible = !periodo || k === x.desde || f.getDay() === 1 || f.getDate() === 1;
          return el("div", { class: "cal-marca cal-m-" + x.tipo + (visible ? "" : " solo-movil"), title: TIPOS_CURSO[x.tipo] + ": " + x.nombre + (x.hasta !== x.desde ? " (" + x.desde + " a " + x.hasta + ")" : "") },
            periodo || x.tipo === "inicio_fin" ? x.nombre : TIPOS_CURSO[x.tipo] + ": " + x.nombre);
        }),
        xs.map(({ e, t }) => {
          const a = nombreDe(e.asignatura);
          const b = t
            ? el("button", { type: "button", class: "cal-ev cal-plan" + (t.hecho ? " hecho" : ""), style: "--c:" + color(a), title: textoTarea(t) + " · " + e.archivo }, el("span", { class: "cal-box", "aria-hidden": "true" }, t.hecho ? "✔" : ""), el("span", {}, el("span", { class: "vh" }, (t.hecho ? "Hecha: " : "Pendiente: ")), textoTarea(t), el("span", { class: "vh" }, ", semana del " + fechaLarga(k))))
            : el("button", { type: "button", class: "cal-ev" + (e.estado && e.estado !== "pendiente" ? " hecho" : ""), style: "--c:" + color(a), title: nombreTipo(e.tipo) + " · " + e.archivo }, icono(e.tipo, color(a)), el("span", {}, (e.hora ? e.hora + " " : "") + (a || e.archivo), el("span", { class: "vh" }, ", " + nombreTipo(e.tipo) + ", " + fechaLarga(e.fecha))));
          b.dataset.clave = claveEv(e, t);
          b.addEventListener("click", () => { elegido = e.archivo; pintar(b.dataset.clave); cont.querySelector(".cal-panel")?.scrollIntoView({ block: "nearest" }); });
          return b;
        }));
    });

    const sel = elegido && fechas.find((e) => e.archivo === elegido);
    const panel = sel ? panelFecha(sel, d, ctx) : null;
    panel?.querySelector("[data-cerrar]").addEventListener("click", () => { const k = claveEv(sel); elegido = null; pintar(k); });

    cont.replaceChildren(...[
      el("div", { class: "cal-ctrl" },
        boton("‹", "Mes anterior", () => ir(moverMes(mes, -1), "mes-ant"), "mes-ant"), boton("Hoy", "Ir al mes actual", () => ir(hoy.slice(0, 7), "mes-hoy"), "mes-hoy"), boton("›", "Mes siguiente", () => ir(moverMes(mes, 1), "mes-sig"), "mes-sig"),
        el("h3", { class: "cal-titulo", "aria-live": "polite" }, titulo),
        el("label", { class: "gr-chk" }, chk, "Mostrar plan semanal")),
      leyenda(),
      curso.length ? el("div", { class: "leyenda-tipos leyenda-curso" }, Object.entries(TIPOS_CURSO).map(([k, v]) => el("span", {}, el("i", { class: "cal-leyenda-b cal-m-" + k, "aria-hidden": "true" }), v))) : null,
      el("div", { class: "cal-rejilla" }, DIAS.map((x) => el("div", { class: "cal-cab" }, x)), celdas),
      hayEnMes ? null : el("p", { class: "muted cal-sin" }, "Nada este mes."),
      panel,
      imp].filter(Boolean));
    if (clave) [...cont.querySelectorAll("[data-clave]")].find((n) => n.dataset.clave === clave)?.focus({ preventScroll: true });
  };
  pintar();
  return seccion("calendario", "Calendario", "", cont);
}
