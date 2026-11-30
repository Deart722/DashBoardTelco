// Rutas y ajustes comunes del servidor.
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 3000;
// DBT_VAULT cambia la raíz del vault (solo para pruebas con vaults temporales); sin ella, la carpeta de siempre
const VAULT = process.env.DBT_VAULT ? path.resolve(process.env.DBT_VAULT) : path.resolve(__dirname, "..", "..", "..");
const BASE = path.join(VAULT, "DashBoardTelco"); // carpeta DashBoardTelco
const RAW = path.join(VAULT, "raw");
const PUBLIC = path.resolve(__dirname, "..", "public");
const CARPETAS = ["asignaturas", "temas", "examenes", "sesiones", "notas", "repaso", "fichas", "calendario"];
const PAPELERA = path.join(BASE, "papelera"); // notas eliminadas desde la web
const HOSTS = ["localhost:" + PORT, "127.0.0.1:" + PORT];
// Único programa externo que puede ejecutar la web: pdftotext (sin tokens). DBT_PDFTOTEXT lo cambia.
const PDFTOTEXT_GIT = "C:\\Program Files\\Git\\mingw64\\bin\\pdftotext.exe";
const PDFTOTEXT = process.env.DBT_PDFTOTEXT || (fs.existsSync(PDFTOTEXT_GIT) ? PDFTOTEXT_GIT : "pdftotext");

module.exports = { PORT, BASE, VAULT, RAW, PUBLIC, CARPETAS, PAPELERA, HOSTS, PDFTOTEXT };
