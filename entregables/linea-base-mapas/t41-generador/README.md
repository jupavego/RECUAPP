# T41 · Generador de teselas 3D Tiles 1.1 + glTF para todo Girardota

Recua App · fase F9 «Nivel motor cartográfico». Sobre la semilla de T50: un generador en Node que hornea, por teselas
de un árbol cuádruple con niveles de detalle, lo que hoy arma el navegador en las cuatro capas que más pesan (T40):
**vías, calzada y aceras; construcciones con fachadas; árboles**; y la app que las carga detrás de `?tiles=1`. Sin
el parámetro no cambia nada. Medido el 16-dic-2026 en este PC (4 núcleos, GTX 750 Ti), compilación de producción,
escritorio 1600 × 900 (lienzo 1336 × 900), perfil vacío.

## En pocas palabras

- **Todo el municipio carga de teselas** con `?tiles=1`: 1.188 GLB en 4 niveles (4 km, 2 km, 1 km y hojas de 500 m),
  209 MB en disco y **88,7 MB en brotli**. La validación del generador da bien: cajas, error geométrico
  que baja, archivos que se leen, y en las hojas **los mismos triángulos por capa que la escena de hoy**, las mismas
  41.074 construcciones y los mismos 82.720 árboles.
- **La vista inicial baja 1,09 MB de teselas** (el nivel 1 entero: 20 GLB, más `tileset.json`) y deja de bajar
  `calzada-49.bin` y `vias-estado-49.json` (1,11 MB). En total, `/data/` pesa **6,47 MB con teselas frente a
  6,49 MB hoy** (gzip del servidor local). Es menos, pero por poco: el grueso de lo que se baja al abrir (ortofoto,
  catastro, jardines, relieve, rasante, cercas) lo siguen pidiendo capas que no se hornean en T41. Bajarlo es de T42/T43
  (abajo). El total con teselas incluye `tileset.json` y `edificios.json` (95 kB, pedido al acabar la vista inicial).
  En producción todo va en brotli: el nivel 1 pesa 0,91 MB.
- **CPU y memoria: la mitad.** Hasta «completo», el hilo principal trabaja **7,6 s con teselas frente a
  15,1 s hoy**; el montón de JS tras recolectar queda en **316 MB frente a 619 MB** y el pico de Chromium
  en **1.335 MB frente a 2.213 MB**. «Completo» llega en 12,8 s en vez de 20,9 s. La zona horneada no
  carga las mallas originales: con teselas no se arman vías, calzada, aceras, construcciones, fachadas ni árboles.
- **Se ve igual de cerca** (parque, calle, peaje, cantera: 4–7 % de los píxeles cambian, lo que se mueve solo: agua,
  autos, gente, nubes, y el moteado del follaje). **De lejos se nota la simplificación** (vista general: 19 % de
  los píxeles): 1 de cada 8 árboles, techos sin muros, sin aceras. Ver «Capturas».
- **El año funciona sin rehacer nada**: cada vértice de las construcciones lleva su rasgo (`_FEATURE_ID_0`); al mover
  el deslizador, la app reescribe el índice de las mallas ya cargadas en su sitio y acorta el rango de dibujo. En 2018,
  2025 y 2050 las teselas dibujan exactamente las construcciones que el catastro pide para ese año (39.945, 40.667 y
  41.073), ni una de más.
- **El clic sigue igual.** Hoy las construcciones sueltas no tienen clic: el clic elige veredas, edificios públicos,
  industrias y pines, que no se hornean en T41. El rasgo bajo el cursor ya se puede leer de las teselas (prueba en el
  parque: la construcción 6214, el punto cae dentro de su huella del catastro); queda listo para una ficha por
  construcción si se quiere en T42.

## Cómo se hizo

| Paso | Qué | Dónde |
|---|---|---|
| 1. Volcado | Con `?tiles=volcar`, la app arma la escena como hoy, pero con las construcciones **de todos los años** (2018–2050): primero las del año inicial en su orden de hoy (así cada una lleva el mismo índice, del que salen su color y su fachada) y detrás las demás. Cada vértice de muros, tejados y fachadas lleva su rasgo (índice en `edificiosBase`). Al terminar, manda todas las mallas de las 4 capas (y los ríos) a un receptor local. 6.439 mallas, 327 MB crudos. | `capas/teselas3d.ts` (`enviarVolcado`), `scripts/t41_volcar.py` (Playwright + receptor en 127.0.0.1, por la cola) |
| 2. Horneado | glTF-Transform + meshoptimizer en Node: reparte cada triángulo por la celda de su centro en 4 niveles; los gruesos simplificados (abajo); orden de caché de meshoptimizer; posiciones en 16 bits con `KHR_mesh_quantization`; `EXT_meshopt_compression`; árboles como instancias (`EXT_mesh_gpu_instancing`); rasgo de cada vértice con `EXT_mesh_features`. Nombre de cada GLB = huella de su contenido. `tileset.json` 3D Tiles 1.1 en coordenadas locales (Z arriba, como en T50). `edificios.json`: techo de cada construcción. | `scripts/hornear_teselas.mjs` → `public/data/mapa3d/teselas/` |
| 3. Validación | Dentro del mismo generador, al final (y sola con `--solo-validar`): versión 1.1, cajas válidas y dentro de la del padre, contenido dentro de su caja, error geométrico que baja y 0 en las hojas, cada GLB existe y se lee con meshopt; en las hojas, triángulos por clave, construcciones y árboles iguales a la escena de hoy; en cada nivel, todos los árboles (el 1, 1 de cada 8). Si algo falla, sale con error y la cola lo marca en rojo. | `validar()`, informe en `horneado.json` |
| 4. Carga | Con `?tiles=1`: 3d-tiles-renderer (import dinámico), `errorTarget` 16, refinamiento REPLACE. La app no arma las capas horneadas; reconecta en cada tesela que llega materiales, atributos propios, sombras, colores de instancia y el filtro del año. | `capas/teselas3d.ts`, `pages/mapa3d/mapa3d.component.ts` |
| 5. Medición | Navegador nuevo y perfil vacío por variante (hoy / teselas), de día y de noche: carga, CPU del hilo principal (CDP), montón tras GC, pico de Chromium, bytes por la red, vistas fijas en modo foto, año y clic. | `medir_t41.py`, `comparar.py`, `resumir_t41.py` → `hoy.json`, `teselas.json`, `tablas.md`, `capturas/` |

Para repetirlo (todo pesado va por la cola de TRADINGBOT; ver `C:/Users/jo/.claude/CLAUDE.md`):

```
ng build                                                      # la app con ?tiles=volcar
python -I scripts/t41_volcar.py --dist dist/recuapp/browser   # volcado → entregables/linea-base-mapas/t41-generador/volcado (no va al repo)
node --max-old-space-size=8192 scripts/hornear_teselas.mjs    # ~13 min, ~1,2 GB; valida al final
#   --hasta-nivel 1 --salida <carpeta>   prueba rápida de los niveles gruesos (1 min)
#   --solo-validar                       revisa lo que ya está en public/
node scripts/generar_versiones_datos.mjs && python -I scripts/generar_creditos.py && node scripts/comprobar_licencias.mjs
ng build
python -I entregables/linea-base-mapas/t41-generador/medir_t41.py --dist dist/recuapp/browser --variante teselas --noche --salida .../teselas.json
python -I entregables/linea-base-mapas/t41-generador/medir_t41.py --dist dist/recuapp/browser --variante hoy --noche --salida .../hoy.json
python -I entregables/linea-base-mapas/t41-generador/comparar.py && python -I entregables/linea-base-mapas/t41-generador/resumir_t41.py
```

Hay que volver a volcar y hornear cuando cambien vías, calzada, catastro, jardines o árboles, o el aspecto de esas
capas en el código. Si el catastro cambia de tamaño sin rehornear, la app lo avisa en consola.

## Niveles y bytes

Error geométrico por nivel calculado para el umbral de la app (`errorTarget` 16 px, lienzo de 900 px, 38°): una
tesela se refina a menos de **GE × 81,7 m**. Las hojas aparecen a ~900 m, la distancia a la que hoy aparecen las
fachadas.

| Nivel | Se ve | Contenido |
|---|---|---|
| 0 (raíz) | — | sin contenido: el cargador baja siempre a sus hijas (así no hay una copia gruesa de todo el municipio) |
| 1 (4 km, GE 40) | a más de ~3,3 km | cintas simplificadas con error de 8 m y sin aceras (1,5–2 m de ancho: menos de medio píxel); construcciones como **techo** (la tapa del volumen orientado de cada una); 1 de cada 8 árboles, más anchos para cubrir la misma copa, versión lejana y sin giro; posiciones en pasos de 0,75 m (techos 1 m), colores en 32 tonos, sin coordenadas de textura (la app pinta esas cintas con el color medio de su textura, que es lo que da su mip más chico a esa distancia) |
| 2 (2 km, GE 22) | 1,8–3,3 km | cintas con error de 2,5 m; construcciones como **caja** orientada (4 muros y techo, con su color de muro y de cubierta); todos los árboles en versión media, sin giro; rayas de los carriles principales; posiciones en pasos de 25 cm |
| 3 (1 km, GE 11) | 0,9–1,8 km | cintas con error de 0,6 m; construcciones completas sin fachadas; árboles en versión media; rayas principales; pasos de 10 cm |
| 4 (hojas de 500 m) | a menos de ~900 m | **todo tal cual lo arma hoy el navegador**: fachadas, rayas, aceras, árboles cercanos |

| Nivel | Lado | Error geométrico | Teselas | MB | MB gzip | MB brotli | Triángulos (M, con instancias) | Árboles |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 4000 m | 40 | 20 | 1,92 | 0,95 | 0,91 | 0,36 | 10388 |
| 2 | 2000 m | 22 | 63 | 13,27 | 6,50 | 5,83 | 14,24 | 82720 |
| 3 | 1000 m | 11 | 221 | 40,51 | 20,48 | 18,90 | 16,17 | 82720 |
| 4 | 500 m | 0 | 884 | 153,59 | 76,26 | 63,10 | 37,65 | 82720 |
| **total** | | | 1188 | 209,28 | 104,18 | 88,75 | | |

El tileset completo es grande (209 MB, 88,7 MB en brotli; los datos de los que hoy se arma todo esto pesan
~5 MB): la geometría hecha pesa mucho más que los datos. Pero solo se baja lo que la cámara pide: la vista inicial, el
nivel 1 (0,95 MB); acercarse al parque, ~10 MB más; recorrer las 5 vistas fijas, ~20 MB.

Lo que más pesó y cómo se bajó (nivel 1, gzip): de 2,98 MB a 0,96 MB. Sin aceras y con 1 de cada 4 árboles: 1,55;
orden de caché de meshoptimizer: −15 % en las cintas; posiciones en pasos fijos en vez de 16 bits sobre la tesela
(enteros chicos comprimen mejor): 1,18; techos en pasos de 1 m, colores en 32 tonos, 1 de cada 8 árboles, sin
coordenadas de textura y cintas a 8 m: 0,96. Probado y descartado: ordenar triángulos por cercanía (Morton) antes de
la caché (+14 % en construcciones), ordenar las instancias de árboles por cercanía (empeora: su orden de origen ya
sigue la vía) y el códec v1 de meshopt (−2 %, y no es conforme a `EXT_meshopt_compression`).

## Carga: CPU y memoria frente a hoy

| | hoy | teselas (?tiles=1) |
|---|---:|---:|
| `/data/` en total (MB) | 6,49 | **6,47** |
| de ello, teselas (MB / peticiones) | — | 1,09 / 22 |
| peticiones a `/data/` | 30 | 50 |

Archivos que hoy se bajan y con teselas no: `mapa3d/calzada-49.bin` (1071 KB), `mapa3d/vias-estado-49.json` (43 KB)

| | «completo», s | vista inicial lista, s | CPU hilo principal hasta «completo», s | … hasta vista inicial, s | … hasta quieto, s | montón JS tras GC, MB | pico Chromium, MB | triángulos dibujados (M) | llamadas |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| hoy | 20,9 | 24,1 | 15,1 | 17,0 | 19,6 | 619 | 2213 | 8,30 | 575 |
| teselas | 12,8 | 16,0 | 7,6 | 9,5 | 11,5 | 316 | 1335 | 3,22 | 455 |
| hoy, de noche | 20,9 | 25,4 | 15,1 | 17,8 | 20,3 | 620 | 2200 | 8,30 | 576 |
| teselas, de noche | 10,8 | 14,0 | 7,4 | 9,3 | 11,4 | 317 | 1335 | 3,22 | 458 |

| Vista | hoy: triángulos (M) / llamadas | teselas: triángulos (M) / llamadas | teselas cargadas (acumulado) |
|---|---:|---:|---:|
| 3d-01-general | 8,19 / 546 | 3,04 / 448 | 20 (1,09 MB) |
| 3d-02-parque-catedral | 3,96 / 286 | 2,48 / 285 | 56 (10,41 MB) |
| 3d-04-peaje-trapiche | 3,16 / 320 | 2,49 / 320 | 92 (15,25 MB) |
| 3d-05-cantera | 3,71 / 281 | 3,29 / 299 | 100 (16,53 MB) |
| 3d-08-calle-parque | 6,15 / 520 | 5,82 / 525 | 124 (20,70 MB) |

## Capturas

`capturas/<vista>.jpg`: hoy | teselas | diferencia ×4. Vistas fijas de `scripts/linea_base/camaras.json`, en modo
foto, de día (3d-07 de noche). Las capturas crudas (`capturas/png/`) no van al repositorio.

| Vista | diferencia media (0–255) | píxeles que cambian > 24 |
|---|---:|---:|
| 3d-01-general | 11,9 | 19,2 % |
| 3d-02-parque-catedral | 3,7 | 4,3 % |
| 3d-04-peaje-trapiche | 4,3 | 4,0 % |
| 3d-05-cantera | 4,6 | 5,9 % |
| 3d-07-noche-cabecera-noche | 2,2 | 1,9 % |
| 3d-08-calle-parque | 3,7 | 4,3 % |
| inicial | 11,9 | 19,2 % |

- **De cerca (parque, calle del parque, peaje, cantera): igual.** Lo que cambia es lo que se mueve solo (agua, autos,
  gente, nubes, avión) y un moteado en el follaje: la rotación de los árboles va en 16 bits y su color en 8.
- **Vista general e inicial: se nota la simplificación.** 1 de cada 8 árboles (más grandes), techos sin muros, sin
  aceras. A esa distancia casi todo mide menos de 3 píxeles (T40), pero la diferencia por píxel es la más alta.
- **Noche (1,9 %): igual.** Las luces del pueblo salen de las cajas de las construcciones, que con teselas se arman con
  el techo horneado (`edificios.json`), pedido al terminar la vista inicial; si la vista inicial termina antes de que
  el catastro del año esté listo, se arman en cuanto lo está.
- **Techos de lejos:** el color de los techos del nivel 1 es el color de la construcción × el color medio de la textura
  de teja, medido en el navegador (`[0,433; 0,164; 0,099]` lineal).

## Cómo se resolvió el año

Hoy el deslizador rehace las construcciones: cada vereda tiene un cupo de casas según su población del año, y se
dibujan las primeras del cupo (orden fijo por un hash); las del casco urbano y del catastro van siempre. Las teselas
son una foto, así que se hornearon **las construcciones de todos los años** (2018–2050, 41.074) con su rasgo en cada
vértice, y la app decide en el navegador cuáles se ven:

- `indicesParaAnio(año)` da, como hoy, las construcciones del año (no hay que rehornear por año).
- Cada malla de construcciones guarda su índice completo; al cambiar el año se reescribe el índice **en su sitio** con
  los triángulos cuyos rasgos están en el año delante y se acorta el rango de dibujo (`setDrawRange`). No se crean
  búferes nuevos en la GPU; las teselas que llegan después se filtran al llegar. Cuesta ~5 ms.
- Las cajas de cada construcción (cámara, conducción y luces de noche) se rehacen sin mallas: la huella del catastro
  más el techo de `edificios.json`.
- **Diferencia aceptada:** hoy los colores y las fachadas salen del orden de la construcción en la lista del año, así
  que al mover el año algunas cambian de color. Con teselas, las del año inicial (2025) quedan idénticas a hoy y las
  demás conservan su color en todos los años: ya no «parpadean» al mover el deslizador.

No hizo falta parar a preguntar: el costo es bajo (un índice por malla en memoria) y no cambia nada sin el parámetro.

## Qué se conectó en la app (con `?tiles=1`)

- No se arman vías, calzada, aceras, rayas, repintado por estado vial, construcciones, fachadas ni árboles (ni el hilo
  de la calzada); tampoco se piden `calzada-49.bin` ni `vias-estado-49.json`.
- Materiales de la app por grupo (los de T50) y de los árboles por papel (copa, copa baja, velos), texturas de vías por
  nombre; `aLuz`/`aLadrillo` de las fachadas; colores de instancia RGBA de 8 bits a RGB; sombras de construcciones y
  árboles solo de cerca (`DISTANCIA_SOMBRAS`, como hoy); noche, modo foto y halos sin cambios.
- `edificios.json` (95 kB) se pide al terminar la vista inicial (o a los 20 s): no hace falta para ver.
- Versiones de datos (T11): los GLB llevan la huella de su contenido en el nombre y se piden con `?v=` de la huella de
  `tileset.json` (caché permanente); `tileset.json` y `edificios.json` van en el manifiesto.
- El parámetro `?tiles=poc` de T50 y sus teselas se quitaron (los reemplaza este tileset).

## Qué falta para T42

1. **Bajar menos al abrir.** Con teselas, la vista inicial sigue bajando lo que piden las capas no horneadas: catastro
   (0,93 MB: año, cajas, fichas), jardines (0,66 MB: jardines y árboles), rasante (0,59 MB: tráfico), cercas (0,28 MB).
   Para que el ahorro de bytes sea grande hay que hornear también lo que se necesita de ellos (el cupo por vereda de
   cada construcción, sus cajas) y pedir el resto bajo demanda; y las cercas, cuando la cámara se acerque (T40).
2. **Ríos.** Se vuelcan pero no se hornean: tienen estado interactivo (resaltado, halos al pasar y al elegir, teñido
   del agua, confluencias). Hornear su geometría y reconectar ese estado.
3. **Edificios públicos, industrias y el resto de capas** (equipamientos, jardines, cercas, piscinas, canchas): igual
   que estas cuatro. El clic de edificios públicos ya funcionó por rasgo en T50.
4. **Árboles entre 900 y 1.400 m:** hoy usan la versión cercana hasta 1.400 m; en las teselas, la media desde 900 m.
   Si se nota, pasar el nivel 3 a la cercana (sube el peso del nivel 3).
5. **Despliegue con Git LFS.** Los GLB del tileset van en **Git LFS** (`.gitattributes`: `public/data/mapa3d/teselas/*.glb`;
   `tileset.json` y `edificios.json` siguen en git normal). Así el repositorio guarda solo punteros y cada horneado no
   engorda la historia en ~200 MB. Antes de unir a `main`:
   - **Vercel:** activar *Settings › Git › Git LFS* en el proyecto; si no, la compilación recibe punteros de texto.
   - **Cloudflare Pages (copia de contingencia):** comprobar que su compilación baje los objetos LFS; si no, ahí
     `?tiles=1` no cargará (el resto del sitio sí).
   - **Cupo de LFS en GitHub:** cada horneado sube ~209 MB nuevos y cada compilación los descarga; revisar el cupo de
     almacenamiento y de ancho de banda de LFS de la cuenta.
   - `scripts/comprobar_teselas_lfs.mjs` (en el `prebuild`) avisa si las teselas llegaron como punteros, sin hacer
     fallar la compilación.
   - En una copia local: `git lfs install` una vez; si los GLB aparecen como texto, `git lfs pull`.
6. **Integrar sin parámetro:** decidir el corte (¿todos los dispositivos?, ¿móvil?), medir en el teléfono emulado de T40
   y quitar el camino viejo de las capas horneadas.

## Archivos

| Archivo | Qué es |
|---|---|
| `scripts/hornear_teselas.mjs` | el generador y su validación |
| `scripts/comprobar_teselas_lfs.mjs` | aviso del `prebuild` si los GLB llegaron como punteros de Git LFS |
| `scripts/t41_volcar.py` | volcado de la escena con Playwright (por la cola) |
| `src/app/features/mapa3d/capas/teselas3d.ts` | la capa: volcado, carga, reconexión, año, cajas |
| `public/data/mapa3d/teselas/` | `tileset.json`, `edificios.json` y los GLB |
| `horneado.json` | informe del generador: bytes, triángulos e instancias por nivel y por archivo, validación |
| `medir_t41.py`, `comparar.py`, `resumir_t41.py` | medición, comparación de capturas y tablas |
| `hoy.json`, `teselas.json`, `tablas.md`, `capturas/` | resultados |
