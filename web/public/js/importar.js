// «Importar fechas de un Excel o CSV» (vista Calendario): sube el archivo, muestra una vista previa y solo crea lo que confirmas.
// El servidor lo lee en memoria (no se guarda en raw/) y crea notas de examenes/ sin sobrescribir nada. Sin tokens.
import { el, aviso, soloEnCasa } from "./lib/dom.js";
import { enviar, enviarJSON, soloCasa } from "./lib/api.js";
import { corta } from "./lib/formato.js";

const TEXTO_ESTADO = { pasada: "ya pasada", existe: "ya existe", sin_fecha: "fecha no entendida" };

export function panelImportar() {
  if (soloCasa()) return el("p", { class: "muted imp" }, soloEnCasa("Importar fechas de un Excel o CSV")); // el servidor del PC lee la hoja
  const sal = el("div", { class: "imp-sal", "aria-live": "polite" });
  const archivo = el("input", { type: "file", accept: ".csv,.xlsx", "aria-label": "Archivo de exámenes (.csv o .xlsx)" });
  const det = el("details", { class: "gr-filtros imp" },
    el("summary", {}, "Importar fechas de un Excel o CSV"),
    el("p", { class: "muted" }, "Sube la hoja de exámenes (.xlsx o .csv) con columnas ASIGNATURA, DÍA y HORA DE COMIENZO. Verás una vista previa y solo se crea lo que confirmes; lo que ya existe no se sobrescribe."),
    el("div", { class: "imp-arch" }, archivo), sal);

  const pintarVista = (v) => {
    const mias = v.filas.filter((f) => f.estado === "nueva"), otras = v.filas.filter((f) => f.estado === "sin_asignatura");
    const ignoradas = v.filas.filter((f) => TEXTO_ESTADO[f.estado]);
    const lista = [];
    const crearFila = (f, conSelect) => {
      const chk = el("input", { type: "checkbox", "aria-label": "Crear " + f.asignaturaHoja + " " + f.fecha, ...(conSelect ? {} : { checked: "" }) });
      const sel = conSelect ? el("select", { "aria-label": "Asignatura para " + f.asignaturaHoja }, el("option", { value: "" }, "Elige tu asignatura…"), v.asignaturas.map((a) => el("option", { value: a }, a))) : null;
      sel?.addEventListener("change", () => { chk.checked = !!sel.value; resumen(); });
      chk.addEventListener("change", resumen);
      const tr = el("tr", { "data-texto": (f.asignaturaHoja + " " + f.curso + " " + f.titulacion).toLowerCase() },
        el("td", {}, chk), el("td", {}, f.nombre), el("td", {}, f.asignaturaHoja + (f.curso ? " · " + f.curso : "")), el("td", {}, corta(f.fecha) + (f.hora ? " " + f.hora : "")), el("td", {}, sel || f.asignatura));
      lista.push({ f, chk, sel });
      return tr;
    };
    const tabla = (filas, conSelect) => el("div", { class: "imp-tabla" }, el("table", {}, el("thead", {}, el("tr", {}, ["", "Prueba", "Asignatura (hoja)", "Fecha", "Tu asignatura"].map((x) => el("th", {}, x)))), el("tbody", {}, filas.map((f) => crearFila(f, conSelect)))));
    const btn = el("button", { type: "button", class: "btn-sec" }, "Crear fechas");
    const resumen = () => { const n = lista.filter((x) => x.chk.checked && (x.f.asignatura || x.sel?.value)).length; btn.textContent = "Crear " + n + (n === 1 ? " fecha" : " fechas"); btn.disabled = n === 0; };
    btn.addEventListener("click", () => {
      const filas = lista.filter((x) => x.chk.checked && (x.f.asignatura || x.sel?.value)).map((x) => ({ asignatura: x.f.asignatura || x.sel.value, fecha: x.f.fecha, hora: x.f.hora, nombre: x.f.nombre, peso: x.f.peso }));
      btn.disabled = true;
      enviarJSON("importar", { filas }).then((m) => { aviso(m); sal.replaceChildren(el("p", {}, m)); archivo.value = ""; }).catch((e) => { aviso(e.message, true); btn.disabled = false; });
    });
    const buscar = el("input", { type: "search", placeholder: "Filtrar por asignatura o curso", "aria-label": "Filtrar las demás filas" });
    const otrasCaja = otras.length ? el("details", { class: "imp-otras" }, el("summary", {}, otras.length + " filas que no coinciden con tus asignaturas (asigna las que sean tuyas)"), buscar, tabla(otras, true)) : null;
    buscar.addEventListener("input", () => { const q = buscar.value.trim().toLowerCase(); otrasCaja.querySelectorAll("tbody tr").forEach((tr) => { tr.hidden = !!q && !tr.dataset.texto.includes(q); }); });
    sal.replaceChildren(
      el("p", { class: "muted" }, "Columnas detectadas: " + Object.entries(v.columnas).map(([k, c]) => k + " = «" + c + "»").join(", ") + ". Prueba: " + v.nombre + "."),
      mias.length ? el("div", {}, el("h4", {}, mias.length + (mias.length === 1 ? " fecha nueva en tus asignaturas" : " fechas nuevas en tus asignaturas")), tabla(mias, false)) : el("p", {}, "No hay fechas nuevas en tus asignaturas."),
      ignoradas.length ? el("p", { class: "muted" }, "Se ignoran " + ignoradas.length + ": " + ignoradas.slice(0, 6).map((f) => f.asignaturaHoja + " " + f.fecha + " (" + TEXTO_ESTADO[f.estado] + ")").join(" · ") + (ignoradas.length > 6 ? " …" : "")) : null,
      otrasCaja, el("div", { class: "imp-acc" }, btn));
    resumen();
  };

  archivo.addEventListener("change", async () => {
    const f = archivo.files[0];
    if (!f) return;
    sal.replaceChildren(el("p", { class: "muted" }, "Leyendo " + f.name + "…"));
    try { pintarVista(await enviar("/api/importar/vista?nombre=" + encodeURIComponent(f.name), { headers: { "Content-Type": "application/octet-stream" }, body: await f.arrayBuffer() })); }
    catch (e) { sal.replaceChildren(el("p", { class: "aviso error", id: "imp-err", role: "alert" }, e.message)); archivo.setAttribute("aria-invalid", "true"); archivo.setAttribute("aria-describedby", "imp-err"); }
  });
  archivo.addEventListener("click", () => { archivo.removeAttribute("aria-invalid"); archivo.removeAttribute("aria-describedby"); });
  return det;
}
