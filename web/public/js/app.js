// Interfaz de DashBoardTelco: pide los datos al servidor, pinta la vista elegida y se actualiza sola cuando cambian las notas.
// Cada vista es una ruta «#/<ruta>» (RUTAS) que junta una o varias secciones de js/views/.
// Para añadir una sección: crea js/views/<vista>.js con una función (datos, contexto) => <section> y añádela a una ruta de RUTAS.
// Web remota (GitHub Pages, lib/api.js modoRemoto): sin SSE; se sondea el panel al volver a la pestaña y cada 60 s (y main cada
// 10 s, para ver antes los cambios de otros dispositivos), y un token
// que falta o que GitHub rechaza lleva a #/conectar (views/conectar.js), que se pinta sin datos.
import { el, ico, nombrarIconos } from "./lib/dom.js";
import { mayus, corta } from "./lib/formato.js";
import { leerDatos, escrituraPropiaReciente, modoRemoto, hayQueConectar, comprobarPanel, comprobarMain } from "./lib/api.js";
import conectar from "./views/conectar.js";
import { fijarMotivo } from "./remoto/conexion.js";
import { contexto } from "./lib/contexto.js";
import { guardarEstado, restaurarEstado } from "./lib/repintado.js";
import { iniciarTema } from "./lib/tema.js";
import { iniciarCopia } from "./lib/copia.js";
import { iniciarSync } from "./lib/sync.js";
import { iniciarAnadir, abrirAnadir, actualizarSelects } from "./anadir.js";
import horizonte from "./views/horizonte.js";
import calendario from "./views/calendario.js";
import examenes from "./views/examenes.js";
import cargaSemanas from "./views/carga-semanas.js";
import repaso, { repasoResumen } from "./views/repaso.js";
import horas from "./views/horas.js";
import notas from "./views/notas.js";
import { asignaturas } from "./views/asignaturas.js";
import apuntes from "./views/apuntes.js";
import grafo from "./views/grafo.js";
import papelera from "./views/papelera.js";
import resumen from "./views/resumen.js";
import microobjetivos from "./views/microobjetivos.js";
import foco from "./views/foco.js";
import vence from "./views/vence.js";
import hoja from "./views/hoja.js";
import periodo from "./views/periodo.js";
import examenesPrevios from "./views/examenes-previos.js";

// Rutas: título de la cabecera y secciones que se pintan, en orden
const RUTAS = {
  hoy: { titulo: null, vistas: [resumen, vence, microobjetivos, foco, horizonte, repasoResumen] },
  calendario: { titulo: "Calendario y fechas", vistas: [calendario, cargaSemanas, examenes] },
  repaso: { titulo: "Repaso", vistas: [repaso] },
  temas: { titulo: "Asignaturas y temas", vistas: [asignaturas, apuntes] },
  anteriores: { titulo: "Exámenes anteriores", vistas: [examenesPrevios] },
  horas: { titulo: "Horas", vistas: [horas, periodo] },
  notas: { titulo: "Notas", vistas: [notas] },
  grafo: { titulo: "Grafo", vistas: [grafo] },
  papelera: { titulo: "Papelera", vistas: [papelera] },
  hoja: { titulo: "Hoja de repaso", vistas: [hoja] },
  conectar: { titulo: "Conectar este dispositivo", vistas: [], sinDatos: true }, // se pinta aparte (pintarConectar): no necesita datos
};
// Enlaces antiguos (#horizonte, #examenes…) siguen funcionando: llevan a la ruta que ahora los contiene
const ANTIGUAS = { horizonte: "hoy", calendario: "calendario", examenes: "calendario", repaso: "repaso", horas: "horas", notas: "notas", asignaturas: "temas", apuntes: "temas", grafo: "grafo", papelera: "papelera" };

function rutaActual() {
  const h = location.hash.replace(/^#\/?/, "");
  if (Object.hasOwn(RUTAS, h)) return h;
  return ANTIGUAS[h] || "hoy";
}

const AVISO_EJEMPLO = "dbt.ocultarEjemplo";
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento: no se recuerda */ } };

// «Añadir» según la vista: [texto del botón, pestaña que abre]. Las rutas que no están aquí (hoy, grafo, papelera) abren el cuadro en la última pestaña usada.
const ANADIR_RUTA = { temas: ["Añadir asignatura", "asignatura"], calendario: ["Añadir fecha", "examen"], repaso: ["Añadir pregunta", "pregunta"], horas: ["Añadir sesión", "sesion"], notas: ["Añadir calificación", "calificacion"] };
// Sin asignaturas, «Añadir» abre siempre Asignatura (anadir.js): el botón lo dice en vez de prometer otra pestaña
const CREAR_ASIGNATURA = ["Crear asignatura", "asignatura"];
// Vistas donde el aviso «Empieza creando…» no aporta nada (no hay nada que rellenar aún)
const SIN_AVISO_VACIO = ["papelera", "grafo"];
function botonAnadir(ruta, d) {
  const c = d && !d.asignaturas.length ? CREAR_ASIGNATURA : ANADIR_RUTA[ruta];
  // Siempre un botón directo (nunca un menú): sin pestaña propia en esta vista, abre el cuadro en la última pestaña usada
  return el("button", { type: "button", class: "btn", "data-abrir": c ? c[1] : "" }, ico("plus"), c ? c[0] : "Añadir");
}
// Atajo para apuntar una sesión de estudio (abre el cuadro Añadir en Sesión)
export const botonSesion = (clase) => el("button", { type: "button", class: clase, "data-abrir": "sesion" }, ico("clock"), "Apuntar sesión");

function cabecera(d, { lunes, domingo }, ruta) {
  const nodos = [];
  const f = mayus(new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }));
  const titulo = RUTAS[ruta].titulo;
  // Sin asignaturas el único botón principal es el del aviso; en Papelera y Grafo, sin aviso, el de la cabecera
  const aviso = !d.asignaturas.length && !SIN_AVISO_VACIO.includes(ruta);
  nodos.push(el("header", { class: "cab" },
    el("div", {}, el("h1", { tabindex: "-1" }, titulo || f), el("p", { class: "sub" }, titulo ? f + " · semana del " + corta(lunes) + " al " + corta(domingo) : "Semana del " + corta(lunes) + " al " + corta(domingo))),
    aviso ? null : botonAnadir(ruta, d)));
  if (aviso) nodos.push(el("div", { class: "cta" }, el("div", {}, el("b", {}, "Empieza creando tu primera asignatura"), el("p", { class: "muted" }, "Después añade sus temas, sube los archivos y apunta las fechas de examen.")),
    el("button", { type: "button", class: "btn", "data-abrir": "asignatura" }, "Crear asignatura")));
  const hayEjemplo = [...d.asignaturas, ...d.temas, ...d.examenes, ...d.sesiones, ...d.notas, ...d.repaso].some((n) => n.ejemplo === true);
  if (hayEjemplo && leer(AVISO_EJEMPLO) !== "1") {
    const ocultar = el("button", { type: "button", class: "btn-mini" }, "Ocultar");
    const av = el("p", { class: "aviso" }, el("span", {}, "Hay datos de ejemplo (notas con ejemplo: true). Bórralos cuando metas los tuyos."), ocultar);
    ocultar.addEventListener("click", () => { guardar(AVISO_EJEMPLO, "1"); av.remove(); document.querySelector("#app h1")?.focus({ preventScroll: true }); }); // el botón desaparece: el foco pasa al título
    nodos.push(av);
  }
  if (d.errores.length) nodos.push(el("p", { class: "aviso error" }, "No se han podido leer: " + d.errores.join(" · ")));
  return nodos;
}

// Marca el enlace de la ruta activa y pone el número de preguntas por repasar en el menú
function pintarMenu(ruta, d, ctx) {
  for (const a of document.querySelectorAll("[data-ruta]")) { if (a.dataset.ruta === ruta) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
  const nav = document.querySelector(".nav-anadir"), conFoco = nav?.contains(document.activeElement); // el repintado reconstruye los botones: se devuelve el foco al primero
  nav?.replaceChildren(botonAnadir(ruta, d), ...(d && d.asignaturas.length ? [botonSesion("btn-sec")] : []));
  if (conFoco) nav.querySelector("button")?.focus({ preventScroll: true });
  const mas = document.querySelector(".mas-btn");
  mas?.classList.toggle("activo", ["anteriores", "horas", "notas", "grafo", "papelera", "conectar"].includes(ruta));
  const n = d ? d.repaso.filter((p) => p.tipo === "pregunta" && p.proximo_repaso && p.proximo_repaso <= ctx.hoy).length : 0;
  for (const c of document.querySelectorAll("[data-cuenta-repaso]")) { c.textContent = n; c.hidden = !n; c.setAttribute("aria-label", n + (n === 1 ? " pregunta por repasar" : " preguntas por repasar")); }
}

let ultimos = null, rutaPintada = null, desfasados = false; // desfasados: se ignoró un «cambio» por escritura propia; los datos en memoria pueden estar viejos
// Pantalla Conectar: cabecera con su título y el formulario; sin datos ni botón «Añadir»
function pintarConectar() {
  const app = document.getElementById("app");
  app.replaceChildren(el("header", { class: "cab" }, el("div", {}, el("h1", { tabindex: "-1" }, RUTAS.conectar.titulo))), conectar());
  document.title = RUTAS.conectar.titulo + " · DashBoardTelco";
  pintarMenu("conectar", null, null);
  nombrarIconos(app);
  rutaPintada = "conectar";
}
// Lleva a #/conectar con el motivo (sin conexión guardada o token rechazado); los datos en memoria ya no valen
// Idempotente: un mismo 401 llega dos veces (evento «dbt:conectar» del envoltorio de api.js y el catch de cargar). El motivo se
// guarda en conexion.js y no se borra al pintarlo, así el repintado del hashchange pendiente lo sigue mostrando.
function irAConectar(mensaje) {
  ultimos = null;
  ponerEstado(mensaje, true);
  if (mensaje) fijarMotivo(mensaje);
  if (rutaActual() !== "conectar") location.hash = "#/conectar"; // el hashchange pinta la pantalla
  else if (rutaPintada !== "conectar" || mensaje) pintarConectar();
}

function pintar(d) {
  if (RUTAS[rutaActual()].sinDatos) return pintarConectar();
  const ctx = contexto(d), ruta = rutaActual();
  const app = document.getElementById("app");
  const antes = guardarEstado(app, rutaPintada); // el repintado reconstruye todo: se devuelve lo que el usuario tenía a medias (lib/repintado.js)
  app.replaceChildren(...cabecera(d, ctx, ruta), ...RUTAS[ruta].vistas.map((v) => v(d, ctx)));
  document.title = (RUTAS[ruta].titulo || "Hoy") + " · DashBoardTelco";
  pintarMenu(ruta, d, ctx);
  actualizarSelects(d);
  // Sin asignaturas, los botones de «crear…» de cada sección vacía sobran: todos llevarían a lo mismo que el botón principal
  if (!d.asignaturas.length) for (const b of app.querySelectorAll(".vacio [data-abrir], .muted [data-abrir]")) b.remove();
  nombrarIconos(app);
  restaurarEstado(app, ruta, antes);
  rutaPintada = ruta;
}

const estado = document.getElementById("estado"), estadoError = document.getElementById("estado-error");
// #estado no es una región viva (cada recarga por SSE la cambia y no debe anunciarse); solo los errores se anuncian, en #estado-error
function ponerEstado(texto, error = false) { estado.textContent = texto; estadoError.textContent = error ? texto : ""; }
// Nunca dos cargas a la vez (sondeo rápido, panel, «dbt:escrito»…): si llega otra mientras hay una en curso, se repite al acabar
let cargando = null, otraCarga = false;
function cargar() {
  if (cargando) { otraCarga = true; return cargando; }
  cargando = (async () => { do { otraCarga = false; await cargarYa(); } while (otraCarga); })().finally(() => { cargando = null; });
  return cargando;
}
async function cargarYa() {
  try {
    desfasados = false;
    ultimos = await leerDatos();
    pintar(ultimos);
    ponerEstado("Actualizado a las " + new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }));
  } catch (e) {
    if (hayQueConectar(e)) return irAConectar(e.message);
    ponerEstado("Error: " + e.message, true);
    // Web remota sin datos aún (p. ej. «El panel se está preparando en GitHub…»): el motivo también en el contenido, no solo en el menú
    if (modoRemoto() && !ultimos && !RUTAS[rutaActual()].sinDatos) document.getElementById("app").replaceChildren(el("p", { class: e.estado === 503 ? "aviso" : "aviso error", role: "status" }, e.message));
  }
}

// Cambio de vista: se pinta con los datos que ya hay, sin volver a pedirlos
window.addEventListener("hashchange", async () => {
  if (location.hash === "#anadir") return; // lo abre anadir.js
  cerrarMas();
  if (!RUTAS[rutaActual()].sinDatos) fijarMotivo(""); // al ir a otra vista, el motivo de la última visita a Conectar ya no vale
  if (RUTAS[rutaActual()].sinDatos) pintarConectar();
  else if (desfasados) await cargar(); // tras una escritura propia sin repintar, al cambiar de vista se piden los datos al día
  else if (ultimos) pintar(ultimos);
  else if (modoRemoto()) await cargar(); // remota recién conectada (o tras un fallo): se piden los datos
  if (ultimos || RUTAS[rutaActual()].sinDatos) { window.scrollTo(0, 0); document.querySelector("#app h1")?.focus({ preventScroll: true }); } // el foco sigue al cambio de vista y el lector anuncia el título nuevo
  const id = location.hash.replace(/^#\/?/, "");
  if (ANTIGUAS[id] && id !== ANTIGUAS[id]) document.getElementById(id)?.scrollIntoView(); // p. ej. #examenes dentro de Calendario
});

// «Más» en la barra inferior del móvil
const masBtn = document.querySelector(".mas-btn"), masMenu = document.getElementById("mas-menu");
function cerrarMas() { masMenu.hidden = true; masBtn.setAttribute("aria-expanded", "false"); }
masBtn.addEventListener("click", () => { const abrir = masMenu.hidden; masMenu.hidden = !abrir; masBtn.setAttribute("aria-expanded", String(abrir)); if (abrir) masMenu.querySelector("a")?.focus(); });
masMenu.addEventListener("keydown", (e) => { if (e.key === "Escape") { cerrarMas(); masBtn.focus(); } });
document.addEventListener("click", (e) => { if (!masMenu.hidden && !e.target.closest(".mas-menu, .mas-btn")) cerrarMas(); });

iniciarTema();
// «Saltar al contenido»: lleva el foco a <main> sin cambiar la ruta (un #ancla normal dispararía hashchange)
document.querySelector(".saltar").addEventListener("click", (e) => { e.preventDefault(); document.getElementById("contenido").focus(); });
iniciarAnadir();
if (!modoRemoto()) { iniciarCopia(); iniciarSync(); } // los registros de la copia y de la sincronización están en el PC
pintarMenu(rutaActual(), null, null);
if (location.hash === "#anadir") cargar().then(() => abrirAnadir()); else cargar();
if (modoRemoto()) iniciarRemoto(); else iniciarSSE();

function iniciarSSE() {
  const ev = new EventSource("/api/events");
  // «cambio» = cambiaron las notas; otros avisos (p. ej. «grafo») los escucha cada vista como evento dbt:<tipo>
  ev.onmessage = (e) => { if (e.data === "cambio") { if (escrituraPropiaReciente()) desfasados = true; else cargar(); } else window.dispatchEvent(new CustomEvent("dbt:" + e.data)); };
  ev.onopen = () => { if (estado.textContent.startsWith("Sin conexión")) cargar(); }; // al volver el servidor
  ev.onerror = () => { ponerEstado("Sin conexión con el servidor. ¿Está arrancado?", true); };
}

// Web remota: sin SSE. Al volver a la pestaña y cada 60 s con ella visible se mira meta.json del panel; si cambió el commit, se recarga.
// Además, cada 10 s (y al volver a la pestaña) se mira la punta de main (comprobarMain, con ETag): si otro dispositivo cambió notas,
// se repintan ya con la superposición ajena, sin esperar al panel. Sin nada en segundo plano: con la pestaña oculta no se pregunta.
function iniciarRemoto() {
  for (const n of document.querySelectorAll("[data-solo-remoto]")) n.hidden = false; // enlace «Conectar» del menú
  let sondeando = false;
  const sondear = async () => {
    if (document.visibilityState !== "visible" || sondeando || RUTAS[rutaActual()].sinDatos) return;
    sondeando = true;
    try {
      if (!ultimos) await cargar(); // aún sin datos (p. ej. el panel se estaba preparando): se vuelve a intentar
      else if (await comprobarPanel()) { await cargar(); window.dispatchEvent(new CustomEvent("dbt:grafo")); }
    }
    catch (e) { if (!hayQueConectar(e)) ponerEstado("Sin conexión con GitHub: " + e.message, true); } // el 401 ya lo lleva «dbt:conectar»
    finally { sondeando = false; }
  };
  // Errores: 401 lo lleva «dbt:conectar»; límites y red los absorbe comprobarMain (pausa y queda el sondeo de 60 s)
  const rapido = async () => {
    if (document.visibilityState !== "visible" || sondeando || !ultimos || RUTAS[rutaActual()].sinDatos) return;
    sondeando = true;
    try { if (await comprobarMain()) await cargar(); } // cargar repinta conservando foco y formularios (lib/repintado.js)
    catch { /* el 401 ya lo lleva «dbt:conectar» */ }
    finally { sondeando = false; }
  };
  setInterval(sondear, 60000);
  setInterval(rapido, 10000);
  document.addEventListener("visibilitychange", async () => { await sondear(); await rapido(); });
  // Escritura propia: la superposición ya la refleja; se repinta (o, con `local`, la vista ya lo hizo y solo se marcan desfasados)
  window.addEventListener("dbt:escrito", async (e) => {
    if (e.detail?.local) desfasados = true; else await cargar();
    ponerEstado("Guardado. El panel se actualizará en un minuto.");
  });
  window.addEventListener("dbt:conectar", (e) => irAConectar(e.detail?.mensaje || ""));
  window.addEventListener("dbt:conexion", () => { ultimos = null; desfasados = false; ponerEstado(""); }); // conectado o desconectado en #/conectar
}
