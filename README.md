# DashBoardTelco

Panel de estudio local para un vault de Obsidian. Una web en tu ordenador que lee y edita notas Markdown con frontmatter: asignaturas, temas, fechas de examen, sesiones de estudio, calificaciones y preguntas de repaso. Está pensado para una carrera de Telecomunicación, pero sirve para cualquier carrera.

- **Sin IA y sin coste**: nada gasta tokens. Para procesar los PDF usa `pdftotext` y pdf.js; no llama a ningún modelo.
- **Sin dependencias**: Node.js y nada más, sin `npm install` ni compilación. Las librerías van copiadas en `web/*/vendor/` con su licencia.
- **Tus datos son tuyos**: todo vive en notas `.md` que también abres en Obsidian. La web no tiene base de datos propia.
- **Seguro por defecto**: solo escucha en `127.0.0.1` y nunca sobrescribe ni borra nada (lo eliminado va a una papelera).

> Este repositorio contiene **solo la herramienta**. No incluye notas, fichas, PDF ni material de clase.

## Requisitos

- **Node.js 20 o posterior.** Está probado con Node 24.
- **`pdftotext`, opcional**, para «Procesar archivos». En Windows viene con Git for Windows (`C:\Program Files\Git\mingw64\bin\pdftotext.exe`); en Linux y macOS, con `poppler-utils` o `poppler`. Si no está, la web usa pdf.js, que va incluido.

## Instalación

El código vive **fuera del vault** y lee las notas de `<vault>/DashBoardTelco/`, además de `<vault>/raw/` y `<vault>/wiki/`. Clona el repositorio donde quieras (por ejemplo `C:\Proyectos\DashBoardTelco`) e indica dónde está tu vault con la variable `DBT_VAULT` (sin ella, `C:\Vault` en Windows y `~/Vault` en Linux y macOS):

```powershell
git clone https://github.com/Deart722/DashBoardTelco.git C:\Proyectos\DashBoardTelco
```

## Abrirlo con doble clic

- **Windows**: doble clic en `web/lanzar/DashBoardTelco.cmd`. Arranca el servidor en una ventana y abre la página en tu navegador en cuanto responde. Si ya estaba en marcha, solo abre la página. Para pararlo, cierra esa ventana.
- **Acceso directo** en el escritorio y en el menú Inicio: clic derecho en `web/lanzar/crear-acceso-directo.ps1` → «Ejecutar con PowerShell». La ventana del servidor se abre minimizada.
- **Linux y macOS**: `web/lanzar/dashboardtelco.sh`.
- **A mano**: `cd web/server` y `node server.js` (con `DBT_VAULT` si tu vault no es el de por defecto); después abre http://localhost:3000.

Las carpetas de datos (`asignaturas/`, `temas/`, `examenes/`…) se van creando cuando añades cosas desde la web.

## Usarlo fuera de casa (tablet o PC apagado)

La misma web está publicada en GitHub Pages: **https://deart722.github.io/DashBoardTelco/**. No contiene datos: lee y escribe tus notas en un **repositorio privado** de GitHub (`<usuario>/dashboardtelco-notas`) con un token que guardas solo en el navegador de cada dispositivo. Es gratis (GitHub Free, Pages y Actions).

- **Qué puedes hacer fuera:** ver todo, repasar preguntas, marcar ejercicios y tareas del plan, registrar sesiones y calificaciones, añadir asignaturas, temas, fechas y preguntas, editar, eliminar y restaurar de la papelera.
- **Solo en casa, con el PC:** procesar archivos, importar fechas, subir archivos a `raw/`, el examen antiguo en PDF y el grafo de graphify.
- **Cómo se mantiene al día:** un flujo de GitHub Actions (`panel`) rehace el panel en cada cambio del repositorio de notas (1–2 min); mientras tanto, con la web abierta, cada dispositivo mira cada 10 s si otro cambió notas y las muestra ya (unos 10–15 s), y la tarea de Windows `SincronizarNotas` sube y baja los cambios del vault cada 10 minutos.

**Puesta en marcha (una vez):**

1. Ejecuta el configurador desde la terminal y responde `S/N` a cada paso. Crea el repositorio privado, sube las notas (nunca `raw/` ni `.obsidian/`), activa Pages, lanza el panel y crea la tarea de sincronización:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File C:\Proyectos\DashBoardTelco\web\tools\configurar-remoto.ps1
   ```
   Si Windows no deja crear la tarea completa («Acceso denegado»), el configurador la crea igualmente con `schtasks`, cada 10 minutos. Para que además se ejecute al iniciar sesión, repítelo desde una PowerShell abierta como administrador.
2. Crea un **token de grano fino** en https://github.com/settings/personal-access-tokens/new:
   - **Repository access:** «Only select repositories» y solo `dashboardtelco-notas` (no añadas `DashBoardTelco`).
   - **Permissions:** con «+ Add permissions», **Contents → Read and write**. **Metadata → Read-only** se pone solo. Quita cualquier otro permiso (Actions, Artifact metadata, Codespaces metadata…).
   - **Generate token** y cópialo.
3. Abre la web de Pages en la tablet o el móvil, entra en **Conectar**, pega el token y pulsa «Conectar este dispositivo».

> El token es como una contraseña: pégalo solo en la pantalla Conectar, nunca en chats, correos ni archivos. Si se expone, revócalo en https://github.com/settings/personal-access-tokens y crea otro. «Desconectar este dispositivo» lo borra del navegador.

Los detalles (pasos a mano si falla el configurador, fijar la versión del flujo, conflictos) están en **[web/README.md](web/README.md#usar-dashboardtelco-fuera-de-casa)**.

## Estructura del vault

```
<vault>/
  raw/                  tus fuentes originales (PDF, OneNote exportado, fotos); la web solo lee y añade
  wiki/                 notas de concepto (opcional; la ficha y el grafo las enlazan)
  DashBoardTelco/
    asignaturas/  temas/  examenes/  sesiones/  notas/  repaso/  fichas/  calendario/   ← datos (no van en el repo)
    papelera/           notas eliminadas desde la web
    plantillas/         plantillas de Obsidian (incluidas)
    web/                servidor y página (este repositorio)
```

## Qué puedes hacer

| Vista | Dirección | Qué hace |
|-------|-----------|----------|
| **Hoy** | `#/hoy` | Resumen de la semana (horas frente al plan, preguntas pendientes, tareas hechas), objetivos de hoy, bloque de foco con temporizador, «Esta semana vence», plan semanal y repaso de hoy. |
| **Calendario y fechas** | `#/calendario` | Calendario mensual, carga de las próximas semanas y fechas (exámenes, entregas, prácticas y laboratorios) con cuenta atrás, preparación por tema, plan semanal, entregables, archivos y simulacros. Importa fechas del calendario académico. |
| **Repaso** | `#/repaso` | Preguntas con repetición espaciada (intervalo y facilidad tipo SM-2), en modo normal o de simulacro. |
| **Asignaturas y temas** | `#/temas` | Asignaturas con su semáforo de riesgo y la nota necesaria según los pesos y mínimos. Por tema: apuntes, ejercicios con casillas y preguntas. Permite archivar un curso. |
| **Exámenes anteriores** | `#/anteriores` | Exámenes de otros años agrupados por asignatura y curso, plegados, con casillas para los ejercicios resueltos y «Examen antiguo», un simulacro con el PDF real y reloj. |
| **Horas** | `#/horas` | Sesiones de estudio, carga semanal y resumen semanal y mensual. |
| **Notas** | `#/notas` | Calificaciones por asignatura, media ponderada y condiciones de evaluación. |
| **Grafo** | `#/grafo` | Grafo de asignaturas, temas, apuntes y conceptos de la wiki: zoom, arrastre y abrir en Obsidian. |
| **Papelera** | `#/papelera` | Notas eliminadas, que se pueden restaurar. |
| **Hoja de repaso** | `#/hoja` | Hoja imprimible con definiciones, resultados y ejercicios de una fecha o de un tema. |

**+ Añadir** abre un cuadro con pestañas: Asignatura, Temas, Archivos, Fechas, Pregunta, Sesión y Calificación. Lo que se abre depende de la vista. En la pestaña Archivos puedes arrastrar archivos para subirlos a `raw/<Asignatura>/`.

**Procesar archivos** convierte cada PDF o página de OneNote de `raw/` en una **ficha** sin usar IA:

- separa las definiciones, los resultados y los ejercicios, y cita la página de cada uno;
- detecta el tema y su número a partir del nombre del archivo o de la primera página;
- distingue teoría, ejercicios y examen;
- propone preguntas de repaso con las definiciones.

Antes de escribir nada, enseña una vista previa.

Otras opciones:

- **Editar y eliminar** cualquier nota desde su menú «⋯».
- **Modo claro u oscuro.**
- **Diseño adaptado al móvil**, con una barra inferior.
- **Validador de notas** (`node web/tools/validar.js`).
- **Copia de seguridad diaria** con robocopy (`web/copia/copia-vault.ps1`, solo en Windows).

Lo que hace cada opción, los endpoints y las reglas internas se explican en **[web/README.md](web/README.md)**.

## Configuración (variables de entorno)

| Variable | Para qué |
|----------|----------|
| `PORT` | Puerto del servidor (por defecto, 3000). |
| `DBT_VAULT` | Raíz del vault (donde están `DashBoardTelco/`, `raw/` y `wiki/`). Sin ella: `C:\Vault` en Windows, `~/Vault` en el resto. |
| `DBT_PDFTOTEXT` | Ruta a `pdftotext`, si no está en el lugar de siempre ni en el `PATH`. |
| `DBT_PUERTO_PRUEBA` | Puerto de las pruebas (por defecto, 3001). |

## Pruebas

```powershell
cd web
node --test --test-concurrency=1 "test/*.test.js"
```

Cada prueba usa un vault temporal y un servidor en el puerto 3001. Si no tienes `raw/` en tu vault, se saltan las pruebas que necesitan los PDF reales.

## Reglas de diseño

- El servidor solo escucha en `127.0.0.1` y comprueba la cabecera `Host`. Las escrituras exigen la cabecera `X-DBT` y un origen `localhost`.
- Crear nunca sobrescribe (responde 409). Editar da 409 si la nota cambió entre medias (se comprueba el `mtime`).
- Eliminar es mover a `papelera/`: desde la web nunca se borra nada. `raw/` es de solo lectura, salvo para subir archivos nuevos.
- Los finales de línea son LF y no se usa `node_modules`.

`CLAUDE.md` contiene las instrucciones para trabajar en el proyecto con Claude Code.

## Licencia

[MIT](LICENSE). Puedes usarlo, modificarlo y redistribuirlo, siempre que conserves el aviso de copyright.

## Licencias de terceros

- [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0)
- [js-yaml](https://github.com/nodeca/js-yaml) (MIT)
- [Inter](https://github.com/rsms/inter) (OFL-1.1)
- [Lucide](https://github.com/lucide-icons/lucide) (ISC)

Cada licencia va junto a su librería, en `vendor/`.
