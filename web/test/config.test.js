// Mudanza: el código vive fuera del vault; el vault se indica con DBT_VAULT y, sin ella, es C:\Vault.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

const CONFIG = path.join(__dirname, "..", "server", "config.js");

// Carga config.js en un proceso hijo, con o sin DBT_VAULT, y devuelve su VAULT.
function vaultDeConfig(archivo, dbtVault) {
  const entorno = { ...process.env };
  delete entorno.DBT_VAULT;
  if (dbtVault !== undefined) entorno.DBT_VAULT = dbtVault;
  const salida = execFileSync(process.execPath, ["-e", `process.stdout.write(JSON.stringify(require(${JSON.stringify(archivo)}).VAULT))`], { env: entorno, encoding: "utf8" });
  return JSON.parse(salida);
}

const VAULT_POR_DEFECTO = process.platform === "win32" ? "C:\\Vault" : path.join(os.homedir(), "Vault");

test("config: sin DBT_VAULT el vault es C:\\Vault", () => {
  assert.equal(vaultDeConfig(CONFIG), VAULT_POR_DEFECTO);
});

test("config: el vault por defecto no depende de dónde esté el código", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dbt-config-"));
  try {
    const carpeta = path.join(tmp, "a", "b", "web", "server");
    fs.mkdirSync(carpeta, { recursive: true });
    const copia = path.join(carpeta, "config.js");
    fs.copyFileSync(CONFIG, copia);
    assert.equal(vaultDeConfig(copia), VAULT_POR_DEFECTO);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("config: con DBT_VAULT manda la variable", () => {
  const otro = path.join(os.tmpdir(), "vault-de-prueba");
  assert.equal(vaultDeConfig(CONFIG, otro), path.resolve(otro));
});
