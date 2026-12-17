# T44 · Vista lejana agrupada (HLOD) · fase F9

Recua App · mapa 3D de Girardota. Medido el 17-dic-2026 en este PC (4 núcleos, GTX 750 Ti, Chromium sin GPU), compilación de
producción servida **con las cabeceras (CSP) de `vercel.json`**, navegador nuevo y perfil vacío, escritorio 1600 × 900
(lienzo 1336 × 900) y teléfono emulado (390 × 844, CPU ×4, red «Fast 4G»). Estado: construido y medido en este árbol de
trabajo (`claude/t44-hlod-29bbda`), **sin commit, sin push, nada en `main`**.

## En pocas palabras

- **La vista general baja de 446 a 202 llamadas de dibujo** (la vista inicial, de 453 a 206; el teléfono, de 278 a 154). La
  meta era menos de 300.
- **Triángulos: 2,62 M en la vista general** (antes 2,61 M). La meta era ≤ 3 M, y ya se cumplía: los «8,2 M» del plan son la
  cifra de antes de T42 (`?tiles=0`: 8,30 M, ver abajo). Con las teselas por defecto la vista general estaba en 2,6 M desde T41;
  lo que pesaba era el número de llamadas (≈ 20 primitivas por cada una de las 20 teselas del nivel 1). T44 no bajó triángulos:
  **bajó llamadas**.
- **Sin cambio que se note en las capturas**: la vista general cambia 2,6 % de los píxeles (nubes, humo, avión y sombreado; el
  contenido de la raíz es el mismo del nivel 1 que se veía antes), la inicial 1,6 %. De cerca, igual o menos que antes.
- **La primera carga baja un poco más**: `/data/` + teselas de 4,04 a 3,90 MB (total 7,05 → 6,91 MB) y de 105 a 86
  peticiones (teselas: 22 peticiones, 1,04 MB → 3 peticiones, 0,90 MB).
- **Qué se hizo**: (1) una tesela **raíz agrupada** con todo el municipio en 24 primitivas; (2) las confluencias de ríos
  (56 mallas de 2 triángulos) pasan a **2 mallas instanciadas**. Nada más cambia en la app.

## Antes y después

Escritorio (`?perf`, de día, vista inicial y vistas fijas de `scripts/linea_base/camaras.json`), «antes» = `main` en
`e892c1dd`, «ahora» = este árbol:

| | antes | ahora |
|---|---:|---:|
| **Vista general · llamadas de dibujo** | 446 | **202** |
| **Vista general · triángulos (M)** | 2,61 | **2,62** |
| Vista inicial · llamadas / triángulos (M) | 453 / 2,79 | **206** / 2,80 |
| Parque y catedral · llamadas / triángulos (M) | 283 / 2,56 | 281 / 2,56 |
| Peaje El Trapiche | 321 / 2,57 | 308 / 2,57 |
| Cantera | 295 / 3,38 | 289 / 3,38 |
| Calle del parque | 521 / 5,86 | 511 / 5,87 |
| `/data/` + teselas en la primera visita, MB | 4,04 | **3,90** |
| Total de la primera visita, MB | 7,05 | **6,91** |
| Peticiones de la primera visita | 105 | 86 |
| Peticiones de teselas / MB en la primera visita | 22 / 1,04 | **3 / 0,90** |
| Carga completa, s (no comparable: PC compartido) | 11,6 | 9,7 |
| CPU del hilo principal hasta la vista inicial, s | 10,46 | 9,52 |
| Montón de JS tras GC / pico de Chromium, MB | 259 / 1180 | 257 / 1222 |

Teléfono emulado (inicial): llamadas **278 → 154**, triángulos 1,88 → 1,98 M (la raíz es una sola malla y no se descarta
por el cono de visión; las 20 teselas del nivel 1 sí, y la cámara del teléfono no ve todo el municipio), `/data/` +
teselas 3,70 → 3,56 MB, total 6,71 → 6,57 MB, 98 → 79 peticiones.

«Llamadas» y «triángulos» son los de `renderer.info.render` (lo que `medir_t42.py` lee en cada vista, con todo cargado y
quieto).

## `?tiles=0` (modo anterior)

Con `?tiles=0` (todo se arma en el navegador, ninguna tesela) la vista general dibuja **8,28 M triángulos y 514 llamadas** (la
inicial, 8,38 M y 537): es la cifra de «8,2 M» del plan. `/data/` pesa 6,22 MB y el total de la primera visita 9,19 MB; el
montón de JS 621 MB y el pico de Chromium 2.356 MB (en el modo por defecto, 257 y 1.222 MB). Sin ningún mensaje en consola y sin
una sola petición de teselas. Solo cambió su número de llamadas por las confluencias (≈ 56 menos). T44 no toca este camino.

## Cómo se hizo

### 1. Raíz agrupada · `scripts/hornear_hlod.mjs` (nuevo)

El nivel 1 del tileset de T41 son 20 teselas de 4 km con ≈ 20 primitivas cada una (una por material de vía, una de techos,
ocho de árboles…). El script lee esas 20 teselas, **une las mallas por material y las instancias por modelo de árbol** y
escribe una tesela raíz, `n0-0-0.<huella>.glb`:

| | |
|---|---|
| Primitivas | 24 (antes, 20 teselas × ≈ 20) |
| Peso | 1,34 MB; 0,76 MB en brotli (las 20 teselas del nivel 1: 0,91 MB) |
| Contenido | el del nivel 1: cintas ya simplificadas a 8 m, 41.074 construcciones como techo, 10.388 árboles (1 de cada 8) |
| Triángulos | 0,36 M (con instancias) |

Sin el volcado de la escena (327 MB): trabaja sobre los GLB del nivel 1 que ya están en `public/`, tarda unos 5 s y solo
añade **un archivo** al repositorio (Git LFS), en vez de rehornear los 1.188 de T41. Valida que la raíz tenga exactamente los
mismos triángulos por clave, las mismas instancias y las mismas construcciones que la suma del nivel 1, que su contenido
quepa en su caja y que el error geométrico baje de padre a hijo. Es repetible (quita la raíz anterior y la rehace). Se corre
**después** de `hornear_teselas.mjs`.

Si se quiere simplificar más la raíz, `--cintas <m>` vuelve a simplificar las cintas al unirlas (por defecto 0: no se toca
nada, para no cambiar lo que se ve).

### 2. Errores geométricos: raíz 34, nivel 1 32 (antes 88 y 40)

Con `errorTarget` 16 y un lienzo de 900 px, una tesela se dibuja a más de GE × 81,7 m. La cámara inicial queda a 3,23 km de la caja
del municipio (y a 3,45 km de la tesela más cercana del nivel 1). Con 40, como antes, la raíz no se habría usado ni en la
vista inicial (3,27 km). Con 34 la raíz manda a más de 2,78 km (14 % de margen: lienzos de hasta ~1.040 px de alto), y el nivel 1 a más
de 2,6 km (antes 3,3): las teselas del nivel 2 aparecen antes, nunca después.

**Lección medida: el error del nivel 1 tiene que ser menor que el de la raíz, no igual.** La primera prueba fue 32 y 32: 3d-tiles-renderer
trata como «siempre se refina» a toda tesela con error mayor o igual que el de su ancestro más cercano, así que el nivel 1 nunca se
dibujaba y se bajaban las del nivel 2 sin necesidad: la calle del parque pasó de 521 a 603 llamadas y de 5,86 a 6,96 M
triángulos, y la caché de teselas se duplicó (116 teselas cargadas en el recorrido, frente a 61). El generador (`hornear_teselas.mjs`) y `hornear_hlod.mjs` ahora lo
exigen (error estrictamente menor que el del padre).

### 3. Confluencias de ríos · `capas/agua.ts`

Cada confluencia eran 2 mallas (mezcla y espuma) de 2 triángulos, 56 llamadas de dibujo en la vista general. Ahora son dos
`InstancedMesh` (mezcla y espuma) con el mismo material y las mismas matrices; la espuma sigue titilando y estirándose río abajo
(`animarConfluencias` reescribe sus matrices en cada cuadro). Sin cambio visual en las capturas.

## Desglose de llamadas de la vista inicial (estimación por capa, `?capas`)

| Capa | antes | ahora |
|---|---:|---:|
| teselas 3d | 185 | 23 |
| ríos | 47 | 11 |
| terreno (91 mallas de 64 celdas) | 47 | 47 |
| jardines | 36 | 36 |
| avión | 27 | 27 |
| el resto | ≈ 28 | ≈ 28 |
| **suma de la estimación** | **≈ 370** | **≈ 172** |

(La estimación no cuenta sombras ni nubes: la medición con `renderer.info` da 453 y 206.)

## Lo que se comprobó

- Producción con las cabeceras de `vercel.json`: sin ningún mensaje en consola, escritorio y teléfono.
- Año 2018, 2025 y 2050: se dibujan exactamente las construcciones que pide el año (39.945, 40.667 y 41.073), con la raíz y con las
  teselas de abajo.
- Clic sobre una construcción: la 6214 cae dentro de su huella (2,33 m del contorno), igual que antes.
- Noche: luces con 40.667 cajas. Salir a `/interactuemos`: el montón baja de 405 a 36 MB, sin lienzo ni mapa.
- Capturas lado a lado (`capturas/`): antes | ahora | diferencia ×4.
- Con `?tiles=0` el mapa carga como antes (sin teselas), y también tiene las confluencias instanciadas.

## Sin comprobar

- Un teléfono real y una GPU real (todo con renderizado por software): las llamadas se miden, el tiempo de cuadro no.
- Lienzos de más de ~1.040 px de alto: con ellos el error en pantalla pasa el umbral de la raíz en la cámara inicial y se vuelve a
  dibujar el nivel 1 (≈ 430 llamadas, como antes). Es la misma sensibilidad al tamaño de pantalla que ya tenían los niveles de T41
  (están calculados para 900 px); ajustarlo por equipo es de T47.
- `npm test` no se corrió.
- Terreno (47 llamadas), jardines (36) y avión (27) siguen sin agrupar: ya no hace falta para la meta, y son candidatos si se
  quiere bajar más.

## Triángulos: lo que queda y lo que no se tocó

La vista general dibuja ≈ 2,6 M triángulos: ríos 1,13 M (las cintas de orilla y agua de T37, 2 M en total, aún no se hornean
en teselas ni se simplifican de lejos), teselas 0,36 M, terreno 0,22–0,40 M, jardines 0,20 M, auras 0,19 M. Bajar más
triángulos pasa por **T46** (hornear ríos y jardines con sus niveles), no por T44.

## Despliegue y Git LFS

- **Archivo nuevo en LFS:** `public/data/mapa3d/teselas/n0-0-0.48f7f44fef.glb`, **1,34 MB** (el patrón de `.gitattributes` ya lo
  cubre). Es el único GLB nuevo: los 1.188 de T41 no cambian. `tileset.json` cambia (raíz con contenido, errores 34 y 32; no
  va en LFS).
- `src/app/core/datos/versiones-datos.generado.ts` se regeneró (huella de `tileset.json`).
- Hay que pedir el commit con el GLB: sin él (o sin LFS en el despliegue) el mapa no abre su raíz y, como las 20 teselas del nivel 1
  ya no se piden a más de 2,6 km, **la vista general no mostraría ninguna tesela**. Comprobar que Vercel y Cloudflare Pages bajen el
  objeto LFS, como ya se pedía para T41.

## Repetir

```
node scripts/hornear_teselas.mjs      # solo si cambió el contenido de T41 (necesita el volcado); si no, no hace falta
node scripts/hornear_hlod.mjs         # ~5 s: une el nivel 1 en la raíz y ajusta los errores del tileset
node scripts/generar_versiones_datos.mjs
npm run build
python -I entregables/linea-base-mapas/t44-hlod/medir_t44.py --dist dist/recuapp/browser --etiqueta ahora [--plataforma movil] [--noche --salir]
python -I entregables/linea-base-mapas/t44-hlod/medir_t44.py --dist dist/recuapp/browser --etiqueta ahora --variante antes --salida-nombre tiles0   # ?tiles=0
python -I entregables/linea-base-mapas/t44-hlod/comparar.py
```

Todo lo pesado por la cola de TRADINGBOT (ver `C:/Users/jo/.claude/CLAUDE.md`), con un Python 3.12 que tenga playwright,
psutil, numpy y pillow. El guardián de memoria de la medición aborta si quedan menos de 1 GB libres: con menos de ~2,7 GB libres al
empezar, el navegador de escritorio no cabe y la corrida se aborta (pasó dos veces; se repitió con `--min-mb 2700`).

## Archivos

| Archivo | Qué es |
|---|---|
| `scripts/hornear_hlod.mjs` | une el nivel 1 en la raíz agrupada, ajusta los errores del tileset y valida |
| `scripts/hornear_teselas.mjs` | solo cambia `ERROR` (34, 32, 22, 11, 0) y su validación (errores que bajan estrictamente; la raíz con contenido) |
| `src/app/features/mapa3d/capas/agua.ts` | confluencias instanciadas |
| `public/data/mapa3d/teselas/` | `tileset.json` y la raíz `n0-0-0.*.glb` |
| `hlod.json` | informe del generador: bytes, triángulos, instancias, primitivas, validación |
| `medir_t44.py`, `comparar.py` | medición y comparación de capturas (la de T43, con cabeceras de producción) |
| `antes-*.json`, `ahora-*.json`, `tiles0.json` | resultados |
| `capturas/` | antes \| ahora \| diferencia ×4 |
