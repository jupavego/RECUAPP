# T40 · Radiografía por capa del mapa 3D (línea base de la fase F9)

Recua App · fase F9 «Nivel motor cartográfico». Qué pesa, qué tarda y qué se ve de cada capa del mapa 3D de Girardota
(`/girardota/mapa3d`), para decidir qué hornear primero en teselas (T50/T41). Medido el 15-dic-2026 en este PC (4 núcleos,
GTX 750 Ti, con la captura de TRADINGBOT corriendo), compilación de **producción** de `main` en 7898c318 más la
instrumentación de esta rama. Todo pasó por la cola de TRADINGBOT, con un navegador a la vez.

## En pocas palabras

- **Lo que hace esperar no es la red: es el cálculo en el navegador.** Desde que se entra al mapa hasta que está listo,
  el hilo principal pasa **72 % del tiempo armando geometría** en escritorio y **74 %** en el teléfono emulado. Leer los
  datos (JSON.parse y conversión) es **1 %**. Esperar sin hacer nada (red, hilo de calzada, GPU) es **4 %** en escritorio y
  **2 %** en el teléfono, aun con red 4G.

  | Hasta «listo» (traza de Chrome) | Escritorio | Teléfono emulado (CPU ×4, 4G) |
  |---|---:|---:|
  | Tiempo de pared | 19,0 s | 54,8 s |
  | **Armado** (cálculo de geometría y escena) | **13,7 s** (72 %) | **40,5 s** (74 %) |
  | · de ello, recolección de basura | 4,8 s | 8,4 s |
  | Lotes de fachadas y cercas (también armado) | 1,2 s | 2,5 s |
  | Dibujo de cuadros intermedios (T10) | 2,7 s (14 %) | 8,9 s (16 %) |
  | Lectura de datos y decodificación de imágenes | 0,4 s | 1,3 s |
  | Libre: espera red, hilo o GPU | 0,7 s + 0,4 s en ratos libres | 1,2 s + 0,4 s |
  | Aparte, en paralelo: hilo de la calzada | 14,6 s de CPU | 12,2 s (ver nota 3) |
  | Aparte, en paralelo: proceso de la GPU | 6,4 s | 12,7 s |

- **Hornear en teselas ataca el 72–74 %.** Si la geometría llega hecha (glTF con meshopt), el armado se cambia por
  decodificar en un hilo y subir a la GPU. La carga queda limitada por la red y la GPU, no por el JavaScript.
- **Cinco capas suman ~3/4 del armado** (75 % en escritorio, 72 % en el teléfono, contando los lotes): vías y calzada,
  árboles, edificios con fachadas, equipamientos y ríos. Son
  también las que más memoria de geometría ocupan (vías 100 MB, edificios 130 MB, ríos 58 MB).
- **Desde la vista general casi todo es más pequeño que un píxel.** De lo que se dibuja de vías, ríos, edificios y
  jardines, entre **90 % y 100 %** de los triángulos miden **menos de 3 píxeles** en pantalla. El detalle se paga sin que
  se vea: es justo lo que resuelve un árbol de teselas con niveles de detalle.
- **Hay cosas que se arman y no se ven desde la vista inicial:** el tráfico (1,2 M triángulos), las fachadas (0,66 M y
  97 MB de geometría y texturas), las cercas, las redes y las parcelas (estas se dibujan, pero el 100 % por debajo de un
  píxel). Pueden esperar a que la cámara se acerque.
- **Descarga de la primera visita:** 6,2 MB en brotli de `/data/` (6,6 en gzip) y **9,1 MB** en total con el código y
  las 4 fotos de la portada (2,3 MB). Con 4G, los datos tardan **6,3 s** en llegar, pero el hilo principal ya está ocupado
  83 % de ese tiempo con la página.

## Cifras de la carga (sin traza)

La traza de Chrome frena un poco. Para los totales valen las corridas sin traza (`*-simple.json`, 2 cargas en frío de
cada una). El equipo estaba más cargado que en T30, y en escritorio una corrida salió lenta.

| | Escritorio (1600 × 900) | Teléfono emulado (390 × 844 ×3, CPU ×4, «Fast 4G») |
|---|---:|---:|
| Primer cuadro, s | 5,0 · 8,4 | 19,2 · 23,0 |
| Listo / completo, s | 20,4 / 21,2 · 24,6 / 25,1 | 59,4 / 60,0 · 65,3 / 66,0 |
| T30, mismo método sin red emulada, s | 18,5 (dev) · 18,7 (prod) | 52,7 / 53,4 |
| Montón JS pico / tras recolectar, MB | 961–976 / 657 | 817–899 / 625 |
| Pico de los procesos de Chromium, MB | 2.326–2.345 | 2.142–2.269 |
| Con traza: primer / listo, s | 5,1 / 20,8 (2 cargas) | 17,0 / 59,9 (1 carga) |

El teléfono tarda 7–12 s más que en T30 por la red 4G emulada: T30 no la emulaba. El primer cuadro sale a ~19 s: abrir
la página (5 s), las descargas en 4G (6,3 s) y armar el terreno (3,9 s), todo con la CPU 4× más lenta.

## Tabla por capa: bytes y tiempo

Cada fila junta los archivos de `/data/` que alimentan la capa y las etapas de `?perf` que la construyen. Las etapas se
partieron más fino en esta rama: cada capa tiene su marca.
- **Descarga:** cuándo empieza el primer archivo de la capa y cuándo llega el último, en s desde que se entra al mapa.
  Todo baja en paralelo, así que las descargas no se suman.
- **Lectura:** respuesta de XHR en el hilo principal, es decir, JSON.parse y la conversión del pipe.
- **Armado:** cálculo en el hilo principal durante las etapas de la capa. El «+» son los lotes que corren entre cuadros
  (fachadas, cercas).
- **Pared:** duración de sus etapas, con lo que se dibuja entre una y otra.
- **Memoria retenida:** lo que crece el montón JS en sus etapas, en una corrida aparte que recolecta basura en cada
  marca (`?perf&gcetapas`).
- Medianas de 2 trazas en escritorio. En el teléfono, 1 traza.

### Escritorio

| Capa | KB brotli (sin comprimir) | Descarga, s | Lectura ms | Armado ms (+lotes) | Pared ms | de ello GC ms | Montón retenido MB |
|---|---:|---:|---:|---:|---:|---:|---:|
| Vías, calzada y aceras | 1.733 (2.095) | 0,0–0,5 | 27 | **3.442** | 3.902 | 1.378 | 46 |
| Árboles | — (datos de jardines y vías) | — | 0 | **2.224** | 4.466 | 562 | 105 |
| Edificios y fachadas | 765 (3.367) | 0,0–1,3 | 42 | **1.720 + 953** | 1.984 | 997 | 138 |
| Equipamientos y sitios | 9 (57) | 0,0–0,5 | 4 | **1.551** | 2.232 | 393 | 12 |
| Terreno y ortofoto | 2.203 (2.745) | 0,0–0,5 | 78 | 1.332 | 1.421 | 313 | 99 |
| Ríos y quebradas | 95 (717) | 0,0–0,3 | 12 | 1.198 | 1.198 | 222 | **189** |
| Jardines, parcelas, piscinas, canchas y cercas | 779 (2.604) | 0,0–1,1 | 33 | 1.164 + 221 | 1.642 | 572 | 125 |
| Tráfico y gente | — (usa vías) | — | 0 | 378 | 378 | 126 | 7 |
| Industrias | 3 (18) | 0,0–0,3 | 2 | 206 | 738 | 113 | 17 |
| Redes, tanques e infraestructura | 4 (15) | 0,0–0,5 | 4 | 84 | 90 | 18 | ~0 |
| Señales | 1 (5) | 0,0–0,4 | 1 | 18 | 18 | 6 | ~0 |
| Cielo, avión y pájaros | 761 (761), avión .glb | después | 0 | 4 | 4 | 1 | 0 |
| Datos de fichas (población, edad, plan) | 40 (276) | 0,0–0,4 | 107 | 0 | 0 | 0 | 0 |
| Página: código, estilos y fuentes | 625 (2.234) | | | | | | |
| Página: portada (4 fotos) | 2.262 | | | | | | |

### Teléfono emulado (modo ligero, CPU ×4, «Fast 4G»)

| Capa | KB brotli (sin comprimir) | Descarga, s | Lectura ms | Armado ms (+lotes) | Pared ms | de ello GC ms | Montón retenido MB |
|---|---:|---:|---:|---:|---:|---:|---:|
| Vías, calzada y aceras | 1.733 (2.095) | 0,0–4,9 | 102 | **7.842** | 9.192 | 2.024 | 88 |
| Árboles | — | — | 0 | **7.148** | 12.478 | 1.281 | 77 |
| Edificios y fachadas | 765 (3.367) | 0,1–5,6 | 151 | **5.353 + 2.473** | 7.301 | 1.760 | 138 |
| Equipamientos y sitios | 9 (57) | 0,1–3,1 | 15 | **4.471** | 5.308 | 765 | 27 |
| Ríos y quebradas | 95 (717) | 0,1–1,8 | 45 | 3.648 | 3.648 | 590 | **191** |
| Terreno y ortofoto | 2.203 (2.745) | 0,0–6,5 | 394 | 3.556 | 3.898 | 652 | 100 |
| Jardines, parcelas, piscinas y canchas (sin cercas) | 535 (1.831) | 0,1–5,1 | 87 | 2.784 | 3.567 | 507 | 58 |
| Tráfico y gente | — | — | 0 | 1.219 | 1.219 | 371 | 7 |
| Industrias | 3 (18) | 0,1–1,3 | 8 | 562 | 1.411 | 132 | 4 |
| Redes, tanques e infraestructura | 4 (15) | 0,2–3,0 | 11 | 133 | 140 | 56 | ~0 |
| Señales | 1 (5) | 0,1–2,4 | 3 | 57 | 57 | 17 | ~0 |
| Cielo, avión y pájaros | 761, avión .glb | después | 0 | 15 | 15 | 5 | 0 |
| Datos de fichas | 40 (276) | 0,1–2,0 | 206 | 0 | 0 | 0 | 0 |

Las etapas más largas, una por una (escritorio · teléfono, armado en ms): vegetación 1.829 · 5.860 · edificios (tandas)
1.659 · 5.136 · vías 1.472 · 2.783 · equipamientos (ubicar) 1.304 · 3.789 · terreno 1.282 · 3.517 · cauces 1.199 · 3.649 ·
calzada (mallas con lo que devuelve el hilo) 1.193 · 3.128 · tráfico 402 · 1.219 · parcelas 527 · 1.604. Detalle por etapa
en `*-traza-analisis-*.json` (`etapas`).

## Tabla por capa y vista: triángulos, llamadas y memoria

- **Cargados:** todo lo que la capa tiene en la escena, con todos sus niveles de detalle (T14) y teselas (T13).
- **Dibujados** y **llamadas:** lo que la cámara dibuja ahora (`resumenCapas` de T12).
- **Geometría MB:** arreglos de vértices e índices. Viven en la GPU y three.js guarda además la copia en JS.
- **Texturas MB:** ancho × alto × 4, con mipmaps. Es una aproximación de la memoria de GPU.
- **< 3 px:** parte de los triángulos dibujados cuyo lado más largo mide menos de 3 píxeles en pantalla. Sale de una
  muestra de hasta 4.000 triángulos o instancias por malla.

Vistas: **inicial**, tal como la recibe quien abre el mapa (desde el oeste, a ~5 km de altura), y **parque principal**,
la cámara 3d-02 de `camaras.json`. La 3d-01 «general» de T25 da casi lo mismo que la inicial (8,38 M y 555 llamadas; está
en los JSON). Totales del renderizador: escritorio **8,30 M triángulos / 571 llamadas** (inicial) y 4,15 M / 295
(parque). Teléfono **5,65 M / 349** y 1,70 M / 199.

### Escritorio

| Capa | Cargados M | Inicial: dibujados M | llamadas | < 3 px | Parque: dibujados M | llamadas | < 3 px | Geometría MB | Texturas MB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Vías, calzada y aceras | 3,99 | 2,88 | 26 | **93 %** | 0,58 | 24 | 52 % | **99,8** | 0,2 |
| Ríos y quebradas | 2,00 | 1,34 | 52 | **100 %** | 0,03 | 12 | 83 % | 58,1 | 0,7 |
| Edificios y fachadas | 1,92 | 1,05 | 138 | **93 %** | 0,48 | 31 | 39 % | **129,5** | 33,4 |
| Árboles (instancias) | 46,77 | 1,54 | 192 | 66 % | 2,33 | 153 | 2 % | 13,7 | 0 |
| Terreno y ortofoto | 1,08 | 0,61 | 65 | 21 % | 0,23 | 18 | 1 % | 27,8 | **60,5** |
| Jardines, parcelas, piscinas, canchas y cercas | 0,83 | 0,55 | 49 | 90 % | 0,10 | 26 | 34 % | 34,9 | 4,2 |
| Equipamientos y sitios | 0,26 | 0,26 | 5 | 32 % | 0,26 | 5 | 15 % | 7,9 | 18,1 |
| Tráfico y gente | 1,18 | **0** | 0 | — | 0,12 | 13 | 21 % | 1,7 | 0 |
| Redes, tanques e infraestructura | 0,11 | 0,01 | 1 | 100 % | 0 | 0 | — | 2,7 | 0,1 |
| Industrias | 0,01 | 0,01 | 2 | 80 % | 0,01 | 2 | 52 % | 1,5 | 0 |
| Señales | 0,002 | 0,002 | 11 | 100 % | 0,002 | 10 | 56 % | 0,1 | 0,2 |
| Cielo, avión y pájaros | 0,03 | 0,03 | 28 | 14 % | 0 | 2 | 8 % | 0,7 | 1,1 |
| **Total** | **58,2** | **8,29** | | | **4,14** | | | **378** | **119** |

### Teléfono emulado (modo ligero)

| Capa | Cargados M | Inicial: dibujados M | llamadas | < 3 px | Parque: dibujados M | llamadas | < 3 px | Geometría MB | Texturas MB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Vías, calzada y aceras | 3,99 | 2,09 | 29 | 82 % | 0,46 | 24 | 38 % | 99,8 | 0,2 |
| Ríos y quebradas | 2,00 | 0,74 | 26 | 98 % | 0,03 | 10 | 73 % | 58,1 | 0,7 |
| Edificios y fachadas | 1,92 | 0,79 | 68 | 86 % | 0,42 | 18 | 29 % | 129,5 | 33,4 |
| Árboles (instancias) | 3,33 | 0,84 | 111 | 59 % | 0,15 | 96 | 2 % | 7,8 | 0 |
| Terreno y ortofoto | 1,08 | 0,37 | 35 | 34 % | 0,20 | 14 | 0 % | 27,8 | 60,5 |
| Jardines, parcelas, piscinas y canchas | 0,56 | 0,51 | 32 | 89 % | 0,08 | 13 | 32 % | 23,4 | 1,5 |
| Equipamientos y sitios | 0,26 | 0,26 | 5 | 28 % | 0,26 | 5 | 12 % | 7,9 | 18,1 |
| Tráfico y gente | 0,63 | 0 | 0 | — | 0,08 | 9 | 11 % | 1,5 | 0 |
| Redes, industrias, señales, cielo | 0,15 | 0,05 | 41 | | 0,01 | 14 | | 5,0 | 1,4 |
| **Total** | **13,9** | **5,65** | | | **1,70** | | | **361** | **116** |

**Memoria.** En escritorio: geometría ~378 MB y texturas ~119 MB (aproximación de la GPU), y montón JS de 657 MB tras
recolectar. En el teléfono, el modo ligero quita triángulos de árboles y de tráfico, pero la geometría **casi no baja
(361 MB)**: vías, ríos y edificios se cargan completos igual. Es la mayor oportunidad de memoria en móviles. La
geometría también ocupa memoria del lado de JS (three.js guarda la copia). Por eso las dos cifras no se suman
limpiamente con el montón.

## Qué se ve de verdad y qué puede esperar

Lo que **no se ve** desde la vista inicial y hoy se arma igual durante la carga:

| Qué | Costo hoy (escritorio · teléfono) | Por qué puede esperar |
|---|---|---|
| **Tráfico y gente** | 1,18 M triángulos; 0,4 · 1,2 s de armado | 0 dibujados desde la vista inicial; solo aparece de cerca |
| **Fachadas** | 0,66 M triángulos, 64 MB de geometría y 33 MB de atlas; 1,0 · 2,5 s de lotes | 0 dibujadas a más de la distancia de fachada; se ven en el parque (61 k) |
| **Cercas** (solo escritorio) | 0,28 M triángulos, 11,5 MB, 0,2 s, ~280 KB de descarga | 0 dibujadas desde la inicial |
| **Parcelas** | 0,33 M triángulos, 15,7 MB; 0,5 · 1,6 s | Desde la inicial el 100 % mide menos de 1 px; en el parque no se dibuja ninguna |
| **Redes, tanques, pines** | 0,1 M triángulos; los pines, 17 MB de texturas (en la fila de equipamientos) | 0 o casi 0 dibujados en ambas vistas (se encienden en la leyenda) |
| **Avión (`boeing-787.glb`)** | 761 KB, el archivo más pesado después de la ortofoto y la calzada | Ya se pide después. En 4G compite con la carga: pedirlo al verlo en pantalla |
| **Datos de fichas** (población por edad, zonas del plan, veredas) | 40 KB; 107 · 206 ms leyendo (`05308-edad.json` es lo más lento de parsear) | No dibujan nada; hacen falta al abrir una ficha |
| **Fotos de la portada** | 2,26 MB, más que todos los datos de vías | El 3D vive en la misma página; en 4G le quitan ancho de banda al mapa |

Lo que **sí está en cuadro pero no se nota**, porque está lejos: **< 3 px** en la vista inicial.
- **Ríos** 100 %, **vías/calzada/aceras** 93 %, **edificios** 93 %, **jardines y parcelas** 90 %, **árboles** 66 %.
- Desde la vista inicial bastaría un nivel de detalle mucho más grueso de estas capas. En el parque la proporción baja a
  2–52 %: ahí el detalle sí se ve.
- Los árboles cargan **46,8 M triángulos** en instancias y dibujan 1,5–2,3 M. No es un problema de memoria (13,7 MB, son
  instancias), pero sí de armado (2,2 · 7,1 s).

## Recomendación para T50/T41: qué hornear primero

Orden según cuánto armado quita, cuánta memoria libera y cuánto detalle sobra desde lejos:

1. **Vías, calzada y aceras.** Es lo que más armado tiene (3,4 · 7,8 s), más 14,6 s de CPU en el hilo de calzada.
   Ocupa 100 MB de geometría y desde lejos el 93 % de lo dibujado mide menos de 3 px. Horneada por tesela con dos o tres
   niveles de detalle, quita el mayor bloque de cálculo y la mayor parte del hilo.
2. **Edificios con fachadas.** 2,7 · 7,8 s de armado y la geometría más grande (130 MB, más 33 MB de atlas). Las fachadas
   solo hacen falta de cerca: es el caso de libro de «refinar al acercarse».
3. **Árboles y vegetación.** 2,2 · 7,1 s de armado, y el paso «vegetación» es la etapa más larga en el teléfono
   (5,9 s). Hornear la posición de las instancias por tesela (EXT_mesh_gpu_instancing) quita el cálculo sin cambiar el
   dibujo.
4. **Ríos y quebradas.** 1,2 · 3,6 s, 58 MB de geometría y el mayor montón retenido (~190 MB). Desde la vista inicial el
   100 % mide menos de 3 px: una versión simplificada para lejos rinde mucho.
5. **Terreno con ortofoto**, después. Cuesta 1,3 · 3,6 s y ya sale primero (T10). Ganaría con teselas de relieve y
   ortofoto por nivel, pero su peso real son los 60 MB de textura, no el cálculo.

No hace falta hornear en teselas:
- **Equipamientos (ubicar)**, 1,3 · 3,8 s: puede precalcularse en un JSON como T37/T38.
- **Parcelas**: pueden esperar, o venir como un nivel grueso.
- **Industrias, señales, redes y tráfico**: son pequeños, o pueden esperar.

**Cuánto podría ganarse.** Si las capas 1–4 llegan horneadas, deja de correr en el hilo principal ~9,5 s de los 14,8
de armado y lotes en escritorio, y ~26,5 s de 43,0 en el teléfono, con su recolección de basura. Lo que quede dependerá de decodificar
y subir glTF, y de cuánto se pida según la vista. Esta línea base no lo mide: lo medirá T41/T46.

**Aparte del horneado:** el dibujo de cuadros intermedios durante la carga cuesta **8,9 s en el teléfono** (16 %). Dibujar
menos cuadros mientras se arma, solo en modo ligero, es un cambio pequeño e independiente.

## Cómo se midió

- **Instrumentación**, solo marcas y solo con `?perf`; sin `?perf` no cambia nada de lo que se ve:
  - `utils/medir-carga.ts`: `sumarCarga()` suma los lotes de fachadas y cercas con sus tramos exactos en
    `window.__sumasMapa3d`. Cada etapa anota el montón JS, y con `?perf&gcetapas` recolecta antes de anotarlo.
  - `mapa3d.component.ts`: las etapas de T8 que juntaban varias capas se partieron, una marca por capa (rasante,
    industrias, equipamientos, puentes, señales, tráfico, jardines, parcelas…). Con `?perf`, el componente queda en
    `window.__mapa3d` para medir en producción sin `ng.getComponent`.
  - `capas/edificios.ts`: llama a `sumarCarga` en cada lote.
- **`medir_t40.py`**: Chromium sin interfaz por Playwright (el venv de T25) y perfil vacío en cada carga.
  - Un servidor estático que comprime en gzip lo que Vercel comprimiría.
  - Red por CDP. En el teléfono, contexto de T15 (390 × 844 ×3, táctil, `deviceMemory` 4, que activa el modo ligero),
    CPU ×4 y red «Fast 4G» de DevTools (8,1 Mbps, 165 ms).
  - Modos: `traza` (traza de Chrome con `devtools.timeline` + `toplevel` + `blink.user_timing`, más las vistas), `simple`
    (lo mismo sin traza) y `memoria` (`?perf&gcetapas` con `--expose-gc`).
- **`analizar_t40.py`** clasifica cada tarea de primer nivel del hilo principal:
  - **Dibujo:** `FireAnimationFrame`.
  - **Lectura:** XHR, solo hasta la marca «datos». La última respuesta dispara `forkJoin`, y en su mismo manejador corre
    el armado del terreno: eso cuenta como armado.
  - **Ratos libres:** `FireIdleCallback`.
  - **Decodificar imagen:** sus eventos.
  - **Armado:** todo lo demás. Se restan los lotes de fachadas y cercas por sus tramos.
  - **Libre:** lo que queda de la pared.
  - Suma además la CPU del hilo de calzada y del hilo principal de la GPU.
- **`comprimir.mjs`** saca el tamaño de cada archivo en gzip 6 y brotli 11 (`tamanos.json`). **`resumir_t40.py`** junta
  todo por capa (`resumen.json`, `tablas.md`).
- **Archivos crudos aquí:**
  - Mediciones: `escritorio-traza.json` (2 cargas), `movil-traza.json` (1), `*-simple.json` (2 + 2) y `*-memoria.json`
    (1 + 1).
  - Análisis de traza: `*-traza-analisis-N.json`.
  - Capturas de la vista inicial y del parque, en escritorio y teléfono: `capturas/` (JPEG).
  - Las trazas de Chrome (90–160 MB cada una) no se guardaron en el repositorio.

Para repetir (por la cola, desde PowerShell; ver `C:/Users/jo/.claude/CLAUDE.md`):

```
<venv de T25>/python.exe -I medir_t40.py --dist dist/recuapp/browser --plataforma movil --modo traza --salida movil-traza.json --capturas capturas
<venv de T25>/python.exe -I analizar_t40.py movil-traza.json --vuelta 1
node comprimir.mjs dist/recuapp/browser <archivos…> > tamanos.json
<venv de T25>/python.exe -I resumir_t40.py
```

## Notas y límites

1. **La traza frena.** Con traza, el escritorio llega a «listo» en 20,8 s; sin traza, en 20,4–24,6 s. El equipo estaba
   cargado y hay ruido entre corridas. Los porcentajes del reparto son estables entre las dos trazas de escritorio: armado
   13,8 y 13,6 s; dibujo 2,8 y 2,6 s; libre 0,8 y 0,6 s.
2. **La recolección de basura** se cuenta dentro de la clase de la tarea en que ocurre: casi toda cae en el armado. Es la
   basura que deja armar geometría en JS. Hornear también la quita.
3. **El hilo de calzada en el teléfono.** El freno de CPU de Chrome no frena igual a los hilos de trabajo: el hilo tardó
   12,2 s de CPU, como en escritorio. En un teléfono real tardaría ~4 veces más (~50 s) y podría pasar a ser el cuello de
   botella. Hoy responde a los 24 s y se necesita a los 51 s. Otra razón para hornear la calzada primero.
4. **«Montón retenido»** es la diferencia de `performance.memory.usedJSHeapSize` tras recolectar entre una marca y la
   siguiente. Los ~190 MB de ríos y quebradas superan con mucho sus 58 MB de geometría: vale mirar qué retiene
   `construirCauces` (puede ser una caché de alturas o de cintas). No se investigó aquí.
5. **«< 3 px»** se estima con el lado más largo de cada triángulo y la distancia a su vértice más cercano. Es una cota:
   un triángulo pequeño puede formar parte de una forma grande (una calle larga). Indica cuánto detalle sobra, no qué
   capa sobra.
6. **El teléfono es una emulación:** la GPU es la de este PC. Las cifras de un teléfono real son T17.
7. **Cifras para el plan (T40):**
   - Reparto hasta «listo»: escritorio armado 13,7 s (72 %), dibujo 2,7 s (14 %), lectura 0,4 s, libre 1,1 s. Teléfono
     armado 40,5 s (74 %), dibujo 8,9 s (16 %), lectura 1,3 s, libre 1,6 s.
   - Descarga primera visita: 6,2 MB brotli de `/data/`; 9,1 MB en total.
   - Triángulos inicial / parque: 8,30 / 4,15 M en escritorio y 5,65 / 1,70 M en el teléfono. Llamadas 571 / 295 y
     349 / 199.
   - Geometría ~378 MB y texturas ~119 MB.
