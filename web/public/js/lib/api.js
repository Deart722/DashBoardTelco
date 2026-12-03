// Comunicación con el servidor.
// /api/data lleva ETag: si no cambió, el servidor responde 304 sin cuerpo y se reutiliza el texto anterior (se vuelve a interpretar, así
// cada llamada devuelve un objeto nuevo que las vistas pueden modificar sin ensuciar el siguiente).
// «Ver archivo» (Temas): con el modo activo se pide `?archivo=1` y llegan también los cursos archivados. El modo vive en sessionStorage (por pestaña);
// el ETag del servidor distingue ambos cuerpos y, al cambiar de modo, se descarta el texto guardado.
//
// Modo remoto (la web servida desde cualquier origen que no sea localhost ni 127.0.0.1, p. ej. GitHub Pages): las mismas funciones
// leen el panel publicado en GitHub y escriben con las operaciones del núcleo (remoto/adaptador.js, que solo se carga entonces).
// Lo que necesita el disco del PC lanza ErrorNota 400 «Solo disponible en casa, con el PC.». Sin SSE: app.js sondea comprobarPanel().
import { ErrorNota } from "../nucleo/error.js";

const SOLO_CASA = "Solo disponible en casa, con el PC.";
export const modoRemoto = () => { const h = globalThis.location?.hostname; return h !== undefined && h !== "localhost" && h !== "127.0.0.1"; };
// Funciones que solo existen con el servidor del PC (procesar, importar, subir, asignar, PDF, copia, graphify)
export const soloCasa = () => modoRemoto();
// Error que debe llevar a la pantalla Conectar: sin conexión guardada o con el token rechazado (ErrorNota 401 en remoto)
export const hayQueConectar = (e) => modoRemoto() && e?.estado === 401;
// El adaptador, con cada función envuelta: un 401 en cualquier llamada avisa a app.js («dbt:conectar», que lleva a #/conectar) y se relanza
let envuelto = null;
async function remoto() {
  if (envuelto) return envuelto;
  const m = await import("../remoto/adaptador.js");
  envuelto = Object.fromEntries(Object.entries(m).map(([k, f]) => [k, typeof f !== "function" ? f : async (...a) => {
    try { return await f(...a); }
    catch (e) {
      if (hayQueConectar(e) && k !== "probarConexion" && typeof CustomEvent === "function") globalThis.dispatchEvent?.(new CustomEvent("dbt:conectar", { detail: { mensaje: e.message } }));
      throw e;
    }
  }]));
  return envuelto;
}

let etagDatos = null, textoDatos = null, modoDatos = false;
try { modoDatos = sessionStorage.getItem("dbt.archivo") === "1"; } catch { /* sin almacenamiento: solo en memoria */ }
export const verArchivo = () => modoDatos;
export function fijarArchivo(v) {
  modoDatos = !!v; etagDatos = null; textoDatos = null;
  try { sessionStorage.setItem("dbt.archivo", v ? "1" : "0"); } catch { /* sin almacenamiento */ }
}
export async function leerDatos() {
  const archivo = modoDatos;
  if (modoRemoto()) return (await remoto()).leerDatos({ archivo });
  const r = await fetch("/api/data" + (archivo ? "?archivo=1" : ""), etagDatos && textoDatos ? { headers: { "If-None-Match": etagDatos } } : {});
  if (r.status === 304 && textoDatos) return JSON.parse(textoDatos);
  const texto = await r.text();
  const d = JSON.parse(texto);
  etagDatos = r.headers.get("ETag"); textoDatos = etagDatos ? texto : null;
  return d;
}
// Lecturas bajo demanda (no van en /api/data): ejercicios de una ficha, listas de raw/ y papelera paginada
async function leerJSON(url) {
  const r = await fetch(url);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error((j && j.error) || "Error " + r.status);
  return j;
}
export const leerFicha = async (archivo) => (modoRemoto() ? (await remoto()).leerFicha(archivo) : leerJSON("/api/ficha?archivo=" + encodeURIComponent(archivo)));
export const leerRaw = async () => (modoRemoto() ? (await remoto()).leerRaw() : leerJSON("/api/raw"));
export const leerPapelera = async (pagina = 0) => (modoRemoto() ? (await remoto()).leerPapelera(pagina, { archivo: modoDatos }) : leerJSON("/api/papelera?pagina=" + pagina));
// Grafo («enlaces» o «graphify»): en remoto solo el de enlaces, del panel
export async function leerGrafo(fuente) {
  if (modoRemoto()) return (await remoto()).leerGrafo(fuente);
  return (await fetch("/api/grafo?fuente=" + fuente)).json();
}
// Frontmatter y versión de una nota (formulario Editar) y quién la enlaza (antes de eliminar). Devuelven el JSON tal cual ({ ok, … })
export async function leerNota(carpeta, archivo) {
  if (modoRemoto()) return (await remoto()).leerNota(carpeta, archivo, { archivo: modoDatos });
  return (await fetch("/api/nota?carpeta=" + encodeURIComponent(carpeta) + "&archivo=" + encodeURIComponent(archivo))).json();
}
export async function leerEnlazan(carpeta, archivo) {
  if (modoRemoto()) return (await remoto()).leerEnlazan(carpeta, archivo, { archivo: modoDatos });
  return (await fetch("/api/enlazan?carpeta=" + encodeURIComponent(carpeta) + "&archivo=" + encodeURIComponent(archivo))).json();
}

// Escrituras: llevan la cabecera X-DBT que exige el servidor; devuelven el mensaje o lanzan un error legible
// Escritura propia: con `local: true` el que llama actualiza su pantalla él mismo, así que el aviso SSE «cambio» que esta escritura provoca
// no hace falta repintar (app.js lo ignora si llega en menos de 1 s: `escrituraPropiaReciente`). Sin `local`, todo sigue igual.
let ultimaPropia = 0;
export const escrituraPropiaReciente = () => Date.now() - ultimaPropia < 1000;
export async function enviar(url, { local, ...opciones }) {
  if (modoRemoto()) throw new ErrorNota(400, SOLO_CASA); // subir archivos, importar…: necesitan el disco del PC
  let r;
  try { r = await fetch(url, { method: "POST", ...opciones, headers: { "X-DBT": "1", ...(opciones.headers || {}) } }); }
  catch { throw new Error("No hay conexión con el servidor. Comprueba que «node server.js» sigue en marcha."); }
  const j = await r.json().catch(() => null);
  if (!j) throw new Error(r.status === 405 || r.status === 404 ? "El servidor en marcha es una versión antigua. Ciérralo con Ctrl+C y vuelve a ejecutar «node server.js» en DashBoardTelco/web/server." : "El servidor respondió con un error " + r.status + " sin detalles. Mira la ventana donde corre node server.js.");
  if (!r.ok || !j.ok) throw new Error(j.error || "Error " + r.status);
  if (local) ultimaPropia = Date.now();
  return j.mensaje;
}
export async function enviarJSON(ruta, datos, { local = false } = {}) {
  if (!modoRemoto()) return enviar("/api/" + ruta, { local, headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
  const mensaje = await (await remoto()).enviarJSON(ruta, datos, { archivo: modoDatos });
  if (local) ultimaPropia = Date.now();
  // Sin SSE en remoto: se avisa a app.js para que repinte (o, con `local`, para que marque los datos como desfasados)
  if (typeof CustomEvent === "function") globalThis.dispatchEvent?.(new CustomEvent("dbt:escrito", { detail: { local } }));
  return mensaje;
}

// Solo remoto: sondeo del panel (true si cambió meta.commit), prueba de credenciales y olvido del panel en memoria
export const comprobarPanel = async () => (modoRemoto() ? (await remoto()).comprobarPanel() : false);
// Sondeo rápido (~10 s): true si hay cambios de otros dispositivos que pintar (remoto/adaptador.js)
export const comprobarMain = async () => (modoRemoto() ? (await remoto()).comprobarMain() : false);
export const probarConexion = async (c) => (await remoto()).probarConexion(c);
export async function reiniciarRemoto() { if (modoRemoto()) (await remoto()).reiniciar(); }
