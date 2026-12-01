// Rutas y ajustes comunes del servidor.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 3000;
// El código vive fuera del vault: DBT_VAULT indica dónde está; sin ella, C:\Vault en Windows y ~/Vault en el resto
const VAULT_POR_DEFECTO = process.platform === "win32" ? "C:\\Vault" : path.join(os.homedir(), "Vault");
const VAULT = path.resolve(process.env.DBT_VAULT || VAULT_POR_DEFECTO);
const BASE = path.join(VAULT, "DashBoardTelco"); // carpeta DashBoardTelco
const RAW = path.join(VAULT, "raw");
const COPIAS = process.env.DBT_COPIAS || path.resolve(__dirname, "..", ".copias"); // copias de seguridad: junto al código, no en el vault
const SYNC = process.env.DBT_SYNC || path.resolve(__dirname, "..", ".sync"); // registro de la sincronización con GitHub (tools/sincronizar-notas.ps1)
const PUBLIC = path.resolve(__dirname, "..", "public");
const CARPETAS = ["asignaturas", "temas", "examenes", "sesiones", "notas", "repaso", "fichas", "calendario"];
const PAPELERA = path.join(BASE, "papelera"); // notas eliminadas desde la web
const HOSTS = ["localhost:" + PORT, "127.0.0.1:" + PORT];
// Único programa externo que puede ejecutar la web: pdftotext (sin tokens). DBT_PDFTOTEXT lo cambia.
const PDFTOTEXT_GIT = "C:\\Program Files\\Git\\mingw64\\bin\\pdftotext.exe";
const PDFTOTEXT = process.env.DBT_PDFTOTEXT || (fs.existsSync(PDFTOTEXT_GIT) ? PDFTOTEXT_GIT : "pdftotext");

module.exports = { PORT, BASE, VAULT, RAW, COPIAS, SYNC, PUBLIC, CARPETAS, PAPELERA, HOSTS, PDFTOTEXT };
