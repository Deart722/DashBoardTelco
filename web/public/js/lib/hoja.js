// Hoja de repaso (U7): junta las Definiciones y Resultados de las fichas de un tema o de los temas de una fecha. Función pura, sin DOM.
// El texto es el de las fichas, sin reescribir; solo se separa la cita de página.
import { nombreDe, strip } from "./formato.js";

const CITA = /\s*\(\[\[([^\]|#]+)#page=(\d+)\|[^\]]*\]\]\)\s*$/;

// «**Nombre**: texto ([[raw/x.pdf#page=2|pág. 2]])» → { nombre, texto, pag, origen }
export function parsearItem(linea) {
  let t = String(linea || "").trim(), pag = null, origen = "";
  const c = t.match(CITA);
  if (c) { pag = Number(c[2]); origen = c[1].split("/").pop(); t = t.slice(0, c.index).trim(); }
  const n = t.match(/^\*\*(.+?)\*\*:?\s*(.*)$/);
  return { nombre: n ? strip(n[1]) : "", texto: strip(n ? n[2] : t), pag, origen };
}

// sel: { tipo: "tema" | "fecha", clave: archivo de la nota }, soloFlojo: solo temas flojos o con preguntas falladas.
// porTema: salida de prepararTemas. Una fecha sin temas usa todos los de su asignatura (`todosAsignatura: true`).
// Devuelve { titulo, todosAsignatura, secciones: [{ tema, flojo, motivos, fichas: [{ archivo, origen, definiciones, resultados }] }], omitidos }
export function hojaRepaso(d, sel, porTema, soloFlojo = false) {
  let titulo = "", nombres = [], todosAsignatura = false;
  if (sel?.tipo === "tema") { titulo = sel.clave; nombres = [sel.clave]; }
  else if (sel?.tipo === "fecha") {
    const e = (d.examenes || []).find((x) => x.archivo === sel.clave);
    if (e) {
      titulo = e.archivo;
      nombres = (Array.isArray(e.temas) ? e.temas : e.temas ? [e.temas] : []).map(nombreDe).filter(Boolean);
      if (!nombres.length) { todosAsignatura = true; const a = nombreDe(e.asignatura); nombres = (d.temas || []).filter((t) => t.tipo === "tema" && nombreDe(t.asignatura) === a).map((t) => t.archivo); }
    }
  }
  const todas = nombres.map((n) => {
    const p = porTema.get(n);
    const fichas = (d.fichas || []).filter((f) => f.tipo === "ficha" && nombreDe(f.tema) === n)
      .map((f) => ({ archivo: f.archivo, origen: nombreDe(f.origen).split("/").pop(), definiciones: (f.definiciones || []).map(parsearItem), resultados: (f.resultados || []).map(parsearItem) }));
    return { tema: n, flojo: !!p && (p.flojo || p.falladas > 0), motivos: p ? p.motivos : [], fichas };
  });
  const secciones = soloFlojo ? todas.filter((s) => s.flojo) : todas;
  return { titulo, todosAsignatura, secciones, omitidos: todas.length - secciones.length };
}
