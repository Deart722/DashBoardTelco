// Entregables de una práctica, laboratorio o entrega (U8): casillas de la sección «## Entregables». Función pura, sin DOM.
// e.entregables: [{ hecho, texto, linea, bruto }] (lo lee el servidor). Devuelve el avance y lo que falta.
export function avanceEntregables(e) {
  const l = Array.isArray(e?.entregables) ? e.entregables : [];
  const hechos = l.filter((x) => x.hecho).length;
  return { total: l.length, hechos, faltan: l.filter((x) => !x.hecho).map((x) => x.texto), completo: l.length > 0 && hechos === l.length };
}
