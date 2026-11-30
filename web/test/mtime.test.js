// P8 (#13): las escrituras sobre notas existentes dan 409 si el mtime que envía la web es viejo (o falta) y no escriben nada.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, post } = require("./ayuda");

const ASIG = '---\ntipo: asignatura\nnombre: "Algebra"\ncurso: 1\ncuatrimestre: 1\ncreditos: 6\nestado: cursando\nprofesor: ""\nhoras_semana_plan: 4\n---\n# Algebra\n';
const TEMA = '---\ntipo: tema\nasignatura: "[[Algebra]]"\nnumero: 1\napuntes: []\narchivos: []\nflojo: false\n---\n# Algebra - Logica\n\n## Ejercicios\n';
const FECHA = '---\ntipo: examen\nasignatura: "[[Algebra]]"\nfecha: 2030-01-10\npeso: 0.5\ntemas: []\narchivos: []\nestado: pendiente\n---\n# Parcial\n\n## Plan semanal\n- [ ] Repasar [sem:: 2030-01-07]\n';

const LUNES = "2030-01-07"; // un lunes

test("mtime viejo o ausente: 409 y la nota no cambia; con el mtime bueno, 200", async () => {
  const raiz = vaultTemporal({
    "DashBoardTelco/asignaturas/Algebra.md": ASIG,
    "DashBoardTelco/temas/Algebra - Logica.md": TEMA,
    "DashBoardTelco/examenes/Parcial.md": FECHA,
    "raw/Algebra/foto.png": "x",
  });
  const s = await arrancar(raiz);
  const rutaF = path.join(raiz, "DashBoardTelco", "examenes", "Parcial.md"), rutaT = path.join(raiz, "DashBoardTelco", "temas", "Algebra - Logica.md");
  const mt = (r) => fs.statSync(r).mtimeMs, leer = (r) => fs.readFileSync(r, "utf8");
  const subir = async (query) => {
    const r = await fetch(s.url + "/api/archivo?" + query, { method: "POST", headers: { "X-DBT": "1", Origin: s.url, "Content-Type": "application/octet-stream" }, body: "contenido" });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  try {
    // plan/marcar
    const marcar = { archivo: "Parcial", linea: 0, texto: "", hecho: true };
    const lineas = leer(rutaF).split("\n"), i = lineas.findIndex((l) => l.startsWith("- [ ]"));
    marcar.linea = i; marcar.texto = lineas[i].slice(6);
    let antes = leer(rutaF);
    for (const mtime of [1, undefined]) {
      const r = await post(s.url, "/api/plan/marcar", { ...marcar, mtime });
      assert.equal(r.status, 409, "plan/marcar mtime=" + mtime);
      assert.equal(leer(rutaF), antes);
    }
    let r = await post(s.url, "/api/plan/marcar", { ...marcar, mtime: mt(rutaF) });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(leer(rutaF), /- \[x\] Repasar/);

    // plan/tarea
    antes = leer(rutaF);
    for (const mtime of [1, undefined]) {
      r = await post(s.url, "/api/plan/tarea", { archivo: "Parcial", texto: "Nueva", sem: LUNES, mtime });
      assert.equal(r.status, 409, "plan/tarea mtime=" + mtime);
      assert.equal(leer(rutaF), antes);
    }
    r = await post(s.url, "/api/plan/tarea", { archivo: "Parcial", texto: "Nueva", sem: LUNES, mtime: mt(rutaF) });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(leer(rutaF), /- \[ \] Nueva \[sem:: 2030-01-07\]/);

    // asignar (enlazar un archivo de raw/ en un tema)
    antes = leer(rutaT);
    for (const mtime of [1, undefined]) {
      r = await post(s.url, "/api/asignar", { ruta: "raw/Algebra/foto.png", tema: "Algebra - Logica", tipo: "apuntes", mtime });
      assert.equal(r.status, 409, "asignar mtime=" + mtime);
      assert.equal(leer(rutaT), antes);
    }
    r = await post(s.url, "/api/asignar", { ruta: "raw/Algebra/foto.png", tema: "Algebra - Logica", tipo: "apuntes", mtime: mt(rutaT) });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(leer(rutaT), /raw\/Algebra\/foto\.png/);

    // archivo con ?tema= : el archivo se guarda pero no se enlaza
    antes = leer(rutaT);
    r = await subir("asignatura=Algebra&tema=Algebra%20-%20Logica&tipo=apuntes&nombre=otra.png&mtime=1");
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(r.json.mensaje, /Aviso.*La nota cambió/);
    assert.equal(leer(rutaT), antes);
    assert.ok(fs.existsSync(path.join(raiz, "raw", "Algebra", "otra.png")));
    r = await subir("asignatura=Algebra&tema=Algebra%20-%20Logica&tipo=apuntes&nombre=otra2.png"); // sin mtime
    assert.match(r.json.mensaje, /Aviso.*La nota cambió/);
    assert.equal(leer(rutaT), antes);

    // archivo con ?fecha= : igual, y con el mtime bueno sí se enlaza
    antes = leer(rutaF);
    r = await subir("asignatura=Algebra&fecha=Parcial&nombre=enun.pdf&mtime=1");
    assert.match(r.json.mensaje, /Aviso.*La nota cambió/);
    assert.equal(leer(rutaF), antes);
    r = await subir("asignatura=Algebra&fecha=Parcial&nombre=enun2.pdf&mtime=" + mt(rutaF));
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.json.mensaje, /Aviso/);
    assert.match(leer(rutaF), /enun2/);

    // calificación con «marcar flojos»: la calificación se guarda, pero el tema con mtime viejo no se marca
    antes = leer(rutaT);
    r = await post(s.url, "/api/calificacion", { asignatura: "Algebra", prueba: "parcial", fecha: "2026-11-01", nota: "5", nota_maxima: "10", peso: "", temas_flojos: ["Algebra - Logica"], marcarFlojos: true, mtimes: { "Algebra - Logica": 1 } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(r.json.mensaje, /Aviso.*La nota cambió/);
    assert.equal(leer(rutaT), antes);
    r = await post(s.url, "/api/calificacion", { asignatura: "Algebra", prueba: "examen", fecha: "2026-11-02", nota: "5", nota_maxima: "10", peso: "", temas_flojos: ["Algebra - Logica"], marcarFlojos: true, mtimes: { "Algebra - Logica": mt(rutaT) } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(leer(rutaT), /^flojo: true$/m);
  } finally { await s.parar(); fs.rmSync(raiz, { recursive: true, force: true }); }
});
