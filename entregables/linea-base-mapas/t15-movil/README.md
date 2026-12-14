# T15 · Modo ligero del mapa 3D para teléfonos

Medido el 14-dic-2026 en este PC (Chromium 1148 sin interfaz, GPU por ANGLE/D3D11), todo por la cola de TRADINGBOT.
«Antes» = esta rama sin el cambio (e90eb492, igual a `main` en el mapa); «después» = con el modo ligero. Compilaciones de
desarrollo (`ng build --configuration development`) servidas en el puerto 4293.

**Teléfono emulado:** viewport 390 × 844, densidad 3, táctil, agente de Android, `navigator.deviceMemory = 4` y la CPU
frenada 4× (`Emulation.setCPUThrottlingRate`; frena el hilo principal de la pestaña, no la GPU ni los hilos de trabajo).
La GPU sigue siendo la del PC: los cuadros por segundo no son los de un teléfono real (eso queda para T17).

## Qué hace el modo ligero

Todo en `mapa3d.component.ts` (constantes `LIGERO_*` y `detectarLigero()`, más la propiedad `ligero`):

- **Cuándo:** `navigator.deviceMemory ≤ 4` o puntero táctil (`matchMedia('(pointer: coarse)')`). `?ligero=1` y
  `?ligero=0` lo fuerzan. Se decide una vez al abrir el mapa. En escritorio (memoria 8, ratón) no se activa.
- **Densidad de píxeles** máxima 1,5 (antes 2): el lienzo del teléfono pasa de 780 × 1568 a 585 × 1176 píxeles (−44 %).
  La resolución dinámica de siempre sigue bajando a 1,25 al mover la cámara si hace falta.
- **Árboles:** siempre la versión simple (cono del pino, copa elipsoidal de las demás especies), también de cerca. Del
  bosque sembrado desde la ortofoto queda uno de cada dos. Los árboles urbanos (jardín y calle, con los guayacanes del
  parque) quedan todos, en su sitio. El bosque es de relleno al azar: no hay árbol «ubicado» que se mueva.
- **Cercas:** no se arman y **ni se descargan** (`cercas-49.json`).
- **Fachadas a 400 m:** las ventanas, puertas y balcones del atlas se dibujan solo en las teselas a menos de 400 m de la
  cámara (`LIGERO_DISTANCIA_FACHADA`; en escritorio, 900 m). Más lejos, cada pared conserva el color de su paleta, liso.
  Se arman todas, como en escritorio, para que estén listas donde se acerque la cámara.
- **Tráfico y gente:** la mitad de autos (autopista y red del pueblo) y la mitad de gente a pie. Los puntos de reunión
  (plaza de mercado, centrales veredales) y los camperos de las centrales no cambian.
- **Mapa de sombras** de 2048 en vez de 4096 (de 64 a 16 MB en la GPU).

No cambia nada de lo ubicado: parque, catedral, Comfama, peaje, cantera, industrias, equipamientos, ríos, vías, veredas,
pines, fichas, la lista de lugares (T20) y el reposo a 10 fps (T16). No se tocó la carga de rasante ni el hilo de
calzada (T9).

## Teléfono emulado: antes y después

«Antes»: `movil-antes.json` es la segunda corrida (la de las capturas); la primera se cita donde la cifra es ruidosa.
«Después»: `movil-despues.json`, con fachadas a 400 m (versión final). La columna «sin fachadas» es la primera versión
de este modo, con las paredes siempre lisas (dos corridas). Se descartó a pedido del usuario: a nivel de calle el pueblo
quedaba de cajas lisas.

| | Antes | Después (fachadas a 400 m) | Sin fachadas (descartado) |
|---|---:|---:|---:|
| **Triángulos cargados** | 46,55 M | **13,90 M (−70 %)** | 13,24 M |
| Memoria de geometría | 378 MB | 361 MB (−5 %) | 297 MB |
| **Triángulos dibujados**, vista general (3d-01) | 5,91 M | 5,51 M (−7 %) | 5,51 M |
| · parque y catedral (3d-02) | 5,04 M | **2,13 M (−58 %)** | 2,12 M |
| · peaje El Trapiche (3d-04) | 4,01 M | **1,68 M (−58 %)** | 1,68 M |
| · cantera (3d-05) | 5,04 M | **2,04 M (−60 %)** | 2,04 M |
| · calle del parque (3d-08) | 7,44 M | **3,22 M (−57 %)** | 3,19 M |
| Llamadas de dibujo (general · parque · peaje · cantera · calle) | 345 · 221 · 237 · 202 · 335 | 347 · 197 · 224 · 190 · 314 | 348 · 195 · 220 · 190 · 310 |
| Montón JS, pico durante la carga | 1.061 · 1.156 MB | 1.070 MB (igual) | 749 · 838 MB (−28 %) |
| Montón JS ya cargado | 861 · 984 MB | 908 MB | 748 · 744 MB |
| Pico de los procesos de Chromium | 3.006 · 2.416 MB | 2.911 MB | 2.477 · 2.423 MB |
| Primer cuadro | 12,4 · 9,4 s | 9,4 s | 14,9 · 13,2 s |
| Listo | 47,4 · 46,9 s | 43,9 s | 39,5 · 45,2 s |
| Completo | 48,1 · 47,8 s | 44,6 s | 41,5 · 45,6 s |
| fps moviendo la cámara, general | 31,6 · 33,8 | 32,8 | 33,6 · 29,8 |
| fps moviendo la cámara, parque | 20,8 · 32,4 | 27,0 | 32,6 · 27,4 |
| fps en reposo, 25–35 s sin gestos | 10 | 10 | 10 |
| Errores de consola | 0 | 0 | 0 |

Por capa, en la calle del parque (3d-08): árboles de 3,83 M a 0,22 M triángulos dibujados y tráfico de 1,18 M a 0,63 M.
En la vista general los árboles ya iban en versión simple (de 1,27 M a 0,87 M). Ahí dominan las cintas de aceras, calzada y
ríos, que el modo ligero no toca. Detalle por capa en los JSON (`vistas › capas`).

**Lo que no bajó claramente:**

- **Memoria, con las fachadas a 400 m.** Armar las fachadas (64 MB de geometría y sus listas en JS mientras se arman)
  devuelve casi todo lo que el modo sin fachadas ahorraba en el montón JS: el pico vuelve a ~1,07 GB. Lo que se mantiene
  es el trabajo de la GPU: −70 % de triángulos cargados, −57 a −60 % dibujados de cerca, −44 % de píxeles y sombras a un
  cuarto. Si un teléfono se queda sin memoria (T17), lo siguiente sería armar las fachadas solo de las teselas cercanas, a
  medida que la cámara llega, en vez de todas al cargar.
- **Pico de los procesos de Chromium.** Sin fachadas bajó 18 % en una corrida y nada en la otra; con fachadas a 400 m,
  2.911 MB, dentro del rango de «antes». Ese pico lo dominan el proceso de la
  GPU (texturas: ortofoto, cielo, atlas) y lo que el navegador reserva al parsear los JSON grandes de la carga, que el modo
  ligero casi no cambia. Además, en este PC tiene ruido de cientos de MB entre corridas. Sin fachadas, el montón JS sí
  bajaba de forma constante (−28 a −29 % en el pico).
- **Primer cuadro.** Llega antes de que se armen árboles y fachadas, así que el modo ligero no lo adelanta. La
  diferencia está dentro del ruido.
- **Cuadros por segundo moviendo.** Con la GPU de escritorio no son representativos. En un teléfono, donde la GPU y el
  ancho de banda son el cuello, deberían notarse más: −44 % de píxeles, −57 a −60 % de triángulos de cerca y sombras a un
  cuarto. Queda para T17.

## Capturas

`capturas-movil-antes/` y `capturas-movil-despues/` (1170 × 2532): general, parque y catedral, peaje y calle del parque.

- De lejos (general, peaje) el mapa se ve casi igual. El monte, con la mitad de árboles, se ve algo más ralo.
- En el pueblo (parque y catedral) se reconocen el parque, la catedral, la plaza y las manzanas. Los tejados no cambian.
  Los árboles de patio son copas simples.
- **A nivel de calle (3d-08):** los edificios a menos de 400 m llevan sus ventanas y balcones. Los de más atrás
  quedan lisos con su color, y las copas del monte son simples. En la primera versión, sin fachadas, todo el pueblo
  quedaba de cajas lisas: por eso se pasó a 400 m.

## Escritorio: sin cambios

`escritorio-antes.json` y `escritorio-despues.json`, a 1600 × 900, densidad 1: `ligero = false`. Densidad, sombra
4096, 46,55 M triángulos cargados, triángulos dibujados y llamadas son **idénticos** en las 5 vistas (general 8,19 M /
544, parque 6,41 M / 286, peaje 5,32 M / 320, cantera 6,37 M / 284, calle 9,51 M / 514). Las capturas
(`capturas-escritorio-*`, [`comparar-escritorio.json`](comparar-escritorio.json)) difieren en 0,81 %, 0,71 %, 1,95 % y
0,64 % de los píxeles (más de 16 niveles). Son el agua animada del río, las nubes, el tráfico y los números del panel
`?perf`, como en T12 (0,1–1 %). A la vista son iguales.

## Comprobaciones

- `npm run build` (producción, con el comprobador de licencias) pasa. Los avisos de presupuesto CSS ya estaban.
- Sin errores de consola en las 4 corridas.

## Repetir

1. `ng build --configuration development --output-path dist/<nombre>` por la cola (`--min-ram-mb 2500`).
2. Por la cola, `--min-ram-mb 4000`, con el venv de `scripts/linea_base`:
   `python -I entregables/linea-base-mapas/t15-movil/medir_t15.py --dist dist/<nombre>/browser --modo movil|escritorio
   --salida <archivo>.json --capturas <carpeta>` (`--consulta ligero=0` para forzar el modo completo en el teléfono,
   `--freno 1` sin freno de CPU).
3. `python -I entregables/linea-base-mapas/t15-movil/comparar.py <carpeta antes> <carpeta después> --salida x.json`.
