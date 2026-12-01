// Error de nota con estado HTTP: lo comparten el servidor (Node) y el navegador.
export class ErrorNota extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

export const CAMBIO = "La nota cambió; recarga.";
