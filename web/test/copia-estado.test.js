// GET /api/copia: resumen del estado de la copia de seguridad, sin fuga de rutas.
const test = require("node:test");
const assert = require("node:assert/strict");
const { vaultTemporal, arrancar, get } = require("./ayuda");

const f = (d) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
const hace = (dias) => f(new Date(Date.now() - dias * 86400000 - 60000));
const estado = (o) => ({ "DashBoardTelco/web/.copias/estado.json": JSON.stringify(o) });

async function consulta(estructura) {
  const raiz = vaultTemporal(estructura);
  const srv = await arrancar(raiz);
  try { return { raiz, ...(await get(srv.url, "/api/copia")) }; } finally { await srv.parar(); }
}

test("copia: sin archivo → existe:false", async () => {
  const r = await consulta({});
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { existe: false });
});

test("copia: OK reciente", async () => {
  const r = await consulta(estado({ fecha: hace(0), resultado: "OK", mensaje: "bien" }));
  assert.equal(r.json.existe, true);
  assert.equal(r.json.resultado, "OK");
  assert.equal(r.json.dias, 0);
});

test("copia: fallida y vieja", async () => {
  const a = await consulta(estado({ fecha: hace(0), resultado: "ABORTADO", mensaje: "poco espacio" }));
  assert.equal(a.json.resultado, "ABORTADO");
  assert.equal(a.json.mensaje, "poco espacio");
  const v = await consulta(estado({ fecha: hace(5), resultado: "OK", mensaje: "" }));
  assert.equal(v.json.dias, 5);
});

test("copia: archivo corrupto → existe:false", async () => {
  const r = await consulta({ "DashBoardTelco/web/.copias/estado.json": "{no es json" });
  assert.deepEqual(r.json, { existe: false });
});

test("copia: solo las 5 claves, sin rutas, y .copias/ no se sirve", async () => {
  const raiz = vaultTemporal({ ...estado({ fecha: hace(1), resultado: "OK", mensaje: "m", ruta: "C:\secreto", extra: 1 }), "DashBoardTelco/web/.copias/2026-01-01/x.md": "x" });
  const srv = await arrancar(raiz);
  try {
    const r = await get(srv.url, "/api/copia");
    assert.deepEqual(Object.keys(r.json).sort(), ["dias", "existe", "fecha", "mensaje", "resultado"]);
    const txt = JSON.stringify(r.json);
    assert.ok(!txt.includes("secreto") && !txt.includes(":\\") && !txt.includes("dbt-prueba"));
    for (const p of ["/.copias/estado.json", "/.copias/", "/api/copia/../../.copias/estado.json"]) {
      const x = await fetch(srv.url + p);
      assert.notEqual(x.status, 200, p);
      assert.ok(!(await x.text()).includes("resultado"), p);
    }
  } finally { await srv.parar(); }
});
