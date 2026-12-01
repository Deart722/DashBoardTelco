// Edición desde la web: marcar y añadir tareas del plan semanal, editar el frontmatter, quitar enlaces a archivos y eliminar notas.
// La lógica vive en public/js/nucleo/operaciones.js (compartida con el navegador) y aquí se ejecuta sobre el disco (almacenDisco).
// Reglas: eliminar = mover a DashBoardTelco/papelera/; solo se borra del disco desde la Papelera (una nota o vaciarla, con confirmación),
// nunca se toca raw/,
// y si la nota cambió desde que la web la leyó, se responde 409 sin escribir.
const { responder, errorHttp, leerJSON } = require("../lib/http");
const { almacenDisco } = require("../lib/almacen-disco");
const operaciones = require("../../public/js/nucleo/operaciones.js");
const { rutaNota } = require("../../public/js/nucleo/almacen.js");
const { separar, reescribir } = require("../../public/js/nucleo/frontmatter.js");
const { CAMBIO } = require("../../public/js/nucleo/error.js");

// GET /api/nota?carpeta=&archivo= : frontmatter actual y mtime, para el formulario de edición
async function leer(req, res, url) {
  try {
    const { texto, version } = await almacenDisco.leer(rutaNota(url.searchParams.get("carpeta"), url.searchParams.get("archivo")));
    responder(res, 200, { ok: true, fm: separar(texto).fm, mtime: version });
  } catch (e) { errorHttp(res, e); }
}

// GET /api/enlazan?carpeta=&archivo= : notas (fuera de la propia) que enlazan a esta, para avisar antes de eliminarla
async function enlazan(req, res, url) {
  try {
    const rel = rutaNota(url.searchParams.get("carpeta"), url.searchParams.get("archivo"));
    await almacenDisco.leer(rel); // 404 si no existe
    const notas = await almacenDisco.enlazanA(rel);
    responder(res, 200, { ok: true, n: notas.length, notas });
  } catch (e) { errorHttp(res, e); }
}

// «escritura: true» hace que el router exija origen local y cabecera X-DBT; el resultado es el mensaje para la web
const json = (fn) => async (req) => fn(await leerJSON(req));
const op = (nombre) => json((b) => operaciones[nombre](almacenDisco, b));
module.exports = [
  { metodo: "GET", ruta: "/api/nota", manejar: leer },
  { metodo: "GET", ruta: "/api/enlazan", manejar: enlazan },
  { metodo: "POST", ruta: "/api/editar", escritura: true, manejar: op("editar") },
  { metodo: "POST", ruta: "/api/quitar-archivo", escritura: true, manejar: op("quitarArchivo") },
  { metodo: "POST", ruta: "/api/archivar", escritura: true, manejar: op("archivar") },
  { metodo: "POST", ruta: "/api/eliminar", escritura: true, manejar: op("eliminar") },
  { metodo: "POST", ruta: "/api/plan/marcar", escritura: true, manejar: op("marcarPlan") },
  { metodo: "POST", ruta: "/api/plan/tarea", escritura: true, manejar: op("tareaPlan") },
  { metodo: "POST", ruta: "/api/repaso/responder", escritura: true, manejar: op("responderPregunta") },
  { metodo: "POST", ruta: "/api/restaurar", escritura: true, manejar: op("restaurar") },
  { metodo: "POST", ruta: "/api/papelera/borrar", escritura: true, manejar: op("borrarDePapelera") },
  { metodo: "POST", ruta: "/api/papelera/vaciar", escritura: true, manejar: op("vaciarPapelera") },
  { metodo: "POST", ruta: "/api/ejercicio/marcar", escritura: true, manejar: op("marcarEjercicio") },
  { metodo: "POST", ruta: "/api/entregable/anadir", escritura: true, manejar: op("entregable") },
];
// Compatibilidad (pruebas); el router solo usa el array
module.exports.reescribir = reescribir;
module.exports.calcularRepaso = operaciones.calcularRepaso;
module.exports.CAMBIO = CAMBIO;
