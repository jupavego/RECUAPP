# Espacios públicos · Fase 1 (E1): encuentros ciudadanos con revisión previa

Estado: **construido** (2026-12-03), falta correr `024_espacios_publicos.sql` y `025_encuentros_ciudadanos.sql` en el SQL Editor y hacer la verificación de abajo con datos.

Cambios frente al plan al construir:
- Paso 1 del formulario: en vez de minimapa, lista con buscador y filtro por tipo, más «Verlo en el mapa ↗» del espacio elegido.
- Puntos **provisionales** en la 025: `ENCUENTROS_ORGANIZADOS` (30/60/120 a 1, 5 y 15), `ENCUENTROS_INSCRITOS` (5/15/40 a 1, 5 y 20) y `ESPACIOS_SEGUIDOS` (5/15 a 1 y 5).
- La ciudadanía elige entre 7 tipos (sin «capacitación» ni «convocatoria», que quedan para las secretarías).
- `vencer_encuentros()` corre al abrir la bandeja; `pg_cron` queda como comentario en la 025.
- Archivos: `services/encuentros.service.ts`, `components/encuentro-panel.component.ts`, `pages/espacios/` (agenda, nuevo, mis encuentros) y `admin/pages/admin-encuentros/`.

Plan original: Submódulo de Interactuemos «Interacción con los espacios públicos»: la ciudadanía organiza y publica sus propios encuentros en los espacios públicos del municipio, al estilo de Meetup, pero con el **espacio** como protagonista.

## Decisiones tomadas

| Tema | Decisión (2026-12-03) |
|---|---|
| Publicación | **Revisión previa**: nada sale sin aprobación |
| Quién revisa | **Admin/soporte al inicio**; después se delega en la secretaría responsable de cada tipo de espacio |
| Dónde | **Solo espacios del catálogo** (nada de direcciones libres ni casas) |
| Costo | **Solo gratuitos** |
| Grupos | **Después (E3)**; en E1, encuentros sueltos con «repetir cada semana» |
| Datos | Se **amplía `actividades`** (una sola agenda) en lugar de crear otra tabla de eventos |
| Edad | **Solo mayores de edad organizan**; cualquiera con cuenta puede inscribirse |

Cómo encaja en Interactuemos:

| Pieza | Quién publica | Migración |
|---|---|---|
| Foros | Cualquiera con cuenta | 018–019 |
| Actividades | La secretaría | 022 |
| Propuestas | El ciudadano propone, la secretaría aprueba y publica | 023 (otra sesión, sin commit) |
| **Encuentros en espacios públicos** | **El ciudadano organiza; el admin revisa** | **024–025** |

## Alcance

**Entra en E1**

- Catálogo curado de espacios públicos (tabla nueva, sembrada desde el catálogo de puntos del mapa).
- Crear un encuentro: formulario en `/interactuemos/espacios/nuevo`.
- Estados con revisión: en revisión → aprobar / pedir cambios / rechazar; vencimiento automático.
- Bandeja de revisión para el admin con los choques de agenda del espacio.
- «Voy» con cupos y lista de espera (sustituye el «Me interesa» en los encuentros ciudadanos).
- «Repetir cada semana» (hasta 6 fechas, una sola revisión).
- Seguir un espacio o una zona, y avisos solo a quienes siguen.
- Aviso legal «Organizado por vecinos» y aceptación de normas al crear.
- Reportar un encuentro publicado.
- Puntos del juego por organizar (al aprobarse) y por inscribirse.

**Queda fuera** (fases siguientes)

- E2: ficha propia de cada espacio con agenda y estado, y capa en el mapa 2D/3D.
- E3: grupos y comunidades recurrentes con miembros.
- E4: asistencia por QR, fotos y reseñas posteriores, reporte del estado del espacio.
- E5: «pedir apoyo o permiso a la secretaría» (puente con las propuestas, 023) y tablero de uso de los espacios para la alcaldía.
- Delegar la revisión a las secretarías (la función de permiso ya queda lista, ver abajo).

## Requisito previo: el catálogo de espacios

El catálogo `public/data/mapa/puntos/49.json` tiene 126 puntos, pero **no todos son espacios públicos de encuentro**: 40 son sedes educativas, 29 sitios arqueológicos, y también hay emisoras, transporte y justicia. Y le faltan parques barriales, miradores, senderos y canchas veredales que no están en las fuentes.

Por eso E1 crea un catálogo propio, **`espacios_publicos`**, curado a mano:

| Entra (semilla) | Cuántos aprox. |
|---|---|
| Placas polideportivas, canchas, coliseo, pistas (patinaje, bicicrós), piscina del INDER | ~22 |
| Casa de cultura, biblioteca pública, escuela de música | 3 |
| Parque principal, parque educativo Innova, plaza de mercado | 3 |

| No entra | Por qué |
|---|---|
| Sedes educativas | No son de libre acceso; requieren permiso del rector |
| Sitios arqueológicos | Decisión previa de no exponerlos (ver actividades 022) |
| Emisoras, transporte, personería, centro comercial, piscina de Comfama | No son espacio público de encuentro, o son privados |

**Pendiente del usuario:** sumar los espacios que faltan (parques de barrio, miradores, senderos, canchas veredales). El admin podrá agregarlos desde la bandeja, sin migración.

## Base de datos

Dos migraciones para pegar a mano en el SQL Editor (ver memoria de Supabase), **después de la 023**. Ambas con `GRANT` explícito por tabla.

### 024_espacios_publicos.sql: catálogo y seguimiento

**`espacios_publicos`**

| Columna | Tipo | Nota |
|---|---|---|
| `id` | text PK | Slug estable, p. ej. `placa-aurelio-mejia` |
| `dane` | text | `05308` |
| `nombre` | text | |
| `tipo` | text | `deportivo` · `cultural` · `parque` · `plaza` · `natural` |
| `zona` | text | Código de `referencias` (barrio/vereda) |
| `direccion` | text | Opcional |
| `lat`, `lng` | double | Obligatorios: el encuentro hereda la ubicación |
| `capacidad` | int | Tope de cupos sugerido; opcional |
| `dependencia` | text | Secretaría responsable (Deportes, Cultura, Espacio Público). **Hoy no se usa para permisos; es el gancho para delegar la revisión** |
| `activo` | bool | Ocultar sin borrar |

Lectura pública (`anon` y `authenticated`); escritura solo por la función `admin_guardar_espacio(datos)`.

**`seguimientos`**: `usuario`, `tipo` (`espacio` | `zona`), `objeto`, `creado` · PK (`usuario`, `tipo`, `objeto`). Cada quien lee y gestiona los suyos con `seguir(tipo, objeto)`, que alterna.

**Mayoría de edad.** Hoy el perfil no guarda fecha de nacimiento ni edad. Para no pedir un dato más, E1 usa una **declaración**: columna `profiles.mayor_edad_declarado timestamptz`, que se llena la primera vez que alguien marca «Declaro que soy mayor de 18 años» al crear un encuentro (función `declarar_mayor_edad()`; el cliente no la escribe directo, y el trigger que protege el perfil impide editarla). Si un reporte o la revisión muestran que quien organiza es menor, el admin la borra y rechaza sus encuentros.

### 025_encuentros_ciudadanos.sql: encuentros, revisión y «Voy»

**Columnas nuevas en `actividades`**

| Columna | Tipo | Nota |
|---|---|---|
| `organiza` | text `secretaria` \| `ciudadania`, por defecto `secretaria` | Las filas de 022 quedan intactas |
| `espacio` | text → `espacios_publicos.id` | Obligatorio si `organiza = ciudadania` |
| `serie` | uuid | Agrupa las fechas de un «repetir cada semana» |
| `revision_nota` | text | Lo que pidió el revisor (pedir cambios o rechazar) |
| `revisado_por`, `revisado` | uuid, timestamptz | |
| `acepto_normas` | timestamptz | Cuándo aceptó el organizador las normas (incluida la declaración de mayoría de edad) |
| `inscritos` | int | Contador del «Voy» |

**Estados**: se amplía el `CHECK` de `estado` con `en_revision`, `cambios`, `rechazada` y `vencida`, además de `publicada`, `cancelada` y `oculta`.

**Restricciones para las filas ciudadanas** (con `CHECK ... WHERE organiza = 'ciudadania'` vía función de validación):
- `modalidad = 'presencial'`, `espacio` no nulo; `lugar`, `zona`, `lat` y `lng` se copian del espacio (el ciudadano no los escribe).
- `costo IS NULL` (gratis) e `inscripcion_url IS NULL` (la inscripción es el «Voy» de RECUAPP, nada de formularios externos).
- `dependencia = 'ciudadania'` y `dependencia_nombre = 'Organizado por vecinos'`, para no tocar las columnas `NOT NULL` de 022.
- `cupos` obligatorio, entre 2 y `capacidad` del espacio (o 200 si no tiene).
- `inicio` al menos **72 h** después de crearlo y como máximo a 90 días.

**`encuentro_inscritos`**: `actividad`, `usuario`, `estado` (`voy` | `espera`), `creado` · PK (`actividad`, `usuario`).

**`actividad_reportes`**: `actividad`, `usuario`, `motivo` (`no_es_gratis` · `lugar_incorrecto` · `ofensivo` · `peligroso` · `spam` · `otro`), `detalle`, `creado` · PK (`actividad`, `usuario`). Con 3 reportes, el encuentro pasa solo a `oculta` y se avisa al admin.

**RLS de lectura de `actividades`** (se reemplaza la política de 022):
- Público: `publicada` y `cancelada`, como hoy.
- El organizador ve todos los suyos en cualquier estado.
- Quien revisa ve los `en_revision` y los `cambios`.
- La columna `autor` (uuid) sigue sin exponerse a `anon`; se agregan al `GRANT` de anon `organiza`, `espacio`, `serie` e `inscritos`.

**Funciones** (todas `SECURITY DEFINER`; nadie escribe directo):

| Función | Qué hace |
|---|---|
| `_puede_revisar_encuentro(espacio)` | Hoy: solo `admin`. Mañana: también el funcionario de la `dependencia` del espacio. **Es el único cambio para delegar** |
| `crear_encuentro(datos)` | Exige registro completo, `mayor_edad_declarado` y `acepto_normas`; valida lo de arriba; crea 1 fila o hasta 6 (serie semanal) en `en_revision`. Límite: 3 encuentros (o series) en revisión por persona y 50 diarios en total. Avisa a los revisores |
| `editar_encuentro(id, datos)` | Solo el organizador. Si cambia `inicio`, `espacio` o `cupos` y estaba `publicada`, **vuelve a `en_revision`** y avisa a los inscritos «está en revisión de nuevo». Cambios de texto no la devuelven |
| `revisar_encuentro(id, decision, nota)` | `aprobar` → `publicada` (toda la serie si se pide); `cambios` → nota obligatoria; `rechazar` → nota obligatoria (mín. 10 caracteres, como en 023). Avisa al organizador. Deja huella en `audit_logs` |
| `cancelar_encuentro(id, motivo)` | Organizador o admin; avisa a inscritos y lista de espera |
| `voy_encuentro(id)` | Alterna. Si hay cupo → `voy`; si no → `espera`. Al salir alguien, el primero de la espera sube a `voy` y recibe aviso |
| `reportar_encuentro(id, motivo, detalle)` | Uno por persona; umbral de 3 → `oculta` |
| `choques_encuentro(id)` | Para la bandeja: actividades (de secretaría o ciudadanas) en el mismo espacio con horario solapado, ±2 h |
| `vencer_encuentros()` | `en_revision` o `cambios` cuyo `inicio` ya pasó → `vencida`, con aviso al organizador. Se llama con `pg_cron` cada hora o, si no está activo, al cargar la bandeja |

**Avisos** (tabla `notificaciones`, 020). El trigger `avisar_actividad` de 022 se ajusta así:

| Momento | A quién | Ojo |
|---|---|---|
| Actividad de secretaría nueva | Todos, como hoy | Sin cambio |
| Encuentro ciudadano creado | Revisores | `encuentro_revision` |
| Aprobado | Organizador + seguidores del espacio y de la zona | **No a todos**: es la diferencia clave con 022 |
| Pide cambios / rechazado / vencido | Organizador, con la nota | |
| Cambio de fecha o lugar, cancelación | Inscritos y lista de espera | Reutiliza la lógica de 022 sobre `encuentro_inscritos` |
| Sube de la lista de espera | Esa persona | |
| 3 reportes | Admins | |

**Juego** (catálogo `logros`, por la vía de `registrar_evento` de 013). Cubre los logros 12–14 del bosquejo («agendar» y «participar» en espacios públicos):

| Evento | Cuándo | Nota |
|---|---|---|
| `encuentro_organizado` | Al **aprobarse** (no al crearlo) | Evita puntos por encuentros rechazados |
| `encuentro_inscrito` | Al marcar «Voy» | Pocos puntos; la asistencia real con QR llega en E4. Quitar el «Voy» no resta, pero la clave única impide repetir |
| `espacio_seguido` | Al seguir un espacio | Uno por espacio |

## Frontend (Angular, `features/interactuemos`)

| Ruta | Vista | Nota |
|---|---|---|
| `/interactuemos/espacios` | Agenda de encuentros ciudadanos | Filtros: fecha (hoy, esta semana, finde), tipo de espacio, zona. Tarjetas con el sello «Organizado por vecinos», cupos («quedan 4») y botón «Voy» |
| `/interactuemos/espacios/nuevo` | Formulario en 3 pasos | 1) **Espacio**: lista con buscador y minimapa (solo catálogo). 2) **Qué y cuándo**: título, tipo, descripción, fecha y hora (mín. 72 h), cupos, «repetir cada semana», público, qué llevar, etiqueta opcional del plan (selectores de 019). 3) **Normas**: casillas obligatorias «Soy mayor de 18 años» (solo la primera vez) y «Acepto las normas», más vista previa |
| `/interactuemos/espacios/mios` | Mis encuentros | Por estado; el de «Pidieron cambios» muestra la nota y el botón «Corregir y reenviar» |
| `/interactuemos/actividades/:id` | Detalle (reutilizado) | Si `organiza = ciudadania`: sello y aviso legal, «Voy» en lugar de «Me interesa», lista de espera, «Reportar» |
| `/admin/encuentros` | Bandeja de revisión | Pendientes ordenados por **fecha del encuentro**; cada uno con choques de agenda, historial del organizador (aprobados, rechazados, reportes) y los tres botones. Pestaña «Espacios» para agregar o editar el catálogo |

- **Rutas fijas antes de `/interactuemos/:foro`**, como manda el patrón del módulo.
- **Portada de Interactuemos:** tercera puerta «Espacios públicos». En el menú, hijo nuevo bajo Interactuemos (color del grupo Comunidad `#CF4F7A`, insignia en forma de hoja).
- **Crear** exige sesión y `registroCompletoGuard`. **Leer** no exige cuenta.
- **Muro de actividades:** los encuentros ciudadanos aprobados aparecen también ahí, con el sello, y un filtro «Secretarías / Vecinos / Todo».
- **Servicio:** `encuentros.service.ts` aparte de `actividades.service.ts`, para no chocar con la sesión de propuestas.
- **Seguir:** botón «Seguir este espacio» en el paso 1 del formulario y en el detalle; «Seguir mi zona» en la agenda.

### Textos clave (borrador)

- **Sello:** «Organizado por vecinos».
- **Aviso legal en el detalle:** «Este encuentro lo organiza una persona de la comunidad. La Alcaldía no lo organiza ni lo respalda; RECUAPP lo revisó antes de publicarlo. Si ves algo que no corresponde, repórtalo.»
- **Normas al crear:** quien organiza es mayor de 18 años; el encuentro es gratis y abierto; se hace en un espacio público y no en una casa; nada de venta, publicidad ni política partidista; si vienen menores, deben ir acompañados; si se esperan más de 50 personas, sonido amplificado o montajes, primero se pide el permiso a la alcaldía (Código de Policía, Ley 1801 de 2016); el organizador responde por lo que publica.
- **Tras enviarlo:** «¡Listo! Tu encuentro está en revisión. Te avisamos en cuanto lo aprobemos, normalmente en menos de 48 horas.»

## Verificación (en localhost:4200)

1. Correr 024 y 025 en el SQL Editor; comprobar que las actividades de secretaría de 022 siguen visibles e intactas.
2. Ciudadano sin la declaración de mayoría de edad → el formulario la pide y la base rechaza el encuentro sin ella. Con ella: crear un encuentro a menos de 72 h → error claro; a 5 días → queda «En revisión»; no aparece en la agenda pública.
3. Admin: verlo en `/admin/encuentros` con su choque de agenda; pedir cambios → el ciudadano ve la nota, corrige y reenvía; aprobar → aparece en la agenda y en el muro, y llega el aviso solo a los seguidores del espacio o la zona.
4. «Voy» con 2 cupos y 3 personas → la tercera queda en espera; una sale → la tercera sube y recibe aviso.
5. Editar la fecha de un encuentro publicado → vuelve a revisión y los inscritos reciben aviso; editar la descripción → no vuelve.
6. Serie semanal de 4 fechas → una sola revisión aprueba las 4.
7. Tres reportes → se oculta y llega el aviso al admin.
8. Sin sesión: la agenda y el detalle se leen; el uuid del organizador no aparece en la respuesta de la API.
9. Puntos: aprobar suma `encuentro_organizado` una sola vez; un rechazado no suma.

## Pendiente del lado del usuario

- **Guardar la 023 (propuestas) en un commit** antes de empezar E1: comparte archivos con esta fase.
- Revisar la lista semilla de espacios y sumar los que faltan (parques de barrio, miradores, senderos, canchas veredales).
- Aprobar los textos del sello, el aviso legal y las normas (idealmente con un vistazo jurídico de la alcaldía).
- Definir los puntos de `encuentro_organizado` e `encuentro_inscrito` frente a la escala actual del juego.
- Correr 024 y 025 a mano en el SQL Editor.

## Preguntas abiertas para fases siguientes

- ¿Qué secretaría revisa cada tipo de espacio cuando se delegue? (Deportes → deportivos, Cultura → culturales, Seguridad y Espacio Público → parques y plazas)
- ¿Los colegios podrán entrar como espacio con aval del rector?
- ¿Basta la declaración de mayoría de edad o, más adelante, se pide fecha de nacimiento en el perfil ampliado?
