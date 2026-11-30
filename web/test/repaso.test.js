// P5: el repaso guarda `ultimo` y `repasos` y ajusta la facilidad. Cálculo puro y ruta real contra un vault temporal.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { vaultTemporal, arrancar, post } = require("./ayuda");
const { calcularRepaso } = require("../server/routes/editar");

const HOY = new Date(2026, 10, 12); // 12 de noviembre de 2026, hora local

test("acertar: intervalo × facilidad, facilidad +0,1, ultimo y repasos", () => {
  const r = calcularRepaso({ intervalo: 4, facilidad: 2.5, repasos: 2 }, true, HOY);
  assert.deepEqual(r.cambios, { proximo_repaso: "2026-11-22", intervalo: 10, facilidad: 2.6, ultimo: "acierto", repasos: 3 });
});

test("fallar: intervalo 1, facilidad −0,2 y ultimo fallo", () => {
  const r = calcularRepaso({ intervalo: 10, facilidad: 2.5, repasos: 3 }, false, HOY);
  assert.deepEqual(r.cambios, { proximo_repaso: "2026-11-13", intervalo: 1, facilidad: 2.3, ultimo: "fallo", repasos: 4, fallos: 1 });
});

test("fallos (U5): se crea en el primer fallo, suma en los siguientes y acertar no lo toca", () => {
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 2.5 }, false, HOY).cambios.fallos, 1);
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 2.5, fallos: 0 }, false, HOY).cambios.fallos, 1);
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 2.5, fallos: 4 }, false, HOY).cambios.fallos, 5);
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 2.5, fallos: "x" }, false, HOY).cambios.fallos, 1);
  assert.equal(Object.hasOwn(calcularRepaso({ intervalo: 1, facilidad: 2.5, fallos: 4 }, true, HOY).cambios, "fallos"), false);
});

test("la facilidad no baja de 1,3 ni sube de 3", () => {
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 1.4 }, false, HOY).cambios.facilidad, 1.3);
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 1.3 }, false, HOY).cambios.facilidad, 1.3);
  assert.equal(calcularRepaso({ intervalo: 1, facilidad: 2.95 }, true, HOY).cambios.facilidad, 3);
});

test("pregunta antigua (sin ultimo, repasos ni facilidad válida): valores por defecto", () => {
  const r = calcularRepaso({ tipo: "pregunta", intervalo: 1 }, true, HOY);
  assert.equal(r.cambios.repasos, 1);
  assert.equal(r.cambios.intervalo, 3); // round(1 × 2,5)
  assert.equal(r.cambios.facilidad, 2.6);
  assert.equal(r.cambios.ultimo, "acierto");
});

const NOTA = (extra) => `---\ntipo: pregunta\nasignatura: "[[A]]"\ntema: "[[T]]"\norigen: "[[wiki/N]]"\nproximo_repaso: 2026-01-01\nintervalo: 1\nfacilidad: 2.5\n${extra}---\n¿Qué?\n\n> [!question]- Respuesta\n> Esto.\n`;

test("responder: pregunta antigua gana ultimo y repasos; la nueva los actualiza; el cuerpo no cambia", async () => {
  const raiz = vaultTemporal({
    "DashBoardTelco/repaso/T - P1.md": NOTA(""),
    "DashBoardTelco/repaso/T - P2.md": NOTA("ultimo:\nrepasos: 0\n"),
  });
  const s = await arrancar(raiz);
  try {
    const ruta = (n) => path.join(raiz, "DashBoardTelco", "repaso", n + ".md");
    const mtime = (n) => fs.statSync(ruta(n)).mtimeMs;
    const cuerpo = (t) => t.slice(t.indexOf("\n---\n") + 5);

    for (const n of ["T - P1", "T - P2"]) {
      const antes = cuerpo(fs.readFileSync(ruta(n), "utf8"));
      const a = await post(s.url, "/api/repaso/responder", { archivo: n, mtime: mtime(n), acierto: true });
      assert.equal(a.status, 200, JSON.stringify(a.json));
      let t = fs.readFileSync(ruta(n), "utf8");
      assert.match(t, /^ultimo: acierto$/m);
      assert.match(t, /^repasos: 1$/m);
      assert.match(t, /^facilidad: 2\.6$/m);
      assert.match(t, /^intervalo: 3$/m);
      assert.equal(cuerpo(t), antes);

      const f = await post(s.url, "/api/repaso/responder", { archivo: n, mtime: mtime(n), acierto: false });
      assert.equal(f.status, 200, JSON.stringify(f.json));
      t = fs.readFileSync(ruta(n), "utf8");
      assert.match(t, /^ultimo: fallo$/m);
      assert.match(t, /^repasos: 2$/m);
      assert.match(t, /^facilidad: 2\.4$/m);
      assert.match(t, /^intervalo: 1$/m);
      assert.match(t, /^fallos: 1$/m);
      assert.equal((t.match(/^ultimo:/gm) || []).length, 1);
      assert.equal((t.match(/^fallos:/gm) || []).length, 1);
      assert.equal(cuerpo(t), antes);
    }

    const viejo = await post(s.url, "/api/repaso/responder", { archivo: "T - P1", mtime: 1, acierto: true });
    assert.equal(viejo.status, 409);
  } finally { await s.parar(); fs.rmSync(raiz, { recursive: true, force: true }); }
});
