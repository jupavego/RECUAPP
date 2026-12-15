# T14 · Detalle según la distancia

Medido el 14 y 15 de diciembre de 2026 en este PC (Chromium 1148 sin interfaz, 1600 × 900, densidad 1, GPU por ANGLE/D3D11). Todo
pasó por la cola de TRADINGBOT. Son compilaciones de desarrollo, servidas en el puerto 4294.

- **Antes:** `main` en 72bfb0b7 (con T9, T13, T15 y T16), compilado en un worktree aparte.
- **Después:** esta rama, con `main` ya unido (T18, ba55ca20). T18 solo toca el aviso de privacidad y el tutorial, no el dibujo.

## Qué cambia

T12 y T15 mostraban que en las vistas cercanas, después de T13, el peso estaba en dos capas: **árboles** (3,5 a 5,1 M de
triángulos) y **tráfico** (1,18 M fijos en cualquier vista cercana). A esas dos capas se les dio detalle según la
distancia. Nada cambia de sitio. Los árboles conservan su posición, giro, tamaño y tinte, y cada vehículo sigue su
recorrido. Tampoco se quitó nada de lo que se ve.

**Árboles: tres niveles en vez de dos.**

- **Nivel medio, nuevo.** Samán, yarumo, ceiba y guayacán usan el mismo modelo del catálogo, armado con la mitad de lados:
  cúpulas de 8 en vez de 16, ramas de 3 en vez de 6. Así pesan unas 3,5 veces menos triángulos. Para eso
  `modelarEquipamiento(…, detalle)` y `Ensamble.seg()` en
  [`utils/equipamientos.ts`](../../../src/app/features/mapa3d/utils/equipamientos.ts) aceptan un detalle menor que 1. Con
  detalle 1, el valor por defecto, el catálogo y todo lo demás quedan idénticos.
- **Dónde se usa cada nivel:**
  - completo a menos de `DISTANCIA_ARBOL_MEDIO` = 1.400 m del centro de la tesela de 750 m (el árbol medio más cercano queda a
    ~1.000 m, con la copa de ~25 px);
  - medio hasta 3.500 m;
  - más lejos, la copa simple y los bloques de siempre.
- **Lo que comparte con los otros niveles:** la versión media usa las mismas matrices, colores, zona y peso que la completa
  (al levantar una vereda sube igual), el mismo material (incluido el velado junto a construcciones) y la misma sombra.
- **El pino** del bosque ya es liviano (~56 triángulos) y no tiene nivel medio.

**Vehículos: descarte por cono y caja lejana.**

- Antes, las 855 instancias se dibujaban siempre (`frustumCulled = false`). Ahora `repartirFlota()` revisa en cada cuadro
  la posición de cada vehículo:
  - fuera del cono de la cámara: no se dibuja;
  - a menos de `DISTANCIA_VEHICULO_SIMPLE` = 600 m: modelo completo;
  - más lejos: una caja con sus medidas y el color de su carrocería (o el de su pieza mayor: furgón, bus, taxi). A esa
    distancia un auto de 4,5 m mide menos de ~10 px.
- Cada malla se llena desde la primera casilla y `count` dice cuántos van. El color de cada auto lo sigue, y solo se sube
  a la GPU el tramo usado.

**Escala por píxeles.** `factorDetalle()` multiplica las distancias nuevas por la altura del lienzo / 900 px y corrige por el
campo de visión. En una pantalla alta el cambio se hace más lejos, y con el gran angular de la conducción (62°) más cerca:
siempre al mismo tamaño en pantalla. La distancia de 3.500 m de la copa simple no cambia.

**Lo que no cambia:**

- **Modo ligero (T15):** sigue igual. Ahí los árboles ya son siempre simples, así que no se arma la versión media; los
  vehículos sí se descartan por cono y pasan a caja a distancia.
- El reposo a 10 fps (T16).
- Fachadas a 900 / 400 m.
- Cintas en teselas (T13).
- Gente, que ya se limitaba al radio de vista.
- Los halos del modo foto.

## Cifras (`medir_t14.py`; `escritorio-antes.json`, `escritorio-despues.json`)

Triángulos y llamadas que dibuja la cámara (`resumenCapas`, como T12/T13/T15). **Cuadro:** mediana de 15 `renderizar()`
seguidos, cada uno con `readPixels` para esperar a la GPU (la métrica «cuadro» del plan, con cielo, nubes y sombras).

| Vista | Triángulos (M) | Árboles (M) | Tráfico (M) | Llamadas | Cuadro (ms, mediana) |
|---|---:|---:|---:|---:|---:|
| 3d-01 general | 8,19 → 8,19 | 1,59 → 1,59 | 0 → 0 | 545 → 544 | 28,6 → 28,1 |
| 3d-02 parque y catedral | 6,41 → **3,95 (−38 %)** | 3,62 → 2,33 | 1,18 → 0,01 | 286 → 287 | 26,8 → **21,8 (−19 %)** |
| 3d-04 peaje El Trapiche | 5,32 → **3,16 (−41 %)** | 2,72 → 1,74 | 1,18 → 0,00 | 320 → 321 | 22,4 → **20,1 (−10 %)** |
| 3d-05 cantera | 6,37 → **3,70 (−42 %)** | 3,50 → 2,02 | 1,18 → 0,00 | 284 → 282 | 25,3 → **19,9 (−21 %)** |
| 3d-08 calle del parque | 9,51 → **6,14 (−35 %)** | 5,12 → 2,92 | 1,18 → 0,02 | 514 → 518 | 37,6 → **27,7 (−26 %)** |

**Niveles en uso en la calle del parque (3d-08):**

- teselas de árboles completas: 484 → 76; medias: 0 → 408;
- vehículos: 855 completos → 12 completos + 192 cajas (el resto, fuera de cuadro).

**Por qué la vista general no cambia:** la cámara está a ~9 km. Ahí los árboles ya iban en copa simple o en bloques, y el
tráfico se apaga por encima de 4 km.

**Llamadas:** varían en ±4, por el par de mallas de cajas de vehículos cuando hay autos lejos.

**Triángulos cargados:** 46,55 → 58,18 M. Es solo contabilidad: `resumenCapas` suma también las mallas de nivel medio, que
están ocultas y comparten matrices. La memoria de geometría pasa de 378,2 a 378,4 MB.

**Carga y memoria (una corrida de cada una; en este PC tienen ruido de ±1,5 s y cientos de MB, ver T10/T15):**

| | Antes | Después |
|---|---:|---:|
| primer cuadro | 10,4 s | 12,5 s |
| listo | 31,4 s | 27,7 s |
| completo | 31,7 s | 28,2 s |
| montón JS, pico en la carga | 1.073 MB | 945 MB |
| pico de procesos de Chromium | 2.903 MB | 3.450 MB |

- El primer cuadro llega antes de armar árboles y tráfico, así que T14 no lo toca.
- Las versiones medias de 4 especies son geometrías chicas compartidas. El pico de Chromium lo domina la GPU (texturas) y
  varía entre corridas (T15 vio 2.416–3.006 MB con el mismo código).
- Dos corridas previas se abortaron solas: el guardián vio menos de 1 GB libre por otros procesos del equipo.

## Aspecto (`capturas-antes/`, `capturas-despues/`, `comparar.json`)

Porcentaje de píxeles que difieren en más de 16 niveles (`../t15-movil/comparar.py`):

| Vista | Píxeles que difieren |
|---|---:|
| 3d-01 general | 1,56 % |
| 3d-02 parque y catedral | 0,34 % |
| 3d-04 peaje El Trapiche | 3,01 % |
| 3d-05 cantera | 4,61 % |
| 3d-08 calle del parque | 0,69 % |

- Revisadas a la vista, lo que cambia es animado: nubes y humo de chimeneas (otra posición), el agua que corre y el tráfico.
- De cerca (parque, calle) se ve igual, y los árboles de media distancia no se distinguen de los completos.
- Los autos lejanos son puntos de color del mismo tamaño que antes.

Son las mismas cámaras de la línea base T25 (`scripts/linea_base/camaras.json`), en modo foto.

## Lo que queda

- **Edificios** (0,2–1,1 M) no tienen versión simplificada. Haría falta una segunda geometría por tesela sin antepechos ni
  tinacos que siga la elevación por vereda (`registrarCapa`). Se dejó fuera para no duplicar memoria ni tocar el alzado.
- **Cintas de vías y ríos de lejos** (vista general: ríos 1,35 M, aceras 1,31 M, calzada 1,15 M) siguen con todo su detalle.
  Para bajarlas haría falta una versión simplificada de las teselas de T13 para lo lejano.
- **Falta:** medir en teléfono real (T17) y probar a juicio la conducción. Por cálculo, el cambio a caja queda en ~340 m con
  62°.

## Repetir

1. Por la cola, `--min-ram-mb 1600`: `ng build --configuration development --output-path dist/<nombre>`.
2. Por la cola, `--min-ram-mb 3500`, con el venv de `scripts/linea_base`:
   `python -I entregables/linea-base-mapas/t14-lod/medir_t14.py --dist dist/<nombre>/browser --salida <x>.json --capturas <carpeta>`.
   Opciones: `--modo movil` para el teléfono emulado de T15; `--consulta ligero=1`.
3. `python -I entregables/linea-base-mapas/t15-movil/comparar.py <antes> <después> --salida comparar.json`.
