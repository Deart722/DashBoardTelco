// U10: semáforo de riesgo por asignatura (lib/riesgo.js, puro).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const cargar = (f) => import(pathToFileURL(path.join(__dirname, "..", "public", "js", "lib", f)).href);
const HOY = "2026-11-16";
const asig = { tipo: "asignatura", archivo: "A", estado: "cursando", horas_semana_plan: 10 };
const tema = (n, extra) => ({ tipo: "tema", archivo: "A - T" + n, asignatura: "[[A]]", ejercicios: [], recursos: { apuntes: [], ejercicios: [] }, ...extra });
const ses = (fecha, minutos) => ({ tipo: "sesion", asignatura: "[[A]]", fecha, minutos });
const fecha = (dias, temas, extra) => ({ tipo: "examen", archivo: "Final A", asignatura: "[[A]]", fecha: dias, estado: "pendiente", temas, ...extra });
const q = (n, ultimo) => ({ tipo: "pregunta", archivo: "Q" + n, asignatura: "[[A]]", tema: "[[A - T1]]", ultimo, intervalo: 1 });

async function evaluar(d, opts) {
  const { prepararTemas } = await cargar("preparacion.js");
  const { riesgoAsignatura } = await cargar("riesgo.js");
  const datos = { asignaturas: [asig], temas: [], examenes: [], sesiones: [], notas: [], repaso: [], ...d };
  return riesgoAsignatura(asig, datos, HOY, prepararTemas(datos, HOY), opts);
}

test("sin sesiones, preguntas ni notas: sin datos suficientes, no verde", async () => {
  const r = await evaluar({ temas: [tema(1)], examenes: [fecha("2026-11-20", ["[[A - T1]]"])] });
  assert.equal(r.nivel, "sin-datos");
  assert.equal(r.texto, "Sin datos suficientes");
});

test("verde: con datos y ninguna alerta, explica qué se miró", async () => {
  const r = await evaluar({ sesiones: [ses("2026-11-14", 600), ses("2026-11-10", 600)] });
  assert.equal(r.nivel, "verde");
  assert.match(r.razon, /horas 20 de 20 h/);
});

test("preparación baja a menos de 14 días: ámbar; a 7 o menos: rojo; lejos: sin alerta", async () => {
  const base = { sesiones: [ses("2026-11-14", 1200)], temas: [tema(1)] };
  const t = ["[[A - T1]]"];
  assert.equal((await evaluar({ ...base, examenes: [fecha("2026-11-28", t)] })).nivel, "ambar"); // 12 días
  const rojo = await evaluar({ ...base, examenes: [fecha("2026-11-20", t)] }); // 4 días
  assert.equal(rojo.nivel, "rojo");
  assert.match(rojo.razon, /Preparación de la próxima fecha al 0 % y faltan 4 días/);
  assert.equal((await evaluar({ ...base, examenes: [fecha("2026-12-20", t)] })).nivel, "verde"); // 34 días
  // sin temas no hay preparación por temas: no se inventa alerta
  assert.equal((await evaluar({ ...base, examenes: [fecha("2026-11-20", [])] })).nivel, "verde");
  // la próxima es la más cercana pendiente; una pasada o hecha no cuenta
  assert.equal((await evaluar({ ...base, examenes: [fecha("2026-11-10", t), fecha("2026-11-20", t, { estado: "hecho" })] })).nivel, "verde");
});

test("horas reales < 60 % de las planificadas en 2 semanas: ámbar; < 30 %: rojo", async () => {
  const ambar = await evaluar({ sesiones: [ses("2026-11-14", 600)] }); // 10 de 20 h = 50 %
  assert.equal(ambar.nivel, "ambar");
  assert.match(ambar.razon, /10 h de 20 h/);
  assert.equal((await evaluar({ sesiones: [ses("2026-11-14", 300)] })).nivel, "rojo"); // 5 h = 25 %
  assert.equal((await evaluar({ sesiones: [ses("2026-11-14", 720)] })).nivel, "verde"); // 12 h = 60 %
  // una sesión fuera de la ventana no cuenta
  assert.equal((await evaluar({ sesiones: [ses("2026-11-02", 1200), ses("2026-11-15", 60)] })).nivel, "rojo");
  // sin horas planificadas el criterio no aplica
  const { prepararTemas } = await cargar("preparacion.js");
  const { riesgoAsignatura } = await cargar("riesgo.js");
  const sinPlan = { ...asig, horas_semana_plan: undefined };
  const d = { asignaturas: [sinPlan], temas: [], examenes: [], sesiones: [ses("2026-11-14", 5)], notas: [], repaso: [] };
  assert.equal(riesgoAsignatura(sinPlan, d, HOY, prepararTemas(d, HOY)).nivel, "verde");
});

test("temas flojos y preguntas falladas: ámbar; 5 o más: rojo", async () => {
  const ok = { sesiones: [ses("2026-11-14", 1200)] };
  const uno = await evaluar({ ...ok, temas: [tema(1, { flojo: true })] });
  assert.equal(uno.nivel, "ambar");
  assert.match(uno.razon, /1 tema flojo/);
  const f = await evaluar({ ...ok, temas: [tema(1)], repaso: [q(1, "fallo"), q(2, "acierto")] });
  assert.equal(f.nivel, "ambar");
  assert.match(f.razon, /1 pregunta fallada/);
  const mucho = await evaluar({ ...ok, temas: [tema(1, { flojo: true }), tema(2, { flojo: true })], repaso: [q(1, "fallo"), q(2, "fallo"), q(3, "fallo")].map((p) => ({ ...p, tema: "[[A - T1]]" })) });
  assert.equal(mucho.nivel, "rojo");
});

test("nota necesaria de U1: solo si se inyecta; > 7 ámbar, > 9 rojo; un fallo de la función no rompe", async () => {
  const ok = { sesiones: [ses("2026-11-14", 1200)] };
  assert.equal((await evaluar(ok)).nivel, "verde"); // sin estadoNota: criterio desactivado
  assert.equal((await evaluar(ok, { estadoNota: () => ({ necesaria: 6 }) })).nivel, "verde");
  const a = await evaluar(ok, { estadoNota: () => ({ necesaria: 7.5 }) });
  assert.equal(a.nivel, "ambar");
  assert.match(a.razon, /7,5/);
  assert.equal((await evaluar(ok, { estadoNota: () => ({ necesaria: 9.5 }) })).nivel, "rojo");
  assert.equal((await evaluar(ok, { estadoNota: () => ({ necesaria: null }) })).nivel, "verde");
  assert.equal((await evaluar(ok, { estadoNota: () => { throw new Error("x"); } })).nivel, "verde");
});

test("riesgos(): solo cursando, de peor a mejor", async () => {
  const { prepararTemas } = await cargar("preparacion.js");
  const { riesgos } = await cargar("riesgo.js");
  const b = { tipo: "asignatura", archivo: "B", estado: "cursando", horas_semana_plan: 10 };
  const c = { tipo: "asignatura", archivo: "C", estado: "aprobada" };
  const d = { asignaturas: [asig, b, c], temas: [], examenes: [], notas: [], repaso: [],
    sesiones: [ses("2026-11-14", 1200), { tipo: "sesion", asignatura: "[[B]]", fecha: "2026-11-14", minutos: 60 }] };
  const r = riesgos(d, HOY, prepararTemas(d, HOY));
  assert.deepEqual(r.map((x) => [x.asignatura, x.nivel]), [["B", "rojo"], ["A", "verde"]]);
});

test("integración con estadoNota real (U1): nota necesaria alta → rojo", async () => {
  const { estadoNota } = await cargar("nota.js");
  const a = { ...asig, peso_examen: 0.8, peso_practicas: 0.2 };
  const d = { sesiones: [ses("2026-11-14", 1200)], notas: [{ tipo: "calificacion", asignatura: "[[A]]", prueba: "practica", fecha: "2026-10-01", nota: 0, nota_maxima: 10, peso: 0.5 }] };
  const r = await evaluar(d, { estadoNota });
  assert.equal(r.nivel, "rojo"); // con el 50 % ya evaluado a 0, necesita un 10 en el resto
});
