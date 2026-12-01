// Interpretar notas sin acceso a disco: compartido por el servidor (require() de ESM) y el navegador.
import { separar, anadirALista } from "./frontmatter.js";

// Encabezado «## <titulo>»: se compila una vez por llamada, no por línea
const reTitulo = (titulo) => new RegExp("^##\\s+" + titulo + "\\s*$", "i");

// Texto de la sección «## <titulo>» hasta el siguiente encabezado de nivel 1 o 2
export function seccionDe(texto, titulo) {
  const re = reTitulo(titulo), l = texto.split(/\r?\n/), i = l.findIndex((x) => re.test(x.trim()));
  if (i === -1) return "";
  let j = i + 1; while (j < l.length && !/^#{1,2}\s/.test(l[j])) j++;
  return l.slice(i + 1, j).join("\n");
}

// [línea del encabezado «## <titulo>», línea donde acaba la sección (excluida)]; [-1, -1] si no existe
export function rangoSeccion(lineas, titulo) {
  const re = reTitulo(titulo), i = lineas.findIndex((x) => re.test(x.trim()));
  if (i === -1) return [-1, -1];
  let j = i + 1; while (j < lineas.length && !/^#{1,2}\s/.test(lineas[j])) j++;
  return [i, j];
}

// Añade «- [ ] <texto>» al final de la sección «## <seccion>» (la crea al final de la nota si no existe)
export function anadirCasilla(texto, seccion, linea) {
  const eol = texto.includes("\r\n") ? "\r\n" : "\n";
  const l = texto.split(/\r?\n/), item = "- [ ] " + linea, re = reTitulo(seccion);
  const i = l.findIndex((x) => re.test(x.trim()));
  if (i === -1) {
    while (l.length && l[l.length - 1].trim() === "") l.pop();
    return [...l, "", "## " + seccion, item, ""].join(eol);
  }
  let j = i + 1; while (j < l.length && !/^#{1,2}\s/.test(l[j])) j++;
  let k = j; while (k > i + 1 && l[k - 1].trim() === "") k--; // tras la última línea con texto de la sección
  l.splice(k, 0, item);
  return l.join(eol);
}
export const anadirEjercicio = (texto, linea) => anadirCasilla(texto, "Ejercicios", linea);
export const anadirArchivo = (texto, enlace) => anadirALista(texto, "archivos", enlace);

// Casillas «- [ ] …» de una sección, con su línea (desde 0) y el texto bruto para comprobar que no han cambiado al marcarlas
function casillas(lineas, titulo, soloGuion) {
  const [ini, fin] = rangoSeccion(lineas, titulo), out = [];
  const re = soloGuion ? /^\s*- \[( |x|X)\] (.*)$/ : /^\s*[-*] \[( |x|X)\] (.*)$/;
  for (let k = ini + 1; ini !== -1 && k < fin; k++) {
    const l = lineas[k].match(re);
    if (l) out.push({ hecho: l[1] !== " ", texto: l[2].trim(), linea: k, bruto: l[2] });
  }
  return out;
}

// El objeto que la web usa de cada nota. «version» es el mtime en disco o el SHA en GitHub y se guarda en «mtime».
export function interpretarNota(texto, { carpeta, archivo, version }) {
  const { fm, cuerpo } = separar(texto);
  const nota = { ...fm, archivo, mtime: version };
  const lineas = texto.split(/\r?\n/);
  if (carpeta === "examenes") {
    // Plan: solo las casillas de «## Plan semanal»; «sem» es la semana de la etiqueta [sem:: …]
    nota.plan = [];
    const [ini, fin] = rangoSeccion(lineas, "Plan semanal");
    for (let linea = ini + 1; ini !== -1 && linea < fin; linea++) {
      const l = lineas[linea].match(/^\s*- \[( |x|X)\] (.*)$/);
      if (!l) continue;
      const sem = l[2].match(/\[sem::\s*(\d{4}-\d{2}-\d{2})\]/);
      nota.plan.push({ hecho: l[1] !== " ", texto: l[2].replace(/\[sem::[^\]]*\]/, "").trim(), sem: sem ? sem[1] : null, linea, bruto: l[2] });
    }
    // Entregables (U8): casillas de «## Entregables»
    nota.entregables = casillas(lineas, "Entregables");
  }
  // Ejercicios: casillas de «## Ejercicios» del tema o de la ficha
  if (carpeta === "temas" || carpeta === "fichas") nota.ejercicios = casillas(lineas, "Ejercicios");
  if (carpeta === "fichas") {
    // Definiciones y Resultados (U7): una línea de texto por viñeta
    for (const [clave, titulo] of [["definiciones", "Definiciones"], ["resultados", "Resultados"]]) {
      const [ini, fin] = rangoSeccion(lineas, titulo);
      nota[clave] = ini === -1 ? [] : lineas.slice(ini + 1, fin).map((l) => l.match(/^\s*[-*] (.*)$/)).filter(Boolean).map((m) => m[1].trim());
    }
  }
  if (carpeta === "repaso") {
    const ls = cuerpo.split(/\r?\n/);
    const l = ls.find((x) => x.trim() && !x.startsWith(">") && !/^Tras repasar/.test(x.trim()));
    nota.texto = l ? l.trim() : "";
    // Respuesta: las líneas «> …» que siguen al callout «> [!question]- Respuesta»
    const i = ls.findIndex((x) => /^>\s*\[!question\]/i.test(x)), resp = [];
    if (i !== -1) for (let j = i + 1; j < ls.length && ls[j].startsWith(">"); j++) resp.push(ls[j].replace(/^>\s?/, ""));
    nota.respuesta = resp.join("\n").trim();
  }
  return nota;
}
