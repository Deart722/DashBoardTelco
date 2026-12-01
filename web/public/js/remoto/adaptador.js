// Adaptador remoto de lib/api.js (web en GitHub Pages): las mismas lecturas y escrituras que el servidor local, pero leyendo los
// JSON del panel (rama «panel» del repositorio de notas) y escribiendo con las operaciones del núcleo sobre AlmacenGitHub.
// api.js lo carga con import() solo fuera de casa: la web local no lo descarga.
//
// - Sin conexión guardada o con el token rechazado: ErrorNota 401 (app.js lleva entonces a #/conectar).
// - Sin panel (la rama aún no existe o le faltan meta.json/datos.json): ErrorNota 503 con PANEL_PREPARANDO.
// - Lo que necesita el disco del PC (procesar, importar, subir, asignar, PDF, raw/…): ErrorNota 400 con SOLO_CASA.
// El panel se guarda en memoria hasta que comprobarPanel() ve otro meta.commit. El almacén se crea en cada llamada con el panel
// vigente (y los datos del modo «Ver archivo» si está activo), así la superposición siempre se compara con el panel recién leído.
import { ErrorNota } from "../nucleo/error.js";
import * as operaciones from "../nucleo/operaciones.js";
import { leerPapelera as listaPapelera, rutaNota } from "../nucleo/almacen.js";
import { separar } from "../nucleo/frontmatter.js";
import { crearClienteGitHub } from "./github.js";
import { crearAlmacenGitHub } from "./almacen-github.js";
import { leerConexion } from "./conexion.js";

export const SOLO_CASA = "Solo disponible en casa, con el PC.";
export const PANEL_PREPARANDO = "El panel se está preparando en GitHub; vuelve a intentarlo en un par de minutos.";
export const SIN_CONEXION = "Este dispositivo no está conectado a tu repositorio de notas. Conéctalo para ver tus datos.";
// Ruta de /api/<ruta> -> operación del núcleo (las mismas que llama el servidor local); cualquier otra ruta es solo de casa
export const RUTAS_REMOTAS = {
  "editar": "editar", "repaso/responder": "responderPregunta", "plan/marcar": "marcarPlan", "plan/tarea": "tareaPlan",
  "ejercicio/marcar": "marcarEjercicio", "entregable/anadir": "entregable", "quitar-archivo": "quitarArchivo", "archivar": "archivar",
  "eliminar": "eliminar", "restaurar": "restaurar", "papelera/borrar": "borrarDePapelera", "papelera/vaciar": "vaciarPapelera",
  "asignatura": "asignatura", "tema": "tema", "examen": "examen", "pregunta": "pregunta", "sesion": "sesion", "calificacion": "calificacion",
};
const TAM_PAPELERA = 50; // como /api/papelera

// { clave, cliente, panel: Promise<{ commit, datos, archivo, papelera, grafo, raw, fichas }> | null }
let estado = null;

export function reiniciar() { estado = null; }

function conexion() {
  const c = leerConexion();
  if (!c) throw new ErrorNota(401, SIN_CONEXION);
  const clave = c.repo + "\n" + c.token;
  if (!estado || estado.clave !== clave) {
    // fetch se busca en cada llamada (las pruebas lo cambian) y sin «this» de otro objeto
    estado = { clave, cliente: crearClienteGitHub({ repo: c.repo, token: c.token, fetch: (...a) => globalThis.fetch(...a) }), panel: null };
  }
  return estado;
}

async function leerPanelCompleto(cliente) {
  const [meta, datos, papelera, grafo, raw] = await Promise.all(["meta.json", "datos.json", "papelera.json", "grafo.json", "raw.json"].map((n) => cliente.leerPanel(n)));
  if (!meta || !datos) throw new ErrorNota(503, PANEL_PREPARANDO);
  return { commit: meta.commit ?? null, datos, archivo: null, papelera: Array.isArray(papelera) ? papelera : [], grafo: grafo || { existe: false, nodos: [], enlaces: [] }, raw: Array.isArray(raw) ? raw : [], fichas: null };
}

async function panel() {
  const e = conexion();
  if (!e.panel) {
    const p = leerPanelCompleto(e.cliente);
    e.panel = p;
    p.catch(() => { if (e.panel === p) e.panel = null; }); // un fallo no se queda guardado: el siguiente intento vuelve a pedirlo
  }
  return { cliente: e.cliente, p: await e.panel };
}

// Datos del modo pedido: datos.json o, con «Ver archivo», datos-archivo.json (se pide la primera vez que hace falta)
async function datosDe(cliente, p, archivo) {
  if (!archivo) return p.datos;
  if (!p.archivo) {
    const d = await cliente.leerPanel("datos-archivo.json");
    if (!d) throw new ErrorNota(503, PANEL_PREPARANDO);
    p.archivo = d;
  }
  return p.archivo;
}

async function almacen({ archivo = false } = {}) {
  const { cliente, p } = await panel();
  const datos = await datosDe(cliente, p, archivo);
  return { p, datos, a: crearAlmacenGitHub({ cliente, datos, grafo: p.grafo, papelera: p.papelera, raw: p.raw }) };
}

// ---------- Lecturas ----------

export async function leerDatos({ archivo = false } = {}) {
  const { p, datos, a } = await almacen({ archivo });
  return casillasAlDia(a.superponer(structuredClone(datos), p.papelera)); // copia: las vistas pueden modificar lo que reciben
}

// La superposición reinterpreta la nota escrita (t.ejercicios al día) pero conserva los agregados del panel, y las vistas pintan las
// casillas de t.recursos.ejercicios (ejercicios con sus enlaces resueltos). Se rehace esa lista desde t.ejercicios, con los enlaces
// resueltos del panel del ejercicio del mismo texto (uno nuevo, sin enlaces resueltos hasta que se rehaga el panel).
function casillasAlDia(d) {
  for (const t of d.temas || []) {
    if (!Array.isArray(t.ejercicios) || !Array.isArray(t.recursos?.ejercicios)) continue;
    const previos = t.recursos.ejercicios;
    t.recursos.ejercicios = t.ejercicios.map((e) => ({ ...e, recursos: previos.find((x) => x.texto === e.texto)?.recursos || [] }));
  }
  return d;
}

export async function leerFicha(nombre) {
  const { cliente, p } = await panel();
  if (!p.fichas) p.fichas = (await cliente.leerPanel("fichas.json")) || {};
  if (!Object.hasOwn(p.fichas, nombre)) throw new ErrorNota(404, "No existe la ficha.");
  return { archivo: nombre, ejercicios: structuredClone(p.fichas[nombre]) };
}

export async function leerPapelera(pagina = 0, { archivo = false } = {}) {
  const { a } = await almacen({ archivo });
  const todas = await listaPapelera(a);
  const paginas = Math.max(1, Math.ceil(todas.length / TAM_PAPELERA)), n = Math.min(Math.max(0, Math.floor(Number(pagina)) || 0), paginas - 1);
  return { total: todas.length, pagina: n, paginas, tam: TAM_PAPELERA, items: todas.slice(n * TAM_PAPELERA, (n + 1) * TAM_PAPELERA) };
}

// Grafo de enlaces del panel; el de graphify vive en el PC
export async function leerGrafo(fuente = "enlaces") {
  if (fuente === "graphify") return { existe: false, error: "El grafo de graphify está en el PC. " + SOLO_CASA };
  const { p } = await panel();
  return structuredClone(p.grafo);
}

// Como GET /api/nota: frontmatter actual y versión (sha) para el formulario de edición
export async function leerNota(carpeta, archivo, opciones) {
  const { a } = await almacen(opciones);
  const { texto, version } = await a.leer(rutaNota(carpeta, archivo));
  return { ok: true, fm: separar(texto).fm, mtime: version };
}

// Como GET /api/enlazan: notas que enlazan a esta (según el grafo del panel)
export async function leerEnlazan(carpeta, archivo, opciones) {
  const { a } = await almacen(opciones);
  const rel = rutaNota(carpeta, archivo);
  await a.leer(rel); // 404 si no existe
  const notas = await a.enlazanA(rel);
  return { ok: true, n: notas.length, notas };
}

export async function leerRaw() { throw new ErrorNota(400, SOLO_CASA); }

// ---------- Escrituras ----------

export async function enviarJSON(ruta, datos, opciones) {
  if (!Object.hasOwn(RUTAS_REMOTAS, ruta)) throw new ErrorNota(400, SOLO_CASA);
  const { a } = await almacen(opciones);
  return operaciones[RUTAS_REMOTAS[ruta]](a, datos);
}

// ---------- Sondeo ----------

// true si el panel publicado ya no es el que hay en memoria (se descarta y la próxima lectura trae el nuevo).
// Sin panel en memoria no hay nada que comparar: false.
export async function comprobarPanel() {
  const e = estado;
  if (!e || !e.panel) return false;
  let p;
  try { p = await e.panel; } catch { return false; }
  const meta = await e.cliente.leerPanel("meta.json");
  if (!meta || (meta.commit ?? null) === p.commit) return false;
  if (estado === e) e.panel = null;
  return true;
}

// Prueba unas credenciales antes de guardarlas: true si hay panel, false si el repositorio responde pero el panel aún no existe.
// Token rechazado: ErrorNota 401; repositorio inexistente o sin acceso: ErrorNota 404; sin red: ErrorNota 0.
export async function probarConexion({ repo, token }) {
  const c = crearClienteGitHub({ repo, token, fetch: (...a) => globalThis.fetch(...a) });
  const meta = await c.leerPanel("meta.json");
  if (meta) return true;
  // Sin meta.json: GitHub responde 404 igual si falta el panel que si falta el repositorio; se pregunta por el repositorio
  let r;
  try { r = await globalThis.fetch("https://api.github.com/repos/" + repo, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } }); }
  catch { throw new ErrorNota(0, "No hay conexión con GitHub. Comprueba la conexión e inténtalo de nuevo."); }
  if (r.status === 404) throw new ErrorNota(404, "No se encuentra el repositorio «" + repo + "» o el token no tiene acceso a él. Revisa el nombre y los permisos del token.");
  if (!r.ok) throw new ErrorNota(r.status, "GitHub respondió " + r.status + " al comprobar el repositorio.");
  return false;
}
