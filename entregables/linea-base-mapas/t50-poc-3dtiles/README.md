# T50 · Prueba de concepto de OGC 3D Tiles 1.1 + glTF en el mapa 3D

Recua App · fase F9 «Nivel motor cartográfico». Prueba barata antes de escribir el generador (T41) y de integrar el
cargador (T42): una zona pequeña del mapa 3D de Girardota, horneada a **3D Tiles 1.1 + glTF (GLB con meshopt)** y
cargada con **3d-tiles-renderer 0.5.5** dentro de la escena de hoy, detrás de `?tiles=poc`. Medido el 15-dic-2026 en
este PC (4 núcleos, GTX 750 Ti), servidor de desarrollo, ventana de 1600 × 900 (lienzo 1321 × 900).

## En pocas palabras

- **Funciona y encaja.** Con `?tiles=poc`, la zona del parque principal (400 × 400 m: vías, calzada, aceras, rayas,
  edificios, tejados, fachadas y edificios públicos) llega de 5 GLB y se ve **igual que hoy**: en las 6 vistas
  comparadas, lo único distinto son autos, gente, pájaros, nubes y agua, que se mueven solos (0,3–1,5 % de los píxeles
  en las vistas cercanas). Sombras, niebla, noche con ventanas encendidas, modo foto y halos quedan iguales.
- **El clic en sitios funciona por identificador del glTF.** Cada vértice de los edificios públicos lleva su rasgo
  (`_FEATURE_ID_0` con `EXT_mesh_features`); la tabla va en `tileset.json`. Catedral, parque principal y centro
  comercial abren su ficha desde la tesela. La lista accesible de T20 sigue abriendo las mismas fichas.
- **Los dos niveles de detalle funcionan**: de lejos se ve la raíz (sin fachadas ni rayas; 94 mil triángulos, 8
  llamadas), de cerca las 4 hijas (104 mil triángulos, 32 llamadas), con el mismo umbral de distancia que hoy usan las
  fachadas (~900 m). Al salir del mapa, el cargador se suelta entero (0 teselas en memoria).
- **CPU: unas 3 veces menos para esta zona.** Leer y armar las 5 teselas cuesta ~50 ms del hilo principal (GLTFLoader +
  meshopt ~5 ms por hija y ~12 ms la raíz, más ~20 ms de reconexión). Armar la misma zona hoy cuesta, por su parte de
  triángulos, ~150 ms en escritorio y ~430 ms en el teléfono emulado (estimado desde T40), más ~250 ms de CPU del hilo de
  la calzada.
- **Bytes: el precio.** La zona horneada pesa **4,26 MB** (1,78 MB en brotli; 1,04 MB cuantizada). Los datos de los que
  hoy se arma la misma zona pesan del orden de 50 kB: la geometría hecha pesa **20 a 40 veces** lo que los datos.
  Hornear el municipio entero al nivel de detalle de esta prueba serían ~60 MB en brotli. **T41 no puede hornear «todo
  en fino»:** los niveles gruesos tienen que ser mucho más simples y el fino solo se baja cerca de la cámara.
- **Hubo que reconectar seis cosas** (lista abajo): materiales de la app, atributos propios, sombra de cerca de los
  edificios, clic de edificios públicos, alzado de veredas (que hoy está apagado) y el ocultar lo original. Dos cosas no
  encajan todavía: el **año** (los edificios cambian con el deslizador y la tesela es una foto de un año) y la
  **memoria** (en esta prueba lo original se oculta pero sigue cargado).

## Cómo se hizo

| Paso | Qué | Dónde |
|---|---|---|
| 1. Zona | 400 × 400 m centrada en el parque principal (6.377512, −75.446118, `sitios-49.json`), partida en 2 × 2 teselas de 200 m. Capas: las que T40 manda hornear primero (`calzada`, `aceras`, `franjas`, `vías`, `edificios`, `fachadas`, `equipamientos`). | `capas/teselas3d.ts` (`ZONA_*`, `GRUPOS_HORNEAR`) |
| 2. Volcado | Con `?tiles=volcar`, al terminar de construir: las mallas **tal como las armó el navegador**, triángulo a triángulo (centro en la zona), por tesela; atributos en Float32, Y sin alzado; el rasgo de cada vértice de los edificios públicos. 37 mallas × tesela, 7,4 MB crudos, 0,5 s. | `volcar()` / `enviarVolcado()` → `scripts/t50_recibir_volcado.py` (solo 127.0.0.1) |
| 3. Horneado | glTF-Transform en Node: las mallas con la misma clave de material se funden en una primitiva; un GLB por tesela + la raíz; meshopt; `tileset.json` 3D Tiles 1.1 en **coordenadas locales de la escena** (no ECEF). | `scripts/hornear_teselas_poc.mjs` → `public/data/mapa3d/teselas-poc/` |
| 4. Carga | Con `?tiles=poc`, al terminar de construir: se «degeneran» los triángulos originales de la zona (área cero, sin mover índices ni rangos) y se cargan las teselas con 3d-tiles-renderer (import dinámico: sin el parámetro no se descarga nada). | `capas/teselas3d.ts` (`iniciar`, `actualizar`, `reconectar`) |
| 5. Comparación | Cámaras fijas, modo foto, captura del lienzo con y sin el parámetro; diferencia por píxel. | `comparar_capturas.py`, `capturas/` |

Para repetirlo (servidor de desarrollo en otro puerto que 4200; reiniciarlo si se agregan archivos a `public/`):

```
python -I scripts/t50_recibir_volcado.py            # espera el volcado en 127.0.0.1:4239
# abrir /girardota/mapa3d?tiles=volcar y, ya construido, en la consola:
#   await __mapa3d.capaTeselas3d.enviarVolcado()
node scripts/hornear_teselas_poc.mjs                # [--cuantizar] [--sin-meshopt]
# abrir /girardota/mapa3d?tiles=poc ; cifras en __mapa3d.capaTeselas3d.cifras / medirCarga()
```

El volcado (`volcado/`, 7,4 MB) no se sube al repositorio (`.gitignore`); se rehace en segundos.

## Qué funcionó tal cual

- **3d-tiles-renderer 0.5.5** (importado desde `3d-tiles-renderer/three`, versión exacta en `package.json`) con un
  tileset local: basta girar el grupo −90° en X, porque el cargador pasa el glTF de Y arriba a Z arriba (3D Tiles), y
  registrar `GLTFLoader` + `MeshoptDecoder` de three en `tiles.manager`. Las cajas del tileset van en Z arriba:
  (x, y, z) de la escena → (x, −z, y).
- **Refinamiento REPLACE con dos niveles**: el error geométrico de la raíz (11) sale de la distancia de las fachadas de
  hoy: 16 px × 900 m × 2·tan(19°) / 900 px. Como el cargador usa la resolución real del lienzo, se ajusta solo al tamaño
  de la pantalla (lo que T14 hace a mano con `factorDetalle`).
- **Descarte por cono de la cámara por tesela**: en la vista del borde este se dibujan 3 de las 4 hijas (73 mil de 104
  mil triángulos).
- **Liberación**: los materiales que trae el glTF quedan en el registro del cargador y se liberan con la tesela; los de
  la app se ponen después (evento `load-model`), así que el cargador nunca los destruye. Al salir del mapa a una ruta
  que lo desmonta (`/interactuemos`), `liberar()` deja el grupo vacío, la caché LRU en 0 y la capa sin referencias.
  Ojo: ir a `/plan` o `/quienes-somos` **no** desmonta el mapa (viven en la misma portada larga).
- **Sin el parámetro no cambia nada**: ni una petición a 3D Tiles; lo único nuevo que se descarga es el código de la
  capa, dentro del trozo del mapa 3D; el cargador va en un trozo aparte (ver «Compilación»).

## Qué hubo que reconectar

| # | Qué | Por qué | Cómo en la prueba | Para T41/T42 |
|---|---|---|---|---|
| 1 | **Materiales** | La app usa sus materiales con sombreadores propios (ventanas de noche en fachadas, ladrillo en edificios públicos, vías sin luz que se atenúan de noche, niebla, sombras). El material PBR del glTF no los tiene. | Cada nodo lleva en `extras.clave` «grupo/malla» (T12); al llegar la tesela se le pone el material de la app con esa clave. El del glTF es solo un color de reserva. | Registro de materiales por clave (módulo propio), con la lista cerrada de claves. Las texturas (atlas de fachadas, teja, rayas de vía) siguen siendo lienzos de la app: no hace falta KTX2. |
| 2 | **Atributos propios** | `aLuz` (fachadas) y `aLadrillo` (edificios públicos). glTF exige `_NOMBRE` y GLTFLoader los pasa a minúsculas (`_aluz`). | Tabla glTF → app en `extras.atributos`; se renombran al llegar. | Tabla fija de nombres en el formato. |
| 3 | **Sombra de los edificios** | La app enciende `castShadow` de los edificios solo de cerca (`capas/ambiente.ts`, `actualizarSombras`). La tesela traía el valor del momento del volcado (apagado) y en la cenital faltaban las sombras de los edificios altos sobre los vecinos. | Las mallas `edificios/*` de las teselas siguen cada cuadro el valor de las originales. | Política de sombra por clave en el cargador. |
| 4 | **Clic en edificios públicos** | El clic buscaba el rango de vértices de cada sitio (`inicioEquip`) en la malla única de la app. | `equipBajoCursor` también lanza el rayo contra las teselas; el rasgo del vértice tocado da la **clave estable** («categoría\|nombre») y de ahí el sitio. Se elige el impacto más cercano. Las «partes» de un edificio compartido siguen igual. | Identificador estable en los datos (hoy no hay: ver decisiones) y `EXT_structural_metadata`. |
| 5 | **Alzado de veredas** | La app sube las construcciones de una vereda elegida escribiendo la Y en la CPU (`registrarCapa`). | Cada vértice lleva `_PIEZA` y `_PESO`; la tesela se registra al llegar y se quita al soltarla. **Pero el alzado está apagado hoy** (`capas/relieve.ts:739`, la meta es siempre 0): queda cableado sin efecto. | Quitarlo del formato (o, si vuelve, hacerlo en el sombreador como los árboles con `alzadoGpu`). Escribir la Y en la CPU impide cuantizar las posiciones. |
| 6 | **Ocultar lo original** | Las vías y aceras son pocas mallas de todo el municipio; los edificios, teselas grandes. | Se degeneran sus triángulos de la zona (mismo criterio del centro que el volcado: sin costuras), y cada 60 cuadros se revisan mallas nuevas (fachadas por lotes, cambio de año). 104.174 triángulos, 110–170 ms. | No vale para T41: lo original **no** debe armarse. Hace falta saltar por capa el `construir*` de lo horneado. |

**No encaja todavía:**

- **El deslizador de año.** `edificiosParaAnio` rehace los edificios por año; la tesela es una foto del año en que se
  volcó. En la zona, al cambiar de año, lo original nuevo se oculta y la tesela no cambia. T41 tiene que llevar el año
  de cada construcción como propiedad del rasgo y filtrar en el sombreador, o hornear variantes por año.
- **La memoria.** En la prueba lo original sigue cargado (degenerado) y la tesela se suma: el ahorro de memoria y de
  vértices solo llega cuando la capa deje de armarse (T42).
- **Modo ligero (T15) y teléfono emulado:** no se probaron.

## Cifras: zona horneada frente a hoy

| | Hoy (armada en el navegador) | `?tiles=poc` |
|---|---:|---:|
| Triángulos de la zona | 104.174 (dentro de mallas de todo el municipio) | 104.174 hijas · 94.258 raíz |
| Llamadas de dibujo de la zona | 0 propias (van en las 52 llamadas de esas capas en la vista del parque) | **32** de cerca (8 primitivas × 4 hijas) · 8 de lejos |
| Bytes por la red | ~50 kB de datos (su parte de `vias`, `calzada`, `catastro-ordenado`, sitios; estimado) | **4,26 MB** (1,78 MB brotli) · cuantizada 2,39 MB (1,04 MB brotli) |
| CPU del hilo principal para la zona | ~150 ms escritorio · ~430 ms teléfono (parte proporcional de T40) + ~250 ms del hilo de calzada | ~50 ms (5 ms por hija, 12 ms la raíz, 20 ms reconectar) |
| De terminar la descarga a «lista» | — | 77–85 ms por tesela (cola del cargador entre cuadros; CPU real ~5 ms) |
| Del fin de la construcción al primer GLB en pantalla | — | 0,68–1,0 s (incluye importar el cargador y ocultar lo original, 110–170 ms) |
| Geometría en memoria | ~5,8 MB (parte de T40: vías 1,1 + edificios 3,1 + edificios públicos 1,6) | 5,3 MB hijas + 4,4 MB raíz en la caché LRU (Float32, sin cuantizar) |

**Por archivo** (`horneado*.json`):

| Archivo | Triángulos | Vértices | Primitivas | meshopt | brotli | sin meshopt | brotli | cuantizado + meshopt | brotli |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| raiz.glb | 94.258 | 135.978 | 8 | 1.895 kB | 795 kB | 5.716 kB | 794 kB | 1.012 kB | 452 kB |
| t0.glb | 30.599 | 41.351 | 8 | 650 kB | 272 kB | 1.746 kB | 271 kB | 384 kB | 170 kB |
| t1.glb | 25.534 | 38.910 | 8 | 572 kB | 229 kB | 1.723 kB | 233 kB | 341 kB | 145 kB |
| t2.glb | 29.251 | 44.124 | 8 | 682 kB | 284 kB | 1.993 kB | 263 kB | 385 kB | 163 kB |
| t3.glb | 18.790 | 30.602 | 8 | 465 kB | 196 kB | 1.377 kB | 175 kB | 269 kB | 115 kB |
| **Total** | | | | **4.265 kB** | **1.776 kB** | **12.554 kB** | **1.736 kB** | **2.390 kB** | **1.045 kB** |

- Meshopt sin cuantizar baja el archivo a un tercio, pero en brotli queda **igual** que sin meshopt: con Float32 lo
  gana solo la compresión HTTP. **Con cuantización** (posición Uint16 con escala en el nodo, normales Int8, colores
  Uint8; `KHR_mesh_quantization`) baja **41 %** en brotli. La versión cuantizada no se publicó en la app porque el
  alzado de veredas escribe la Y en metros (ver #5).
- Los ~50 kB de hoy salen de multiplicar los kB brotli de vías+calzada (1.733) y catastro (765) de T40 por la parte de
  triángulos de la zona (1,1 % y 2,4 %), más los sitios. Son una estimación del orden de magnitud.
- El tiempo de hoy sale de las etapas de T40 (vías 3,4 s · edificios 1,7 + 1,0 s · modelos de edificios públicos
  ~0,25 s en escritorio) por la parte de triángulos de la zona en cada capa (1,1 % · 2,4 % · 20,7 %). La ubicación de
  los edificios públicos (1,3 s, todo el municipio) no se cuenta: no depende de la geometría y sigue haciendo falta.

## Capturas comparativas

Modo foto, de día salvo la noche; hoy | `?tiles=poc` | diferencia ×4. Las cámaras: `parque` es la 3d-02 de
`scripts/linea_base/camaras.json`; `general` es la 3d-01; las otras se fijan en coordenadas de la escena alrededor del
centro de la zona (`capturar_t50.js`, fragmento para la consola).

| Vista | Píxeles distintos (> 24/255) | Lo que difiere |
|---|---:|---|
| [parque](capturas/lado-parque.jpg) | 0,60 % | autos, agua |
| [calle](capturas/lado-calle.jpg) (a 22 m, sobre el centro comercial) | 1,46 % | nubes, niebla |
| [borde este](capturas/lado-borde-este.jpg) (costura entre tesela y lo no horneado) | 1,01 % | autos, gente |
| [cenital](capturas/lado-cenital.jpg) | 0,55 % | autos, agua |
| [general](capturas/lado-general.jpg) (raíz, a 5 km) | 4,96 % | nubes, avión y su estela, pájaros |
| [parque de noche](capturas/lado-parque-noche.jpg) | 0,26 % | autos, agua |

![Cenital: hoy, con teselas y la diferencia](capturas/lado-cenital.jpg)

Antes de reconectar la sombra (#3), la cenital daba 2,83 % y se veían las sombras faltantes de los edificios altos.
Las cifras (`comparacion.json`) se tomaron de las capturas PNG originales; en `capturas/` quedan en JPG.

## Compilación

Compilación de producción por la cola de TRADINGBOT (`ng build`, 25,7 s, veredicto verde). 3d-tiles-renderer queda en
un **trozo aparte de 109 kB (32 kB gzip)** que solo se pide con `?tiles=poc`; el decodificador de meshopt, también aparte.
GLTFLoader ya estaba en el trozo del mapa (lo usa el avión). La capa nueva va en el trozo del mapa 3D.

## Decisiones para T41

1. **Árbol: cuadrícula regular en coordenadas locales de la escena** (no ECEF; `asset.version` 1.1 y cajas en Z
   arriba), raíz del municipio y **hojas de 500 m** alineadas con `LADO_TESELA` de T13 (las mismas celdas que ya usan las
   cintas). Con 200 m, cada hoja cuesta 8 llamadas: 500 m cubren 6 veces el área con las mismas llamadas. 3–4 niveles
   (500 m, 1 km, 2 km, 4 km o más), refinamiento REPLACE.
2. **Error geométrico por nivel desde las distancias de T14**: `GE = 16 px × D × 2·tan(19°) / 900 px` (D = distancia a
   la que hoy cambia el detalle). Fachadas: D = 900 m → 11.
3. **Contenido por nivel**: hojas con todo; los niveles gruesos sin fachadas, rayas, tejados con textura ni cercas, y
   **simplificados** (meshoptimizer `simplify` sobre vías y cintas; edificios como volúmenes de manzana). T40: desde la
   vista inicial el 90–100 % de esos triángulos mide menos de 3 px. Sin esto, el municipio en fino serían ~60 MB brotli.
4. **Formato: GLB + `EXT_meshopt_compression` + `KHR_mesh_quantization`** (posiciones Uint16 con escala en el nodo,
   normales Int8, colores y valores 0–1 Uint8, enteros Uint8/Uint16; UV en Float32). Exige **sacar el alzado de la CPU**:
   quitarlo (hoy está apagado) o pasarlo al sombreador.
5. **Una primitiva por clave de material y tesela** (8 en esta zona). Para bajar llamadas: unir calzada, aceras y rayas
   en un material con atlas, y edificios con tejados. Meta: ≤ 4 primitivas por hoja.
6. **Identificadores**: `_FEATURE_ID_0` + `EXT_mesh_features` por primitiva (ya se escribe) y la tabla con
   `EXT_structural_metadata` por tesela (en la prueba va en `tileset.json › extras.rasgos`, 121 filas). La clave de hoy
   («categoría|nombre») no es un identificador: **dar un id estable a cada punto/sitio** en los datos. Para las
   construcciones, llevar el **id del catastro** y su **año** como propiedades (clic en casas a futuro; deslizador de año
   por filtro en el sombreador).
7. **Materiales fuera del glTF**: registro de la app por clave «grupo/malla»; el glTF solo trae un color de reserva para
   otros visores. Los atributos propios con nombre fijo (`_ALUZ`, `_ALADRILLO`).
8. **Orden de capas** (T40): vías, calzada, aceras y rayas (además desaparece el hilo de la calzada: 14,6 s de CPU) →
   edificios, tejados y fachadas → modelos de edificios públicos (y precalcular su ubicación como T37/T38: 1,3 s) →
   árboles (instancias: probar `EXT_mesh_gpu_instancing`, no cubierto aquí) → ríos (atributos `tinte`, `mancha`).
9. **No armar lo horneado**: el componente salta por capa los `construir*` de lo que llega en teselas (lo que lean
   otras capas, como la ubicación de sitios o el tráfico, sale de los datos, no de las mallas: solo el terreno, los
   edificios públicos y las industrias se tocan con rayos).
10. **Versionado y caché**: el `?v=` de T11 no pasa a las URI relativas del tileset. Nombrar cada GLB por la huella de
    su contenido y pedir `tileset.json` con `?v=`; servir `.glb` con brotli y `immutable` (revisar `vercel.json`,
    `_headers` y el Worker).
11. **Cargador**: `MeshoptDecoder.useWorkers(2)` en teléfono; tope de bytes de la caché LRU (`lruCache.maxBytesSize`) para
    el modo ligero; `errorTarget` más alto en T15. Los ~80 ms por tesela son la cola del cargador, no CPU.

## Archivos

- `src/app/features/mapa3d/capas/teselas3d.ts`: la capa de la prueba (volcar, ocultar, cargar, reconectar, clic).
- `src/app/features/mapa3d/capas/equipamientos.ts`: `equipBajoCursor` mira también las teselas.
- `src/app/features/mapa3d/pages/mapa3d/mapa3d.component.ts`: arranque al terminar, `actualizar()` en el bucle,
  `liberar()`, y `window.__mapa3d` también con `?tiles`.
- `scripts/hornear_teselas_poc.mjs`: **semilla del generador de T41** (glTF-Transform + meshopt + `EXT_mesh_features`
  mínimo + tileset 1.1). `scripts/t50_recibir_volcado.py`: receptor local del volcado y de las capturas.
- `public/data/mapa3d/teselas-poc/`: el tileset y los 5 GLB. Registrados en `public/data/fuentes.json` (mismas fuentes
  que vías, calzada, catastro y sitios, más las tres bibliotecas: Apache-2.0 y MIT), fuera de los créditos en pantalla
  porque solo se ven con el parámetro. `node scripts/comprobar_licencias.mjs`: en regla.
- Dependencias nuevas con versión exacta: `3d-tiles-renderer` 0.5.5 (dependencia), `@gltf-transform/core` y
  `/extensions` 4.5.1 y `meshoptimizer` 1.1.1 (desarrollo). `@gltf-transform/functions` se dejó fuera a propósito:
  arrastra `sharp` (binario nativo).
- `horneado.json`, `horneado-cuantizado.json`, `horneado-sin-meshopt.json`, `comparacion.json`,
  `capturas/cifras-poc.json`.
