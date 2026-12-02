# DashBoardTelco fuera de casa con GitHub (diseño)

Fecha: 2026-12-01. Estado: aprobado por el usuario en la conversación («hazlo con GitHub como en la forma 1, tienes todo mi permiso»).

## Intención

El usuario quiere consultar y usar DashBoardTelco desde la tablet (iPad, Android o Windows) o desde otro ordenador **con su PC apagado** y **sin arrancar ningún servidor**: ver el panel, hacer ejercicios, responder el repaso, marcar el plan semanal, apuntar sesiones y calificaciones y el resto de lo que hace la web. Todo **gratis** y sin gastar tokens. Quiere además una **herramienta que lo configure todo**.

Hoy la web es un servidor Node local (`web/server/`, solo `127.0.0.1`) que lee y escribe las notas Markdown del vault (`C:\Vault\DashBoardTelco\<carpeta>\*.md`). Con el PC apagado no hay nada que sirva esos archivos, así que las notas tienen que estar también en la nube.

## Objetivos

- La web funciona desde una dirección pública de GitHub Pages en cualquier navegador moderno, sin servidor propio.
- Lee y escribe las mismas notas que Obsidian, guardadas en un **repositorio privado de GitHub** que Obsidian sincroniza (plugin Obsidian Git) en el PC y en la tablet.
- Las escrituras remotas respetan las mismas reglas que las locales: crear nunca sobrescribe, editar no pisa una nota que cambió (409), eliminar mueve a `papelera/`.
- En casa la web local sigue funcionando exactamente igual (servidor en el 3000, SSE, procesar archivos…).
- Un **configurador** hace en un solo paso lo que se pueda automatizar y explica lo que el usuario debe hacer a mano.
- Coste cero: repositorio privado gratis, GitHub Pages desde el repositorio público de la herramienta, Actions dentro del cupo gratuito.

## Fuera de alcance (no objetivos)

- «Procesar archivos», «Importar», subir archivos a `raw/`, «Asignar» archivos de `raw/`, abrir PDFs (`/api/pdf`) y el aviso de copia de seguridad: necesitan `raw/` o el PC. En remoto se ocultan o muestran «Solo disponible en casa».
- El grafo «graphify» (depende de `graphify-out/`, que no se sube).
- Sincronización en tiempo real entre dispositivos (SSE): en remoto el panel se refresca al volver a la pestaña y cada cierto tiempo.
- Varias personas: es una herramienta de un solo usuario.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que datos personales (notas, calificaciones) acaben en el **repositorio público** de la herramienta, en sus registros de Actions o en cualquier sitio público.
- Que una escritura remota pise cambios hechos en Obsidian o en otro dispositivo sin avisar.
- Que `raw/` (PDFs del curso) se suba a GitHub.
- Que la web local pierda alguna protección (`127.0.0.1`, `Host`, `X-DBT`, 409, papelera).
- Que haga falta pagar o dejar el PC encendido.

## Restricción descubierta: el código no puede seguir dentro del vault

El repositorio público de la herramienta vive hoy en `C:\Vault\DashBoardTelco\.git` y su `.gitignore` es una lista blanca (`web/`, `plantillas/`, `CLAUDE.md`, `README.md`, `LICENSE`). Probado: Git **no deja añadir** a un repositorio del vault archivos que estén dentro de otro repositorio anidado (con `.git` carpeta o archivo). Por tanto `C:\Vault` no puede ser el repositorio de notas mientras `DashBoardTelco/` sea un repositorio.

**Decisión (aprobada):** sacar el código a su propia carpeta fuera del vault, **`C:\Proyectos\DashBoardTelco`**, con su historial de Git intacto. El servidor ya admite `DBT_VAULT` para apuntar al vault. Las notas no se mueven. `C:\Vault` pasa a ser la copia de trabajo del repositorio privado de notas.

## Enfoques considerados

1. **GitHub construye los datos y el navegador solo escribe (elegido).** Un flujo de GitHub Actions en el repositorio de notas ejecuta en cada cambio el código de lectura que ya existe (`vault.datos`, `enriquecer`, grafo de enlaces, papelera, detalle de fichas) y publica el resultado como JSON en una rama `panel` del mismo repositorio privado. La web en Pages lee ese JSON (pocas peticiones, rápido) y, para escribir, cambia la nota concreta con la API de GitHub. Reutiliza el código de lectura probado; solo hay que llevar al navegador la lógica de escritura.
2. **Todo en el navegador.** Descargar las ~1.200 notas (unos 17 MB) y portar el servidor entero al navegador. Descartado: primera carga lenta en cada dispositivo, mucho gasto del límite de peticiones y el doble de código que portar.
3. **Servidor en Cloudflare Workers contra GitHub.** Descartado: el plan gratuito limita el tiempo de CPU por petición (leer y agregar 1.200 notas no cabe) y añade otra cuenta.

## Arquitectura

```
PC (cuando está encendido)            GitHub                               Tablet / otro equipo
C:\Vault  ── Obsidian Git ──►  Deart722/<notas> (privado)  ◄── Obsidian Git ── Obsidian móvil
C:\Proyectos\DashBoardTelco          │  rama main: notas .md
  web local :3000 (DBT_VAULT)         │  Action «panel» ─► rama panel: JSON
                                      ▼
                               Deart722/DashBoardTelco (público) ─► GitHub Pages: web estática
                                                                        │ lee panel/*.json y escribe .md
                                                                        ▼ (API de GitHub con token del usuario)
                                                                   navegador de la tablet
```

### 1. Mudanza del código (fase 0)

- Mover el repositorio `C:\Vault\DashBoardTelco` (solo lo que rastrea Git más `web/.copias/`, que no se rastrea) a `C:\Proyectos\DashBoardTelco`. En el vault quedan las carpetas de datos, `plantillas/`, `Dashboard.md` y un `CLAUDE.md` con las reglas de las notas.
- `plantillas/` queda en los dos sitios: la del vault es la que usa Obsidian; la del repositorio es la copia de referencia que se publica.
- Hay que actualizar todo lo que apunta a la ruta vieja: la tarea programada `CopiaVault` (`copia-vault.ps1`), `lanzar/` (acceso directo y `.cmd`, que ahora exportan `DBT_VAULT=C:\Vault`), los agentes de `C:\Vault\.claude\agents\` (`disenador-web`, `verificador-web`), `C:\Vault\CLAUDE.md`, el `CLAUDE.md` del repositorio y los hooks de `C:\Vault\DashBoardTelco\.claude\` (se trasladan al repositorio de código con rutas nuevas).
- El servidor del puerto 3000 tiene que reiniciarse **una vez** desde la ruta nueva (el usuario lo autorizó). Después se vuelve a la regla de no pararlo.
- `config.js`: sin `DBT_VAULT`, el vault por defecto deja de ser `../../..`; pasa a ser `C:\Vault` en Windows salvo que se indique otro (el lanzador siempre lo pasa). Las pruebas ya usan `DBT_VAULT` con vaults temporales.

### 2. Repositorio privado de notas

- Nombre propuesto: `Deart722/dashboardtelco-notas` (privado). Copia de trabajo: `C:\Vault`.
- `.gitignore` de lista blanca: entra `DashBoardTelco/` (todas sus carpetas de datos, `plantillas/`, `Dashboard.md`), `wiki/`, `output/`, `Bienvenido.md` y `.github/` (el flujo). Queda fuera: `raw/`, `.obsidian/`, `graphify-out/`, `.claude/`, `Claude outputs/`, `CLAUDE.md`, `*.base`, y cualquier otra cosa no nombrada.
- `.gitattributes`: `*.md text eol=lf` para no introducir CRLF (la web exige LF).
- Tamaño inicial aproximado: 17 MB (fichas 9 MB, papelera 8 MB, resto < 1 MB). Muy por debajo de los límites.

### 3. Flujo «panel» (GitHub Actions en el repositorio de notas)

- Se dispara con cada `push` a `main` y a mano (`workflow_dispatch`).
- `concurrency: { group: panel, cancel-in-progress: false }`: en una ráfaga de escrituras corre una ejecución y, como mucho, otra pendiente (las pendientes intermedias se sustituyen sin coste). Primer paso: esperar 45 s para agrupar ráfagas.
- Pasos: checkout de `main` del repositorio de notas; checkout del repositorio **público** de la herramienta (sin secretos); `node tools/construir-panel.js --vault <notas> --salida <dir>`; publicar `<dir>` como único commit en la rama `panel` (forzado, sin historial que crezca) con el `GITHUB_TOKEN` del propio flujo (`permissions: contents: write`).
- El script **no imprime datos** en el registro (solo recuentos).
- Coste estimado: 300–600 minutos al mes de los 2.000 gratuitos de un repositorio privado.

### 4. `tools/construir-panel.js` (nuevo, en el repositorio de la herramienta)

Reutiliza los módulos del servidor con `DBT_VAULT` apuntando a la copia de las notas y escribe:

- `datos.json` y `datos-archivo.json`: lo mismo que `GET /api/data` y `/api/data?archivo=1`, más por cada nota un campo `sha` (SHA de blob de Git del archivo, el que usa la API de contenidos) además del `mtime` actual.
- `grafo.json`: `enlaces.construir()`.
- `papelera.json`: `leerPapelera()` entero (la web pagina en el cliente).
- `fichas.json`: `{ <archivo>: ejercicios con recursos }`, lo que devuelve hoy `/api/ficha` para cada ficha.
- `meta.json`: `{ commit: <sha de main construido>, construido: <ISO> }`.

Lo que depende de `raw/` sale vacío o marcado como no disponible (los recursos apuntando a `raw/` se resuelven como «no existe»; la web ya sabe pintarlo).

### 5. Núcleo compartido de escritura (fase de refactorización)

Hoy la lógica de escritura vive en `server/routes/editar.js`, `anadir.js` y `server/lib/vault.js` mezclada con `fs`. Se separa en **funciones puras** (texto de la nota → texto nuevo, o datos → texto de nota nueva) en módulos ES compartidos, p. ej. `web/public/js/nucleo/`:

- frontmatter: `separar`, `reescribir` (solo claves indicadas, conservando orden y cuerpo), `anadirALista`;
- secciones y casillas: `seccionDe`, `rangoSeccion`, `anadirCasilla`, marcar casilla del plan y de ejercicios, añadir tarea y entregable;
- repaso: `calcularRepaso`;
- creación de notas: el texto de asignatura, tema, examen, pregunta (con numeración `P<n>`), sesión y calificación;
- nombres: nombre en papelera `AAAA-MM-DD HHMMSS <carpeta> - <nombre>.md` y su interpretación.

El servidor (CommonJS) los carga con `require()` de módulos ES, que Node 24 admite. Las 236 pruebas actuales deben seguir en verde sin cambiar su comportamiento; se añaden pruebas de las funciones puras.

### 6. Web remota (GitHub Pages)

- **Despliegue:** un flujo en el repositorio público publica `web/public/` en Pages (gratis por ser público). Dirección: `https://deart722.github.io/DashBoardTelco/`. No contiene datos.
- **Modo:** `api.js` detecta si hay servidor local (origen `localhost`/`127.0.0.1`) o modo remoto (cualquier otro origen). En modo remoto sustituye `fetch('/api/…')` por un **adaptador GitHub** con la misma interfaz que hoy (`leerDatos`, `leerFicha`, `leerPapelera`, `enviar`/`enviarJSON`). Las vistas no cambian salvo para ocultar lo que no hay en remoto.
- **Conectar este dispositivo:** pantalla propia (ruta `#/conectar`) donde el usuario pega el repositorio (`Deart722/dashboardtelco-notas`) y un **token de acceso personal de grano fino** limitado a ese repositorio con permiso *Contents: Read and write* (y *Metadata: Read*, obligatorio). Se guardan en `localStorage` del dispositivo. Botón «Desconectar este dispositivo» que los borra. Nunca se envían a otro sitio que `api.github.com`.
- **Lectura:** `GET /repos/{repo}/contents/{archivo}?ref=panel` con `Accept: application/vnd.github.raw` para cada JSON. Al volver a la pestaña y cada 60 s con la pestaña visible, se comprueba `meta.json` (o el `sha` de la rama `panel`) y solo se recarga si cambió.
- **Escritura:** cada ruta de escritura tiene su equivalente en el adaptador, que usa el núcleo compartido:
  - editar una nota: `GET contents` (texto + `sha` actual) → función pura → `PUT contents` con ese `sha`. Si GitHub responde 409/422 por `sha` desfasado, o si el `sha` actual no coincide con el que tenía el panel cuando el usuario lo vio, se responde «La nota cambió; recarga.» (equivalente al 409 por `mtime`).
  - crear una nota: `PUT contents` **sin** `sha`; si ya existe (422), «Ya existe… no se sobrescribe» (equivalente al 409).
  - eliminar (mover a papelera), restaurar: un solo commit con la API de datos de Git (árbol con el archivo nuevo y el viejo borrado), para que nunca quede a medias.
  - borrar de papelera / vaciar: `DELETE contents` o un commit con varios borrados, con las mismas confirmaciones (`confirmar:true`, total).
  - Mensajes de commit legibles: «web: marcar ejercicio en <nota>», etc.
- **Datos desfasados tras escribir:** el JSON del panel tarda ~1–2 min en rehacerse. La web: (a) mantiene en memoria el `sha` que ella misma escribió para cada archivo y lo usa como referencia en la siguiente escritura de ese archivo; (b) las vistas que ya actualizan su pantalla localmente tras guardar (`local: true`) siguen haciéndolo; (c) muestra un aviso discreto «Guardado. El panel se actualizará en un minuto» cuando corresponda. No se recalcula el agregado completo en el navegador (decisión de alcance de la v1).
- **Funciones solo de casa:** botones y vistas de Procesar, Importar, Subir archivos, Asignar, PDF, copia de seguridad y grafo graphify se ocultan en remoto o muestran «Solo disponible en casa, con el PC».
- **Seguridad:** sin scripts de terceros; la web ya no carga nada de internet salvo `api.github.com` en remoto. Aviso en la pantalla Conectar: el token queda guardado en ese navegador; no usar en equipos compartidos. Nota: todas las páginas de `deart722.github.io` comparten origen (y `localStorage`); el usuario no debe publicar otras páginas con scripts ajenos en esa cuenta, o se puede usar un dominio propio más adelante.

### 7. Configurador

Un script en el repositorio de la herramienta, `web/tools/configurar-remoto.ps1` (PowerShell, se ejecuta con doble clic o desde la terminal; usa `git` y `gh` ya instalados y con sesión iniciada como `Deart722`). Es idempotente (se puede repetir) y pide confirmación antes de cada paso que cree algo en GitHub:

1. Comprueba `git`, `gh` (`gh auth status`), Node, y que `C:\Vault` no es aún un repositorio o que ya es el de notas.
2. Crea el repositorio privado (`gh repo create --private`) si no existe.
3. Inicializa `C:\Vault` con el `.gitignore` y `.gitattributes` de lista blanca, añade `.github/workflows/panel.yml`, primer commit y `push`. Muestra antes la lista de carpetas que se subirán y el tamaño.
4. Activa GitHub Pages en el repositorio público con despliegue por Actions (`gh api`) si no lo está.
5. Lanza el flujo «panel» y espera a que termine.
6. Abre la página de creación del token de grano fino y explica exactamente qué marcar (repositorio único, Contents lectura y escritura). El usuario crea el token: el configurador **no** lo crea ni lo guarda.
7. Muestra la dirección de la web y los pasos de Obsidian Git en el PC y en la tablet (instalar el plugin desde Obsidian, clonar el repositorio en la tablet con el mismo token, «Pull al abrir» y «Commit y sync cada 10 min»).

Además, `web/README.md` documenta todo el proceso a mano por si el configurador falla.

### 8. Sincronización del PC y Obsidian Git (opcional)

- PC: la tarea programada `SincronizarNotas` (ver «Decisiones tras la revisión», punto 3) sube y baja los cambios aunque Obsidian esté cerrado. Obsidian Git en el PC es opcional.
- Tablet: opcional. Obsidian móvil + Obsidian Git, clonando el repositorio privado (en móvil el plugin usa una implementación de Git en JavaScript; es más lento pero gratuito). Para usar el panel basta el navegador.
- Conflictos de Git entre PC, tablet y web: los cambios de la web son de una línea o de claves concretas del frontmatter, así que la fusión automática suele bastar; si no, Obsidian Git avisa del conflicto y el usuario lo resuelve.

## Decisiones tras la revisión del constructor

Decisiones del diseñador (el usuario puede corregirlas al leer):

1. **Datos desfasados tras escribir: se superponen los cambios propios.** `leerNota` (hoy en `server/lib/vault.js`) pasa también al núcleo compartido. Tras cada escritura remota, el adaptador vuelve a interpretar la nota escrita y sustituye su objeto en los datos en memoria (sin recalcular agregados como `recursos` de temas). Estas notas superpuestas, con su texto y su `sha`, se guardan en `localStorage` y se aplican sobre cada `datos.json` cargado hasta que el panel se haya construido con un `sha` igual o posterior para ese archivo; entonces se descartan. Así, tras recargar, una pregunta ya respondida no vuelve a salir y una segunda escritura sobre la misma nota usa el `sha` correcto.
2. **La tablet usa la web en el navegador; Obsidian en la tablet es opcional.** El configurador solo documenta Obsidian Git en móvil, no lo automatiza.
3. **En el PC no hace falta Obsidian abierto para sincronizar.** El configurador crea una tarea programada de Windows, `SincronizarNotas`, que cada 10 minutos (y al iniciar sesión) hace en `C:\Vault`, por este orden: guarda inicial (si hay rutas sin fusionar o un rebase o fusión sin terminar, ERROR y sale sin tocar nada), escribe `DashBoardTelco/raw-indice.json`, `git add -A` (manda el `.gitignore` de lista blanca), commit si hay cambios, `git pull --rebase` (sin autostash: lo local ya está confirmado) y `push`. Sin IA, sin ventana. Si el `pull --rebase` choca con un conflicto, ejecuta `git rebase --abort`, no sube nada (el commit local se sube en la siguiente ejecución) y lo anota en un registro (`C:\Proyectos\DashBoardTelco\web\.sync\sync.log`) que la web local muestra como aviso, igual que el de la copia de seguridad. Obsidian Git en el PC pasa a ser opcional.
4. **El historial del repositorio público está limpio:** comprobado, sus 5 commits solo contienen `web/`, `plantillas/`, `.gitignore`, `.gitattributes`, `README.md`, `LICENSE` y `CLAUDE.md`. Rama `main`, remoto `origin` = `github.com/Deart722/DashBoardTelco`.
5. **Recursos de `raw/` en remoto:** `construir-panel.js` los marca con `soloPC: true` (en lugar de «no existe») y las vistas los pintan como «Archivo en el PC», sin aspecto de error.
6. **Conflictos:** una escritura con la API de contenidos solo comprueba el `sha` de ese archivo, así que commits de otros archivos no la bloquean. Si el `sha` del archivo cambió, nunca se reintenta: aviso «La nota cambió; recarga». En los commits de varios archivos (mover a papelera, restaurar, vaciar) se comprueba el `sha` de cada archivo afectado; si solo se movió la rama por cambios ajenos, se reconstruye el commit sobre la punta nueva y se reintenta una vez.

## Fases

0. Mudanza del código a `C:\Proyectos\DashBoardTelco` y actualización de rutas, tareas, agentes y documentación; reinicio controlado del 3000.
1. Núcleo compartido de escritura + pruebas (sin cambio de comportamiento).
2. `construir-panel.js` + pruebas con un vault temporal.
3. Adaptador GitHub en `api.js`, pantalla Conectar y ocultar lo de casa; pruebas del adaptador contra un servidor falso de la API de GitHub.
4. Flujos de Actions (panel y Pages) y configurador.
5. Puesta en marcha real con el usuario: configurador, token, comprobar desde el navegador remoto (y la tablet) un ciclo completo: ver, responder repaso, marcar ejercicio, apuntar sesión, eliminar y restaurar.

## Lo que se deja al constructor

- Nombres exactos de módulos y funciones del núcleo, y cómo se reparten.
- Detalles del adaptador (caché del `sha`, reintentos, mensajes) mientras se cumplan las reglas de arriba.
- Cómo marcar en la interfaz las funciones solo de casa.
- El texto de las instrucciones del configurador.
