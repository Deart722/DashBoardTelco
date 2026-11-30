// Esquema esperado del frontmatter, sacado de DashBoardTelco/plantillas/, de CLAUDE.md y de lo que escribe la web.
// Solo lo usa tools/validar.js (solo lectura). Un tipo de valor es una clave de TIPOS o { enum: [...] }.
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const esFecha = (v) => {
  if (typeof v !== "string" || !FECHA.test(v)) return false;
  const [a, m, d] = v.split("-").map(Number), f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
};
const vacio = (v) => v === null || v === undefined || v === "";
const ENLACE = /^\[\[[^\[\]]+\]\]$/;

// Cada validador devuelve null si el valor es correcto, o el motivo en texto. Los vacíos se tratan antes (ver «lleno»).
const TIPOS = {
  fecha: (v) => (esFecha(v) ? null : "no es una fecha AAAA-MM-DD válida"),
  hora: (v) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : "no es una hora HH:MM"),
  numero: (v) => (typeof v === "number" && Number.isFinite(v) ? null : "no es un número"),
  entero: (v) => (Number.isInteger(v) ? null : "no es un número entero"),
  enteroPositivo: (v) => (Number.isInteger(v) && v > 0 ? null : "no es un entero mayor que 0"),
  enteroNoNegativo: (v) => (Number.isInteger(v) && v >= 0 ? null : "no es un entero mayor o igual que 0"),
  positivo: (v) => (typeof v === "number" && v > 0 ? null : "no es un número mayor que 0"),
  fraccion: (v) => (typeof v === "number" && v >= 0 && v <= 1 ? null : "no es una fracción entre 0 y 1"),
  nota: (v) => (typeof v === "number" && v >= 0 ? null : "no es un número mayor o igual que 0"),
  facilidad: (v) => (typeof v === "number" && v >= 1.3 && v <= 3 ? null : "no es un número entre 1,3 y 3"),
  bool: (v) => (typeof v === "boolean" ? null : "no es true/false"),
  texto: (v) => (typeof v === "string" ? null : "no es texto"),
  lista: (v) => (Array.isArray(v) ? null : "no es una lista"),
  enlace: (v) => (typeof v === "string" && ENLACE.test(v.trim()) ? null : "no es un enlace [[Nota]]"),
  enlaces: (v) => (Array.isArray(v) && v.every((x) => typeof x === "string" && ENLACE.test(x.trim())) ? null : "no es una lista de enlaces [[Nota]]"),
  cursoAcademico: (v) => (typeof v === "string" && /^\d{4}-\d{2}(\d{2})?$/.test(v) ? null : "no es un curso académico como 2026-27"),
  cualquiera: () => null,
};
const comprobar = (tipo, v) => (tipo && tipo.enum ? (tipo.enum.includes(v) ? null : "debe ser " + tipo.enum.join(" | ")) : TIPOS[tipo](v));

// tipo: valores de «tipo:» válidos para la carpeta.
// requeridas: la clave debe existir (puede estar vacía salvo las de «lleno»).
// campos: todas las claves conocidas (requeridas y opcionales) con su tipo de valor.
// nivel: { clave: "aviso" } rebaja un valor raro de error a aviso.
// enlaces: claves que apuntan a otra nota: { clave: carpeta donde debe existir }.
const ESQUEMA = {
  asignaturas: {
    tipo: ["asignatura"],
    requeridas: ["tipo", "nombre", "curso", "cuatrimestre", "creditos", "estado", "profesor", "horas_semana_plan"],
    lleno: ["nombre"],
    campos: {
      tipo: "texto", nombre: "texto", curso: "entero", cuatrimestre: "numero", creditos: "numero",
      estado: { enum: ["cursando", "aprobada", "pendiente", "archivada"] }, profesor: "texto", horas_semana_plan: "numero",
      curso_academico: "cursoAcademico",
      nota_minima_examen: "nota", nota_minima_practicas: "nota", peso_examen: "fraccion", peso_practicas: "fraccion",
    },
    enlaces: {},
  },
  temas: {
    tipo: ["tema"],
    requeridas: ["tipo", "asignatura", "numero", "apuntes", "archivos", "flojo"],
    lleno: ["asignatura"],
    campos: { tipo: "texto", asignatura: "enlace", numero: "numero", apuntes: "enlaces", archivos: "lista", flojo: "bool" },
    enlaces: { asignatura: "asignaturas" },
  },
  examenes: {
    tipo: ["examen", "entrega", "practica", "laboratorio"],
    requeridas: ["tipo", "asignatura", "fecha", "peso", "temas", "estado"],
    lleno: ["asignatura", "fecha"],
    campos: {
      tipo: "texto", asignatura: "enlace", fecha: "fecha", hora: "hora", peso: "fraccion", temas: "lista", archivos: "lista",
      estado: { enum: ["pendiente", "hecho"] },
    },
    nivel: { estado: "aviso" },
    enlaces: { asignatura: "asignaturas" },
  },
  sesiones: {
    tipo: ["sesion"],
    requeridas: ["tipo", "fecha", "asignatura", "tema", "minutos", "pomodoros"],
    lleno: ["fecha", "asignatura", "minutos"],
    campos: { tipo: "texto", fecha: "fecha", asignatura: "enlace", tema: "enlace", minutos: "enteroPositivo", pomodoros: "enteroNoNegativo" },
    enlaces: { asignatura: "asignaturas", tema: "temas" },
  },
  notas: {
    tipo: ["calificacion"],
    requeridas: ["tipo", "asignatura", "prueba", "fecha", "nota", "nota_maxima", "peso", "temas_flojos"],
    lleno: ["asignatura", "prueba", "fecha", "nota"],
    campos: {
      tipo: "texto", asignatura: "enlace", prueba: { enum: ["práctica", "parcial", "examen"] }, fecha: "fecha", nota: "nota",
      nota_maxima: "positivo", peso: "fraccion", temas_flojos: "enlaces",
    },
    enlaces: { asignatura: "asignaturas" },
  },
  repaso: {
    tipo: ["pregunta"],
    requeridas: ["tipo", "asignatura", "tema", "origen", "proximo_repaso", "intervalo", "facilidad"],
    lleno: ["asignatura", "tema", "origen", "proximo_repaso"],
    campos: {
      tipo: "texto", asignatura: "enlace", tema: "enlace", origen: "enlace", proximo_repaso: "fecha", intervalo: "enteroPositivo",
      facilidad: "facilidad", ultimo: { enum: ["acierto", "fallo"] }, repasos: "enteroNoNegativo", fallos: "enteroNoNegativo",
    },
    enlaces: { asignatura: "asignaturas", tema: "temas" },
  },
  fichas: {
    tipo: ["ficha"],
    requeridas: ["tipo", "asignatura", "tema", "origen"],
    lleno: ["asignatura", "origen"],
    campos: {
      tipo: "texto", asignatura: "enlace", tema: "enlace", origen: "enlace", tipo_doc: "texto", paginas: "entero",
      paginas_imagen: "lista", generado: "texto", huella: "texto", motores: "cualquiera",
    },
    enlaces: { asignatura: "asignaturas", tema: "temas" },
  },
};

module.exports = { ESQUEMA, TIPOS, comprobar, vacio, esFecha };
