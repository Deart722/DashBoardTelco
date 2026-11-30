---
name: DashBoardTelco
description: Panel de estudio local, sereno y denso, con un único acento índigo y el color de cada asignatura como identificador.
colors:
  accent: "#4338CA"
  accent-soft: "#E8E7FB"
  on-accent: "#FFFFFF"
  bg: "#F6F7F9"
  surface: "#FFFFFF"
  surface-2: "#EEF0F4"
  ink: "#14171F"
  ink-2: "#3E4554"
  muted: "#535B6A"
  line: "#E1E4EA"
  line-2: "#C9CED8"
  control-border: "#7B8392"
  ok: "#166534"
  warn: "#9A4A07"
  danger: "#C62828"
  subject-1: "#2563EB"
  subject-2: "#C2410C"
  subject-3: "#0F8A5F"
  subject-4: "#A16207"
  subject-5: "#BE3A7A"
  subject-6: "#4D7C0F"
  subject-7: "#6D4AD8"
  subject-8: "#C0392B"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.55
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.55
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 600
    lineHeight: 1.55
  caption:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  xs: "4px"
  sm: "7px"
  md: "10px"
  pill: "99px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "28px"
  xl: "36px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 14px"
  button-small:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    height: "28px"
    padding: "0 10px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "16px 18px"
  card-compact:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 12px"
  tag:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "1px 8px"
---

# Design System: DashBoardTelco

## Overview

**Creative North Star: "La mesa de estudio"**

Una mesa despejada con las cosas de hoy encima: papel claro (u oscuro, por la noche), una sola tinta de acento y el color de cada asignatura como chincheta. La web es una herramienta de uso diario en modo Operate: gana la lectura rápida, la constancia y la previsibilidad, no la expresión. La marca vive en detalles precisos: el «Telco» en índigo, la línea temporal «Lo que viene», las formas de los tipos de fecha (◆ ◇ ● ▲), el color que identifica cada asignatura.

La densidad es media. Las vistas son columnas de tarjetas y filas con filetes, con mucho aire entre bloques y poco entre los datos de un mismo bloque. Los textos explicativos largos están plegados tras «Cómo funciona»; las acciones secundarias, en el menú «⋯». El oscuro y el claro son iguales en estructura: cambian los tokens, no el diseño.

**Key Characteristics:**
- Un acento (índigo) para lo que se puede pulsar; el resto es neutro frío.
- El color de asignatura identifica; nunca decora.
- Los avisos usan tinte de fondo y borde completo, no barras laterales.
- Rojo solo para lo urgente (vencida, fallo, error); ámbar para lo que conviene mirar; gris para informar.
- Movimiento casi nulo: pulsación, aparición de menús, diálogos y avisos; todo desaparece con `prefers-reduced-motion`.

## Colors

Neutros fríos y un único índigo; semánticos sobrios y ocho colores de asignatura con al menos 4:1 sobre el fondo en ambos temas.

### Primary
- **Índigo de estudio** (#4338CA claro, #A5B4FC oscuro): botón primario, enlaces, vista activa del menú, foco, barras de progreso, el «Telco» de la marca. Un solo botón primario por zona.
- **Índigo suave** (#E8E7FB claro, #272A4A oscuro): fondo de la vista activa, de la zona de soltar archivos y de la opción pulsada en un conmutador.

### Neutral
- **Papel** (#F6F7F9 / #0F1115): fondo de página.
- **Superficie** (#FFFFFF / #171A21): tarjetas, menús, diálogos, campos.
- **Superficie 2** (#EEF0F4 / #1F232C): pistas de barras, fondos de etiquetas neutras, días fuera del mes.
- **Tinta** (#14171F / #ECEEF2): texto principal. **Tinta 2** (#3E4554 / #C2C7D0): texto secundario. **Apagado** (#535B6A / #9AA1AE): metadatos y pies.
- **Filete** (#E1E4EA / #2A2F3A) y **Filete 2** (#C9CED8 / #3A4150): bordes de tarjeta y separadores. **Borde de control** (#7B8392 / #6B7385): campos y botones secundarios.

### Semantic
- **Verde** (#166534 / #4ADE80): hecho, acertada. **Ámbar** (#9A4A07 / #FBBF24): atención, semana cargada, tema flojo, pausa. **Rojo** (#C62828 / #F87171): vencida, fallo, error, acción peligrosa.
- **Tintes de aviso** (`--warn-bg`, `--danger-bg`, `--accent-bg` y sus bordes `-bd`): se calculan con `color-mix` desde esos colores y la superficie, así siguen al tema.

### Named Rules
**The Red Means Late Rule.** El rojo señala algo vencido, fallado o roto. Información y advertencias usan gris o ámbar.
**The Subject Color Rule.** Los ocho colores de asignatura solo identifican a su asignatura (punto, barra, evento del calendario). Nunca marcan estado.

## Typography

**Display, headline y body:** Inter (variable, 100–900, subconjunto latino servido en local), con `system-ui` de respaldo.

**Character:** Una sola familia, neutra y legible, con cifras tabulares (`font-variant-numeric: tabular-nums`) para que horas, fechas y porcentajes se alineen. La jerarquía sale del peso y del tamaño, no de cambiar de fuente.

### Hierarchy
- **Display** (700, 30px, 1.15, -0.02em; 24px en móvil): título de la vista.
- **Headline** (600, 18px, -0.01em): título de sección (`h2`) y título del cuadro.
- **Title** (600, 15px): subtítulo de bloque (`h3`); los de bloque dentro de una vista llevan un filete encima (`.sec-h3`).
- **Body** (400, 15px, 1.55): texto corrido, con un máximo de 62–75 caracteres en párrafos.
- **Label** (600, 13.5px): botones, etiquetas de campo, metadatos destacados.
- **Caption** (600, 12px): etiquetas (`.tag`), cuentas atrás, encabezados de tabla en mayúsculas con 0,04–0,06em.

La escala son seis tamaños (`--t-xs`…`--t-2xl`: 12, 13.5, 15, 18, 24, 30 px); no se usan valores sueltos.

### Named Rules
**The Six Sizes Rule.** Todo texto usa uno de los seis tokens de tamaño. Si algo no encaja, cambia la jerarquía, no la escala.

## Layout

Rejilla de dos columnas en escritorio: menú lateral fijo de 232 px y contenido de hasta 1120 px, centrado, con relleno `clamp(16px, 4vw, 40px)`. Entre secciones, 36 px; entre tarjetas de una lista, 10–14 px; dentro de una tarjeta, 6–12 px. En móvil (≤760 px) el menú pasa a una barra inferior de cinco entradas con «Más», el contenido deja 104 px abajo (más la zona segura) y los controles suben a 40–44 px. Con 560 px o menos, el calendario es una lista por días, las tablas de asignaturas son tarjetas y las pestañas de «+ Añadir» se desplazan en horizontal. Con menos de 520 px, la línea temporal «Lo que viene» se sustituye por una lista ordenada.

El diseño no tiene scroll horizontal a ningún ancho. Los formularios son una columna en móvil y dos en escritorio; el pie del cuadro «+ Añadir» queda fijo.

## Elevation & Depth

Sistema plano con luz mínima: la profundidad sale de filetes de 1 px y del cambio de superficie, no de sombras. En claro, las tarjetas principales llevan una sombra casi invisible; en oscuro no hay sombra (`--sh: none`).

### Shadow Vocabulary
- **Tarjeta** (`box-shadow: 0 1px 2px rgb(16 24 40 / .06), 0 1px 3px rgb(16 24 40 / .08)`): solo en las tarjetas principales, nunca en las compactas.
- **Menú** (`0 8px 24px rgb(0 0 0 / .16)`) y **diálogo** (`0 24px 64px rgb(0 0 0 / .35)`): flotantes, con fondo oscuro al 55 % detrás del diálogo.
- **Aviso flotante** (`0 6px 24px rgb(0 0 0 / .3)`): el toast sube desde 8 px.

### Named Rules
**The Two Levels Rule.** Hay dos niveles de tarjeta: principal (relleno 16×18, sombra de tarjeta) y compacta (12×14, sin sombra). Los demás rellenos sobran.

## Shapes

Esquinas suaves y pocas: 7 px para controles y avisos, 10 px para tarjetas, menús y diálogos, y píldora (99 px) para etiquetas, cuentas y barras. Los interiores pequeños (opciones de menú, casillas) usan 3–5 px. Los bordes son completos de 1 px; **ninguna barra de color en un solo lado de una caja**: los avisos usan fondo teñido y borde completo, las fechas del calendario un borde completo del color de su asignatura (discontinuo para las tareas del plan). Los tipos de fecha son formas fijas: examen ◆, entrega ◇, práctica ●, laboratorio ▲.

## Components

### Buttons
- **Shape:** esquinas de 7 px, texto en 13.5px/600, 36 px de alto (40 px en móvil; 44 px el «Añadir» de la cabecera).
- **Primary** (`.btn`): fondo índigo, texto `on-accent`. Uno por zona: «Añadir», «Procesar los marcados», «Guardar».
- **Secondary** (`.btn-sec`): superficie con borde de control. **Small** (`.btn-peq`, `.btn-mini`): 28 px (36 px en móvil), para acciones dentro de una fila.
- **Icon** (`.btn-ico`, `.cerrar`): 32–36 px, sin borde; el icono de cerrar es siempre Lucide `x`.
- **Hover / Focus / Active:** el hover solo existe con ratón; el foco de teclado es un contorno de 2 px índigo con 2 px de separación; al pulsar, escala 0,97 en 120 ms (sin movimiento reducido, un tono más oscuro). Deshabilitado: opacidad 0,6 y cursor normal; ocupado (`aria-busy`): cursor de carga.

### Chips y etiquetas
- **Tag** (`.tag`): píldora de 12px/600. Rojo para lo urgente, `.atencion` (ámbar) para lo que conviene mirar, `.neutra` (gris) para informar. Siempre con texto o símbolo, no solo color.
- **Chip** (`.chip`): píldora con borde para listas de temas.

### Cards / Containers
- **Corner Style:** 10 px. **Background:** superficie. **Border:** 1 px filete. **Shadow:** solo la principal.
- **Avisos** (`.aviso`, `.carga-aviso`, `.aviso-copia`, `.cta`, `.resp`): tinte del color semántico (ámbar, rojo o índigo) sobre la superficie, con borde completo del mismo tono. Texto en tinta.
- **Tarjeta de fecha** (`.ex-card`): día y mes a la izquierda, título y asignatura, cuenta atrás, «Simulacro» y «⋯»; el resto (Examen antiguo, Hoja de repaso, Editar…) está en el menú.

### Inputs / Fields
- **Style:** 40 px de alto, borde de control, 7 px de radio, texto de 15px (16px en pantallas táctiles).
- **Focus:** borde índigo y halo de 3 px al 22 %. **Error:** mensaje en tinta con la primera letra en rojo; los errores dicen qué pasó y cómo arreglarlo.

### Navigation
- **Escritorio:** menú lateral con icono y texto; la vista activa va en índigo suave con peso 600; «Repaso» lleva una cuenta de preguntas.
- **Móvil:** barra inferior de cinco entradas con «Más» (menú que sube desde el botón).

### Línea temporal «Lo que viene» (signature)
Eje lineal en días con las fechas pendientes como formas, etiquetas que se recolocan para no pisarse y un tramo grueso para «esta semana». Por debajo de 520 px se sustituye por una lista ordenada con icono, nombre, tipo, fecha y cuenta atrás.

### Menú «⋯» y «Cómo funciona»
Las acciones de cada elemento van en un menú de 180 px mínimo que entra desde su botón; las explicaciones largas están plegadas. Todos los `<details>` comparten el marcador ▸ (dibujado con bordes, no con una fuente) que gira 90° al abrirse.

## Do's and Don'ts

### Do:
- **Do** usar los tokens (`--bg`, `--surface`, `--ink`, `--accent`, `--warn-bg`…) y la escala `--t-xs`…`--t-2xl`; ningún color ni tamaño suelto.
- **Do** dejar visibles solo las acciones que se usan a diario (cuenta atrás, un botón y «⋯») y llevar el resto al menú «⋯».
- **Do** reservar el rojo para lo vencido, fallado o roto; usar `.tag.atencion` para avisos y `.tag.neutra` para información.
- **Do** comprobar cada cambio en claro y oscuro, a 1280 y 390 px, sin scroll horizontal y con foco visible.
- **Do** dar a los nodos que se repintan dentro de `#app` un aspecto estático: las entradas animadas solo van en menús, diálogos y avisos.

### Don't:
- **Don't** poner una barra de color en un solo lado de una caja (`border-left` gruesa): usa tinte y borde completo.
- **Don't** añadir un segundo botón primario en la misma zona ni tarjetas dentro de tarjetas.
- **Don't** usar texto, iconos o fuentes que pidan algo a internet; la fuente y los iconos se sirven desde `public/vendor/`.
- **Don't** usar sombras salvo las del vocabulario; en oscuro no hay sombra de tarjeta.
- **Don't** animar datos (barras de horas, preparación) ni nada que se repinte por SSE.
