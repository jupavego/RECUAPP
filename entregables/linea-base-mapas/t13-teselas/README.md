# T13 · Cintas del municipio partidas en teselas

Medido el 14-dic-2026 en este PC (Chromium sin interfaz 1600 × 900, GPU por ANGLE/D3D11), todo por la cola de TRADINGBOT.
«Antes» = compilación de 354c7601 (main con T10), en un worktree aparte; «después» = esta rama.

## Qué cambia

Aceras, calzada (unión y cruces), franjas de carril, orilla, agua y tramo soterrado de los ríos y las dos mallas de
parcelas eran una sola pieza de 12,8 × 16,1 km cada una: el cono de visión nunca las descartaba.
[`utils/teselas-cintas.ts`](../../../src/app/features/mapa3d/utils/teselas-cintas.ts):

- **Sin copiar geometría.** Solo se reordena el índice. Cada triángulo va a la tesela de 500 m donde cae su centro, y las
  teselas se recorren en orden de Hilbert para que las vecinas queden seguidas en el índice. Vértices, atributos (tinte y
  manchas del río), material y memoria quedan iguales. Cada triángulo sigue siendo el mismo, así que no puede haber
  costuras ni huecos en los bordes. Cada tesela guarda la caja exacta de sus triángulos.
- **Antes de cada dibujo** (`escena.onBeforeRender`, que Three.js llama antes de descartar objetos) se prueba cada caja
  contra el cono de la cámara. La malla dibuja solo los tramos del índice que caen dentro, como grupos de su mismo material
  (`material = [material]`). Si la cámara no se movió, no se recalcula nada.
- **Pocas llamadas.** Dos tramos separados por menos de 15.000 triángulos (o del 2 % de la cinta) se dibujan como uno. Una
  cinta no pasa de 3 tramos (`MAX_TRAMOS`): si sobran, se unen los del hueco más chico. Con 6 tramos y huecos de 6.000 las
  vistas cercanas bajaban algo más (3d-04: 0,53 M triángulos), pero con hasta 22 llamadas de más.
- **Lo demás queda igual:** materiales compartidos, orden de dibujo y desfase de profundidad. Estas cintas no proyectan
  sombra. Tampoco cambian el halo de ríos ni la capa «sistema hídrico», que son mallas aparte y siguen usando el eje del
  agua (`aguaPos`), el modo subterráneo y la máscara de zonas, que ya aceptaban materiales en lista. Nadie lanza rayos
  contra estas mallas. `resumenCapas()` (`?capas`) cuenta los triángulos de los tramos que se dibujan.
- Sin cambios en `public/data/`.

## Cifras (`medir_t13.py`, `?capas`; `capas-antes.json`, `capas-despues.json`)

Cintas = aceras + calzada + franjas + ríos + parcelas, lo que dibuja la cámara de cada vista.

| Vista | Cintas: triángulos (M) | Cintas: llamadas | Toda la escena: triángulos (M) | Toda la escena: llamadas |
|---|---:|---:|---:|---:|
| 3d-01 general | 6,12 → **4,37** | 55 → 64 | 9,94 → 8,19 | 700 → 709 |
| 3d-02 parque y catedral | 6,12 → **0,41** | 17 → 22 | 12,12 → 6,41 | 309 → 314 |
| 3d-04 peaje | 5,78 → **0,75** | 29 → 39 | 10,36 → 5,32 | 327 → 337 |
| 3d-05 cantera | 6,12 → **0,56** | 21 → 27 | 11,92 → 6,37 | 308 → 314 |
| 3d-08 calle del parque | 6,12 → **1,64** | 25 → 34 | 13,98 → 9,51 | 544 → 553 |

En la vista cercana las cintas bajan entre el 73 % y el 93 %, y toda la escena entre el 32 % y el 49 %. En la vista
general se dibujan 1,75 M triángulos menos, porque parte del municipio queda fuera del cuadro. Las llamadas suben de 5 a
10 por vista, sobre 300–700. Por capa en 3d-04: aceras 1,86 M → 0,17 M, calzada 1,60 → 0,14, franjas 0,33 → 0,04 y ríos
2,00 → 0,17.

## Tiempos de carga (`../t8-etapas/medir_etapas.py`, build de producción, 3 vueltas frío + caliente)

Medianas de 6 cargas en segundos desde abrir la página (rango). Datos en `medidas-antes.json` y `medidas-despues.json`.

| | `primer` | `listo` | `completo` |
|---|---|---|---|
| antes (354c7601) | 5,0 (3,6–6,1) | 19,1 (17,2–21,8) | 19,6 (17,6–22,5) |
| T13 | 4,4 (3,4–5,6) | 18,1 (16,5–20,0) | 18,6 (16,9–20,4) |

No empeora. La diferencia está dentro del ruido del equipo (±1,5 s según T10).

## Aspecto

`capturas-antes/` y `capturas-despues/` (`capturar_t13.py`, que sirve la compilación y llama a
`scripts/linea_base/capturar.py`). Los píxeles que difieren en más de 16 niveles son:

- 3d-01: 7,6 %
- 3d-04: 1,2 %
- 3d-05: 2,4 %
- 3d-08: 0,1 %

Revisadas las máscaras de diferencia, todo lo que cambia es animado: en la general, nubes, humo de chimeneas y la bandada
de pájaros; en el peaje y la cantera, las rayas del agua que corre. Calzada, aceras, franjas y orillas coinciden. No hay
costuras ni huecos en los bordes de tesela, como era de esperar, porque los triángulos son los mismos.

## Otras pruebas

- **Sistema hídrico** (`capas-despues.json` › `sistema_hidrico`): al encenderlo cambian los halos de ríos (y el avión,
  que se mueve). Al apagarlo todo vuelve a como estaba.
- **Consola:** 0 errores en las dos versiones.
- **Build de producción** (`npm run build`, con el comprobador de licencias): pasa.

## Repetir

1. `ng build --configuration development --output-path dist/t13-dev` y `npm run build -- --output-path dist/t13-prod`,
   por la cola (`--min-ram-mb 2500`).
2. Por la cola, `--min-ram-mb 3500`, con el venv de `scripts/linea_base`:
   - `python -I entregables/linea-base-mapas/t13-teselas/medir_t13.py --dist dist/t13-dev/browser --salida <archivo>.json`
   - `python -I entregables/linea-base-mapas/t13-teselas/capturar_t13.py --dist dist/t13-dev/browser --carpeta <subcarpeta> --vista 3d-01-general ...`
   - `python -I entregables/linea-base-mapas/t8-etapas/medir_etapas.py --dist dist/t13-prod/browser --vueltas 3 --salida <archivo>.json`
