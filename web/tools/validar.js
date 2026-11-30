#!/usr/bin/env node
// Validador de las notas del vault (propuesta 9, parte segura). SOLO LECTURA: no escribe nada.
// Uso: node web/tools/validar.js [carpeta-vault]   (sin argumento: DBT_VAULT o el vault de siempre)
// Código de salida: 0 sin errores (los avisos no cuentan), 1 con errores, 2 si el vault no existe.
const fs = require("node:fs");
const path = require("node:path");

// La raíz se fija antes de cargar config.js, que la lee del entorno al cargarse
if (require.main === module && process.argv[2]) process.env.DBT_VAULT = path.resolve(process.argv[2]);
const { BASE, VAULT } = require("../server/config");
const vault = require("../server/lib/vault");
const { ESQUEMA, comprobar, vacio } = require("./esquema");

const CATEGORIAS = [
  ["yaml", "YAML inválido o sin cabecera"],
  ["tipo", "Tipo que no coincide con la carpeta"],
  ["ausente", "Claves requeridas ausentes"],
  ["vacia", "Claves requeridas vacías"],
  ["desconocida", "Claves desconocidas"],
  ["valor", "Valores raros"],
  ["enlace", "Enlaces a notas que no existen"],
];

const nombreEnlace = (v) => String(v).trim().replace(/^\[\[|\]\]$/g, "").split("|")[0].split("#")[0].trim();
const existe = (carpeta, nombre) => fs.existsSync(path.join(BASE, carpeta, nombre + ".md"));

// Devuelve { problemas: [{ carpeta, archivo, categoria, nivel: "error"|"aviso", texto }], leidas: { carpeta: n } }
function validar() {
  const problemas = [], leidas = {};
  const mal = (carpeta, archivo, categoria, texto, nivel = "error") => problemas.push({ carpeta, archivo, categoria, nivel, texto });
  for (const carpeta of Object.keys(ESQUEMA)) {
    const esq = ESQUEMA[carpeta], dir = path.join(BASE, carpeta);
    leidas[carpeta] = 0;
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, "es"))) {
      if (!f.toLowerCase().endsWith(".md")) continue;
      leidas[carpeta]++;
      const texto = fs.readFileSync(path.join(dir, f), "utf8");
      if (!/^---\r?\n[\s\S]*?\r?\n---/.test(texto)) { mal(carpeta, f, "yaml", "no tiene cabecera YAML"); continue; }
      let fm;
      try { fm = vault.separar(texto).fm; } catch (e) { mal(carpeta, f, "yaml", String(e.message).split("\n")[0]); continue; }
      if (!fm || typeof fm !== "object" || Array.isArray(fm)) { mal(carpeta, f, "yaml", "la cabecera no es un conjunto de claves"); continue; }
      if (!Object.keys(fm).length) { mal(carpeta, f, "yaml", "la cabecera está vacía"); continue; }
      if (fm.tipo !== undefined && !esq.tipo.includes(fm.tipo)) mal(carpeta, f, "tipo", "«" + fm.tipo + "» en «" + carpeta + "/» (esperado: " + esq.tipo.join(" | ") + ")");
      for (const k of esq.requeridas) if (!Object.hasOwn(fm, k)) mal(carpeta, f, "ausente", k);
      for (const k of esq.lleno) if (Object.hasOwn(fm, k) && vacio(fm[k])) mal(carpeta, f, "vacia", k);
      for (const [k, v] of Object.entries(fm)) {
        if (!Object.hasOwn(esq.campos, k)) { mal(carpeta, f, "desconocida", k, "aviso"); continue; }
        if (vacio(v)) continue; // vacío permitido salvo en «lleno» (ya avisado arriba)
        const motivo = comprobar(esq.campos[k], v);
        if (motivo) mal(carpeta, f, "valor", k + ": " + JSON.stringify(v) + " " + motivo, (esq.nivel || {})[k] || "error");
      }
      for (const [k, destino] of Object.entries(esq.enlaces)) {
        if (vacio(fm[k]) || comprobar("enlace", fm[k])) continue; // vacío o con formato raro: ya avisado
        const n = nombreEnlace(fm[k]);
        if (!existe(destino, n)) mal(carpeta, f, "enlace", k + " → [[" + n + "]] no existe en " + destino + "/");
      }
    }
  }
  return { problemas, leidas };
}

function informe({ problemas, leidas }) {
  const L = [];
  const total = Object.values(leidas).reduce((a, b) => a + b, 0);
  L.push("Validación de " + VAULT + " (solo lectura)");
  L.push("Notas leídas: " + total + " (" + Object.entries(leidas).map(([c, n]) => c + " " + n).join(", ") + ")");
  for (const [cat, titulo] of CATEGORIAS) {
    const ps = problemas.filter((p) => p.categoria === cat);
    if (!ps.length) continue;
    L.push("", titulo + " (" + ps.length + ")");
    for (const p of ps) L.push("  " + (p.nivel === "aviso" ? "aviso " : "ERROR ") + p.carpeta + "/" + p.archivo + ": " + p.texto);
  }
  const errores = problemas.filter((p) => p.nivel === "error").length, avisos = problemas.length - errores;
  L.push("", errores ? "Resultado: " + errores + " error(es) y " + avisos + " aviso(s)." : "Resultado: sin errores" + (avisos ? " (" + avisos + " aviso(s))." : "."));
  return { texto: L.join("\n"), errores };
}

async function main() {
  if (!fs.existsSync(BASE)) { console.error("No existe " + BASE + " (¿es la carpeta del vault?)."); return 2; }
  await vault.iniciar();
  const { texto, errores } = informe(validar());
  console.log(texto);
  return errores ? 1 : 0;
}

if (require.main === module) main().then((c) => { process.exitCode = c; }, (e) => { console.error("Error: " + e.message); process.exitCode = 2; });
module.exports = { validar, informe };
