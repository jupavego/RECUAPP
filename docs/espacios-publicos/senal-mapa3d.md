# Señal de agenda en el mapa 3D

Estado: **construido** (2026-12-06). Falta correr `supabase/migrations/026_agenda_por_espacio.sql` en el SQL Editor; sin ella el mapa no muestra señales y no da error.

## Qué hace
Un espacio público con actividad próxima (publicada y sin terminar, de secretaría o de ciudadanía) lleva en el mapa 3D una **baliza**:
- punto rojo con latido y, si tiene 2 o más actividades, el número (como la insignia de una notificación);
- un hilo que lo ata al sitio y dos ondas rojas que se abren en el suelo (sonar), legibles a cualquier zoom;
- si el espacio ya tiene ícono de equipamiento, el punto se prende de su esquina; si no, flota sobre el sitio.

Al hacer clic se abre el panel de siempre con una columna **«Actividades agendadas»**: las 3 próximas (título, día y hora, quién organiza, cupos libres), cada una con enlace a `/interactuemos/actividades/:id`, y «Ver toda la agenda de este espacio» → `/interactuemos/espacios?espacio=<id>` (esa página ahora filtra por espacio).

## Piezas
| Archivo | Papel |
|---|---|
| `supabase/migrations/026_agenda_por_espacio.sql` | rellena `actividades.espacio` en las de secretarías (por nombre o a menos de 60 m) y crea `agenda_por_espacio(p_max)`, legible sin sesión |
| `mapa3d/services/agenda-espacios.service.ts` | una llamada, caché de 5 min, devuelve `[]` si falla |
| `mapa3d/utils/baliza.ts` | dibujo, animación y clic; una geometría y una textura por cantidad compartidas |
| `mapa3d.component.ts` | `construirBalizas()` (tras el arranque, no lo retrasa), `abrirBaliza()`, sección en el panel |

## Reglas
- El ícono del mapa manda sobre las coordenadas del catálogo: se casa primero por nombre y, si no, por cercanía (< 35 m).
- Modo fotografía oculta las balizas, igual que los íconos.
- Las actividades de secretarías solo cuentan si su `lugar` coincide con un espacio del catálogo (o caen a < 60 m). Pendiente: cambiar el campo «lugar» del formulario por un selector del catálogo.
