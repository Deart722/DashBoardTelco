// Comunicación con el servidor.
// /api/data lleva ETag: si no cambió, el servidor responde 304 sin cuerpo y se reutiliza el texto anterior (se vuelve a interpretar, así
// cada llamada devuelve un objeto nuevo que las vistas pueden modificar sin ensuciar el siguiente).
// «Ver archivo» (Temas): con el modo activo se pide `?archivo=1` y llegan también los cursos archivados. El modo vive en sessionStorage (por pestaña);
// el ETag del servidor distingue ambos cuerpos y, al cambiar de modo, se descarta el texto guardado.
let etagDatos = null, textoDatos = null, modoDatos = false;
try { modoDatos = sessionStorage.getItem("dbt.archivo") === "1"; } catch { /* sin almacenamiento: solo en memoria */ }
export const verArchivo = () => modoDatos;
export function fijarArchivo(v) {
  modoDatos = !!v; etagDatos = null; textoDatos = null;
  try { sessionStorage.setItem("dbt.archivo", v ? "1" : "0"); } catch { /* sin almacenamiento */ }
}
export async function leerDatos() {
  const archivo = modoDatos;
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
export const leerFicha = (archivo) => leerJSON("/api/ficha?archivo=" + encodeURIComponent(archivo));
export const leerRaw = () => leerJSON("/api/raw");
export const leerPapelera = (pagina = 0) => leerJSON("/api/papelera?pagina=" + pagina);

// Escrituras: llevan la cabecera X-DBT que exige el servidor; devuelven el mensaje o lanzan un error legible
// Escritura propia: con `local: true` el que llama actualiza su pantalla él mismo, así que el aviso SSE «cambio» que esta escritura provoca
// no hace falta repintar (app.js lo ignora si llega en menos de 1 s: `escrituraPropiaReciente`). Sin `local`, todo sigue igual.
let ultimaPropia = 0;
export const escrituraPropiaReciente = () => Date.now() - ultimaPropia < 1000;
export async function enviar(url, { local, ...opciones }) {
  let r;
  try { r = await fetch(url, { method: "POST", ...opciones, headers: { "X-DBT": "1", ...(opciones.headers || {}) } }); }
  catch { throw new Error("No hay conexión con el servidor. Comprueba que «node server.js» sigue en marcha."); }
  const j = await r.json().catch(() => null);
  if (!j) throw new Error(r.status === 405 || r.status === 404 ? "El servidor en marcha es una versión antigua. Ciérralo con Ctrl+C y vuelve a ejecutar «node server.js» en DashBoardTelco/web/server." : "El servidor respondió con un error " + r.status + " sin detalles. Mira la ventana donde corre node server.js.");
  if (!r.ok || !j.ok) throw new Error(j.error || "Error " + r.status);
  if (local) ultimaPropia = Date.now();
  return j.mensaje;
}
export const enviarJSON = (ruta, datos, { local = false } = {}) => enviar("/api/" + ruta, { local, headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
