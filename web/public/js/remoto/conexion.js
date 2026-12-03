// Conexión de este dispositivo con el repositorio de notas (web remota): { repo, token } en localStorage («dbt.remoto.conexion»).
// El token solo se envía a api.github.com (remoto/github.js). Sin dependencias, para que la web local no cargue nada más.
const CLAVE = "dbt.remoto.conexion";
// La misma clave que CLAVE_SUPERPUESTAS de remoto/almacen-github.js (lo comprueba test/remoto-api.test.js); se copia para no
// cargar el núcleo solo por una constante.
export const CLAVE_SUPERPUESTAS = "dbt.remoto.superpuestas";
// Cambios de otros dispositivos aún no reflejados en el panel (sondeo rápido de remoto/adaptador.js)
export const CLAVE_AJENAS = "dbt.remoto.ajenas";

export function leerConexion() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) || "null");
    return v && typeof v.repo === "string" && typeof v.token === "string" && v.repo && v.token ? { repo: v.repo, token: v.token } : null;
  } catch { return null; }
}

// Lanza si el navegador no deja guardar (modo privado estricto): quien llama lo dice en pantalla
export function guardarConexion({ repo, token }) {
  localStorage.setItem(CLAVE, JSON.stringify({ repo, token }));
}

// Motivo por el que app.js trajo a #/conectar (p. ej. token rechazado). Solo en memoria. Leerlo no lo borra: la pantalla puede
// repintarse varias veces seguidas (redirección + hashchange) y debe seguir diciendo por qué. Se borra al conectar, al
// desconectar o al ir a otra vista.
let motivo = "";
export const fijarMotivo = (texto) => { motivo = texto || ""; };
export const motivoConexion = () => motivo;

// Borra el token, los cambios propios pendientes de este dispositivo y los ajenos ya leídos
export function olvidarConexion() {
  for (const k of [CLAVE, CLAVE_SUPERPUESTAS, CLAVE_AJENAS]) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento: no había nada */ } }
}
