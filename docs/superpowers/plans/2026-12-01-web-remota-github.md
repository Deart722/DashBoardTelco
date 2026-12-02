# DashBoardTelco fuera de casa con GitHub: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la web de DashBoardTelco funcione desde GitHub Pages con el PC apagado, leyendo un panel JSON que construye GitHub Actions y escribiendo las notas en un repositorio privado por la API de GitHub; y un configurador que lo monte.

**Architecture:** el código sale del vault a `C:\Proyectos\DashBoardTelco`; `C:\Vault` pasa a ser el repositorio privado de notas. La lógica de escritura se convierte en operaciones puras sobre una interfaz `Almacen` que tiene dos implementaciones: disco (servidor local) y GitHub (navegador). Un flujo de Actions en el repositorio de notas ejecuta `tools/construir-panel.js` y publica el JSON en la rama `panel`.

**Tech Stack:** Node 24 sin dependencias (CommonJS en `server/`, módulos ES en `public/`, `require()` de ESM), js-yaml vendorizado, HTML/CSS/JS sin framework, API REST de GitHub, GitHub Actions y Pages, PowerShell para el configurador y la sincronización.

**Spec:** `docs/superpowers/specs/2026-12-01-web-remota-github-design.md` (léelo entero; incluye «Decisiones tras la revisión»).

## Global Constraints

- Nada gasta tokens. Sin dependencias nuevas; nunca `node_modules` dentro de `C:\Vault`. Lo que haga falta se vendoriza con su licencia.
- Finales de línea LF. JS y CSS se editan con Edit/Write, nunca con Python.
- Pruebas: `node --test --test-concurrency=1 "test/*.test.js"` desde `web/`, con vaults temporales y el servidor de pruebas fuera del 3000. Deben quedar en verde al final de cada tarea.
- Protecciones locales intactas: servidor solo en `127.0.0.1`, cabecera `Host`, `X-DBT` y origen `localhost` para escribir, 409 al crear si existe y al editar si cambió, eliminar = mover a `papelera/`, borrado definitivo solo desde la vista Papelera con `confirmar:true`.
- Ningún dato personal (notas, calificaciones, nombres de asignaturas reales) en el repositorio público `Deart722/DashBoardTelco`, en sus pruebas ni en los registros de Actions. Los scripts de Actions solo imprimen recuentos.
- `raw/`, `.obsidian/`, `graphify-out/` nunca se suben al repositorio de notas.
- Textos de interfaz en español, en frase normal, con verbos claros. Mensajes de error que dicen qué pasó y qué hacer.
- Mensajes exactos que ya existen y se conservan: `"La nota cambió; recarga."` (409 de edición).
- El servidor del puerto 3000 solo se para una vez, en la Tarea 1, por su PID.

## Review Focus

1. Token caducado, revocado o sin permisos: la web remota debe decir «El token no es válido o no tiene permiso sobre el repositorio; vuelve a conectar este dispositivo» y llevar a `#/conectar`, nunca quedarse en blanco. (Tarea 8 y 9)
2. Primer uso, rama `panel` aún inexistente o vacía: aviso «El panel se está preparando en GitHub; vuelve a intentarlo en un par de minutos», sin error de JavaScript. (Tarea 9)
3. Nota cambiada en Obsidian u otro dispositivo después de que la web la viera: la escritura remota responde «La nota cambió; recarga.» y no sube nada. (Tarea 8 y 10)
4. Sin conexión en la tablet al guardar: error legible y la superposición local **no** se guarda (solo tras una escritura confirmada). (Tarea 10)
5. Nombres de nota con tildes, espacios, `#`, `(2)` y CRLF en el contenido: rutas de la API codificadas por segmento con `encodeURIComponent`, y el texto escrito conserva el fin de línea original. (Tarea 8)

---

## Fase 0: mudanza

### Task 1: Sacar el código del vault

**Files:**
- Move: `C:\Vault\DashBoardTelco\{.git, .gitignore, .gitattributes, README.md, LICENSE, CLAUDE.md, docs, web, .claude}` → `C:\Proyectos\DashBoardTelco\` (con `robocopy /E /MOVE`; `plantillas/` se **copia**, no se mueve)
- Create: `C:\Vault\DashBoardTelco\CLAUDE.md` (solo «Carpetas» y «Reglas de las notas» del actual, más una línea: el código está en `C:\Proyectos\DashBoardTelco`)
- Modify: `web/server/config.js:7` (vault por defecto), `web/lanzar/DashBoardTelco.cmd`, `web/lanzar/crear-acceso-directo.ps1`, `web/lanzar/dashboardtelco.sh`, `web/copia/copia-vault.ps1` (rutas por defecto `-Origen C:\Vault`, `-Copias C:\Proyectos\DashBoardTelco\web\.copias`; excluir `.git` de la raíz del vault), tarea programada `CopiaVault`, `C:\Vault\.claude\agents\disenador-web.md` y `verificador-web.md`, `C:\Vault\CLAUDE.md` (tabla de agentes y plugins), `CLAUDE.md` del repositorio (rutas), `web/README.md`, `.gitignore` del repositorio (añadir `!/docs/`), hooks de `.claude/` (rutas)
- Test: `web/test/config.test.js`

**Interfaces:**
- Produces: `config.VAULT` = `process.env.DBT_VAULT` o, si falta, `C:\Vault` (en Windows) — el resto de `config` igual.

- [ ] **Step 1: Write the failing test** `config: sin DBT_VAULT el vault es C:\Vault` (cargar `server/config.js` en un proceso hijo sin `DBT_VAULT` y comprobar `VAULT === "C:\\Vault"`); y `con DBT_VAULT manda la variable`.
- [ ] **Step 2: Run** `node --test test/config.test.js` → FAIL (hoy el defecto es `../../..`).
- [ ] **Step 3: Implement** el nuevo defecto en `config.js` (en otras plataformas, `path.join(os.homedir(), "Vault")`).
- [ ] **Step 4: Run** `node --test test/config.test.js` → PASS.
- [ ] **Step 5: Mudanza.** Anotar el PID del 3000 (`netstat -ano | findstr 127.0.0.1:3000`). `robocopy` a `C:\Proyectos\DashBoardTelco` con `/MOVE` de lo listado (copiar `plantillas/`). Comprobar en la ruta nueva: `git status` limpio y `git log` con los mismos commits.
- [ ] **Step 6: Actualizar rutas** en todos los archivos listados y en la tarea `CopiaVault` (`schtasks /Change /TN CopiaVault /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\Proyectos\DashBoardTelco\web\copia\copia-vault.ps1"`). `lanzar/DashBoardTelco.cmd` exporta `DBT_VAULT=C:\Vault` antes de `node server.js`.
- [ ] **Step 7: Reiniciar el 3000.** `taskkill /PID <pid>`; arrancar desde `C:\Proyectos\DashBoardTelco\web\lanzar\DashBoardTelco.cmd`; `curl http://127.0.0.1:3000/api/data` → 200 con las asignaturas reales.
- [ ] **Step 8: Run** todas las pruebas desde `C:\Proyectos\DashBoardTelco\web` → PASS. Comprobar que en `C:\Vault\DashBoardTelco` ya no hay `.git` ni `web/` y siguen las carpetas de datos.
- [ ] **Step 9: Commit** `Mudanza: el código sale del vault (C:\Proyectos\DashBoardTelco) y el vault se indica con DBT_VAULT` y push.

## Fase 1: núcleo compartido

### Task 2: Frontmatter compartido

**Files:**
- Move: `web/server/vendor/js-yaml.mjs` y su licencia → `web/public/vendor/js-yaml/`
- Create: `web/public/js/nucleo/frontmatter.js`, `web/public/js/nucleo/error.js`
- Modify: `web/server/lib/vault.js` (`iniciar`, `separar`, `anadirALista`), `web/server/routes/editar.js` (`serializar`, `cabecera`, `reescribir`), `web/server/lib/http.js` (`Err` acepta `ErrorNota`)
- Test: `web/test/nucleo-frontmatter.test.js`

**Interfaces:**
- Produces (`nucleo/error.js`): `class ErrorNota extends Error { constructor(estado: number, mensaje: string) }`, `const CAMBIO = "La nota cambió; recarga."`.
- Produces (`nucleo/frontmatter.js`): `separar(texto) -> { fm: object, cuerpo: string }`, `reescribir(texto, cambios: object, anadir = false) -> string` (lanza `ErrorNota(400, …)` con los mismos mensajes de hoy), `anadirALista(texto, clave, enlace) -> string`.

- [ ] **Step 1: Write the failing tests:** `reescribir conserva orden, cuerpo y CRLF` (entrada con `\r\n`, cambia `flojo: false`→`true`, la salida solo difiere en esa línea y sigue con `\r\n`); `reescribir con anadir añade al final del frontmatter`; `clave ausente sin anadir lanza ErrorNota 400`; `anadirALista añade a una lista vacía []`.
- [ ] **Step 2: Run** `node --test test/nucleo-frontmatter.test.js` → FAIL (módulo inexistente).
- [ ] **Step 3: Implement** moviendo el código actual sin cambiar su comportamiento; el servidor lo carga con `require()` (ESM síncrono de Node 24); `http.js` trata `ErrorNota` como `Err` (mismo `estado`).
- [ ] **Step 4: Run** la prueba nueva y la suite completa → PASS.
- [ ] **Step 5: Commit** `Núcleo: frontmatter compartido entre servidor y navegador`.

### Task 3: Interpretar notas sin disco

**Files:**
- Create: `web/public/js/nucleo/notas.js`
- Modify: `web/server/lib/vault.js` (`leerNota`, `seccionDe`, `rangoSeccion`, `anadirCasilla`, `anadirArchivo`, `anadirEjercicio` delegan en el núcleo)
- Test: `web/test/nucleo-notas.test.js`

**Interfaces:**
- Produces: `interpretarNota(texto, { carpeta, archivo, version }) -> object` — el mismo objeto que `vault.leerNota` hoy, con `mtime: version` (número en disco, SHA en GitHub). Y `seccionDe`, `rangoSeccion`, `anadirCasilla`, `anadirArchivo`, `anadirEjercicio` con sus firmas actuales.

- [ ] **Step 1: Write the failing tests:** para cada fixture de `test/datos/` (o notas mínimas de examen con `## Plan semanal`, tema con ejercicios, ficha con ejercicios), `interpretarNota(texto, …)` produce exactamente lo que producía `vault.leerNota` (comparar `deepEqual` con el resultado actual guardado en la propia prueba).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** separando lectura de disco (`fs`, `stat`) de la interpretación.
- [ ] **Step 4: Run** prueba nueva y suite → PASS.
- [ ] **Step 5: Commit** `Núcleo: interpretar notas sin acceso a disco`.

### Task 4: Operaciones sobre un Almacen

**Files:**
- Create: `web/public/js/nucleo/almacen.js` (documentación de la interfaz y `rutaNota(carpeta, archivo)`), `web/public/js/nucleo/operaciones.js`, `web/server/lib/almacen-disco.js`, `web/test/ayuda-almacen.js` (`AlmacenMemoria`)
- Modify: `web/server/routes/editar.js`, `web/server/routes/anadir.js` (las rutas de escritura pasan a ser `json((b) => operaciones.<op>(almacenDisco, b))`; `subirArchivo`, `asignar`, procesar e importar se quedan en el servidor)
- Test: `web/test/operaciones.test.js`

**Interfaces:**
- Produces (`Almacen`, todo `async`, rutas relativas al vault con `/`, p. ej. `DashBoardTelco/temas/X.md`):
  - `leer(rel) -> { texto, version }` (404 `ErrorNota` si no existe)
  - `existe(rel) -> boolean`
  - `listar(dirRel) -> string[]` (nombres de archivo `.md`, sin carpeta)
  - `escribir(rel, texto, version) -> versionNueva` (409 `CAMBIO` si `version` no es la actual)
  - `crear(rel, texto) -> version` (409 «Ya existe …; no se sobrescribe» si existe; mismo texto que hoy por tipo de nota)
  - `mover(deRel, aRel, version) -> void` (409 si destino existe o versión distinta)
  - `borrar(rel, version) -> void`
  - `borrarVarios(rels: string[]) -> number`
  - `notas(carpeta) -> object[]` (notas interpretadas de esa carpeta de `DashBoardTelco/`)
  - `enlazanA(rel) -> string[]` (rutas de notas que enlazan a `rel`)
- Produces (`operaciones.js`), cada una `async (almacen, b, { hoy = new Date() } = {}) -> string` (mensaje): `editar`, `quitarArchivo`, `archivar`, `eliminar`, `restaurar`, `borrarDePapelera`, `vaciarPapelera`, `responderPregunta`, `marcarPlan`, `tareaPlan`, `marcarEjercicio`, `entregable`, `asignatura`, `tema`, `examen`, `pregunta`, `sesion`, `calificacion`. Y `calcularRepaso(fm, acierto, hoy)` exportada.
- Produces (`almacen-disco.js`): `almacenDisco` (implementa `Almacen` sobre `BASE`/`VAULT` de `config`, con las comprobaciones de `dentro()` y la caché de `vault.js`).

- [ ] **Step 1: Write the failing tests** en `operaciones.test.js` con `AlmacenMemoria` (mapa ruta→{texto, version}): `responderPregunta acierto escribe proximo_repaso, intervalo, facilidad, ultimo, repasos`; `editar con versión vieja lanza 409 CAMBIO y no escribe`; `eliminar mueve a papelera con el nombre AAAA-MM-DD HHMMSS carpeta - nombre.md`; `pregunta numera P<n> como el mayor + 1`; `vaciarPapelera con total distinto lanza 409`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** moviendo la lógica de las rutas a `operaciones.js` (sin `fs`), y `almacenDisco` con las mismas comprobaciones de ruta que hoy.
- [ ] **Step 4: Run** la prueba nueva y la **suite completa sin modificar las pruebas existentes** → PASS.
- [ ] **Step 5: Commit** `Núcleo: operaciones de escritura sobre una interfaz Almacen`.

## Fase 2: panel

### Task 5: construir-panel

**Files:**
- Create: `web/tools/construir-panel.js`
- Modify: `web/server/routes/datos.js` (exportar `construirDatos({ archivo })` que hoy hace la ruta), `web/server/routes/ficha.js` (exportar `detalleFicha(archivo)`), `web/server/lib/enlaces.js` (marcar `soloPC: true` en recursos cuya ruta empiece por `raw/` cuando `process.env.DBT_PANEL === "1"`)
- Test: `web/test/construir-panel.test.js`

**Interfaces:**
- Produces: CLI `node tools/construir-panel.js --vault <dir> --salida <dir>` que escribe `datos.json`, `datos-archivo.json`, `grafo.json`, `papelera.json` (lista completa), `fichas.json` (`{ <archivo>: ejercicios }`), `meta.json` (`{ commit, construido }`; `commit` de `GITHUB_SHA` o `git rev-parse HEAD`, `null` si no hay). En todas las notas, `mtime` = SHA de blob de Git del archivo: `sha1("blob " + bytes + "\0" + contenido)`.
- Imprime solo: `Panel: N notas, M fichas, K en papelera`.

- [ ] **Step 1: Write the failing tests:** con `vaultTemporal` (asignatura, tema que enlaza `[[raw/A/t.pdf]]`, ficha, nota en papelera, sin `raw/`): existen los 6 archivos; `mtime` de una nota es igual al SHA de blob calculado en la prueba; el recurso de `raw/` lleva `soloPC: true`; la salida estándar no contiene el nombre de la asignatura.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** reutilizando `construirDatos`, `enlaces.construir`, `vault.leerPapelera`, `detalleFicha`.
- [ ] **Step 4: Run** prueba nueva y suite → PASS.
- [ ] **Step 5: Commit** `Panel: construir los JSON de la web remota desde un vault`.

### Task 6: «Archivo en el PC»

**Files:**
- Modify: las vistas que pintan `recursos` (buscar `recursos` en `web/public/js/views/`: apuntes, examenes anteriores, hoja) y `web/public/css/style.css`
- Test: `web/test/cliente-modulos.test.js` (sigue en verde)

- [ ] **Step 1:** donde hoy un recurso sin `ruta` se pinta como enlace roto, si `recurso.soloPC` pintar el nombre con la etiqueta `.tag.neutra` «Archivo en el PC» y sin enlace.
- [ ] **Step 2: Run** la suite → PASS; comprobar a ojo en el 3001 con un panel generado por la Tarea 5 servido como estático.
- [ ] **Step 3: Commit** `Web: los archivos de raw/ en remoto se muestran como «Archivo en el PC»`.

## Fase 3: web remota

### Task 7: Cliente de la API de GitHub

**Files:**
- Create: `web/public/js/remoto/github.js`
- Test: `web/test/remoto-github.test.js` (importa el módulo con `import()` y le pasa un `fetch` falso)

**Interfaces:**
- Produces: `crearClienteGitHub({ repo, token, fetch = globalThis.fetch })` con:
  - `leerPanel(nombre) -> object | null` (GET `contents/<nombre>?ref=panel` con `Accept: application/vnd.github.raw`; 404 → `null`)
  - `leerArchivo(ruta) -> { texto, sha }` (GET `contents`, decodifica base64 a UTF-8)
  - `ponerArchivo(ruta, texto, sha | null, mensaje) -> shaNuevo` (PUT; 409/422 con `sha` → `ErrorNota(409, CAMBIO)`; 422 sin `sha` → `ErrorNota(409, "Ya existe; no se sobrescribe.")`)
  - `borrarArchivo(ruta, sha, mensaje)`
  - `commitVarios(cambios: { ruta, texto: string | null, shaEsperado: string | null }[], mensaje) -> void` (API de datos de Git: ref → árbol → commit → actualizar ref; si la actualización de ref falla por avance de la rama, reconstruye una vez sobre la punta nueva tras recomprobar cada `shaEsperado`)
  - 401/403 → `ErrorNota(401, "El token no es válido o no tiene permiso sobre el repositorio; vuelve a conectar este dispositivo.")`; error de red → `ErrorNota(0, "No hay conexión con GitHub. Comprueba la conexión e inténtalo de nuevo.")`
  - Rutas codificadas por segmento con `encodeURIComponent`.

- [ ] **Step 1: Write the failing tests:** `ponerArchivo con sha viejo da 409 CAMBIO`; `ruta con tildes, espacios y # se codifica por segmento`; `texto con CRLF y tildes ida y vuelta por base64 sin cambios`; `401 da el mensaje de token`; `fetch que lanza da el mensaje de conexión`; `commitVarios reintenta una vez si la rama avanzó y falla con 409 si un shaEsperado cambió`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `Remoto: cliente mínimo de la API de GitHub`.

### Task 8: AlmacenGitHub con superposición

**Files:**
- Create: `web/public/js/remoto/almacen-github.js`
- Test: `web/test/remoto-almacen.test.js`

**Interfaces:**
- Consumes: `crearClienteGitHub` (Tarea 7), `interpretarNota` (Tarea 3), interfaz `Almacen` (Tarea 4).
- Produces: `crearAlmacenGitHub({ cliente, datos, grafo, papelera, guardar = localStorage })` que implementa `Almacen` (las lecturas de `notas()`/`enlazanA()`/`listar()` salen de los JSON del panel; `leer()` va a la API) y además:
  - `superponer(datos) -> datos` aplica las notas escritas por este dispositivo (clave `localStorage` `dbt.remoto.superpuestas`: `[{ rel, carpeta, archivo, base, sha, texto }]`) y descarta las que el panel ya refleja (el `mtime` del panel para `rel` es distinto de `base`).
  - Cada escritura correcta registra su entrada; una escritura que falla no registra nada.

- [ ] **Step 1: Write the failing tests:** `tras responder una pregunta, superponer devuelve proximo_repaso nuevo aunque datos.json sea viejo`; `una segunda escritura sobre la misma nota usa el sha escrito, no el del panel`; `cuando el panel trae otro mtime para la nota, la superposición se descarta`; `si ponerArchivo falla, no se guarda nada en la superposición`; `escribir sobre una nota cambiada fuera (sha actual ≠ esperado) da 409 CAMBIO`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `Remoto: Almacen sobre GitHub con superposición de cambios propios`.

### Task 9: Modo remoto en la web y pantalla Conectar

**Files:**
- Create: `web/public/js/views/conectar.js`, `web/public/js/remoto/conexion.js`
- Modify: `web/public/js/lib/api.js`, `web/public/js/app.js` (ruta `#/conectar`, sin SSE en remoto, sondeo), las vistas con funciones solo de casa (Procesar, Importar, subir archivos en `anadir.js`, Asignar, PDF, aviso de copia, grafo graphify), `web/README.md`
- Test: `web/test/remoto-api.test.js`, `web/test/cliente-modulos.test.js`

**Interfaces:**
- Produces (`conexion.js`): `leerConexion() -> { repo, token } | null` (clave `localStorage` `dbt.remoto.conexion`), `guardarConexion({ repo, token })`, `olvidarConexion()`.
- Produces (`api.js`): `modoRemoto() -> boolean` (`location.hostname` no es `localhost` ni `127.0.0.1`), `soloCasa() -> boolean` (= `modoRemoto()`); `leerDatos`, `leerFicha`, `leerPapelera`, `leerGrafo` y `enviarJSON(ruta, datos, opciones)` mantienen firma y en remoto usan el panel y `operaciones.<op>(almacenGitHub, datos)` según la tabla `RUTAS_REMOTAS = { "editar": "editar", "repaso/responder": "responderPregunta", "plan/marcar": "marcarPlan", "plan/tarea": "tareaPlan", "ejercicio/marcar": "marcarEjercicio", "entregable/anadir": "entregable", "quitar-archivo": "quitarArchivo", "archivar": "archivar", "eliminar": "eliminar", "restaurar": "restaurar", "papelera/borrar": "borrarDePapelera", "papelera/vaciar": "vaciarPapelera", "asignatura": "asignatura", "tema": "tema", "examen": "examen", "pregunta": "pregunta", "sesion": "sesion", "calificacion": "calificacion" }`; cualquier otra ruta en remoto → `ErrorNota(400, "Solo disponible en casa, con el PC.")`.
- Sondeo remoto: al volver a la pestaña y cada 60 s con la pestaña visible, `leerPanel("meta.json")`; si `commit` cambió, recargar datos y repintar.

- [ ] **Step 1: Write the failing tests** (`remoto-api.test.js`, con `location`, `localStorage` y `fetch` falsos): `sin conexión guardada, leerDatos en remoto lanza un ErrorNota que app.js convierte en ir a #/conectar`; `rama panel inexistente da el aviso "El panel se está preparando en GitHub; vuelve a intentarlo en un par de minutos."`; `enviarJSON("procesar") en remoto da "Solo disponible en casa, con el PC."`; `enviarJSON("repaso/responder") en remoto llega a operaciones.responderPregunta`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `api.js`, `conexion.js` y la vista Conectar: campo «Repositorio de notas» (`Deart722/dashboardtelco-notas` por defecto), campo de token (tipo contraseña), botón «Conectar este dispositivo» que prueba `leerPanel("meta.json")` antes de guardar, botón «Desconectar este dispositivo», y el aviso: «El token se guarda solo en este navegador. No lo uses en equipos compartidos.» En remoto, ocultar o deshabilitar con el texto «Solo disponible en casa, con el PC» lo listado arriba.
- [ ] **Step 4: Run** la suite → PASS. Servir `public/` como estático en el 3001 contra un repositorio de prueba (Tarea 12) y comprobar ver, responder repaso y marcar ejercicio.
- [ ] **Step 5: Commit** `Remoto: modo GitHub en la web, pantalla Conectar y funciones solo de casa`.

## Fase 4: automatización

### Task 10: Flujos de GitHub Actions

**Files:**
- Create: `.github/workflows/pages.yml` (repositorio público: en cada push a `main` despliega `web/public` en Pages con `actions/upload-pages-artifact` y `actions/deploy-pages`), `web/remoto/panel.yml` (plantilla que el configurador copia al repositorio de notas como `.github/workflows/panel.yml`)
- Test: `web/test/flujos.test.js` (los lee con js-yaml)

**Interfaces:**
- `panel.yml`: `on: push (main) + workflow_dispatch`; `concurrency: { group: panel, cancel-in-progress: false }`; `permissions: { contents: write }`; pasos: `sleep 45`; checkout de notas (`path: notas`); checkout de `Deart722/DashBoardTelco` (`path: herramienta`); `actions/setup-node` con Node 24; `node herramienta/web/tools/construir-panel.js --vault notas --salida panel`; publicar `panel/` como commit único en la rama huérfana `panel` con `git push --force`.

- [ ] **Step 1: Write the failing tests:** `panel.yml tiene concurrency panel sin cancelar, permisos contents write y no usa secrets`; `ningún paso hace echo ni cat de archivos de notas`; `pages.yml solo publica web/public`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `Actions: despliegue en Pages y plantilla del flujo panel`.

### Task 11: Sincronización del PC

**Files:**
- Create: `web/tools/sincronizar-notas.ps1`, `web/server/routes/sync.js` (`GET /api/sync` → `{ fecha, resultado, mensaje }` de `web/.sync/estado.json`, como `/api/copia`), aviso en la web local igual que el de la copia
- Test: `web/test/sincronizar.test.js` (crea un repositorio remoto desnudo y dos clones temporales, ejecuta el script con `-Vault <clon>` y `-Registro <dir>`)

**Interfaces:**
- `sincronizar-notas.ps1 [-Vault C:\Vault] [-Registro C:\Proyectos\DashBoardTelco\web\.sync]`: guarda inicial contra conflictos o rebase sin terminar; escribe `raw-indice.json`; `git add -A` (el `.gitignore` de lista blanca decide); commit `pc: sincronización AAAA-MM-DD HH:MM` si hay cambios; `git pull --rebase` (sin autostash); si falla, `git rebase --abort`, escribe `ERROR` y sale sin subir; si no, `git push`. Escribe `sync.log` (líneas `OK`/`ERROR`) y `estado.json`.

- [ ] **Step 1: Write the failing tests:** `sube un cambio local`; `baja un cambio remoto`; `con conflicto no sube nada y escribe ERROR en estado.json`; `/api/sync devuelve el estado`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `PC: sincronización de notas con GitHub sin Obsidian`.

### Task 12: Configurador

**Files:**
- Create: `web/tools/configurar-remoto.ps1`, `web/remoto/gitignore-notas.txt` (lista blanca del spec §2), `web/remoto/gitattributes-notas.txt` (`*.md text eol=lf`), sección «Usar DashBoardTelco fuera de casa» en `web/README.md`
- Test: `web/test/configurar.test.js` (ejecuta con `-Simular -Vault <vault temporal>` y comprueba la lista de acciones impresa)

**Interfaces:**
- `configurar-remoto.ps1 [-Vault C:\Vault] [-RepoNotas Deart722/dashboardtelco-notas] [-Simular]`: los 7 pasos del spec §7 más la tarea programada `SincronizarNotas` (cada 10 min y al iniciar sesión, oculta, ejecuta `sincronizar-notas.ps1`). Idempotente. Pide `S/N` antes de crear el repositorio, de subir y de crear la tarea. Antes de subir muestra carpetas y tamaño. Nunca pide ni guarda el token; abre `https://github.com/settings/personal-access-tokens/new` y explica: «Solo el repositorio dashboardtelco-notas», «Contents: Read and write», «Metadata: Read».

- [ ] **Step 1: Write the failing test:** con `-Simular`, la salida lista en orden: comprobar herramientas, crear repositorio privado, inicializar vault con lista blanca, subir, activar Pages, lanzar flujo panel, crear tarea SincronizarNotas, instrucciones del token; y no crea nada en disco salvo en el vault temporal.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `Configurador de DashBoardTelco fuera de casa` y push (Pages se despliega).

## Fase 5: puesta en marcha (con el usuario)

### Task 13: Configuración real y prueba de punta a punta

- [ ] **Step 1:** ejecutar `configurar-remoto.ps1` en el PC con el usuario (confirmaciones S/N suyas). Comprobar en GitHub: repositorio privado con notas y sin `raw/`; rama `panel` con los 6 JSON; Pages publicado.
- [ ] **Step 2:** el usuario crea el token y conecta el navegador integrado a `https://deart722.github.io/DashBoardTelco/#/conectar`.
- [ ] **Step 3:** ciclo completo en remoto con una asignatura «PRUEBA remoto»: crear asignatura y pregunta, responder repaso (la pregunta no reaparece al recargar), marcar un ejercicio, apuntar sesión, eliminar y restaurar, borrar de la papelera. Esperar el panel y comprobar que refleja todo; ejecutar `SincronizarNotas` y ver los cambios en `C:\Vault`.
- [ ] **Step 4:** conflicto: editar en Obsidian una nota, no sincronizar el navegador, guardar desde la web remota → «La nota cambió; recarga.».
- [ ] **Step 5:** limpiar «PRUEBA remoto» desde la web; actualizar `CLAUDE.md` del repositorio y del vault con las reglas nuevas (modo remoto, sincronización); commit y push.
