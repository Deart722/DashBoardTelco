# DashBoardTelco

Panel de estudio del vault: notas con frontmatter (asignaturas, temas, fechas, sesiones, calificaciones, preguntas de repaso) y una web local en `web/` que las lee y las edita. **El código vive en `C:\Proyectos\DashBoardTelco`, fuera del vault**; las notas están en `C:\Vault\DashBoardTelco` (el servidor las encuentra con `DBT_VAULT`, por defecto `C:\Vault`). Estas instrucciones se suman a las de `C:\Vault\CLAUDE.md`, que mandan sobre todo lo demás.

## Carpetas

| Carpeta | Qué contiene |
|---------|--------------|
| `asignaturas/`, `temas/`, `examenes/`, `sesiones/`, `notas/`, `repaso/` | Los datos, en el frontmatter de cada nota. La web solo lee estas carpetas. |
| `fichas/` | Fichas generadas sin IA desde la web («Procesar archivos»), una por archivo de `raw/`: `<Asignatura> - <archivo>.md`. Se regeneran desde la web; no se editan a mano salvo marcar ejercicios. |
| `papelera/` | Notas eliminadas desde la web, con el nombre `AAAA-MM-DD HHMMSS <carpeta> - <nombre>.md`. |
| `plantillas/` | Plantillas de Obsidian (p. ej. «Nueva pregunta»); la copia de trabajo está en `C:\Vault\DashBoardTelco\plantillas\`. |
| `web/` | Servidor Node y página web (en `C:\Proyectos\DashBoardTelco\web`). Estructura, rutas, endpoints y funciones: `web/README.md` (léelo entero antes de tocar la web). |

## Agentes

Están en `C:\Vault\.claude\agents\`. Úsalos cuando encajen, sin esperar a que el usuario los nombre.

| Agente | Cuándo usarlo |
|--------|---------------|
| **disenador-web** | Cualquier cambio visual o de usabilidad en `web/`. |
| **verificador-web** | Después de cada cambio en `web/`, antes de darlo por bueno. |
| **generador-preguntas** | Solo cuando el usuario pida preguntas de repaso, porque gasta tokens. |
| **revisor-wiki** | Cuando el usuario pida «revisa la wiki» o poner en orden `wiki/`. No toca la web. |
| **procesador-pdf** | Solo si el usuario pide expresamente un resumen redactado por Claude de un PDF de `raw/` (gasta tokens). El camino normal es «Procesar archivos» en la web, sin tokens. |

## Reglas de la web

- Nada gasta tokens desde la web. El único programa que ejecuta el servidor es `pdftotext` (con `execFile`, sin shell), para «Procesar archivos».
- El servidor solo escucha en `127.0.0.1` y comprueba la cabecera `Host`.
- Las escrituras exigen la cabecera `X-DBT` y un origen `localhost`.
- Crear nunca sobrescribe: si ya existe, responde 409.
- Editar, marcar y responder dan 409 si cambió el `mtime` de la nota o la línea.
- Eliminar es mover a `papelera/`. Lo único que borra del disco es la vista Papelera («Borrar» una nota o «Vaciar papelera»), siempre tras confirmar en la web y solo dentro de `papelera/`.
- Las dependencias se copian a `web/public/vendor/` o `web/server/vendor/` con su licencia; nunca `node_modules` dentro del vault.
- Finales de línea LF. Nunca reescribas JS ni CSS con Python.
- Las pruebas, en `PORT=3001`, con notas «PRUEBA » creadas y eliminadas desde la web. Nunca pares el servidor del puerto 3000.
- El código se ejecuta desde `C:\Proyectos\DashBoardTelco\web`; los datos y `raw/` se leen de `DBT_VAULT` (por defecto `C:\Vault`). Lanzador: `web/lanzar/DashBoardTelco.cmd` (fija `DBT_VAULT`). La tarea programada `CopiaVault` apunta al script de `C:\Proyectos`.
- Las pruebas automáticas: `node --test --test-concurrency=1 "test/*.test.js"` desde `web/` (vaults temporales, servidor en el 3001). Deben pasar en verde antes de dar por bueno un cambio.
- Hooks de Claude Code (`C:/Vault/.claude/hooks/`, cableados en `C:/Vault/.claude/settings.json`; vigilan `C:/Proyectos/DashBoardTelco/web`): `proteger-rutas.js` rechaza escribir en `raw/`, `.obsidian/` y `graphify-out/`; `revisar-js-web.js` ejecuta `node --check` (como módulo ES los de `public/`) y avisa de CRLF tras editar un `.js` de `web/` (fuera de `vendor/`).
- `web/test/cliente-modulos.test.js` comprueba que cada `.js` de `public/` es un módulo ES válido y que sus `import` relativos existen y exportan lo que piden (error con archivo y línea). Ninguna otra prueba carga el cliente.
- Los cambios de la web se documentan solo en `web/README.md`.

## Reglas de las notas

- No cambies el formato del frontmatter: la web depende de él (el de las preguntas de `repaso/` es el descrito abajo). Edita solo las claves necesarias y conserva el resto, su orden y el cuerpo.
- Nunca borres notas de `papelera/` sin confirmación expresa del usuario (en la web, el `confirm()` de «Borrar»/«Vaciar papelera»).
- Las asignaturas (`plantillas/Nueva asignatura.md`) llevan, además de `nombre`, `curso`, `cuatrimestre`, `creditos`, `estado`, `profesor` y `horas_semana_plan`, cuatro claves **opcionales** de evaluación: `nota_minima_examen` y `nota_minima_practicas` (nota mínima sobre 10 que hay que sacar en ese bloque aunque la media pase de 5) y `peso_examen` y `peso_practicas` (fracción de la nota final, 0–1, que suman como mucho 1; 0,6 = 60 %). Vacías = sin definir; la web no calcula con lo que falta ni lo inventa (los valores salen de la guía docente, no se rellenan por suposición). Las calificaciones de `notas/` usan `prueba: práctica` para el bloque de prácticas y `parcial` o `examen` para el de examen, y `peso` como fracción del total de la asignatura.
- Las asignaturas admiten dos claves **opcionales** más: `estado: archivada` (curso terminado: la web la oculta, con sus temas, preguntas, sesiones, notas, fichas y fechas, salvo «Ver archivo»; no se mueve ni borra nada) y `curso_academico: "2026-27"`. Se escriben desde la web (Archivar curso / Restaurar, que solo reescriben `estado` y `curso_academico`); sin ellas la nota sigue siendo válida.
- Las fechas de `examenes/` de tipo `entrega`, `practica` y `laboratorio` pueden llevar una sección `## Entregables` (U8) con casillas `- [ ] Enunciado leído`, `- [ ] Código`, `- [ ] Informe`, `- [ ] Subido al aula`, etc. (lo que hay que entregar). La web la crea al apuntar la fecha, marca las casillas y añade otras; es independiente de `## Plan semanal` (cuyas casillas llevan `[sem:: …]`). Los exámenes no la llevan. Si falta, la web la crea al añadir el primer entregable.
- Las preguntas de repaso siguen `plantillas/Nueva pregunta.md`:
  - frontmatter: `tipo: pregunta`, `asignatura: "[[X]]"`, `tema: "[[T]]"`, `origen: "[[Nota de wiki/ o raw/]]"` (obligatorio), `proximo_repaso: AAAA-MM-DD`, `intervalo: 1`, `facilidad: 2.5`, `ultimo:` (vacío; la web pone `acierto` o `fallo` al responder), `repasos: 0` (la web suma 1 en cada repaso), `fallos: 0` (total de fallos; la web suma 1 solo al fallar). Fallar baja `facilidad` 0,2 (mínimo 1,3) y acertar la sube 0,1 (máximo 3). Las preguntas anteriores sin `ultimo`, `repasos` o `fallos` siguen siendo válidas: la web los añade en el primer repaso (`fallos`, en el primer fallo);
  - cuerpo: la pregunta, después `> [!question]- Respuesta` con `> respuesta`, y la línea «Tras repasar…» de la plantilla;
  - nombre: `<Tema> - P<n>`, con n = el mayor que ya exista para ese tema + 1;
  - salen solo de notas de `wiki/` o archivos de `raw/` que existan, nunca de conocimiento propio.

## Copia de seguridad

- Script: `web/copia/copia-vault.ps1` (robocopy, sin IA).
  - Copia diaria rotatoria de `C:\Vault` en `C:\Proyectos\DashBoardTelco\web\.copias\AAAA-MM-DD\`: notas (`wiki/`, `output/`…), `DashBoardTelco/` y el resto del vault, **sin `raw/`**; excluye también `.copias`, `graphify-out/cache`, `node_modules` y `.git`. Conserva las 14 más recientes (solo borra carpetas `AAAA-MM-DD`).
  - `raw/` (solo lectura) se refleja una sola vez en `web/.copias/raw-espejo/` con `robocopy /E` (sin `/PURGE` ni `/MIR`): añade lo nuevo y nunca borra. Si algo se borra de `raw/`, sigue en el espejo.
  - Guarda de espacio: `15 × tamaño sin raw + tamaño de raw + 10 GB` debe caber libre; si no, **ABORTADO** (no copia).
  - Registro: `web/.copias/copia.log` (líneas `OK`/`ABORTADO`/`ERROR`) y `web/.copias/estado.json` (`{fecha, resultado, mensaje}`, se sobrescribe en cada ejecución; la web lo lee con `GET /api/copia` y muestra un aviso, ver `web/README.md`).
  - Parámetros opcionales (para pruebas): `-Origen`, `-Copias`, `-Conservar`, `-HolguraGB`. Sin ellos copia `C:\Vault` real en `C:\Proyectos\DashBoardTelco\web\.copias`.
- Limitación: la copia está en el mismo disco C: que el vault, así que no protege de un fallo del disco.
- Restaurar notas: cierra Obsidian y copia el contenido de la carpeta de la fecha elegida sobre `C:\Vault`, sin purgar: `robocopy "C:\Proyectos\DashBoardTelco\web\.copias\AAAA-MM-DD" "C:\Vault" /E` (o a otra ruta para comparar). La copia diaria no trae `raw/`, así que no la pisa.
- Restaurar `raw/`: `robocopy "C:\Proyectos\DashBoardTelco\web\.copias\raw-espejo" "C:\Vault\raw" /E` (recupera lo borrado; no quita nada).
- Ejecutar a mano: `powershell -NoProfile -ExecutionPolicy Bypass -File C:\Proyectos\DashBoardTelco\web\copia\copia-vault.ps1`.
- Las copias diarias anteriores a esta política incluyen `raw/` completa; desaparecen solas por la rotación.
- `.copias/` está en `.graphifyignore` y la web no la sirve (solo sirve `public/`).
