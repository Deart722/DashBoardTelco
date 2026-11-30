# Product

<!-- impeccable:product-schema 1 -->

<!-- Redactado a partir del código y de README.md de la web, sin entrevista con el usuario (la sesión no podía preguntar). Lo marcado como «inferido» debe confirmarlo el usuario. -->

## Platform

web

## Stack
Sin framework ni paso de compilación: HTML, CSS y JavaScript en módulos ES que carga el navegador, y un servidor Node sin dependencias de npm (`server/`). Las dependencias se copian con su licencia a `public/vendor/` o `server/vendor/` (Inter, Lucide, js-yaml, pdf.js). Nunca `node_modules` dentro del vault.

## Users
Una sola persona, dueña del vault de Obsidian: un estudiante de Telecomunicaciones (inferido de las asignaturas y del calendario del curso) que organiza su estudio. La abre en su ordenador, a diario y en ratos cortos: mirar qué toca hoy, marcar tareas y preguntas, registrar horas y notas, apuntar fechas, subir apuntes. No hay más roles ni cuentas.

## Product Purpose
Panel de estudio local que lee el frontmatter de las notas de `DashBoardTelco/` y las edita sin salir del navegador: asignaturas, temas, fechas (examen, entrega, práctica, laboratorio), sesiones, calificaciones y preguntas de repaso espaciado. Sustituye al formulario de Obsidian. Éxito: saber en segundos qué estudiar hoy y cuánto falta para cada fecha, y apuntar o marcar algo con pocos clics, sin romper las notas.

## Positioning
Es una vista y un editor de notas que ya existen, no una base de datos aparte: los datos viven en el frontmatter, la web nunca sobrescribe ni borra (eliminar es mover a `papelera/`), no gasta tokens ni usa IA, y solo escucha en `127.0.0.1`. Una aplicación de estudio en la nube no podría prometer nada de esto.

## Operating Context
- Vault de Obsidian en `C:\Vault` (Windows). Lo que se edita desde la web es visible en Obsidian y al revés; la web se actualiza sola al cambiar las notas.
- Se arranca con `lanzar/DashBoardTelco.cmd` o `node server.js` (puerto 3000; las pruebas, en 3001).
- Los archivos originales viven en `raw/` (solo lectura); la web puede subir archivos nuevos y generar fichas sin IA.
- Se usa en ventana ancha (escritorio) y estrecha (390 px, por ejemplo con la ventana reducida): el servidor no admite otros equipos, así que no hay teléfono real.

## Capabilities and Constraints
- Vistas por ruta (`RUTAS` en `public/js/app.js`): Hoy, Calendario y fechas, Repaso, Asignaturas y temas, Exámenes anteriores, Horas, Notas, Grafo, Papelera, y la Hoja de repaso imprimible. Diálogos: «+ Añadir», «Procesar archivos», Simulacro, Examen antiguo y Editar.
- Escrituras: exigen la cabecera `X-DBT` y origen localhost; crear nunca sobrescribe (409 si existe); editar, marcar y responder dan 409 si cambió el `mtime` de la nota o la línea.
- Nada gasta tokens desde la web. El único programa externo que ejecuta el servidor es `pdftotext`.
- Todo el texto en español; finales de línea LF; sin recursos externos (fuente e iconos locales).
- Los nombres y datos de las notas no se cambian desde el diseño (faltan tildes en algunos nombres porque vienen de las notas).
- Sin decidir: ninguna instalación como app ni acceso desde otros dispositivos.

## Brand Commitments
Nombre «DashBoardTelco» (en la marca, «Telco» destaca con el color de acento). Fuente Inter e iconos Lucide servidos en local. Los colores de cada asignatura (`--s1`…`--s8`) identifican esa asignatura en toda la web. El usuario ha aprobado cambiar la identidad visual en la segunda pasada de mejora (barras laterales sustituidas por tinte y borde completo, favicon propio).

## Evidence on Hand
Datos reales del propio vault (no hay testimonios ni métricas externas). `README.md` describe el comportamiento; las pruebas de `test/` (node:test, vaults temporales) lo comprueban. No hay capturas ni referencias visuales de partida.

## Product Principles
1. Lo de hoy primero: la vista Hoy responde a «qué toca» antes que a «qué existe».
2. Los datos son del usuario: nunca se sobrescribe ni se borra, y todo cambio es reversible desde la papelera.
3. Una acción en su sitio: lo frecuente a la vista, lo secundario en el menú «⋯» y las explicaciones largas plegadas.
4. El color significa algo: acento para lo accionable, color de asignatura para identificar, rojo solo para lo urgente.
5. Sin coste oculto: ni tokens ni internet; funciona en local y sin sorpresas.

## Accessibility & Inclusion
Contraste de al menos 4,5:1 en modo claro y oscuro; controles de al menos 24 px (44 px en móvil); foco de teclado visible; atajos que no actúan dentro de campos; `prefers-reduced-motion` respetado; nunca solo color (las formas de los tipos de fecha y las etiquetas llevan texto o símbolo).
