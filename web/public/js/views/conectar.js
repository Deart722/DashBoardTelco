// Pantalla «Conectar este dispositivo» (#/conectar): repositorio de notas y token de GitHub para la web remota.
// Prueba el token leyendo meta.json del panel antes de guardarlo; «Desconectar» borra el token y los cambios propios pendientes.
// En casa (servidor local) no hace falta: la web lee las notas del PC.
import { el, ayuda } from "../lib/dom.js";
import { modoRemoto, probarConexion, reiniciarRemoto } from "../lib/api.js";
import { leerConexion, guardarConexion, olvidarConexion, motivoConexion, fijarMotivo } from "../remoto/conexion.js";

const REPO_DEFECTO = "Deart722/dashboardtelco-notas";
const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const SIN_CONECTAR = "Este dispositivo aún no está conectado a tu repositorio de notas.";

// Guardar y leer el token en el gestor de contraseñas del navegador. Nunca falla: si el navegador no lo admite
// o la persona dice que no, se sigue sin él (el token ya queda en localStorage).
async function guardarEnGestor(repo, token) {
  try {
    if (!window.PasswordCredential || !navigator.credentials?.store) return;
    await navigator.credentials.store(new PasswordCredential({ id: repo, password: token, name: "DashBoardTelco · " + repo }));
  } catch { /* sin gestor */ }
}
async function leerDeGestor() {
  try {
    if (!window.PasswordCredential || !navigator.credentials?.get) return null;
    const c = await navigator.credentials.get({ password: true, mediation: "optional" });
    return c && c.type === "password" && c.password ? c : null;
  } catch { return null; }
}

export default function conectar() {
  if (!modoRemoto()) return el("section", { id: "conectar" },
    el("p", {}, "En casa no hace falta: esta web lee las notas directamente del PC. Conecta solo la web de GitHub Pages (en la tablet o en otro equipo)."));

  const guardada = leerConexion();
  const situacion = el("p", { class: "muted" }, guardada ? "Este dispositivo está conectado a " + guardada.repo + "." : SIN_CONECTAR);
  // name + autocomplete username/current-password: el gestor de contraseñas del navegador (Google, Samsung, Bitwarden…)
  // reconoce el formulario como un inicio de sesión, ofrece guardar el token y lo rellena en otros dispositivos.
  const repo = el("input", { type: "text", name: "username", id: "dbt-repo", required: "", value: guardada?.repo || REPO_DEFECTO, autocomplete: "username", spellcheck: "false", autocapitalize: "off" });
  const token = el("input", { type: "password", name: "password", id: "dbt-token", autocomplete: "current-password", spellcheck: "false", placeholder: guardada ? "Ya hay uno guardado; pega otro para cambiarlo" : "github_pat_…" });
  const conectarBtn = el("button", { type: "submit", class: "btn" }, "Conectar este dispositivo");
  const msg = el("div", { class: "msg", role: "status" });
  const errEl = el("div", { class: "msg err", role: "alert", hidden: "" });
  const error = (t) => { msg.replaceChildren(); errEl.replaceChildren("✘ " + t); errEl.hidden = false; };
  // Motivo que dejó app.js (motivoConexion, en remoto/conexion.js; no se borra al leerlo, así sobrevive a repintar dos veces).
  // Sin conexión guardada el motivo ya lo dice la pantalla: solo se muestran los errores reales (token rechazado…)
  if (motivoConexion() && guardada) error(motivoConexion());

  const f = el("form", { class: "form", novalidate: "" },
    el("p", { class: "aviso", role: "note" }, "El token se guarda solo en este navegador. No lo uses en equipos compartidos."),
    el("div", { class: "campos" },
      el("label", { class: "campo ancho" }, el("span", {}, "Repositorio de notas"), repo, el("small", {}, "Propietario/nombre del repositorio privado donde están tus notas.")),
      el("label", { class: "campo ancho" }, el("span", {}, "Token de GitHub"), token, el("small", {}, "Token de grano fino limitado a ese repositorio, con permiso «Contents: Read and write»."))),
    el("div", { class: "acciones" }, conectarBtn, msg, errEl));

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    errEl.hidden = true;
    const r = repo.value.trim(), t = token.value.trim() || guardada?.token || "";
    if (!REPO_RE.test(r)) { error("Escribe el repositorio como propietario/nombre, p. ej. " + REPO_DEFECTO + "."); repo.focus(); return; }
    if (!t) { error("Pega el token de GitHub."); token.focus(); return; }
    conectarBtn.disabled = true; conectarBtn.setAttribute("aria-busy", "true"); msg.className = "msg"; msg.replaceChildren("Comprobando con GitHub…");
    try {
      const hayPanel = await probarConexion({ repo: r, token: t });
      try { guardarConexion({ repo: r, token: t }); }
      catch { throw new Error("Este navegador no deja guardar datos (¿modo privado?). Abre la web en una ventana normal."); }
      await guardarEnGestor(r, t);
      await reiniciarRemoto();
      fijarMotivo("");
      window.dispatchEvent(new CustomEvent("dbt:conexion")); // los datos en memoria eran de otra conexión (o de ninguna)
      if (hayPanel) { msg.className = "msg ok"; msg.replaceChildren("✔ Conectado. Cargando tus datos…"); location.hash = "#/hoy"; }
      else { msg.className = "msg ok"; msg.replaceChildren("✔ Conectado. El panel se está preparando en GitHub; vuelve a intentarlo en un par de minutos."); }
    } catch (er) { error(er.message); }
    finally { conectarBtn.disabled = false; conectarBtn.removeAttribute("aria-busy"); }
  });

  // Sin conexión guardada, pide al gestor de contraseñas el token que ya guardó (Credential Management API:
  // Chrome, Edge y Samsung Internet; en los demás no hace nada y queda el autorrelleno normal del formulario).
  if (!guardada) leerDeGestor().then((c) => {
    if (!c || token.value) return;
    if (REPO_RE.test(c.id)) repo.value = c.id;
    token.value = c.password;
    msg.className = "msg"; msg.replaceChildren("Token recuperado de tu gestor de contraseñas. Pulsa «Conectar este dispositivo».");
  });

  const desconectar = el("button", { type: "button", class: "btn-sec peligro" }, "Desconectar este dispositivo");
  desconectar.addEventListener("click", async () => {
    if (!confirm("¿Desconectar este dispositivo?\n\nSe borran de este navegador el token y los cambios que aún no muestra el panel. Tus notas en GitHub no cambian.")) return;
    olvidarConexion();
    fijarMotivo("");
    await reiniciarRemoto();
    window.dispatchEvent(new CustomEvent("dbt:conexion"));
    token.value = ""; token.placeholder = "github_pat_…"; pie.hidden = true; situacion.textContent = SIN_CONECTAR;
    errEl.hidden = true; msg.className = "msg ok"; msg.replaceChildren("✔ Este dispositivo ya no tiene acceso a tus notas.");
  });
  const pie = el("p", { class: "acciones" }, desconectar);
  pie.hidden = !guardada;

  return el("section", { id: "conectar" },
    situacion,
    ayuda("En GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. En «Repository access» elige solo tu repositorio de notas y en «Permissions» da «Contents: Read and write» (Metadata: Read va incluido). Copia el token y pégalo aquí.",
      el("br"), "La web solo envía el token a api.github.com. Lo que necesita el PC (procesar archivos, importar, subir archivos, el PDF del examen antiguo, el grafo de graphify) aparece como «Solo disponible en casa, con el PC»."),
    f, pie);
}
