# Gamificación · Fase 1: base de puntos, perfil ampliado y aportes

Estado: **plan, sin código** (2026-12-02). Decisiones previas en la ideación: juegan ciudadanos, funcionarios y empresas; los puntos salen de un libro mayor; los logros 6–7 (amigos/amigas) quedan separados como indicador de equidad de género; el 16 (conectividad) se quitó; 18–20 son puntos con QR.

## Alcance

**Entra en la fase 1**

| # | Logro / pieza | Por qué ahora |
|---|---|---|
| — | Motor: eventos, reglas, logros, libro mayor, niveles | Todo lo demás se apoya en él |
| — | Audiencia (ciudadano / empresa / funcionario) y rol `funcionario` | Hay que fijarlo antes de que existan puntos |
| — | «Completa tu registro»: sexo, tipo de usuario, autorización de datos | Lo necesitan 6–7 y el perfil ampliado; Google no pide estos datos |
| 4 | Completar la descripción de tu perfil | Solo depende del perfil |
| 5 | Personalizar tu avatar | `avatar_url` y el storage ya existen |
| 9 | Navegar en n secretarías | `/responsables/:dep` ya existe |
| 15 | Racha diaria | Solo depende del motor |
| — | Perfil ampliado por bloques, con puntos | Pedido explícito |
| — | Aportes clasificados por línea y sector del plan | Pedido explícito; da datos útiles a la alcaldía desde el día uno |
| — | Otorgamiento manual desde `/admin` | Cubre a funcionarios mientras no haya reporte de avances |

**Queda fuera** (fases siguientes): sesión anónima, invitaciones (6–7), foros y contactos (1–3, 8, 11, 21–22), QR (18–20), eventos (10, 17), espacios públicos (12–14), ranking público.

En la fase 1 solo acumulan puntos los usuarios con cuenta. La sesión anónima llega con los QR, que es donde más se necesita.

## Base de datos

Cuatro migraciones, en este orden, para pegar en el SQL Editor. La 012 va sola porque Postgres no deja usar un valor de enum en la misma transacción en que se crea.

### 012_rol_funcionario.sql

- `ALTER TYPE user_role ADD VALUE 'funcionario';`
- Actualizar `UserRole` en `profile.model.ts` y `ROLE_ROUTES` en `auth.service.ts`.

### 013_gamificacion_motor.sql

**Columnas nuevas en `profiles`**

| Columna | Tipo | Nota |
|---|---|---|
| `audiencia` | enum `ciudadano` \| `empresa` \| `funcionario`, por defecto `ciudadano` | El usuario elige ciudadano o empresa; `funcionario` solo lo pone un admin (trigger como `protect_profile_role`) |
| `dane` | text | Municipio. Obligatorio para funcionarios |
| `dependencia` | text | Id de la dependencia del plan (solo funcionarios) |
| `sexo` | enum `mujer` \| `hombre` \| `otro` \| `prefiero_no_decir` | Lo pide «Completa tu registro» |
| `descripcion` | text | Logro 4 |
| `etiquetas` | text[] | Etiquetas de la descripción |
| `registro_completo` | bool | Si ya pasó por «Completa tu registro» |

**Tablas**

| Tabla | Columnas | Acceso del cliente |
|---|---|---|
| `logros` (catálogo) | `codigo` PK, `nombre`, `descripcion`, `icono`, `categoria`, `audiencia` (`todos` o una), `regla` jsonb, `niveles` jsonb (`[{n, puntos, nombre}]`), `secreto`, `activo`, `desde`, `hasta`, `orden` | Lectura pública de los activos y no secretos; escritura solo admin |
| `eventos` | `id`, `user_id`, `tipo`, `objeto`, `dia` (fecha de Colombia), `meta` jsonb, `creado` | Ninguno; solo por funciones |
| `logros_usuario` | `user_id`, `logro`, `progreso`, `nivel`, `actualizado`, `completado` · PK (`user_id`, `logro`) | Cada quien lee los suyos |
| `puntos_movimientos` | `id`, `user_id`, `puntos` (± entero), `motivo`, `logro`, `nivel`, `clave` **única**, `otorgado_por`, `creado` | Cada quien lee los suyos; nadie inserta |
| `niveles_jugador` | `orden`, `nombre`, `desde_puntos`, `icono` | Lectura pública |

- **Vista `mi_puntaje`**: suma del libro mayor del usuario actual, nivel actual y puntos que faltan para el siguiente.
- **Índices** en `eventos (user_id, tipo, dia)` y `puntos_movimientos (user_id)`.

**Clave idempotente**: `logro:<codigo>:<nivel>:<user_id>`. Aunque un evento se procese dos veces, el `UNIQUE` impide pagar dos veces el mismo nivel.

**Reglas** (campo `regla` del catálogo):

| `tipo` | Ejemplo | Cómo se mide el progreso |
|---|---|---|
| `primera_vez` | `{"tipo":"primera_vez","evento":"avatar_personalizado"}` | 1 si existe el evento |
| `contador` | `{"tipo":"contador","evento":"aporte_util"}` | `COUNT(*)` |
| `distintos` | `{"tipo":"distintos","evento":"vio_secretaria"}` | `COUNT(DISTINCT objeto)` |
| `racha` | `{"tipo":"racha","evento":"visita_dia"}` | Días seguidos hasta hoy, con fecha de Colombia |
| `compuesto` | `{"tipo":"compuesto","logros":["PERFIL_CONTACTO", …]}` | Cuántos de esos logros están completos |
| `manual` | `{"tipo":"manual"}` | Solo por `admin_otorgar_logro` |

Cada logro tiene `niveles`. Un logro simple tiene un solo nivel (`[{"n":1,"puntos":20}]`) y uno escalonado tiene varios (bronce, plata, oro).

**Funciones**

| Función | Quién la llama | Qué hace |
|---|---|---|
| `registrar_evento(tipo, objeto)` | `authenticated` | Solo acepta los tipos de **cliente** (`visita_dia`, `vio_secretaria`). Valida el objeto (que la dependencia exista), deduplica (uno por tipo, objeto y día), aplica el tope diario, inserta el evento y llama a `_evaluar_logros`. Devuelve los logros recién desbloqueados para mostrar el aviso. |
| `_registrar_evento_servidor(user, tipo, objeto)` | Solo triggers (sin `GRANT`) | Lo mismo, para eventos que ocurren en la base: `perfil_bloque`, `avatar_personalizado`, `aporte_enviado`, `aporte_util`. |
| `_evaluar_logros(user, tipo)` | Interna | Recorre los logros activos de la audiencia del usuario cuya regla escucha ese tipo, recalcula el progreso, inserta en el libro mayor cada nivel alcanzado (con `ON CONFLICT (clave) DO NOTHING`) y reevalúa los compuestos. |
| `admin_otorgar_puntos(user, puntos, motivo)` | Admin | Movimiento manual, positivo o negativo, con registro en `audit_logs`. |
| `admin_otorgar_logro(user, codigo, nivel)` | Admin | Para logros `manual`. |
| `ranking_admin(audiencia, dane)` | Admin | Los primeros N. El ranking público llega en otra fase. |

**Triggers**

- `profiles`: si `avatar_url` cambia a un valor no vacío, emite `avatar_personalizado`. Si la `descripcion` tiene al menos 40 caracteres y una etiqueta, emite `perfil_bloque`/`descripcion`.
- `perfil_ampliado`, `perfil_sensible` y `aportes`: ver la migración 014.

**Permisos** (la lección de la 008): `GRANT SELECT` explícito a `authenticated` en `logros`, `logros_usuario`, `puntos_movimientos`, `niveles_jugador` y `mi_puntaje`. RLS por `user_id = auth.uid()`. Sin `INSERT` ni `UPDATE` del cliente en ninguna tabla del motor.

### 014_perfil_ampliado_aportes.sql

**`perfil_ampliado`** (uno por usuario; lo edita su dueño):

| Bloque | Campos | Puntos del bloque |
|---|---|---|
| Contacto | `telefono` (reutiliza `profiles.phone`) | 10 |
| Sobre ti | `estrato` (1–6 o `prefiero_no_decir`), `educacion` (lista: ninguna, primaria, secundaria, técnica, tecnológica, universitaria, posgrado), `profesion` (texto con autocompletar) | 15 |
| Intereses | `temas` text[]: códigos de los **sectores del plan** (17 en Girardota) | 15 |

**`perfil_sensible`** (tabla aparte):

- `poblacion` text[]: víctima del conflicto, persona con discapacidad, grupo étnico, migrante, madre o padre cabeza de hogar, adulto mayor, LGBTIQ+, campesino, ninguna o `prefiero_no_decir`. 15 puntos, **los mismos si se elige «Prefiero no responder»**.
- RLS: el dueño lee y edita su fila. **Ningún admin lee filas**; la alcaldía solo ve agregados con `resumen_poblacion(dane)`, que oculta los grupos de menos de 5 personas para que nadie se pueda identificar.

**`consentimientos`**: `user_id`, `finalidad` (`perfil`, `datos_sensibles`, `aportes`), `version`, `aceptado` y `fecha`. Un bloque solo se guarda si su autorización está vigente.

**Cuándo se otorgan los puntos de un bloque:** un trigger emite `perfil_bloque`/`<bloque>` cuando el bloque queda completo. Si el usuario lo vacía, conserva los puntos, y la clave única impide cobrarlos dos veces.

**`aportes`**:

| Columna | Valores |
|---|---|
| `tipo` | `participar` (te gustaría participar en alguna actividad), `propuesta` (qué te gustaría hacer), `necesidad` (una necesidad en tu zona), `solucion` (una solución a una problemática) |
| `texto` | 20 a 1 500 caracteres |
| `linea` | Una de las líneas estratégicas del plan (obligatoria) |
| `sector` | Uno de los sectores (obligatorio) |
| `programa` | Opcional |
| `dane`, `zona` | Municipio y barrio o vereda (`05308-zonas.json`) |
| `estado` | `recibido` → `revisado` → `util` \| `descartado`, y `respondido` |
| `respuesta`, `respondido_por`, `respondido_en` | La respuesta de la secretaría |

- Se escribe con la función `enviar_aporte(...)`, con tope de 3 por día y Turnstile, igual que `enviar_mensaje` en la 010. La función emite `aporte_enviado`.
- Cada usuario lee los suyos y el admin los lee todos. Los funcionarios los de su sector llegarán en la fase de funcionarios.
- El admin marca `util` con `admin_revisar_aporte(id, estado, respuesta)`, que emite `aporte_util`.

### 015_catalogo_inicial.sql

Datos del catálogo; se pueden ajustar después sin tocar código.

| Código | Nombre | Regla | Niveles → puntos |
|---|---|---|---|
| `BIENVENIDA` | Echaste raíz | `primera_vez` `registro_completo` | 1 → 10 |
| `PERFIL_DESCRIPCION` (4) | Así soy yo | `primera_vez` `perfil_bloque/descripcion` | 1 → 20 |
| `PERFIL_AVATAR` (5) | Con cara propia | `primera_vez` `avatar_personalizado` | 1 → 10 |
| `PERFIL_CONTACTO` | Estamos en contacto | bloque contacto | 1 → 10 |
| `PERFIL_SOBRE_TI` | Cuéntanos de ti | bloque sobre ti | 1 → 15 |
| `PERFIL_INTERESES` | Lo que me mueve | bloque intereses | 1 → 15 |
| `PERFIL_POBLACION` | Todas las voces | bloque población | 1 → 15 |
| `PERFIL_COMPLETO` | Perfil en flor | `compuesto` de los seis anteriores | 6 → 50 |
| `RACHA` (15) | Constancia | `racha` `visita_dia` | 3 → 10 · 7 → 30 · 30 → 100 |
| `SECRETARIAS` (9) | Conoce tu alcaldía | `distintos` `vio_secretaria`, `puntos_objeto` 5 (021) | 5 por cada secretaría · 3 → 10 · 10 → 30 · todas → 80 |
| `SECCIONES` | Recorre RECUAPP | `distintos` `vio_seccion`, `puntos_objeto` 5 (021) | 5 por cada sección del sitio (lista en `core/juego-secciones.ts`; la biblioteca cuenta al 25 % por lo larga) · 4 → 10 · 8 → 25 · todas → 50 |
| `APORTE_PRIMERO` | Primera semilla | `primera_vez` `aporte_enviado` | 1 → 10 |
| `APORTES_UTILES` | Tu idea cuenta | `contador` `aporte_util` | 1 → 25 · 5 → 75 · 20 → 200 |

Los aportes no dan puntos por enviarse, salvo el primero. Los puntos llegan cuando una secretaría marca el aporte como útil, para no premiar el relleno.

**Niveles de jugador**: Semilla (0), Brote (50), Plántula (150), Árbol (400) y Bosque (1 000). Siguen el lenguaje de hoja y jardín de la marca.

## Frontend (Angular)

| Pieza | Dónde | Qué hace |
|---|---|---|
| `GamificacionService` | `core/services/` | `registrar(tipo, objeto)`; *signals* de `puntaje`, `nivel` y `logros`; muestra el aviso cuando el RPC devuelve logros nuevos |
| Aviso de logro | `shared/components/` | Insignia en forma de hoja con el color del módulo, nombre y puntos; respeta `prefers-reduced-motion` |
| Indicador de puntos | Header | Nivel y puntos del usuario con sesión; lleva a su perfil |
| «Completa tu registro» | `/auth/completar` | Después del registro o del primer ingreso con Google: sexo, persona o empresa, municipio y autorización de datos. Un guard la pide una sola vez. |
| Perfil | `/profile`, con pestañas | **Mis puntos** (nivel y barra al siguiente) · **Insignias** (obtenidas, por obtener y progreso) · **Completa tu perfil** (los bloques, cada uno con sus puntos a la vista) · **Mis aportes** |
| Avatar | Pestaña de perfil | Subir una foto (storage de la 004) o elegir uno de 12 avatares ilustrados |
| Formulario de aportes | Modal reutilizable | Tipo, texto, línea → sector → programa en cascada y zona. Se abre desde el perfil y desde la vista del plan (con la línea ya elegida). |
| Eventos de cliente | `app.component` y `responsables` | `visita_dia` al abrir la app con sesión; `vio_secretaria` al bajar más allá de la mitad de la ficha de una dependencia; `vio_seccion` al bajar más allá de la mitad de cualquier sección del sitio (`juego.service`, 021) |
| `/admin/logros` | Admin | Catálogo: activar o desactivar y ajustar puntos y niveles |
| `/admin/aportes` | Admin | Bandeja con filtros por línea, sector, zona y estado; marcar útil o descartado y responder |
| `/admin/usuarios` | Admin (existente) | Ver puntos, otorgar puntos o logros manuales, cambiar audiencia y dependencia |
| Indicadores | `/admin/dashboard` | Usuarios por audiencia, porcentaje de mujeres, aportes por línea y zona, y población (agregada) |

## Verificación

1. El usuario pega cada migración en el SQL Editor y pulsa Run.
2. Pruebas por REST con la clave publicable:
   - Un usuario no puede insertar en `puntos_movimientos` ni leer los puntos de otro.
   - Repetir `registrar_evento` no paga dos veces.
   - Un tipo de evento no permitido se rechaza.
   - Nadie lee `perfil_sensible` ajeno, ni siquiera un admin.
3. Recorrido completo en `localhost:4200`: registrarse, completar el registro, subir el avatar, llenar los bloques, enviar un aporte y marcarlo útil desde el admin. Comprobar los avisos, el nivel y los puntos.
4. Security Advisor sin errores nuevos.

## Pendiente del lado del usuario

- **Texto de autorización y política de tratamiento de datos** (Ley 1581 de 2012): quién es el responsable del tratamiento (RECUAPP o la alcaldía), finalidades y canal para ejercer derechos. Puedo redactar un borrador para que lo revise un abogado.
- Aprobar o ajustar los **puntos** y los **nombres de los niveles**.
- Confirmar la lista de **grupos poblacionales**.
