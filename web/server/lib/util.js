// Utilidades sin estado: limpieza de textos, números y fechas. Las puras viven en el núcleo compartido con el navegador.
const path = require("node:path");
const { MAX_NOMBRE, sinProhibidos, recortar, limpio, limpioConFinal, num, ymd, corta, lunesDe } = require("../../public/js/nucleo/util.js");

// Nombre de archivo con extensión: el recorte a 80 respeta la extensión (si no, un nombre largo perdería el «.pdf»)
const limpioConExt = (s) => {
  const r = String(s ?? ""), ext = path.extname(r).toLowerCase(), cuerpo = sinProhibidos(r.slice(0, r.length - ext.length));
  return ext ? recortar(cuerpo, Math.max(1, MAX_NOMBRE - ext.length)) + ext : limpio(r);
};
// ¿La ruta queda dentro de la carpeta? Evita escapar con "..".
const dentro = (dir, ruta) => path.resolve(ruta).startsWith(path.resolve(dir) + path.sep);

module.exports = { limpio, limpioConFinal, limpioConExt, num, ymd, corta, lunesDe, dentro };
