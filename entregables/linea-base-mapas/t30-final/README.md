# T30 · Verificación final del mapa 3D frente a la línea base

RECUA APP · fase F1 del plan del mapa 3D. Medido el 15-dic-2026 en este PC (4 núcleos, GTX 750 Ti, con la captura de
TRADINGBOT corriendo), todo por la cola de TRADINGBOT, un navegador a la vez. Se midió `main` en f7c87fe9, que ya trae
T2–T4, F2, T8–T16, T18, T19a, T19b, T19, T20–T22, T24, T28, T33 y T37–T39.

**No se subió ni se desplegó nada.** El despliegue espera su visto bueno (ver «Lista para desplegar» al final).

## En pocas palabras

- **El mapa se ve mucho antes.** Al abrirlo, el terreno y las vías aparecen a los **~5 segundos**. Antes había que esperar
  **~22–25 segundos** a que todo estuviera listo para ver algo. Lo demás (edificios, árboles, tráfico) va llegando encima.
- **El mapa completo llega ~6 segundos antes.** Se midieron la versión de la línea base y la de hoy en la misma hora y de la misma
  forma: escena completa en **24,3 s → 18,5 s** (−24 %).
- **Quien vuelve al mapa ya no descarga nada.** Los datos quedan guardados en el navegador: **29 → 0** peticiones al volver.
- **Dibuja mucho menos de cerca.** En el parque y en la calle, la tarjeta gráfica dibuja **entre 56 % y 69 % menos
  triángulos** (parque −67 %, peaje −69 %, calle −56 %). Cada cuadro tarda 10–27 ms.
- **Descansa cuando nadie lo toca.** Baja de 30 a **10 cuadros por segundo** a los 20 s sin gestos, y no dibuja nada con la
  pestaña oculta. Gasta menos batería y menos ventilador.
- **Ya no se come la memoria al ir y volver.** Cada ida y vuelta dejaba **hasta 690 MB** pegados; ahora deja **11 MB** la primera
  vez y 0 las siguientes.
- **En teléfonos se activa un modo ligero.** Carga **70 % menos triángulos** y de cerca dibuja **la mitad o menos**. La memoria pico
  queda en **~950 MB**.
- **Se ve igual o mejor.** La ortofoto nueva (Sentinel‑2, de uso comercial permitido) da más contraste al relieve. Encima de
  la lista de capas aparece un botón nuevo: la lista de lugares (T20). Para comparar vista por vista y aprobar (T27), abra
  **[`comparar.html`](comparar.html)**: tiene un deslizador, «Alternar» y «Lado a lado».

**Lo que no mejoró o queda por aclarar:**
- Los datos que se descargan la primera vez casi no bajaron: **~7,0 MB frente a 7,3 MB**, lejos de la meta de 4 MB.
- La memoria en reposo, sin forzar la limpieza, subió de 252 a **349 MB**. Sigue bajo la meta de 350 MB, pero muy justo.
- En la vista general se dibujan 8,2 M triángulos y 546 llamadas, lejos de las metas de 3 M y 300.
- En un teléfono emulado (CPU 4× más lenta) el mapa completo tarda **~53 s**. El terreno se ve a los **~10 s**.
- La métrica de fuentes sin licencia cerrada queda en **1**, no en 0: el mapa 2D sigue en Google por decisión suya, con
  una excepción aprobada. Además hay **31 capas de 12 fuentes** con la licencia por confirmar (T36).

## Línea base → hoy, por métrica

«Antes» = la línea base del plan (12-dic; auditoría y T25). Hay dos maneras de compararla con hoy. La más limpia es la
columna «misma franja»: la versión de la línea base (219f943d) compilada y medida **hoy**, justo antes que la actual, con el
mismo script de T25. La del tablero tiene otras condiciones, que se anotan en cada caso.

| Métrica (id del plan) | Antes | Hoy | Meta | ¿Quién lo logró? |
|---|---:|---:|---:|---|
| **Primer cuadro** (`primer`), s | 22,3 | **4,7** (4,2–6,5) | 6 | T10 (dibujar el terreno antes de terminar) |
| **Mapa listo** (`listo`), s | 22,3 en recuaapp.com | **18,7** (18,3–21,5) en local | 10 | T8 midió las etapas; T37 cauces, T38 industrias y T9 binarios recortaron |
| · misma franja, escena construida (dev, 8 cargas en frío), s | **24,3** (24,0–26,1) | **18,5** (18,1–19,0) | — | ídem (−24 %) |
| · mapa completo dibujado (`completo`), s | = listo | **19,3** | — | T10 |
| **Descarga** primera visita, `/data/` (`descarga`), MB | 7,3 | **~7,0** (estimado gzip) | 4 | T9 (−0,5 MB en rasante y calzada); el resto sigue igual |
| · todo lo que baja la página del 3D (dev, misma franja), MB sin comprimir | 27,5 | **21,4** | — | T9, T37, T38 |
| **Peticiones al volver** (`revalida`) | 29 | **0** (segunda visita y recarga) | 0 | T11 |
| **Memoria pico al cargar, teléfono** (`pico`), MB | 3.100 (auditoría) | **952** | 1.000 | T15 (ver nota 1) |
| · escritorio, montón JS pico, MB | 1.233 | **1.017** (dev) · 1.101 (prod) | — | T9, T15 |
| **Memoria en reposo** (`reposo`), MB (método F2, sin recolectar) | 252 (F2) | **349** | 350 | peor (nota 2) |
| · tras recolectar | 155 | **151** | — | igual |
| **Fuga por ida y vuelta** (`fuga`), MB | 690 (auditoría) · 138 (F2 antes) | **+11 · +0,7 · 0** | 50 | F2 (T5–T7) |
| **Triángulos, vista general** (`triangulos`), M | 10,4 (9,94 en T12) | **8,19** | 3 | T13 (teselas) |
| · parque y catedral | 12,12 (T13 antes) | **3,95** (−67 %) | — | T13, T14 |
| · calle del parque | 13,98 (T12) | **6,15** (−56 %) | — | T13, T14 |
| **Llamadas de dibujo, vista general** (`llamadas`) | 640 (699 en T12) | **546** | 300 | T39 (pájaros y niebla); T13 suma ~10 |
| **Tiempo de un cuadro** (`cuadro`), ms, 1336 × 900 | 24 a 745 × 768 · 28,6 / 37,6 (general / calle, T14 antes) | **26,9 / 27,3** · parque 21,7 · peaje 18,1 | 12 | T13, T14 |
| **Cuadros por segundo en reposo** (`ocioso`) | 30 | **10** | 10 | T16 |
| **Fuentes no comerciales o de Google** (`cerradas`) | 5 | **1** (mapa 2D en Google, excepción aprobada) | 0 | T2, T3, T28 (alternativa lista), T33 (comprobador) |
| Pico de los procesos de Chromium, escritorio, MB | 2.373–2.681 (T25) · 2.345–2.476 (misma franja) | **2.250–2.542** | — | igual: lo domina la GPU |

Notas:

1. **Memoria pico en teléfono.** El 3.100 MB de la auditoría no se reprodujo con este método. T15 midió 1.061–1.156 MB
   antes del modo ligero y hoy da 952 MB (dev) y 880–1.053 MB (producción). La meta de 1.000 MB se cumple por poco. En un
   teléfono real puede ser distinto: eso es T17.
2. **Memoria en reposo.** Se midió con el mismo script de F2 (`memoria_t30.py` → `../f2-memoria/medir_memoria.py`). Tras
   recolectar queda igual (151 frente a 155 MB): no hay más memoria retenida. Lo que subió es la basura sin recoger 20 s
   después de cargar, de 252 a 349 MB. No se investigó qué tarea la sube; T10 (compilar en cada hito), T13, T14 y T19b se
   unieron después de F2. Ojo, son dos contadores distintos: `performance.memory` (el que usan T15 y este informe para el
   pico) da ~960 MB en el mismo momento, y `Runtime.getHeapUsage` (el de F2) da ~350. No se mezclan: cada fila compara
   con su mismo contador.
3. **`listo` en local frente a recuaapp.com.** El 22,3 s del tablero se midió en recuaapp.com, con la red real. Hoy se
   midió en local, sin red. Por eso la fila «misma franja» es la que vale: la misma red local, la misma hora y el mismo
   script, −5,8 s. La cifra real en recuaapp.com se mide después de desplegar (ver la lista).
4. **Descarga.** El servidor local no comprime. La cifra es lo que pesaría `/data/` en gzip nivel 6 (`resumir_t30.py`),
   y con brotli (lo que usa Vercel) sería algo menos. Lo que más pesa: ortofoto 1,57 MB · `calzada-49.bin` 1,07 ·
   `catastro-ordenado-49.json` 0,93 · avión `boeing-787.glb` 0,78 · `jardines-49.json` 0,66 · `relieve-49.json` 0,62 ·
   `rasante-49.bin` 0,59. Aparte, la página del recorrido también baja las 4 fotos de la portada (2,2 MB): el 3D vive en
   la misma página que la portada.
5. **Cuadros por segundo moviendo la cámara.** Escritorio: 44 en la vista general y 60 en el parque. Teléfono emulado:
   21–22. T15 había medido 27–33 en el teléfono, pero `main` con T15 (72bfb0b7) compilado y medido **hoy** también da
   21,4–21,8 (`bisect-movil-72bfb0b7.json`). No es una regresión: el equipo estaba más cargado. El cuadro en sí, en el
   teléfono, es igual o mejor que con T15 (general 30,0 frente a 33,0 ms; calle 25,8 frente a 30,4 ms).

### Teléfono emulado (390 × 844, densidad 3, CPU 4× más lenta, modo ligero activo)

| | Producción (3 cargas) | Desarrollo (2 cargas) |
|---|---:|---:|
| Primer cuadro, s | 9,9 (9,0–10,1) | 9,5 |
| Listo / completo, s | 52,7 / 53,4 | 53,1 / 53,7 |
| Montón JS pico, MB | 950 (880–1.053) | 952 |
| Triángulos cargados | — | 13,9 M (escritorio 58,2 M; ver T14 sobre la contabilidad) |
| Triángulos dibujados general · parque · peaje · cantera · calle, M | — | 5,51 · 1,50 · 1,06 · 1,42 · 2,60 |
| Cuadro, ms (mismo orden) | — | 30,0 · 26,1 · 24,5 · 24,3 · 25,8 |
| Cuadros/s en reposo | — | 10 |

Las cifras de teléfono salen de una emulación: la GPU es la de este PC. Las de un teléfono real son T17.

### Escritorio por vista (1600 × 900, lienzo 1336 × 900, modo foto; medianas de 2 corridas)

| Vista | Triángulos dibujados (M) | Llamadas | Cuadro (ms) |
|---|---:|---:|---:|
| 3d-01 general | 8,19 | 546 | 26,9 |
| 3d-02 parque y catedral | 3,95 | 287 | 21,7 |
| 3d-03 La Holanda | 0,87 | 148 | 10,2 |
| 3d-04 peaje El Trapiche | 3,16 | 320 | 18,1 |
| 3d-05 cantera | 3,70 | 282 | 19,6 |
| 3d-06 El Yarumo | 1,29 | 197 | 12,0 |
| 3d-08 calle del parque | 6,15 | 517 | 27,3 |

Las cifras coinciden con las de T14 en las mismas vistas (3,95 · 3,16 · 3,70 · 6,14 M): T18, T19a, T19b y T19 no cambiaron el
dibujo. 3d-07 (noche) no se mide aquí: solo se captura.

## Aspecto: capturas para aprobar T27

[`comparar.html`](comparar.html) es una página autocontenida, sin conexión, de 7,6 MB. Trae las **8 vistas de T25** en escritorio,
la línea base del 12-dic frente a la de hoy, y **4 vistas en teléfono**: antes, T15 sin modo ligero (14-dic); hoy, con modo
ligero. Cada vista tiene deslizador, «Alternar» (clic o barra espaciadora) y «Lado a lado», y un veredicto (aprobada, igual
o revisar) con nota. El veredicto se guarda en el navegador, y «Copiar veredictos» lo copia para pegarlo en el chat.

Lo que se ve al compararlas:
- **Ortofoto** (T2): el relieve gana contraste y nitidez, y las laderas se ven menos lavadas.
- **Créditos** al pie: ahora nombran Sentinel‑2 de Copernicus, Mapzen/USGS/NOAA y Overture, y enlazan a «Fuentes y
  licencias» y a «Qué es supuesto» (T4).
- **Botón de lista de lugares** arriba a la izquierda (T20).
- Nubes, agua, tráfico, pájaros y humo se mueven: cambian de una toma a otra sin ser una diferencia.
- En el teléfono, de lejos los árboles son la versión simple y las paredes lisas a más de 400 m (modo ligero, T15).

El mapa 2D no se comparó: sigue en Google, igual que en la línea base, y cada carga se factura.

Capturas: `capturas-hoy/` (las 8 del escritorio, mismo script y cámaras que T25: `capturar_t30.py` → `scripts/linea_base/capturar.py`)
y `capturas-movil-hoy/` (`medir_t30.py --modo vistas --plataforma movil`).

## Compilación y consola

- **`npm run build` pasa** (rc 0). El `prebuild` corre en orden el comprobador de licencias, las cabeceras de Cloudflare,
  la comprobación de los `.bin` y las huellas de datos. Quedan avisos que ya existían: presupuestos (paquete inicial
  864 kB sobre 700; CSS de plan, responsables, mapa3d e inicio sobre 16 kB) y un NG8102 en `admin-aportes.component.html:24`
  (`?? 0` sobra). El chunk del mapa 3D pesa 507 kB, 137 kB comprimido.
- **Consola de la compilación de producción** en `/mapa3d?perf`, 8 cargas: **0 errores**. Solo sale el aviso de siempre
  de Supabase, GoTrue «lock option is deprecated».
- Sin `?perf`, recorriendo `/` → `/mapa` → `/mapa3d` (`diagnostico_consola.py`):
  - `/mapa`: `RefererNotAllowedMapError` de Google. Es esperable en 127.0.0.1, porque la clave solo admite los dominios
    del sitio. Sale también el aviso de Google «google.maps.Marker is deprecated».
  - `/mapa3d`: **un error**, `TypeError: Failed to fetch`. Es la descarga del avión (`boeing-787.glb`), abortada
    (`net::ERR_ABORTED`) cuando se llega al 3D después de pasar por el 2D; entrando directo a `/mapa3d` no pasa. El
    mapa sigue bien: solo falta el modelo del avión en esa visita. Sale como error porque
    `new GLTFLoader().load(…)` en `capas/cielo.ts:559` no tiene manejador de error. **Pendiente**: pasarle `onError`
    (un aviso discreto, como el respaldo de T9) y averiguar quién aborta la petición.
- `?perf&capas` en desarrollo, 4 corridas largas: 0 errores.

## Fuentes y licencias (`cerradas`)

`node scripts/comprobar_licencias.mjs` → **en regla, 1 advertencia**:
- 54 capas en el manifiesto (`public/data/fuentes.json`). **1 fuente no apta, con excepción aprobada**: el mapa 2D con
  Google Maps (`scripts/licencias-excepciones.json`, 13-dic, por decisión suya; la alternativa abierta con MapLibre de T28
  está lista y se activa con `environment.mapa2d = 'libre'`). Por eso la métrica queda en **1**, no en 0.
- **31 capas de 12 fuentes con licencia por confirmar (T36, pendiente suyo)**: catastro AMVA (MapServer), CNPV 2018 y
  Marco Geoestadístico (DANE), directorios oficiales (MinEducación, MinCulturas, RNBP, Mindeporte, personerías, Policía,
  REPS, sitios de la Alcaldía), informes de seguimiento y Plan de Desarrollo, inventario de emisiones 2021, Mapa Veredal
  (Encuentrala), PBOT 2020–2022, planes de acción, POB_ANT, PPED y redes de acueducto (geoportal). El plan hablaba de
  10 fuentes y 24 capas: se sumaron capas desde T24. El catastro, el PBOT y el Plan de Desarrollo se cierran con la
  cláusula C5 del contrato con Girardota; siguen las fuentes nacionales.
- Para que T30 quede «hecho» según el plan («la métrica de fuentes cerradas queda en 0») falta una de dos: pasar el
  2D a MapLibre (T29) o aceptar que el plan cierre con 1 por su decisión de dejar Google en el 2D.

## Qué falta para el siguiente nivel

1. **Teléfonos reales (T17).** Todo lo de teléfono aquí es emulado y usa la GPU de este PC. Falta un Android de gama
   media y un iPhone: tiempo de carga, si se cierra (memoria ~950 MB de montón JS) y temperatura a los 5 min.
2. **Carga progresiva de verdad.** El terreno sale a los ~5 s, pero el mapa completo sigue en ~19 s (escritorio) y ~53 s
   (teléfono lento). Para bajar `listo` hacia la meta de 10 s hay que construir solo lo que mira la cámara y
   dejar lo lejano para después, o en un hilo aparte: catastro y fachadas, jardines y árboles. Hoy todo se arma al abrir.
3. **Memoria en móvil.** El montón JS ronda 950 MB en el teléfono: los datos se leen como JSON enteros y se guardan
   copias. Para bajarlo: soltar los JSON después de construir, más binarios como T9 (catastro, jardines, relieve) y
   armar las fachadas solo cerca.
4. **Descarga.** Para la meta de 4 MB: catastro, jardines, relieve y cauces a binario como T9 (son los JSON grandes); la
   ortofoto en WebP o AVIF o en teselas por nivel; el avión solo cuando se vea.
5. **Formatos estándar.** Teselas 3D por nivel de detalle (3D Tiles/glTF con `EXT_meshopt`, KTX2 para texturas). Así se
   cargaría por zonas, con caché por tesela, y abriría la puerta a visores existentes. Es un cambio grande: conviene después
   de T31–T32.
6. **Otros municipios (T31, T32, T34, T35).** Hoy todo es de Girardota (ID 49, `sitios-49.json` de T19b). Falta pasar la
   configuración a un archivo por municipio y armar una orden que construya todo el municipio.
7. **Cosas sueltas que salieron aquí:**
   - el `onError` del avión (arriba);
   - `?? 0` en admin-aportes;
   - presupuestos de CSS;
   - entender los +97 MB de basura en reposo (nota 2);
   - la cabecera de caché sin `?v=` (abajo).

## Lista para desplegar (sin ejecutar)

**Estado de las ramas.** `origin/main` ya trae hasta T19a (ab090f1f, commit del 14-dic a las 21:47), así que recuaapp.com
ya tiene T9–T16, T18 y T19a: `/data/…?v=` responde `immutable` desde Vercel. **Faltan por subir 6 commits de `main`**:
T19b (sitios en `sitios-49.json`), el arreglo de huellas con saltos LF y T19 (las 2 partes y sus uniones). Esta rama de T30
solo trae el informe y sus scripts: no toca la app.

Antes de subir:
1. Aprobar las capturas en `comparar.html` (T27). Si algo queda peor, vuelve a T2.
2. Decidir si T30 se cierra con `cerradas = 1` (Google en el 2D) o se espera a T29.
3. `npm run build` en limpio (aquí pasó). Revisar que `git status` no quede con cambios de `versiones-datos.generado.ts`,
   `creditos.generado.ts` o `public/_headers` que sean solo de saltos de línea (aquí `_headers` quedó así y se devolvió).
4. Unir esta rama a `main` si quiere el informe en el repositorio. Después, `git push origin main`: Vercel compila con
   `npm run build`, y si el comprobador de licencias falla, no despliega. Pages (respaldo) compila desde GitHub.

Después de desplegar, en recuaapp.com:
5. **Mapas nuevos.** Abrir `https://recuaapp.com/girardota/mapa3d`. Revisar que la ortofoto sea la nueva y que los créditos
   nombren Sentinel‑2 y Copernicus. Revisar que el terreno se vea a los ~5 s, que el indicador discreto («Levantando los
   edificios… %») avance y que la lista de lugares abra. Con `?perf`, anotar `primer`, `listo` y `completo` con la red
   real (pasan a «actual» del tablero).
6. **Descarga real.** DevTools → Red, caché desactivada, filtro `/data/`: anotar los MB transferidos. Ese es el valor
   real de `descarga`, con brotli.
7. **T19b servido.** `curl -sI "https://recuaapp.com/data/mapa3d/sitios-49.json?v=<huella>"` debe dar 200,
   `content-type: application/json` y `cache-control: public, max-age=31536000, immutable`. Si da `text/html`, el archivo
   no se publicó. La huella está en `src/app/core/datos/versiones-datos.generado.ts`.
8. **Segunda visita.** Recargar con la caché activa: ninguna petición a `/data/` debe llegar al servidor (en DevTools
   salen «(memory cache)» o «(disk cache)»).
9. **Worker de Cloudflare (`infra/cloudflare-worker/respaldo.js`): DESPLEGADO el 15-dic** (versión `d658757b`). Comprobado
   con curl: `.bin` sin `?v=` por Pages → `max-age=0, must-revalidate`; con `?v=` → `immutable`; `/girardota` 200 por Vercel
   y por Pages; `/` → 307 a `/girardota`; `www` → 301. Lo que sigue es el texto original del paso.
   Hay que pegarlo en Cloudflare →
   Workers → `recuaapp-frente` → Deploy. Hoy el Worker activo es el anterior. Comprobado el 15-dic:
   `curl -sI -H "x-recuapp-forzar: pages" https://recuaapp.com/data/mapa3d/rasante-49.bin` devuelve
   `max-age=31536000, immutable` **sin** `?v=`. Es justo el caso que el Worker nuevo corrige: debe dar
   `max-age=0, must-revalidate`. Con `?v=` debe seguir en `immutable`. Pruebe también que el respaldo responda:
   `curl -sI https://recuaapp.com/girardota -H "x-recuapp-forzar: pages"` debe dar 200 y `x-recuapp-origen: pages`.
10. **Cabecera sin `?v=` en Vercel (Browser Cache TTL de Cloudflare).** Revisado el 15-dic: Vercel responde
    `max-age=0, must-revalidate` para todo `/data/` sin `?v=`, pero por recuaapp.com los `.jpg` y `.bin` llegan con
    `max-age=14400` (`CF-Cache-Status: REVALIDATED`). Son extensiones que Cloudflare guarda en caché por defecto, y el
    «Browser Cache TTL» de 4 h de la zona reescribe la cabecera. Los `.json`, `.geojson` y `.glb` salen bien (`DYNAMIC`).
    No afecta a la app, que pide todo con `?v=`.
    - **Arreglo definitivo (panel): HECHO el 15-dic.** Cloudflare → recuaapp.com → Caching → Configuration →
      Browser Cache TTL → «Respect Existing Headers». Comprobado con curl ese día: `ortofoto-49.jpg`, `calzada-49.bin` y
      `rasante-49.bin` sin `?v=` dan `max-age=0, must-revalidate`; con `?v=`, `immutable`.
    - **Refuerzo en el Worker:** la versión actual de `respaldo.js` ya pone `max-age=0, must-revalidate` a todo `/data/`
      sin `?v=`, venga de Vercel o de Pages (antes solo de Pages). Se pega con el paso 9.
    - **Comprobar:** `curl -sI https://recuaapp.com/data/mapa3d/ortofoto-49.jpg` debe dar `max-age=0, must-revalidate`;
      con `?v=<huella>`, `max-age=31536000, immutable`.
11. **Consola en recuaapp.com.** En `/girardota`, `/girardota/mapa3d` y `/girardota/mapa` no debe quedar ningún error
    rojo. Aviso esperable: el de `google.maps.Marker` (el de GoTrue `lock` se quitó el 15-dic).
12. **Teléfono.** Abrir el mapa 3D en un teléfono: debe entrar en modo ligero, sin cercas y con la sombra más chica. Es el
    primer paso de T17.

**Volver atrás si algo falla.** En Vercel → Deployments, elegir el despliegue anterior → «Instant Rollback». O
`git revert` de los commits y subir. En Cloudflare, el Worker guarda versiones: Deployments → la anterior → Rollback.
Pages sigue sirviendo su última compilación buena.

## Archivos

| Archivo | Qué es |
|---|---|
| `comparar.html` | antes y hoy, vista por vista, para aprobar T27 (`generar_comparar.py`) |
| `resumen.json` | todas las medianas y cifras de este informe (`resumir_t30.py`) |
| `carga-escritorio.json`, `carga-movil.json` | 5 + 3 cargas en frío de **producción**: tiempos, memoria, cada respuesta de red y la consola (`medir_t30.py --modo carga`) |
| `vistas-escritorio-{1,2}.json`, `vistas-movil-{1,2}.json` | **desarrollo**: triángulos, llamadas, cuadro por vista, cuadros/s moviendo y en reposo (`medir_t30.py --modo vistas`) |
| `capturas-hoy/` (+ `medidas.json`) | las 8 vistas de T25 hoy, 8 cargas en frío (`capturar_t30.py`) |
| `base-hoy/medidas.json` | la línea base (219f943d) medida hoy en la misma franja, mismo script (capturas omitidas: son las mismas de `../2026-12-12`) |
| `capturas-movil-hoy/` | teléfono emulado hoy |
| `memoria.json` | reposo y fuga con el método de F2 (`memoria_t30.py`) |
| `cache.json` | primera y segunda visita, recarga (`../t11-cache/medir_cache.py --cabeceras vercel`) |
| `diagnostico-consola.json` | el error del avión (`diagnostico_consola.py`) |
| `bisect-movil-72bfb0b7.json` | `main` con T15 medido hoy en el teléfono (para la nota 5) |

Para repetir: los scripts traen el comando de la cola de TRADINGBOT en su cabecera (venv de `scripts/linea_base`,
`--min-ram-mb 3500`, un navegador a la vez). Producción: `npm run build` → `dist/recuapp/browser`. Desarrollo:
`npx ng build --configuration development --output-path dist/t30-dev`.
