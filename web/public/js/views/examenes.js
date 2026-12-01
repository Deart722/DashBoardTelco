// Vista Fechas: exámenes, entregas, prácticas y laboratorios con cuenta atrás, archivos, plan semanal y preparación.
import { el, archivoPC, soloEnCasa, vacio, seccion, tabla, tip, aviso, ayuda } from "../lib/dom.js";
import { soloCasa } from "../lib/api.js";
import { nombreDe, corta, MESES } from "../lib/formato.js";
import { prepararTemas, temasDeExamen, prepExamen, prepAsignatura } from "../lib/preparacion.js";
import { esFecha, nombreTipo, icono, leyenda } from "../lib/tipos.js";
import { comprobarArchivos, subirArchivos } from "../anadir.js";
import { acciones, botonQuitar, marcarHecha } from "../editar.js";
import { botonSimulacroFecha } from "./simulacro.js";
import { itemExamenAntiguo } from "./examen-antiguo.js";
import { itemHoja } from "./hoja.js";
import { bloqueEntregables } from "./entregables.js";
import { previosDeFecha } from "../lib/examenes-previos.js";

const pctTxt = (p) => (p == null ? "—" : Math.round(p * 100) + " %");
const uri = (vault, ruta) => "obsidian://open?vault=" + encodeURIComponent(vault || "Vault") + "&file=" + encodeURIComponent(ruta);

function barra(p, color, lineas) {
  const b = el("div", { class: "pista ex-barra" }, el("div", { class: "real", style: "width:" + Math.round((p || 0) * 100) + "%;background:" + color }));
  if (lineas) tip(b, lineas);
  return b;
}

function cuentaAtras(n) {
  const txt = n === 0 ? "hoy" : n === 1 ? "mañana" : n > 0 ? "en " + n + " días" : "hace " + -n + (n === -1 ? " día" : " días");
  return el("span", { class: "ex-cuenta" + (n >= 0 && n <= 7 ? " cerca" : "") }, txt);
}

// Nombre sin « - <Asignatura> - <fecha>», que ya se ven en la tarjeta (los crea así el botón «Añadir fecha»)
const nombreCorto = (e, a) => (a && e.archivo.endsWith(" - " + a + " - " + e.fecha) ? e.archivo.slice(0, -(" - " + a + " - " + e.fecha).length) : e.archivo) || e.archivo;
// Bloque con el día y el mes, como en un calendario de papel
const diaBloque = (f) => el("div", { class: "ex-dia", "aria-hidden": "true" }, el("b", {}, String(Number(f.slice(8, 10)))), el("span", {}, MESES[Number(f.slice(5, 7)) - 1]));

const nombreRecurso = (r) => r.nombre.split("/").pop().replace(/\.md$/i, "");

function detalleTemas(ts, vault) {
  if (!ts.length) return el("p", { class: "muted ex-nota" }, "Sin temas asociados: se mide por el plan semanal.");
  return tabla(["Tema", "Apuntes", "Ejercicios hechos", "Preguntas acertadas", "Preparación"], ts.map((t) => [
    el("span", {}, t.falta ? el("span", { class: "muted" }, t.tema.archivo + " (no existe)") : el("a", { href: uri(vault, "DashBoardTelco/temas/" + t.tema.archivo) }, t.tema.archivo), t.flojo ? el("span", { class: "tag atencion" }, "⚠ flojo") : null),
    t.apuntesOk.length ? t.apuntesOk.map(nombreRecurso).join(", ") : el("span", { class: "ex-falta" }, "Pendiente"),
    t.ejercicios.length ? t.hechos + " de " + t.ejercicios.length : el("span", { class: "ex-falta" }, "Sin ejercicios"),
    t.preguntas ? t.acertadas + " de " + t.preguntas + (t.vencidas ? " · " + t.vencidas + " por repasar" : "") : el("span", { class: "ex-falta" }, "Sin preguntas"),
    pctTxt(t.pct),
  ]));
}

// Archivos enlazados en la fecha (campo «archivos») y botón para subir más a raw/<Asignatura>/<Título>/
function archivosDe(e, a, vault) {
  const rs = e.recursos?.archivos || [];
  const input = el("input", { type: "file", multiple: "", class: "vh" });
  const btn = soloCasa() ? soloEnCasa("Subir archivos") : el("label", { class: "btn-sec btn-peq ex-subir" }, input, "Subir archivos");
  input.addEventListener("change", async () => {
    const fs = [...input.files]; if (!fs.length) return;
    try { comprobarArchivos(fs); aviso("Subiendo " + fs.length + (fs.length === 1 ? " archivo…" : " archivos…")); aviso(await subirArchivos(fs, a, { fecha: e.archivo }, e.mtime)); }
    catch (er) { aviso(er.message, true); }
    input.value = "";
  });
  return el("div", { class: "ex-archivos" },
    el("span", { class: "ex-etq" }, "Archivos"),
    rs.length ? el("ul", {}, rs.map((r) => el("li", {}, r.soloPC ? archivoPC(nombreRecurso(r)) : r.ruta ? el("a", { href: uri(vault, r.ruta) }, nombreRecurso(r)) : el("span", { class: "muted" }, nombreRecurso(r) + " (no existe)"), " ", botonQuitar("examenes", e, r.nombre)))) : el("span", { class: "muted" }, "Ninguno"),
    btn);
}

// U13: ejercicios de exámenes anteriores de los temas de la fecha (o de su asignatura si no tiene temas); nada si no hay ninguno
function previosFecha(e, a, d) {
  const temas = (Array.isArray(e.temas) ? e.temas : e.temas ? [e.temas] : []).map(nombreDe).filter(Boolean);
  const p = previosDeFecha(d, a, temas);
  if (!p.fichas) return null;
  return el("div", { class: "ex-prep" }, el("a", { class: "ex-etq", href: "#/anteriores" }, "Exámenes anteriores"), el("span", {}, p.hechos + " de " + p.ejercicios + " ejercicios resueltos (" + p.fichas + (p.fichas === 1 ? " examen" : " exámenes") + ")"), el("a", { href: "#/temas" }, "Ver"));
}

export default function examenes(d, { hoy, dias, color, punto }) {
  const porTema = prepararTemas(d, hoy);
  const todos = d.examenes.filter(esFecha);
  const proximos = todos.filter((e) => e.estado === "pendiente" && e.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const resto = todos.filter((e) => !proximos.includes(e)).sort((a, b) => b.fecha.localeCompare(a.fecha));

  const tarjeta = (e) => {
    const a = nombreDe(e.asignatura), n = dias(e.fecha), ts = temasDeExamen(e, porTema), p = prepExamen(e, porTema);
    const plan = e.plan || [], hechas = plan.filter((x) => x.hecho).length;
    const peso = e.peso !== "" && e.peso != null && !isNaN(Number(e.peso)) ? Math.round(Number(e.peso) * 100) + " % de la nota" : null;
    return el("article", { class: "ex-card" },
      el("div", { class: "ex-cab" },
        diaBloque(e.fecha),
        el("div", { class: "ex-tit" }, el("h3", {}, icono(e.tipo, color(a)), el("a", { href: uri(d.vault, "DashBoardTelco/examenes/" + e.archivo), title: e.archivo }, nombreCorto(e, a))),
          el("p", { class: "ex-meta" }, punto(a), el("span", {}, (a || "Sin asignatura") + " · " + nombreTipo(e.tipo) + " · " + new Date(e.fecha + "T00:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }) + (e.hora ? " a las " + e.hora : "") + (peso ? " · " + peso : "") + (e.estado && e.estado !== "pendiente" ? " · " + e.estado : "")))),
        el("div", { class: "ex-der" }, cuentaAtras(n), botonSimulacroFecha(e, d, { hoy }), acciones("examenes", e, [...(e.estado === "pendiente" ? [{ texto: "Marcar como hecha", accion: () => marcarHecha(e) }] : []), ...(a && !soloCasa() ? [itemExamenAntiguo(a, d)] : []), itemHoja("fecha", e.archivo)]))),
      p == null ? null : el("div", { class: "ex-prep" },
        el("span", { class: "ex-etq" }, "Preparación"), barra(p, color(a), [a, "Preparación: " + pctTxt(p), "Por tema: 1/3 apuntes, 1/3 ejercicios hechos, 1/3 preguntas acertadas"]), el("b", {}, pctTxt(p))),
      plan.length ? el("div", { class: "ex-prep" }, el("span", { class: "ex-etq" }, "Plan semanal"), barra(hechas / plan.length, "var(--ink2)"), el("b", {}, hechas + "/" + plan.length)) : null,
      bloqueEntregables(e),
      previosFecha(e, a, d),
      archivosDe(e, a, d.vault),
      el("details", { class: "ex-det", ...(proximos[0] === e ? { open: "" } : {}) }, el("summary", {}, ts.length ? ts.length + (ts.length === 1 ? " tema" : " temas") + (lista0(e) ? "" : " (todos los de la asignatura)") : "Detalle"), detalleTemas(ts, d.vault)));
  };
  const lista0 = (e) => (Array.isArray(e.temas) ? e.temas.length : e.temas ? 1 : 0);

  // Resumen por asignatura cursando (y las que tengan exámenes)
  const asigs = [...new Set([...d.asignaturas.filter((a) => a.estado === "cursando").map((a) => a.archivo), ...proximos.map((e) => nombreDe(e.asignatura))])].filter(Boolean).sort((a, b) => a.localeCompare(b, "es"));
  const filas = asigs.map((a) => {
    const r = prepAsignatura(a, porTema), prox = proximos.find((e) => nombreDe(e.asignatura) === a);
    return el("div", { class: "fila-h" }, el("div", { class: "n" }, punto(a), el("span", {}, a)),
      barra(r.pct, color(a), [a, "Preparación: " + pctTxt(r.pct), "Temas con apuntes: " + r.conApuntes + " de " + r.temas, "Ejercicios hechos: " + r.hechos + " de " + r.ejercicios, "Preguntas acertadas: " + r.acertadas + " de " + r.preguntas]),
      el("div", { class: "v" }, pctTxt(r.pct), el("small", {}, r.temas ? r.conApuntes + "/" + r.temas + " con apuntes · " + r.hechos + "/" + r.ejercicios + " ejercicios · " + r.acertadas + "/" + r.preguntas + " preguntas" : "sin temas"), prox ? el("small", {}, "Próximo: " + corta(prox.fecha) + " (" + (dias(prox.fecha) === 0 ? "hoy" : dias(prox.fecha) + " d") + ")") : null));
  });

  return seccion("examenes", "Fechas", proximos.length + (proximos.length === 1 ? " pendiente" : " pendientes"),
    ayuda("Preparación de cada tema, a partes iguales: tener apuntes, ejercicios hechos y preguntas de repaso acertadas la última vez. Una fecha sin temas se mide por su plan semanal. El detalle de cada tema está en Asignaturas y temas."),
    leyenda(),
    proximos.length ? el("div", { class: "ex-lista" }, proximos.map(tarjeta)) : vacio(["No hay exámenes, entregas, prácticas ni laboratorios pendientes.", el("button", { type: "button", class: "btn-sec", "data-abrir": "examen" }, "Apuntar fecha")]),
    el("h3", { class: "sec-h3" }, "Preparación por asignatura"),
    filas.length ? el("div", {}, filas) : vacio("No hay asignaturas cursando."),
    resto.length ? el("details", { class: "tabla" }, el("summary", {}, "Pasados o terminados (" + resto.length + ")"),
      tabla(["Fecha", "Tipo", "Nombre", "Asignatura", "Estado", ""], resto.map((e) => [corta(e.fecha) + " " + e.fecha.slice(0, 4), el("span", {}, icono(e.tipo), nombreTipo(e.tipo)), e.archivo, nombreDe(e.asignatura), e.estado || "", acciones("examenes", e)]))) : null);
}
