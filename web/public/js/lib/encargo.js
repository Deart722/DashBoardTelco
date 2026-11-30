// Encargo para el agente generador-preguntas (U15): texto listo para pegar en Claude Code. No llama a ningún modelo. Función pura, sin DOM.
import { nombreDe } from "./formato.js";

export const MAX_PREGUNTAS = 10;
const enlaceRaw = (v) => { const m = String(v ?? "").match(/\[\[([^\]|#]+)/); return m ? m[1].trim() : ""; };

// t: nota del tema; d: datos de /api/data. Orígenes: notas de wiki/ que enlaza el campo `apuntes` del tema (y existen) y archivos de raw/ de sus fichas.
export function origenesDeTema(t, d) {
  const wiki = (t.recursos?.apuntes || []).filter((a) => a.ruta && a.ruta.startsWith("wiki/")).map((a) => "[[" + a.nombre + "]]");
  const raw = (d.fichas || []).filter((f) => f.tipo === "ficha" && nombreDe(f.tema) === t.archivo).map((f) => enlaceRaw(f.origen)).filter((r) => r.startsWith("raw/")).map((r) => "[[" + r + "]]");
  return [...new Set([...wiki, ...raw])];
}

export function encargoPreguntas(t, d, max = MAX_PREGUNTAS) {
  const origenes = origenesDeTema(t, d), asig = nombreDe(t.asignatura);
  const hay = (d.repaso || []).filter((p) => p.tipo === "pregunta" && nombreDe(p.tema) === t.archivo).length;
  const l = ["Usa el agente generador-preguntas para crear hasta " + max + " preguntas de repaso del tema «" + t.archivo + "» de la asignatura «" + asig + "»."];
  if (origenes.length) l.push("", "Orígenes (usa solo estos; cada pregunta debe citar el suyo en `origen`):", ...origenes.map((o) => "- " + o));
  else l.push("", "Este tema todavía no tiene notas de wiki/ ni fichas enlazadas: si no encuentras un origen válido, para y dímelo en vez de inventar.");
  l.push("", hay ? "Ya existen " + hay + (hay === 1 ? " pregunta" : " preguntas") + " de este tema en DashBoardTelco/repaso/: no repitas su contenido y sigue la numeración (la siguiente es P" + (hay + 1) + " si no hay huecos; comprueba con Glob)." : "Aún no hay preguntas de este tema en DashBoardTelco/repaso/ (empieza en P1).",
    "Respeta DashBoardTelco/plantillas/Nueva pregunta.md y las reglas de CLAUDE.md.");
  return l.join("\n");
}
