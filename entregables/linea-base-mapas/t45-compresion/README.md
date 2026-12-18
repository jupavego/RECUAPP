# T45 · Geometría y texturas comprimidas · fase F9

> **Estado frente al «listo» del plan:** (a) primera visita ≤ 4 MB: **NO se cumple** (4,83 MB en escritorio, 4,65 MB en teléfono; antes 6,91 / 6,57).
> (b) Menos memoria de texturas: **NO se cumple, por decisión medida**: se probó KTX2 (ETC1S y UASTC) y baja la memoria de GPU (no medida en teléfono real) pero sube la descarga 2,7× / 15,8× frente a AVIF (≈ +0,3 MB en la primera visita con ETC1S); no se propone (ver «KTX2 con codificador real»).
> (c) Sin pérdida visible: **capturas hechas, a ojo**; miradas en las 8 vistas fijas: `3d-01-general`, `3d-02-parque-catedral`,
> `3d-02-parque-catedral-veredas`, `3d-04-peaje-trapiche`, `3d-05-cantera`, `3d-05-cantera-veredas`, `3d-08-calle-parque` e `inicial`
> (`capturas/<vista>-antes-despues-dif.jpg`), más la comparación pixel a pixel de las 48 teselas (PSNR 41,2 dB de media, mínimo 38,9 dB).
> **Costo de decodificar las 48 teselas AVIF frente a JPEG (emulado): medido**, no es peor (ver «Decodificación»). Lo que **no** se midió: un teléfono real.
> **Combinado con T46 (18-dic, f02f5f4f/b4b372fa): 4,29 MB escritorio / 4,17 MB teléfono: aún no ≤ 4 MB** (antes 4,28 / 4,10 con 13c87e61) (sección «T46 + conjunto limpio JUNTOS»).
> **Rojos de `?tiles=0`/geometría: ver la sección «A/B limpio»** (se aíslan allí contra `main` actual).

Recua App · mapa 3D de Girardota. Medido el 17-dic-2026 en este PC (4 núcleos, Chromium sin GPU), compilación de producción
(`ng build`) servida **con las cabeceras (CSP) de `vercel.json`**, perfil vacío, escritorio 1600 × 900. Estado: hecho en este árbol
de trabajo (`claude/distracted-proskuriakova-094df2`), **sin commit, sin push, nada en `main`**.

## En pocas palabras

- **La primera visita baja de 6,91 a 4,83 MB (−30 %; 6,57 → 4,65 en teléfono), pero no llega a los 4 MB de la meta.** Quedan ~0,9 MB que ninguna
  compresión de las pedidas puede quitar (ver «Lo que falta para 4 MB»).
- **Meshopt ya estaba hecho desde T41**: los 1.189 GLB de teselas traen `EXT_meshopt_compression` + `KHR_mesh_quantization`
  (posiciones en 16 bits, colores y normales en 8, índices con el modo TRIANGLES). No tienen **ninguna textura** (0 imágenes en
  la raíz y en una tesela de muestra), así que no hay nada que pasar a KTX2 dentro de ellos. Volver a comprimirlos no daría más:
  la raíz pesa 1,34 MB y 0,76 MB con brotli; los 4 MB totales de los GLB no cambian.
- **KTX2 se probó con el codificador real y no se adopta ahora** (8 teselas, `toktx` 4.4.2). Balance: **memoria de GPU contra descarga.** ETC1S bajaría la memoria de texturas
  del terreno de 60,5 MB a unos 8–16 MB (cálculo por formato; **no medido en un teléfono real**), pero la descarga sube: en la primera visita (7 teselas) de 181 KB a ≈ 0,5 MB
  (≈ +0,3 MB) y, si se bajan las 48, +1,8 MB; UASTC es mucho peor (≈ 16× AVIF). Motivo de no adoptarlo ahora: estamos en 4,83 MB y el objetivo es bajar, no subir; la
  memoria de GPU no se ha medido como cuello de botella. Queda anotado como opción para T47. Capturas ETC1S/UASTC y tiempo de transcodificación en teléfono: no hechos.
- **Lo que sí se hizo, y baja la primera visita 1,98 MB:** (1) las cuatro tomas de la portada pasan de JPEG a **AVIF** y solo la
  primera baja con la página; (2) las 48 teselas de la ortofoto pasan de JPEG q90 a **AVIF q60**.

## Antes y después (escritorio, primera visita)

«Antes» = T44 (`entregables/linea-base-mapas/t44-hlod`, 6,91 MB, 86 peticiones), el mismo medidor (`medir_t45.py` = `medir_t44.py`
con otro nombre). «Después» = este árbol, tras T46.

| | antes | después |
|---|---:|---:|
| **Total de la primera visita, MB** | 6,91 | **4,83** (T49; 4,93 con el medidor de T44, antes de re-hornear y de la base AVIF) |
| Portada (fotos), MB / peticiones | 2,10 / 4 | **0,28 / 1** |
| `/data/` (incluye la ortofoto), MB | 3,00 | **2,84** |
| Teselas, MB / peticiones | 0,90 / 3 | 0,90 / 3 |
| Código, MB | 0,71 | 0,71 |
| Peticiones | 86 | 83 |
| Ortofoto: 7 teselas pedidas al abrir, KB | 351 | **181** |
| Las 48 teselas de ortofoto en disco, MB | 2,12 | **1,08** |
| Portada en disco (4 fotos), MB | 2,15 | **1,08** |
| GLB de teselas en Git LFS (1.189 archivos), MB | 210,6 | 210,6 (sin cambio) |
| Llamadas de dibujo / triángulos (M), vista inicial | 206 / 2,80 | 206 / 2,80 |
| Montón de JS tras GC / pico de Chromium, MB | 257 / 1.222 | 257 / 1.157 |
| Memoria de texturas (GPU) | 60,5 MB terreno | **igual** (sin KTX2) |

(«Antes» en la fila de portada y de `/data/` es el de T44: la portada baja 1,82 MB y los datos 0,16 MB. El «antes» de las demás filas
no cambió con T45; los 6,91 de T44 incluyen lo de T46, que no toca la red.)

## Qué se hizo

### 1. Portada en AVIF, una sola foto al abrir
`public/img/portada/*.jpg` (4 × ~540 KB) → `*.avif` (4 × ~270 KB, calidad 55: 34–35 dB frente al JPEG, sin banding en el degradado
del velo). `inicio.component.ts/html`: solo la primera escena tiene `src` al abrir; al elegir una escena (botón «Cambiar a…») se
piden las otras tres. Los `.jpg` se borraron del árbol (quedan en el historial). Script: `portada_avif.py`.
AVIF lo leen Chrome 85+, Firefox 93+ y Safari 16.4+; en un navegador sin AVIF la portada queda sin fondo (el velo y el texto siguen).

### 2. Teselas de la ortofoto en AVIF (`scripts/generar_ortofoto_niveles.py`)
`FORMATO_TESELA` (por defecto `avif`; `jpg` vuelve a T43). Calidad 60: **PSNR 41,2 dB de media (mínimo 38,9 dB)** frente al JPEG q90
anterior; la diferencia ×4 es casi negra (`capturas/ortofoto-teselas-jpg-avif-dif.jpg`: JPEG | AVIF | diferencia ×4, a 2×).
La base (`base.webp`) no se tocó. El cargador (`capas/terreno-niveles.ts`) ya leía el nombre de cada archivo del `indice.json` y
decodifica con `createImageBitmap`: **no hubo que cambiar código**. Se corrió `generar_versiones_datos.mjs` y los comprobadores del
`prebuild` (`niveles_relieve.mjs --comprobar`, `comprobar_teselas_lfs.mjs`) pasan.

### 3. Lo que se probó y se descartó
- **Boeing 787 con meshopt** (`EXT_meshopt_compression`, filtro): el archivo baja de 780 a 265 KB, pero **con brotli** sube de 182 a
  196 KB: no mejora la transferencia, solo añadiría el decodificador al avión. Se dejó como está.
- **AVIF para `base.webp`**: −106 KB a calidad 60 (36 dB), −230 KB a calidad 50 (33,7 dB). Se dejó para cuando haya capturas de
  la vista lejana; es lo que se ve entre 1 y 3 km.

## KTX2: por qué no y qué hace falta (la tabla es una estimación de la bibliografía, no se midió)

| | ETC1S | UASTC |
|---|---|---|
| Descarga | similar o algo menor que el JPEG/AVIF de hoy | 2–4× el AVIF de hoy |
| Memoria de GPU | ~4× menos que RGBA8 (BC7/ASTC/ETC2) | ~4× menos |
| Calidad en ortofoto | pierde detalle y da bloques | conserva |

La ortofoto de Sentinel-2 es un fotograma suave: las teselas ya pesan ~25 KB cada una como AVIF. **KTX2 no ayuda a la descarga
(AVIF gana); ayuda a la memoria de la GPU** (60,5 MB de terreno → ~15 MB), que es lo que importa en teléfonos de gama baja. Para hacerlo:

1. Pedir permiso para instalar `toktx` (KTX-Software, binario) y `@gltf-transform/cli` o `basisu`.
2. Codificar el nivel de teselas de la ortofoto en las dos variantes y compararlas lado a lado en capturas, como en T27.
3. En `terreno-niveles.ts`, un `KTX2Loader` en vez de `createImageBitmap`, con los archivos `basis_transcoder.js/.wasm` copiados a
   `public/` y servidos desde el propio sitio. La CSP de `vercel.json` **ya los admite**: `script-src 'self' 'wasm-unsafe-eval'`,
   `worker-src 'self' blob:`, `connect-src 'self'`. No hay CDN.
4. Caer a RGBA donde la GPU no admita BC7/ASTC/ETC2 (Chromium con SwiftShader de este PC lo puede obligar).

## Segunda ronda (17-dic, tarde): lo que pidió el usuario antes de unir

### 1. Teselas re-horneadas y el `TypeError`
- Volcado nuevo con el `catastro-49.json` actual (commit `0411b965`) y `hornear_teselas.mjs` + `hornear_hlod.mjs`: validación «bien», 1.189 GLB,
  41.064 construcciones en las hojas. GLB en Git LFS: **211,3 MB** (antes 210,6: +0,7 MB).
- **El `TypeError` de `cajasDesdeTechos`/`desdeDeltas` venía de las teselas viejas**: sus `edificios.json` (44.040) no cuadraban con el catastro
  (44.026). Con las teselas nuevas **no aparece**: 0 errores de consola en escritorio y teléfono con teselas.
- **Trampa que costó una vuelta:** `hornear_teselas.mjs` borra la carpeta, también `teselas/anios.json`. Hay que correr después
  `scripts/precalcular_anios.py` (Chromium, por la cola): quedó con 44.026 construcciones y la huella actual del catastro. Sin él el mapa bajaba el
  catastro entero (+0,6 MB) y daba «Http failure during parsing… anios.json»; la primera prueba de rendimiento salió roja por eso y se descartó.
  Orden completo tras un cambio de catastro: `ng build` → volcar → hornear → hlod → `ng build` → `precalcular_anios.py` → `generar_versiones_datos.mjs`.
- Aviso que **sigue y no es de T45**: «cambió “equipamientos” después del precálculo de industrias» (hay que correr `scripts/precalcular_sin_industrias.py`).

### 2. Pruebas (T49, `npm run test:rendimiento -Solo <cfg>` por piezas; compilación con los chequeos de prebuild en verde)
Entorno: la misma GPU (GTX 750 Ti por ANGLE) que la línea base; CPU ajena 30–60 %. La RAM libre obligó a descartar muchos intentos (el guardián
mata el navegador bajo 1 GB): en escritorio/teselas **solo se logró 1 de 3 corridas**; las otras tres configuraciones, 3 de 3. Para lograrlo, con permiso del usuario, se
**paró el servicio de líderes de TRADINGBOT** (reiniciado una vez; luego parado durante la medición, **hay que relanzarlo**: `servicio_continuo.ps1 -Solo lideres`).

| config | resultado | detalle |
|---|---|---|
| escritorio / teselas | **ROJO ×1 + amarillo** (1 corrida) | descarga total **6,91 → 4,83 MB** (mejor), 86 → 83 peticiones; «completo» 7,7 → 7,4 s, CPU del hilo 6,6 → 5,8 s, primer cuadro 3,5 → 2,9 s (ok). **Rojo:** `tarea_mas_larga_ms` 644 → 901 (una sola corrida: no concluyente; la regla pide 3). **Rojo:** geometrías +12–14 (+1,7 %) en 4 vistas y +1,3 % triángulos / +4 llamadas en el peaje: es la geometría de las teselas **nuevas** (catastro y vías de `0411b965`), no la de T45 (las imágenes no cambian geometrías ni triángulos). |
| móvil / teselas | **verde** (3 corridas) | descarga 6,57 → **4,65 MB**, 79 → 76 peticiones; «completo» 24,3 → 22,4 s; cuadro GL p50 9,7 → 6,5 y 12,2 → 7,8 ms (mejor); 0 errores |
| móvil / `?tiles=0` | **ROJO** ×5 (3 corridas) | primer cuadro 11,8 → 14,3 s, CPU del hilo 20,7 → 24,9 s, geometrías +6 a +12 en 3 vistas; descarga 8,92 → **7,09 MB**, tarea más larga 7,4 → 4,6 s (mejor), «completo» 64,8 → 57,0 s. El camino `?tiles=0` no usa teselas: las geometrías extra son de los datos nuevos de `main`; la CPU y el primer cuadro pueden ser ruido (CPU ajena hasta 60 %) o también los datos. **No se aisló**: haría falta medir `main` limpio en el mismo estado del equipo. |
| escritorio / `?tiles=0` | **ROJO** ×3 (3 corridas) | CPU del hilo 14,1 → 16,4 s (+16 %); triángulos +2,6 % en la vereda de El Yarumo y +14 llamadas en la calle del parque; descarga 9,19 → **7,36 MB** (mejor), 76 → 73 peticiones, «completo» 16,5 → 19,2 s (ok), primer cuadro 3,0 → 3,2 s (ok), 0 errores de consola; el parque, el peaje y la catedral bajan triángulos y llamadas (mejor). Es el camino que no usa teselas ni T45: datos nuevos de `main` y ruido (CPU ajena 36–52 %). |

**Corrección posterior (A/B limpio, más abajo):** con teselas, los rojos de geometría/triángulos de esta tabla **no son de T45**: A y B dan la misma geometría. Se deben al re-horneado y a los datos nuevos.

**Lectura honesta:** lo que T45 toca (descarga) mejora en todas las configuraciones medidas; los rojos de geometría son de los datos nuevos (re-horneado y
`0411b965`), y los de tiempo de `?tiles=0` y la tarea más larga no se pueden atribuir con una línea base de otra fecha. **No se actualizó `linea-base.json`.**

### 3. `npm test`
**No hay pruebas que correr:** `src/**/*.spec.ts` no existe (0 archivos) y `ng test` falla con TS18003 («No inputs were found in config file tsconfig.spec.json»). Ya era así
antes de T45. Lo único que corre es `npm run test:licencias`: **7/7 en verde**.

### 4. Capturas de la escena antes | después
Mismo código, mismas teselas nuevas y mismo equipo; lo único distinto es la ortofoto («antes»: teselas JPEG q90 + `base.webp`; «después»: AVIF). 8 vistas fijas en
`capturas/<vista>-antes-despues-dif.jpg` (antes | después | diferencia ×4) y `comparacion-capturas.json`.
- Vistas de la calle y el parque (catedral, calle del parque): **0,6–0,8 % de píxeles** cambian más de 24 niveles. Vistas lejanas (general, inicial, peaje, cantera): 3–4,5 %.
- **La diferencia ×4 sobre el terreno es casi negra**; lo que se ilumina son las **nubes, la columna de humo y el avión**, que se mueven entre una corrida y la otra
  (la escena es animada), no la ortofoto. No hay bandas ni bloques visibles en el terreno. Revisión a ojo, sin métrica perceptual.

### 5. Respaldo para navegadores sin AVIF: **barato en descarga, medio en repositorio**
- AVIF lo leen Chrome 85+, Firefox 93+ y Safari 16.4+ (marzo de 2023). El que no lo lea se queda sin portada; en la ortofoto la tesela falla, el cargador reintenta
  con espera creciente y sigue la base (que también es AVIF: sin ortofoto, queda el croquis del terreno).
- **Portada:** `<picture><source type="image/avif"><img src="….jpg">` cuesta volver a guardar los 4 JPEG en el repositorio (~1,1 MB a q60, ~2,1 MB a q80).
  **La descarga no cambia** (cada navegador baja una sola). Es barato de implementar.
- **Ortofoto:** necesita una segunda pirámide JPEG (+2,1 MB de teselas y +0,5 MB de base en disco) y que `indice.json` lleve las dos o que el cargador pruebe un
  `createImageBitmap` de un AVIF mínimo y elija. Es más trabajo, y el peso en repositorio sube ~2,6 MB.
- **Recomendación:** poner el respaldo JPEG solo en la portada (la primera impresión) y dejar la ortofoto sin respaldo hasta que alguien lo pida: el costo de la descarga es 0.
  **No lo implementé** (no cambia la descarga, pero sí el repositorio y toca el mismo componente que ya modifiqué).

### 6. Hacia los 4 MB (medido: 4,83 MB escritorio, 4,65 MB teléfono)
| Palanca | Resultado |
|---|---|
| `base.webp` → `base.avif` q60 | **Hecho:** −100 KB con la misma fidelidad (35,0 dB frente a 35,1). Ya está en las cifras de arriba. |
| Diferir `boeing-787.glb` (249 KB) | **No sirve:** con teselas ya se pide solo cuando el avión entra en pantalla (T42). Con la cámara inicial entra en la ventana de la primera visita. Diferirlo más dejaría la escena sin avión justo cuando se ve. |
| Hornear `jardines-49.json` (650 KB) en las teselas | **No se hizo:** T46 (el armado por tramos) no horneó jardines ni ríos, aunque su título y el plan lo pedían; es un trabajo de volcar, generar, cargar y medir. Sería la mayor palanca (~0,4–0,6 MB). |
| `rasante-49.bin` (573 KB, incompresible) en Uint16 en decímetros | No probado: cambia el formato, el generador y el lector. |
| `base.avif` q50 | −130 KB más, 33,2 dB (−1,8 dB): no recomendado sin capturas de la vista lejana. |

Con lo hecho se llega a **4,83 / 4,65 MB**; para pasar de 4 MB hace falta hornear jardines (y quizá ríos).

## KTX2 con codificador real (17-dic, noche): medido en 8 teselas, **no se propone**

Instalado con permiso del usuario: `toktx` 4.4.2 de los lanzamientos oficiales de KhronosGroup/KTX-Software (instalador de Windows x64, 6,4 MB; su SHA-256 `1f323b0f…57fe`
coincide con el que publica GitHub). Se extrajo en una carpeta temporal **fuera del proyecto**; no se instaló en el sistema ni se tocó `package.json`. Solo se ejecutó `toktx`.
Muestra: 8 teselas repartidas de la pirámide (512 px + margen, con mipmaps), origen = la tesela AVIF actual decodificada.

| 8 teselas | bytes | frente a AVIF |
|---|---:|---:|
| AVIF q60 (hoy) | 174.957 | 1× |
| KTX2 **ETC1S** (clevel 4, qlevel 128, mipmaps) | 468.337 | **2,7×** |
| KTX2 **UASTC** (calidad 2, zstd 19, mipmaps) | 2.765.918 | **15,8×** |

Extrapolado a las 48 teselas: AVIF 1,08 MB → ETC1S ≈ 2,9 MB → UASTC ≈ 17 MB. En la primera visita (7 teselas): 181 KB → ≈ 0,5 MB (ETC1S) o ≈ 2,4 MB (UASTC).
**Memoria de GPU (cálculo por formato, no medida en un teléfono):** RGBA8 con mipmaps ≈ 1,5 MB por tesela; ETC1S transcodificado a BC1/ETC2 ≈ 0,19 MB, UASTC a BC7/ASTC 4×4 ≈ 0,37 MB.
Es decir, KTX2 sí bajaría la memoria de texturas del terreno (60,5 MB → unos 8–16 MB), pero **a costa de subir la descarga**: en la primera visita (7 teselas) ≈ +0,3 MB con ETC1S; si se bajan las 48, +1,8 MB (ETC1S) o +16 MB (UASTC),
justo lo que T45 quería bajar (el objetivo era ≤ 4 MB y estamos en 4,83).

**Decisión: KTX2 no se propone para la ortofoto con el formato actual.** Con la condición de la sesión coordinadora («si no gana en memoria sin empeorar descarga o carga, dilo y no lo propongas») no cumple.
Habría que elegir entre memoria y descarga; si algún día la memoria de GPU fuera el cuello de botella real en teléfonos (hoy no hay medida que lo diga), la opción a probar es ETC1S solo en los niveles
de detalle de zoom lejano. **No medido:** capturas lado a lado ETC1S/UASTC, tiempo de transcodificación en teléfono emulado y memoria de GPU real. Se descartaron antes de hacerlos porque la descarga ya
descalifica ambas variantes; tampoco se tocó `terreno-niveles.ts`.

## T46 + conjunto limpio JUNTOS (18-dic, medido): primera visita 4,28 MB en escritorio y 4,10 MB en teléfono — **todavía no llega a ≤ 4 MB**

Árboles temporales fuera de las ramas: `git archive` de `main` (M), de `claude/t46-hornear-armado-63d0a0` 13c87e61 (C) y de C con `aplicar_conjunto.ps1` encima (D); teselas reales copiadas;
compilados con `npm run build` (con `prebuild` completo: licencias, `comprobar_teselas_lfs`, `niveles_relieve --comprobar`, `generar_versiones_datos`; los tres en verde) y servidos con la CSP de `vercel.json`.
`aplicar_conjunto.ps1` aplicó **sin conflictos** sobre T46: T46 no toca ninguna ruta del conjunto (solo `.gitignore`, `versiones-datos.generado.ts` y `public/data` de teselas/catastro, que el conjunto no incluye).
Medido con `medir_rendimiento.py`, 3 corridas, medianas, sin tocar `linea-base.json`. Crudos en `ab/comb-*.json`, resumen en `combinado.json`.

| escritorio, teselas | `main` | T46 solo | **T46 + conjunto** |
|---|---:|---:|---:|
| descarga primera visita | 6,91 MB | 6,36 MB | **4,28 MB** |
| peticiones | 86 | 85 | 82 |
| primer cuadro / «completo» | 2,9 / 7,5 s | 2,7 / 5,7 s | 2,6 / 5,6 s |
| CPU del hilo | 6,32 s | 4,42 s | 4,48 s |
| tarea más larga | 695 ms | 681 ms | 590 ms |
| montón tras GC | 256,8 MB | 183,9 MB | 183,9 MB |
| 01-general: llamadas / triángulos | 199 / 2,62 M | 155 / 1,09 M | 153 / 1,09 M |
| 08-calle-parque: llamadas / triángulos | 511 / 5,87 M | 539 / 5,54 M | 539 / 5,54 M |

| teléfono, teselas | `main` | T46 solo | **T46 + conjunto** |
|---|---:|---:|---:|
| descarga primera visita | 6,57 MB | 6,02 MB | **4,10 MB** |
| peticiones | 79 | 78 | 75 |
| primer cuadro / «completo» | 9,6 / 22,9 s | 9,1 / 18,1 s | 8,4 / 18,5 s |
| CPU del hilo | 7,86 s | 6,07 s | 5,75 s |
| tarea más larga | 982 ms | 894 ms | 915 ms |
| montón tras GC | 257,9 MB | 185,2 MB | 184,7 MB |
| 01-general: llamadas / triángulos | 147 / 1,80 M | 117 / 0,91 M | 116 / 0,91 M |

Lectura: el conjunto limpio aporta **−2,1 MB** de descarga sobre T46 (6,36 → 4,28 escritorio; 6,02 → 4,10 teléfono) sin mover geometría, tiempos ni montón (diferencias dentro del ruido); T46 aporta los tiempos, el montón y los triángulos.
**Primera visita combinada: 4,28 MB escritorio, 4,10 MB teléfono: no cumple ≤ 4 MB**, a 0,28 y 0,10 MB. Hornear `jardines` (≈ −0,4…0,6 MB estimado, aún no medido) o diferir lo que sobre lo cerraría; no se probó.
Reds de T49 frente a su `linea-base.json` no se evaluaron aquí (la base es de 16212a04): la comparación válida es la de las tablas.

## T46 f02f5f4f / b4b372fa + conjunto limpio (18-dic, segunda medición combinada): **4,29 MB escritorio, 4,17 MB teléfono: no llega a ≤ 4 MB**

Mismo método que la vez anterior (árboles temporales con `git archive`, teselas reales copiadas, 3 corridas, medianas; `ab/comb2-*.json`, `combinado2.json`).
Rendimiento medido sobre f02f5f4f (T46 con equipamientos y luz); el commit b4b372fa de T46 solo agrega el manifiesto y no cambia el código en ejecución.

| escritorio, teselas | `main` | T46 solo | **T46 + conjunto** | (anterior 13c87e61 + conjunto) |
|---|---:|---:|---:|---:|
| descarga primera visita | 6,91 MB | 6,38 MB | **4,29 MB** | 4,28 MB |
| peticiones | 86 | 86 | 83 | 82 |
| primer cuadro / «completo» | 3,1 / 7,6 s | 2,7 / 5,1 s | 3,0 / 5,3 s | 2,6 / 5,6 s |
| CPU del hilo | 6,31 s | 3,75 s | 3,84 s | 4,48 s |
| tarea más larga | 594 ms | 677 ms | 686 ms | 590 ms |
| montón tras GC | 257,5 MB | 164,6 MB | 164,3 MB | 183,9 MB |
| 01-general llamadas / triángulos | 199 / 2,62 M | 152 / 1,02 M | 151 / 1,02 M | 153 / 1,09 M |
| 08-calle-parque llamadas / triángulos | 511 / 5,87 M | 547 / 5,52 M | 547 / 5,51 M | 539 / 5,54 M |

| teléfono, teselas | `main` | T46 solo | **T46 + conjunto** | (anterior) |
|---|---:|---:|---:|---:|
| descarga primera visita | 6,57 MB | 6,04 MB | **4,17 MB** | 4,10 MB |
| peticiones | 79 | 79 | 78 | 75 |
| primer cuadro / «completo» | 9,7 / 23,8 s | 8,8 / 15,7 s | 9,1 / 13,7 s | 8,4 / 18,5 s |
| CPU del hilo | 7,86 s | 5,39 s | 4,86 s | 5,75 s |
| tarea más larga | 936 ms | 968 ms | 926 ms | 915 ms |
| montón tras GC | 266,9 MB | 166,4 MB | 167,8 MB | 184,7 MB |
| 01-general llamadas / triángulos | 148 / 1,80 M | 115 / 0,84 M | 115 / 0,84 M | 116 / 0,91 M |

Lectura: el conjunto limpio sigue restando ≈ −2,1 MB de descarga sin tocar geometría, tiempos ni montón. La primera visita combinada es **4,29 MB (escritorio) y 4,17 MB (teléfono): no cumple ≤ 4 MB**
(la subida frente a la medición anterior viene de T46: equipamientos, +0,02 a +0,07 MB). Teselas en Git LFS: **1.189 GLB, 238,1 MB** en la rama de T46 (`main`: 210,5 MB).

**`prebuild` y `build` completos** (por la cola, sin saltar chequeos) sobre b4b372fa + conjunto: **pasan** (licencias en regla con su advertencia previa, `comprobar_teselas_lfs`, rasante, `niveles_relieve --comprobar`,
`generar_versiones_datos` 233 archivos / 16 carpetas, `ng build`). **El conjunto no necesita entradas nuevas en `fuentes.json`** ni créditos por los `.avif` ni por los `.jpg`/`.webp` borrados: la ortofoto y la portada ya están cubiertas por sus entradas actuales
y el comprobador no pide más. Sobre f02f5f4f, en cambio, `prebuild` **fallaba** por `equipamientos-ubicados-49.json` sin entrada (de T46, no del conjunto; b4b372fa lo corrige). Sin conflictos de archivos: T46 no toca ninguna ruta del conjunto.

## A/B limpio (pedido de la sesión coordinadora): `main` frente a `main` + solo T45

**A** = `main` 8744cf1d (con sus teselas viejas); **B** = A + únicamente el conjunto limpio (ortofoto y portada en AVIF, `inicio.component.{ts,html}`,
`generar_ortofoto_niveles.py`), **sin ninguna tesela re-horneada**. Mismas teselas, mismos datos de `main`, mismo equipo; 3 corridas por configuración
(`medir_rendimiento.py --corridas 3`, intercaladas A, B, A, B…), sin tocar `linea-base.json` (que es de 16212a04). Resultados crudos en `ab/`; tabla completa en
`ab/comparacion.md` (la genera `comparar_ab.py`). Es la medida que aísla T45 de los datos nuevos.

**Lectura (escritorio y teléfono con teselas, 3/3 corridas):**
- **Geometría: igual.** Triángulos, llamadas y geometrías de las 4 vistas medidas cambian ≤ 0,7 % entre A y B, dentro de su propio rango. T45 no cambia geometría, como se esperaba.
  **Entonces los rojos de geometría de la ronda anterior eran de los datos nuevos / re-horneado, no de AVIF.**
- **Descarga:** 6,89 → 4,83 MB (escritorio) y 6,55 → 4,65 MB (teléfono), −30 % y −29 %; 86 → 83 y 79 → 76 peticiones. (En una de las 3 corridas del teléfono, B bajó 6,76 MB: esa
  corrida tocó la pantalla y la portada pidió sus 4 escenas; la mediana es 4,65.)
- **Tiempos: sin empeoramiento atribuible a AVIF.** Escritorio: «completo» 9,7 → 9,8 s (+1 %), CPU del hilo 7,2 → 6,8 s, tarea más larga 860 → 647 ms; el **primer cuadro** sube 3,5 → 4,1 s (+17 %,
  rangos 3,3–3,7 frente a 3,5–5,8: una corrida de B fue lenta; no concluyente). Teléfono: «completo» 19,3 → 18,1 s, CPU del hilo 8,16 → 8,25 s (+1 %), tarea más larga 1.348 → 852 ms,
  TBT 7,7 → 6,1 s. **Acuse al tocar p90 (teléfono): 3.672 → 4.122 ms (+12 %) con rangos enormes (1.741–10.929 frente a 1.635–11.337): es ruido de CPU ajena (45–57 %), no concluyente.**
  Montón de JS tras GC en teléfono: 257,6 → 269,7 MB (+4,7 %, rangos que casi no se tocan: 257,2–266,9 frente a 266,9–282,4) — **no explicado**; puede ser la decodificación de AVIF
  (el bitmap decodificado se retiene) o la portada del teléfono. Pendiente de repetir.
- **`?tiles=0` (3/3 corridas, A frente a B):** geometría idéntica (8,28 M triángulos en 01-general, sin cambio). Descarga 9,17 → 7,36 MB (escritorio) y 8,90 → 7,09 MB (teléfono), −20 %.
  Escritorio: primer cuadro 5,4 → 3,9 s, «completo» 24,3 → 23,2 s, CPU del hilo 17,7 → 18,9 s (+6,8 %, rangos que no se solapan: 17,64–17,79 frente a 18,90–19,16; **explicada abajo: era deriva entre tandas, no AVIF**). Teléfono: primer cuadro 14,0 → 11,7 s, CPU del hilo 38,8 → 25,3 s, pero «completo» 71,9 → 83,9 s (+17 %) y tarea más larga 4,6 → 6,5 s
  con rangos muy anchos en A (53,6–97,2 s): **no concluyente**, ruido de CPU ajena. Montón de JS tras GC sin cambio con `?tiles=0` (609,6 → 605,7 MB).
- **Repetición (misma noche, mismos dos builds reconstruidos), explica las dos diferencias:**
  - **CPU del hilo, escritorio `?tiles=0`:** B con ortofoto **JPEG** = 16,15 s (15,92–16,50) frente a B con **AVIF** = 16,13 s (16,02–16,77): **idénticas**. AVIF no es la causa. El +6,8 % de la primera
    tanda (17,7 frente a 18,9 s) era deriva entre tandas (la misma B midió 18,93 s antes y 16,13 s ahora). «Completo» 18,9 s (JPEG) frente a 18,6 s (AVIF): igual. Descarga 7,34 MB en ambas
    (en `?tiles=0` solo se descarga la ortofoto visible, así que el formato casi no pesa ahí).
  - **Montón de JS tras GC, teléfono con teselas:** A 267,5 MB (255,7–270,2) frente a B 268,7 MB (268,1–269,4): **sin diferencia**. El +4,7 % de la primera tanda venía de una A baja (257,6 MB), no de AVIF.
    Teléfono repetido: «completo» A 25,0 s frente a B 23,8 s; CPU del hilo 7,89 frente a 7,41 s; descarga 6,57 → 4,63 MB.
  - Conclusión: **ninguna diferencia desfavorable atribuible a AVIF queda sin explicar.** Límite: es un solo equipo con CPU ajena variable; las diferencias de ±1 s entre tandas son ruido.

### Decodificación de las 48 teselas, AVIF frente a JPEG (medido; micro-prueba `decodificar_avif_jpg.py`)
`createImageBitmap` en serie sobre las 48 teselas, Chromium headless sin GPU, 3 rondas alternadas, mediana. Sin limitar la CPU y con CPU ×4 (el «teléfono» de T49):

| | JPEG q90 | AVIF q60 |
|---|---:|---:|
| bytes de las 48 teselas | 2.118.825 | 1.077.407 |
| total, CPU ×1 | 224 ms | **203 ms** |
| total, CPU ×4 | 279 ms | **243 ms** |
| mediana por tesela, ×4 | 5,7 ms | 4,7 ms |
| tareas largas (> 50 ms) | 0 | 0 |

**AVIF no decodifica más lento que JPEG aquí y no genera tareas largas.** Límite: es un Chromium de escritorio sin GPU y una CPU ×4 estrangulada; un teléfono real
(decodificador AVIF por software en gama baja) puede ser distinto. **Teléfono real: no medido.**

### Conjunto limpio que se une
`conjunto-limpio.txt` (85 entradas A = agregar/modificar y 53 D = borrar) y `aplicar_conjunto.ps1 -Destino <otro árbol> [-Simular]`. El script **rechaza** cualquier ruta de
`teselas/`, `.glb`, `tileset.json`, `edificios.json`, `anios.json`, `horneado.json`, `hlod.json`, `versiones-datos`, `_headers` o `linea-base.json`. Se comprobó que la lista no contiene ninguna de ellas
(0 coincidencias). Contenido: 48 teselas `.avif` + `base.avif` + `indice.json` (y se borran los 48 `.jpg` y `base.webp`), las 4 fotos de portada `.avif` (y se borran los 4 `.jpg`),
`scripts/generar_ortofoto_niveles.py`, `inicio.component.html`, `inicio.component.ts` y esta carpeta. **No incluye `versiones-datos.generado.ts`**: tras copiar hay que correr
`node scripts/generar_versiones_datos.mjs`. No hay rama ni parche porque no se hacen commits; el árbol B de la prueba se armó con ese mismo script sobre un `git archive main` y compiló y midió bien.
El worktree de esta rama sigue trayendo cientos de GLB borrados/modificados (re-horneado de la ronda anterior): **no deben unirse**; se separan copiando solo el conjunto con el script.

## Orden de unión con T46 (aviso de la sesión coordinadora, llegó cuando el re-horneado ya estaba hecho aquí)

T46 va primero (rama `claude/t46-hornear-armado-63d0a0`: jardines y ríos en teselas). **Mi re-horneado de esta rama (los 1.189 GLB, `tileset.json`,
`edificios.json`, `anios.json`, `horneado.json`, `hlod.json`) no debe unirse: T46 lo reemplaza.** De esta rama solo deben unirse los cambios de T45 que no son teselas:
`scripts/generar_ortofoto_niveles.py`, `public/data/mapa3d/ortofoto/49/` (AVIF), `public/img/portada/` (AVIF), `inicio.component.{ts,html}` y esta carpeta.
No se hornea nada más aquí ni se toca el generador de teselas.

**Después de unir T46 hay que repetir, en este orden** (todo pesado por la cola de TRADINGBOT):
```
ng build --output-path dist/t45b
python -I scripts/t41_volcar.py --dist dist/t45b/browser                  # volcado con el catastro y las capas de T46
node --max-old-space-size=4096 scripts/hornear_teselas.mjs && node scripts/hornear_hlod.mjs
npm run build                                                              # prebuild: generar_versiones_datos, chequeos
python -I scripts/precalcular_anios.py --dist dist/recuapp/browser         # hornear_teselas borra teselas/anios.json
node scripts/generar_versiones_datos.mjs
npm run test:rendimiento                                                   # compara con linea-base.json
```
(El volcado necesita ~3,5 GB libres: aquí falló 3 veces por el guardián de memoria hasta que bajó la carga del equipo.)

**Efecto de `jardines-49.json` horneado: NO MEDIDO** (lo hace T46). Estimación sin comprobar: −0,4 a −0,6 MB en la primera visita; puede ser menos si las
teselas crecen. `base.webp` (→ AVIF, −100 KB) y `boeing-787.glb` (ya diferido por T42) están medidos arriba.

## Cómo unirlo

Cambios en el árbol (nada commiteado): `scripts/generar_ortofoto_niveles.py`, `src/app/features/inicio/pages/inicio/inicio.component.{ts,html}`,
`src/app/core/datos/versiones-datos.generado.ts`, `public/img/portada/` (jpg → avif), `public/data/mapa3d/ortofoto/49/` (48 `.jpg` → `.avif`
más `indice.json`) y esta carpeta. Pasos:

```
python -I scripts/generar_ortofoto_niveles.py 49      # solo si se cambia de formato; ya está hecho
node scripts/generar_versiones_datos.mjs
npm run build
```

Los GLB y `fuentes.json` no cambiaron: no hay nada que subir a Git LFS ni créditos que regenerar. Antes de unir, revisar el
re-horneado de teselas y decidir los respaldos de AVIF.

## Archivos

| Archivo | Qué es |
|---|---|
| `inspeccionar_glb.mjs` | extensiones, texturas y bytes por modo de meshopt de un GLB |
| `portada_avif.py` | pasa la portada a AVIF y mide la fidelidad |
| `medir_t45.py` | medidor (el de T44 con otro nombre) |
| `despues-escritorio.json` | cifras de la corrida «después» |
| `capturas/` | teselas JPEG \| AVIF \| diferencia ×4 y las 8 vistas del mapa antes \| después \| diferencia ×4 |
