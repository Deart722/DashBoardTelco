// Carga defensiva de `estadoNota` (U1, lib/nota.js). Si el módulo aún no existe o falla, vale null y el criterio
// «nota necesaria» del semáforo (riesgo.js) queda desactivado: nada se rompe.
export const estadoNota = await import("./nota.js").then((m) => (typeof m.estadoNota === "function" ? m.estadoNota : null), () => null);
