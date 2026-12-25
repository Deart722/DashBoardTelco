// Vista Apuntes: por asignatura y tema, sus apuntes, ejercicios y preguntas de repaso,
// y los archivos de raw/ que aún no están asignados a ningún tema (p. ej. páginas importadas de OneNote).
import { el, archivoPC, soloEnCasa, vacio, seccion, aviso, ayuda, nombrarIconos } from "../lib/dom.js";
import { nombreDe } from "../lib/formato.js";
import { enviarJSON, leerFicha, leerRaw, soloCasa } from "../lib/api.js";
import { prepararTemas, abiertasPorDefecto } from "../lib/preparacion.js";
import { acciones, botonQuitar } from "../editar.js";
import { botonSimulacroTema } from "./simulacro.js";
import { itemHoja } from "./hoja.js";
import { encargoPreguntas } from "../lib/encargo.js";
import { avisosNumeracion } from "../lib/temas.js";
import { abrirProcesar } from "../procesar.js";
import { conmutadorArchivo } from "./asignaturas.js";
import { enunciado, tituloEjercicio } from "./enunciado.js";

const uri = (vault, ruta) => "obsidian://open?vault=" + encodeURIComponent(vault || "Vault") + "&file=" + encodeURIComponent(ruta.replace(/\.md$/i, ""));
const corto = (ruta) => ruta.split("/").pop().replace(/\.md$/i, "");
const pct = (p) => Math.round(p * 100) + " %";

// Texto de una casilla con sus [[enlaces]] convertidos en enlaces a Obsidian
function conEnlaces(texto, recursos, vault) {
  const partes = [], re = /!?\[\[([^\]\n]+)\]\]/g;
  let ult = 0, m, k = 0;
  while ((m = re.exec(texto))) {
    if (m.index > ult) partes.push(texto.slice(ult, m.index));
    const r = recursos[k++], alias = m[1].split("|")[1];
    const txt = alias || corto(m[1].split("|")[0].split("#")[0]);
    partes.push(r?.soloPC ? archivoPC(txt) : r?.ruta ? el("a", { href: uri(vault, r.ruta) }, txt) : el("span", { class: "muted" }, txt + " (no existe)"));
    ult = re.lastIndex;
  }
  if (ult < texto.length) partes.push(texto.slice(ult));
  return partes;
}

// Casilla de un ejercicio de un tema o de una ficha: al marcarla, el servidor cambia solo esa línea de «## Ejercicios» (409 si la nota cambió)
function casilla(t, e, carpeta = "temas") {
  const chk = el("input", { type: "checkbox", class: "ap-chk", "aria-label": (e.hecho ? "Desmarcar: " : "Marcar como hecho: ") + e.texto, ...(e.hecho ? { checked: "" } : {}) });
  chk.addEventListener("change", async () => {
    chk.disabled = true;
    try { aviso(await enviarJSON("ejercicio/marcar", { carpeta, archivo: t.archivo, linea: e.linea, texto: e.bruto, hecho: chk.checked })); }
    catch (er) { chk.checked = !chk.checked; aviso(er.message, true); }
    finally { chk.disabled = false; }
  });
  return el("label", { class: "ap-chk-l" }, chk); // la etiqueta amplía el área táctil (css «Áreas táctiles»)
}

// Render perezoso: el cuerpo de un <details> se crea la primera vez que se abre (evento toggle). `recordar` (Set de claves) conserva
// lo abierto entre repintados: si la clave está, se abre ya con el cuerpo pintado (así restaurarEstado no pierde el scroll ni lo de dentro).
const asigAbiertas = new Set(), asigVistas = new Set(), fichasAbiertas = new Set(); // vistas: las que ya se pintaron alguna vez (solo la primera se abre por «cursando»)
function perezoso(det, cuerpo, recordar, clave, abierto = recordar.has(clave)) {
  let hecho = false;
  const pintar = () => { if (hecho) return; hecho = true; det.append(...[cuerpo()].flat(Infinity).filter(Boolean)); nombrarIconos(det); };
  det.addEventListener("toggle", () => { if (det.open) { recordar.add(clave); pintar(); } else recordar.delete(clave); });
  if (abierto) { det.open = true; pintar(); }
  return det;
}

// Ejercicios de una ficha: se piden al servidor al abrirla (/api/ficha). Mientras llegan se pinta la última copia conocida, si la hay.
const fichasLeidas = new Map();
function listaFicha(archivo, itemsDe) {
  const ul = el("ul", { class: "ap-check" });
  const pintarLista = (ej) => ul.replaceChildren(...itemsDe({ archivo }, ej, "fichas"));
  if (fichasLeidas.has(archivo)) pintarLista(fichasLeidas.get(archivo)); else ul.append(el("li", { class: "muted" }, "Cargando ejercicios…"));
  leerFicha(archivo).then((j) => { fichasLeidas.set(archivo, j.ejercicios); pintarLista(j.ejercicios); })
    .catch((e) => ul.replaceChildren(el("li", { class: "muted" }, "No se pudieron leer los ejercicios: " + e.message)));
  return ul;
}

function bloque(titulo, resumen, cuerpo) {
  return el("div", { class: "ap-col" }, el("h4", {}, titulo, resumen ? el("small", {}, resumen) : null), cuerpo);
}

function tarjetaTema(p, d, hoy) {
  const t = p.tema;
  const apuntes = p.apuntes.length ? el("ul", {}, p.apuntes.map((r) => el("li", {}, r.soloPC ? archivoPC(corto(r.ruta)) : r.ruta ? el("a", { href: uri(d.vault, r.ruta) }, corto(r.ruta)) : el("span", { class: "muted" }, corto(r.nombre) + " (no existe)"), " ", botonQuitar("temas", t, r.nombre))))
    : el("p", { class: "muted" }, "Sin apuntes");
  // Ejercicios propios del tema y, debajo, los de cada ficha de ese tema (agrupados por ficha)
  const itemsDe = (nota, lista, carpeta) => lista.map((e, i) => {
    const pdf = enunciado(lista.map((x) => x.texto), i); // solo los que citan un PDF (los de ficha)
    return el("li", { class: e.hecho ? "hecho" : "" }, casilla(nota, e, carpeta), el("span", {}, pdf ? [tituloEjercicio(e.texto), pdf] : conEnlaces(e.texto, e.recursos || [], d.vault)));
  });
  const propios = t.recursos?.ejercicios || t.ejercicios || [];
  const ejercicios = p.ejercicios.length ? el("div", {},
    propios.length ? el("ul", { class: "ap-check" }, itemsDe(t, propios, "temas")) : null,
    (p.fichas || []).filter((f) => f.total).map((f) => perezoso(el("details", { class: "ap-ficha", "data-clave": f.archivo },
      el("summary", {}, el("a", { href: uri(d.vault, "DashBoardTelco/fichas/" + f.archivo) }, f.archivo.replace(/^[^-]+ - /, "")), el("span", { class: "muted" }, " " + f.hechos + "/" + f.total))),
      () => listaFicha(f.archivo, itemsDe), fichasAbiertas, f.archivo)))
    : el("p", { class: "muted" }, "Sin ejercicios");
  const preguntas = p.lista.length ? el("ul", { class: "ap-check" }, p.lista.map((q) => {
    const ok = Number(q.intervalo) > 1, toca = q.proximo_repaso && q.proximo_repaso <= hoy;
    return el("li", {}, el("span", { class: "ap-box" + (ok ? "" : " no"), "aria-hidden": "true" }, ok ? "✔" : "·"),
      el("span", {}, el("span", { class: "vh" }, ok ? "Acertada: " : "Fallada o sin acertar: "), el("a", { href: uri(d.vault, "DashBoardTelco/repaso/" + q.archivo) }, q.texto || q.archivo), toca ? el("span", { class: "tag atencion" }, "toca repasar") : null, " ", acciones("repaso", q)));
  })) : el("p", { class: "muted" }, "Sin preguntas");
  return el("div", { class: "ap-tema" },
    el("div", { class: "ap-cab" }, el("b", {}, el("a", { href: uri(d.vault, "DashBoardTelco/temas/" + t.archivo) }, (Number.isInteger(t.numero) ? t.numero + ". " : "") + t.archivo)), t.flojo ? el("span", { class: "tag atencion" }, "⚠ flojo") : null, el("span", { class: "muted ap-pct" }, "Preparación " + pct(p.pct)), botonSimulacroTema(t, d, { hoy }), acciones("temas", t, [itemHoja("tema", t.archivo)])),
    el("div", { class: "ap-cols" },
      bloque("Apuntes", p.apuntes.length ? String(p.apuntesOk.length) : "", apuntes),
      bloque("Ejercicios", p.ejercicios.length ? p.hechos + "/" + p.ejercicios.length + " hechos" : "", ejercicios),
      bloque("Preguntas", p.lista.length ? p.acertadas + "/" + p.lista.length + " acertadas" : "", el("div", {}, preguntas, botonPreguntasFichas(t, p), botonEncargo(t, d)))));
}

// U6: crea de una vez las preguntas de las definiciones de las fichas del tema (hasta 10 por pulsación, sin repetir las que ya existen; sin IA)
function botonPreguntasFichas(t, p) {
  if (!p.fichas?.length) return null;
  const b = el("button", { type: "button", class: "btn-mini", "data-preguntas-fichas": t.archivo }, "Crear preguntas de las definiciones");
  b.title = "Crea hasta 10 preguntas «¿Qué es …?» con las definiciones de las fichas de este tema; omite las que ya existen";
  b.addEventListener("click", async () => {
    b.disabled = true;
    try { aviso(await enviarJSON("procesar/preguntas", { asignatura: nombreDe(t.asignatura), tema: t.archivo })); }
    catch (e) { aviso(e.message, true); }
    finally { b.disabled = false; }
  });
  return b;
}

// U15: copia al portapapeles un encargo para el agente generador-preguntas. No llama a ningún modelo: el gasto de tokens ocurre solo si el alumno lo pega en Claude Code
async function copiarTexto(txt) {
  try { await navigator.clipboard.writeText(txt); return; } catch { /* sin permiso o sin HTTPS: se usa el método antiguo */ }
  const ta = el("textarea", { class: "vh", "aria-hidden": "true" }); ta.value = txt; document.body.append(ta); ta.select();
  try { if (!document.execCommand("copy")) throw new Error("no copiado"); } finally { ta.remove(); }
}
function botonEncargo(t, d) {
  const b = el("button", { type: "button", class: "btn-mini", "data-encargo": t.archivo }, "Copiar encargo para Claude Code");
  b.title = "Copia un texto para pegar en Claude Code y que el agente generador-preguntas cree preguntas de este tema. La web no gasta nada; el gasto es al pegarlo allí.";
  b.addEventListener("click", async () => {
    try { await copiarTexto(encargoPreguntas(t, d)); aviso("Encargo copiado: pégalo en Claude Code cuando quieras generar las preguntas (gasta tokens al ejecutarlo)."); }
    catch { aviso("No se pudo copiar al portapapeles.", true); }
  });
  return b;
}

// En «Sin asignar», botón para procesar la carpeta si es de una asignatura que existe (raw/<Asignatura>/…)
function procesarDe(carpeta, d) {
  const a = carpeta.split("/")[1];
  if (!d.asignaturas.some((x) => x.archivo === a)) return null;
  const b = el("button", { type: "button", class: "btn-mini" }, "Procesar");
  b.addEventListener("click", () => abrirProcesar(a, d));
  return b;
}

// Archivos de raw/ sin tema: elegir tema y tipo, y enlazarlos. /api/data solo trae cuántos son (nSinAsignar); la lista se pide al abrir la sección.
function sinAsignar(d, temasPorAsig) {
  const n = d.nSinAsignar || 0;
  if (!n) return null;
  // En la web remota la lista de raw/ y «Asignar» necesitan el disco del PC: solo se dice cuántos hay
  if (soloCasa()) return el("p", { class: "muted ap-sin" }, soloEnCasa("Sin asignar: " + n + (n === 1 ? " archivo de raw/ sin tema." : " archivos de raw/ sin tema.")));
  const opciones = () => {
    const s = el("select", { "aria-label": "Tema" }, el("option", { value: "" }, "Elige tema…"));
    for (const [a, ts] of temasPorAsig) s.append(el("optgroup", { label: a }, ts.map((t) => el("option", { value: t.archivo }, t.archivo))));
    return s;
  };
  const lista = (archivos) => {
    // Agrupados por carpeta (raw/<Asignatura>/, raw/OneNote/<Cuaderno>/…)
    const carpetas = new Map();
    for (const r of archivos) { const c = r.split("/").slice(0, -1).join("/"); if (!carpetas.has(c)) carpetas.set(c, []); carpetas.get(c).push(r); }
    return [...carpetas].map(([c, rs]) => el("div", { class: "ap-carpeta" }, el("h4", {}, c + "/", procesarDe(c, d)), rs.map((r) => {
      const tema = opciones(), tipo = el("select", { "aria-label": "Tipo" }, el("option", { value: "apuntes" }, "Apuntes"), el("option", { value: "ejercicios" }, "Ejercicios"));
      const btn = el("button", { type: "button", class: "btn-sec" }, "Asignar"), msg = el("span", { class: "msg", role: "status" });
      btn.addEventListener("click", async () => {
        if (!tema.value) { msg.className = "msg err"; msg.textContent = "Elige un tema."; return; }
        btn.disabled = true; msg.className = "msg"; msg.textContent = "Guardando…";
        try { msg.className = "msg ok"; msg.textContent = "✔ " + await enviarJSON("asignar", { ruta: r, tema: tema.value, tipo: tipo.value, mtime: d.temas.find((t) => t.archivo === tema.value)?.mtime }); }
        catch (e) { msg.className = "msg err"; msg.textContent = "✘ " + e.message; btn.disabled = false; }
      });
      return el("div", { class: "ap-fila" }, el("a", { href: uri(d.vault, r), class: "ap-archivo" }, r.split("/").pop()), tema, tipo, btn, msg);
    })));
  };
  return perezoso(el("details", { class: "asig ap-sin", "data-clave": "sin-asignar" }, el("summary", {}, "Sin asignar", el("span", { class: "contador" }, n + (n === 1 ? " archivo de raw/ sin tema" : " archivos de raw/ sin tema")))),
    () => {
      const caja = el("div", {}, el("p", { class: "muted" }, "Cargando archivos…"));
      leerRaw().then((j) => caja.replaceChildren(...lista(j.sinAsignar)), (e) => caja.replaceChildren(el("p", { class: "muted" }, "No se pudo leer la lista: " + e.message)));
      return [ayuda("Archivos que están en raw/ pero ningún tema enlaza: lo que subas sin tema o importes de OneNote. Al asignarlos se añade el enlace a la nota del tema; el archivo no se mueve."), caja];
    },
    asigAbiertas, " sin-asignar");
}

export default function apuntes(d, { hoy, punto }) {
  const porTema = prepararTemas(d, hoy);
  const asigs = d.asignaturas.filter((a) => a.tipo === "asignatura").sort((a, b) => (a.curso - b.curso) || (a.cuatrimestre - b.cuatrimestre) || a.archivo.localeCompare(b.archivo, "es"));
  const { abrir, recortado, total } = abiertasPorDefecto(asigs);
  const temasPorAsig = asigs.map((a) => [a.archivo, d.temas.filter((t) => nombreDe(t.asignatura) === a.archivo).sort((x, y) => (x.numero || 0) - (y.numero || 0))]);
  return seccion("apuntes", "Apuntes, ejercicios y preguntas", "",
    ayuda("Por tema: los apuntes que tienes (PDF, fotos, páginas de OneNote o notas de wiki/), los ejercicios con su casilla de hecho y tus preguntas de repaso. Marca aquí los ejercicios hechos: se guarda en la sección «## Ejercicios» de la nota del tema.", el("br"), "Apuntes y ejercicios: súbelos con «+ Añadir asignatura» (pestaña Archivos), asígnalos desde «Sin asignar» o escribe casillas en la sección «## Ejercicios» del tema. Preguntas: «+ Añadir asignatura» (pestaña Pregunta)."),
    // Solo se abren las asignaturas «cursando» (la primera vez); el resto y sus tarjetas se crean al abrirlas (toggle). Se pueden abrir varias a la vez.
    conmutadorArchivo(d),
    recortado ? el("p", { class: "aviso", role: "status" }, "Tienes " + total + " asignaturas cursando: para que la página vaya fluida " + (abrir.length ? "solo se abren las " + abrir.length + " del curso más reciente" : "no se abre ninguna") + ". Ábrelas tú con su flecha.") : null,
    asigs.length ? temasPorAsig.map(([a, ts]) => {
      if (!asigVistas.has(a)) { asigVistas.add(a); if (abrir.includes(a)) asigAbiertas.add(a); }
      return perezoso(el("details", { class: "asig", "data-clave": a },
        el("summary", {}, punto(a), a, asigs.find((x) => x.archivo === a).estado === "archivada" ? el("span", { class: "tag neutra" }, "archivada") : null, el("span", { class: "contador" }, ts.length + (ts.length === 1 ? " tema" : " temas")))),
        () => [barraAsignatura(a, ts, d), ts.length ? ts.map((t) => tarjetaTema(porTema.get(t.archivo), d, hoy)) : el("p", { class: "muted ap-vacio" }, "Sin temas.", el("button", { type: "button", class: "btn-sec", "data-abrir": "temas" }, "Crear temas"), " También puedes usar «Procesar archivos».")], asigAbiertas, a);
    }) : vacio("Cuando crees asignaturas verás aquí sus temas, apuntes, ejercicios y preguntas."),
    huerfanos(d, asigs, porTema, hoy),
    sinAsignar(d, temasPorAsig));
}

// Botón «Procesar archivos» de la asignatura y avisos de numeración de sus temas (huecos y repetidos)
function barraAsignatura(a, ts, d) {
  let btn;
  if (soloCasa()) btn = soloEnCasa("Procesar archivos");
  else { btn = el("button", { type: "button", class: "btn-sec btn-peq" }, "Procesar archivos"); btn.addEventListener("click", () => abrirProcesar(a, d)); }
  const { huecos, repetidos } = avisosNumeracion(ts);
  const avisos = [huecos.length ? "Falta" + (huecos.length === 1 ? " el tema " : "n los temas ") + huecos.join(", ") : "", repetidos.length ? "Número repetido: " + repetidos.join(", ") : ""].filter(Boolean);
  return el("div", { class: "ap-barra" }, btn, avisos.length ? el("span", { class: "tag atencion" }, "⚠ " + avisos.join(" · ")) : null);
}

// Temas cuya asignatura no existe (p. ej. se eliminó): se muestran para poder editarlos o eliminarlos
function huerfanos(d, asigs, porTema, hoy) {
  const nombres = new Set(asigs.map((a) => a.archivo));
  const ts = d.temas.filter((t) => porTema.has(t.archivo) && !nombres.has(nombreDe(t.asignatura)));
  if (!ts.length) return null;
  return perezoso(el("details", { class: "asig", "data-clave": "huerfanos" },
    el("summary", {}, "Temas sin asignatura", el("span", { class: "contador" }, ts.length + (ts.length === 1 ? " tema cuya asignatura no existe" : " temas cuya asignatura no existe")))),
    () => ts.map((t) => tarjetaTema(porTema.get(t.archivo), d, hoy)), asigAbiertas, " huerfanos");
}
