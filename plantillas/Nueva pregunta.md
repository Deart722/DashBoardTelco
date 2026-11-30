---
tipo: pregunta
asignatura: ""
tema: ""
origen: ""
proximo_repaso: {{date:YYYY-MM-DD}}
intervalo: 1
facilidad: 2.5
ultimo:
repasos: 0
fallos: 0
---
Escribe aquí la pregunta (solo a partir de una nota de wiki/ o raw/; cítala en `origen` como "[[Nota]]").

> [!question]- Respuesta
> 

Tras repasar: se anota `ultimo` (acierto o fallo) y se suma 1 a `repasos`. Si fallas, además se suma 1 a `fallos` (total de fallos), `intervalo: 1` y `facilidad` baja 0,2 (mínimo 1,3); si aciertas, `intervalo` = intervalo × facilidad (redondeado), `facilidad` sube 0,1 (máximo 3) y `proximo_repaso` = hoy + intervalo.
