// Zonas de solución que el visor tapa en los exámenes que traen la solución dentro. Puro, sin DOM.
// Entrada: por página, sus líneas en orden de lectura con `y` de 0 (arriba) a 1 (abajo).
// Una zona empieza en una línea que comienza por «Solución», «Solution», «Resolución» o «Respuesta» y acaba en el
// siguiente enunciado (número con punto o paréntesis, o «Ejercicio/Problema/Pregunta/Cuestión N»); si no lo hay, sigue en
// las páginas siguientes. Salida: [{ pag (desde 1), desde, hasta }].

// «Respuesta» solo sola o con «:»: «respuesta al impulso / en frecuencia» es enunciado
const ABRE = /^\s*((soluci[oó]n|solution|resoluci[oó]n)\s*[:.]?(\s|$)|respuesta\s*([:.]|$))/iu;
const CIERRA = /^\s*(\d{1,2}\s*[.)-]|(ejercicio|problema|pregunta|cuesti[oó]n)\s+\d)/iu;

export function zonasSolucion(paginas) {
  const zonas = [];
  let abierta = false;
  (paginas || []).forEach((lineas, i) => {
    const pag = i + 1;
    // Página sin texto (imagen) en mitad de una solución: se tapa entera
    if (abierta && !lineas.length) { zonas.push({ pag, desde: 0, hasta: 1 }); return; }
    let desde = 0, conTexto = false;
    for (const { y, texto } of lineas) {
      if (abierta && CIERRA.test(texto)) {
        if (conTexto) zonas.push({ pag, desde, hasta: y }); // sin ninguna línea tapada (enunciado arriba del todo) no hay zona
        abierta = false;
      }
      if (!abierta && ABRE.test(texto)) { abierta = true; desde = y; conTexto = false; }
      if (abierta) conTexto = true;
    }
    if (abierta && conTexto) zonas.push({ pag, desde, hasta: 1 });
    desde = 0;
  });
  return zonas;
}
