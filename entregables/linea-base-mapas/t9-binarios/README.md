# T9 · Rasante y calzada del mapa 3D en binario

RECUA APP · fase F3 del plan del mapa 3D. Medido el 14-dic-2026 en este PC (build de producción, Chromium sin interfaz
1600 × 900, por la cola de TRADINGBOT). «Antes» = e90eb492 (main en ese momento) compilado en un worktree temporal;
«después» = esta rama.

## Qué cambia

- **Formato** (`src/app/features/mapa3d/utils/vias-binario.ts`): `rasante-49.bin` y `calzada-49.bin`, cabecera de 8 bytes
  versionada («RBIN», versión 1, tipo R/C, número de bloques) y bloques en gzip. Dentro, columnas de enteros en varint con
  zigzag, separadas por clase de dato. **Sin pérdida**: salen exactamente los mismos enteros que el JSON (no hubo que
  cuantizar: los JSON ya eran enteros × k, dm y cm). Trucos que más ahorran: en la rasante, las alturas de los otros tres
  bordes como resta con el primero (van a la par: 172 KB → 45–64 KB cada columna) y el eje como diferencia de la diferencia.
- **Por qué gzip dentro del archivo**: Vercel y Cloudflare no comprimen `application/octet-stream` (sus listas de tipos
  comprimibles no lo traen). El navegador lo abre con `DecompressionStream` (nativo). Brotli no tiene descompresor nativo
  en todos los navegadores, por eso gzip.
- **Carga** (`utils/vias-carga.ts`): por HttpClient con `responseType: 'arraybuffer'`, así lleva su huella `?v=` (T11).
  **Respaldo**: si el `.bin` falta, no es del formato o no hay `DecompressionStream` (Safari < 16.4), usa el JSON y avisa
  en la consola («rasante-49.bin: …; se usa rasante-49.json (más pesado)»).
- **Hilo de la calzada** (`calzada.worker.ts`, `calzada-hilo.ts`): recibe `calzada-49.bin` **por transferencia** (sin
  copia; el hilo principal solo abre el bloque de los cortes, que es lo único que usa) y una copia del `.bin` comprimido de
  la rasante (0,6 MB; el principal también la necesita). Los abre él. Si el hilo falla, el principal vuelve a pedir el
  `.bin` (sale de la caché) y calcula como antes.
- **Componente**: solo las dos fuentes y el arranque del hilo (8 líneas). Nada más del mapa se tocó.
- **Datos**: los JSON siguen siendo la fuente (los escriben los scripts de la malla vial y los leen `generar_calzada.py`
  y `precalcular_cauces.mjs`) y quedan publicados como respaldo. `scripts/binarizar_rasante_calzada.mjs` escribe los
  `.bin` y comprueba entero a entero que dicen lo mismo; el `prebuild` lo corre con `--comprobar` (si alguien regenera un
  JSON y olvida los `.bin`, el build falla con el aviso).

Orden de generación (cabeceras de `precalcular_sin_industrias.py`, `binarizar_rasante_calzada.mjs`, `generar_calzada.py`,
`asentar_vias_edificios.py`, `precalcular_cauces.mjs`):

    … → generar_calzada → binarizar_rasante_calzada.mjs → precalcular_cauces.mjs → precalcular_sin_industrias.py

## Bytes por la red (`bytes.json`, `bytes.mjs`)

| | JSON sin comprimir | JSON gzip | JSON brotli (máx.) | **.bin** (así viaja) |
|---|---|---|---|---|
| rasante | 4 932 KB | 929 KB | 722 KB | **572 KB** |
| calzada | 3 426 KB | 1 210 KB | 1 048 KB | **1 046 KB** |
| total | 8 357 KB | 2 138 KB | 1 770 KB | **1 617 KB** |

−24 % frente a gzip (lo que recibe un navegador sin brotli o con el brotli rápido que usan los CDN al vuelo: con calidad 5,
2 116 KB) y −9 % frente al mejor brotli posible. La calzada casi no baja frente a brotli: son coordenadas de polígonos
(±3 500 unidades por vértice) que gzip ya no puede apretar más sin perder precisión; su ganancia es de memoria y CPU.

## Geometría idéntica (`huellas.json`, `huellas.mjs`)

Con el mismo código del mapa (esbuild), leyendo del JSON y del `.bin`. **Tolerancia 0, todo idéntico:**

| | huella |
|---|---|
| rasante (todos los campos de los 3 658 tramos) | `2101601:1mlr6o11u4pteg` · huellaRasante 4472,122 |
| cortes | `7317:1dv7q3p17mnw3d` |
| malla principal / local / acera | 163 259 / 819 855 / 1 282 736 vértices, mismas huellas |
| precálculo de cauces (T37) | igual byte a byte al de `cauces-49.json`; `precalculoValido` = válido |
| firma «calzada» de industrias (T38) | `688341:1rswpmn1ykgq9u` = la guardada en `catastro-ordenado-49.json` |

Como las entradas no cambian, **los precálculos T37 y T38 siguen al día sin volver a correrlos**. En el navegador
(12 cargas de `medidas.json` y la prueba de respaldo) no apareció ningún aviso de precálculo desactualizado: los únicos
avisos de consola son los de Supabase («lock option is deprecated»), que ya estaban.

## Memoria (`memoria.json`, `memoria.mjs`)

La de rasante y calzada, aislada en V8 (mismo motor que Chrome), mediana de 3 por camino:

| | JSON (antes) | .bin (después) |
|---|---|---|
| pico durante la carga | 54,8 MB | **39,3 MB** (−28 %) |
| retenido en el hilo principal | 22,8 MB | **9,1 MB** (−60 %) |
| retenido en el hilo de la calzada | 22,7 MB | **13,7 MB** (−40 %) |
| total retenido | 45,5 MB | **22,8 MB** (−50 %) |

En el navegador (`medidas.json`) el pico total del proceso es de 1,5–2,4 GB y el del heap JS de 1,0–1,8 GB, dominados por
el resto del mapa y con mucho ruido entre cargas (la recarga en caliente suma la basura de la carga anterior): las
medianas en frío bajan (heap 1 120 → 1 114 MB, renderer 1 748 → 1 626 MB) pero la diferencia queda dentro del ruido.
Por eso la cifra que vale es la aislada.

Sin copia al hilo: **«copiar los datos al hilo» 30 ms → 0,5 ms** en el hilo principal (el `postMessage` con los objetos
del JSON se vuelve una transferencia).

## Tiempos (`medidas.json`, `medir_t9.py`)

3 vueltas, cada una frío + caliente, alternando antes/después en la misma franja (12 cargas). Medianas, s desde abrir:

| | `primer` | `listo` | `completo` | descargas | rasante lista | calzada lista | hilo responde |
|---|---|---|---|---|---|---|---|
| antes, frío | 4,7 | 18,6 | 19,4 | 0,6 | 0,4 | 0,3 | 9,8 |
| después, frío | 4,4 | 18,4 | 19,1 | 0,3 | 0,2 | 0,2 | 9,6 |
| antes, caliente | 3,5 | 17,2 | 17,5 | 0,3 | 0,3 | 0,3 | 9,2 |
| después, caliente | 3,7 | 17,9 | 18,3 | 0,6 | 0,2 | 0,3 | 9,9 |

No empeora: todas las diferencias están dentro del ruido del equipo (±1,5 s según T10). En este PC la red es local, así
que el ahorro de bytes no se ve aquí; se ve en un teléfono con datos móviles (≈ 0,5 MB menos que gzip a ~5 Mbit/s ≈ 0,8 s).
Abrir la rasante del `.bin` en el principal tarda ~0,1 s (`rasante: abrir binario` → `binario abierto`), a la par del
`JSON.parse` que reemplaza.

## Aspecto (capturas 3d-01, 3d-04, 3d-08)

`capturas-antes/` y `capturas-despues/` (compilación de desarrollo de cada versión, `capturar_t13.py`). Píxeles que
difieren en más de 16 niveles: **3d-01 0,09 %, 3d-04 0,97 %, 3d-08 0,12 %**. En las máscaras de diferencia solo cambian
las rayas del agua que corre (río y quebradas, animadas) y algún borde de nube; calzada, aceras, cruces y orillas
coinciden, como era de esperar con geometría idéntica.

## Respaldo (`respaldo.json`, `probar_respaldo.py`)

Compilación de producción «después», una carga normal y otra con los `.bin` respondiendo 404:
- normal: pide solo `rasante-49.bin?v=caae129310` y `calzada-49.bin?v=adcc74a76c` (con su huella), 0 avisos del mapa;
- sin `.bin`: pide los `.bin`, luego `rasante-49.json?v=…` y `calzada-49.json?v=…`, avisa
  «[mapa3d] rasante-49.bin: HTTP 404; se usa rasante-49.json (más pesado)» (y lo mismo con la calzada), el hilo de la
  calzada responde y el mapa termina de cargar.

## Build

`npm run build` (con el comprobador de licencias, `binarizar_rasante_calzada.mjs --comprobar` y `generar_versiones_datos`):
pasa. Los avisos de presupuesto de estilos ya estaban. `fuentes.json` tiene las dos entradas nuevas (mismas fuentes que
sus JSON, script `binarizar_rasante_calzada.mjs`) y `creditos.generado.ts` está regenerado.

## Repetir

Todo por la cola de TRADINGBOT (venv de `scripts/linea_base` para lo de Playwright):

- `node scripts/binarizar_rasante_calzada.mjs` (escribe y comprueba) · `--comprobar` (solo comprueba)
- `node entregables/linea-base-mapas/t9-binarios/huellas.mjs <salida>` (~30 s, ~1,5 GB)
- `node entregables/linea-base-mapas/t9-binarios/memoria.mjs <salida>` y `bytes.mjs <salida>`
- `python -I entregables/linea-base-mapas/t9-binarios/medir_t9.py --antes <dist>/browser --despues <dist>/browser --vueltas 3 --salida …` (`--min-ram-mb 3500`)
- capturas: compilación de **desarrollo** (`ng build --configuration development`) y
  `entregables/linea-base-mapas/t13-teselas/capturar_t13.py --dist … --carpeta t9-binarios/capturas-… --vista 3d-01-general --vista 3d-04-peaje-trapiche --vista 3d-08-calle-parque --sin-google`
