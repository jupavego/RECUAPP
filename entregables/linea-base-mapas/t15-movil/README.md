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
- **Fachadas lisas:** no se arma la malla de ventanas, puertas y balcones del atlas. Cada pared conserva el color de su
  paleta. Los puntos de luz de las casas por la noche siguen.
- **Tráfico y gente:** la mitad de autos (autopista y red del pueblo) y la mitad de gente a pie. Los puntos de reunión
  (plaza de mercado, centrales veredales) y los camperos de las centrales no cambian.
- **Mapa de sombras** de 2048 en vez de 4096 (de 64 a 16 MB en la GPU).

No cambia nada de lo ubicado: parque, catedral, Comfama, peaje, cantera, industrias, equipamientos, ríos, vías, veredas,
pines, fichas, la lista de lugares (T20) y el reposo a 10 fps (T16). No se tocó la carga de rasante ni el hilo de
calzada (T9).

## Teléfono emulado: antes y después

`movil-antes.json` y `movil-despues.json` son la segunda corrida (la de las capturas). La primera se cita donde la cifra es
ruidosa.

| | Antes | Después | Cambio |
|---|---:|---:|---:|
| **Triángulos cargados** | 46,55 M | **13,24 M** | **−72 %** |
| Memoria de geometría | 378 MB | 297 MB | −21 % |
| **Triángulos dibujados**, vista general (3d-01) | 5,91 M | 5,51 M | −7 % |
| · parque y catedral (3d-02) | 5,04 M | **2,12 M** | −58 % |
| · peaje El Trapiche (3d-04) | 4,01 M | **1,68 M** | −58 % |
| · cantera (3d-05) | 5,04 M | **2,04 M** | −60 % |
| · calle del parque (3d-08) | 7,44 M | **3,19 M** | −57 % |
| Llamadas de dibujo (general · parque · peaje · cantera · calle) | 345 · 221 · 237 · 202 · 335 | 348 · 195 · 220 · 190 · 310 | −0 a −12 % |
| **Montón JS, pico durante la carga** (1.ª corrida · 2.ª) | 1.061 · 1.156 MB | **749 · 838 MB** | **−29 % · −28 %** |
| Montón JS ya cargado (1.ª · 2.ª) | 861 · 984 MB | 748 · 744 MB | −13 % · −24 % |
| Pico de los procesos de Chromium (1.ª · 2.ª) | 3.006 · 2.416 MB | 2.477 · 2.423 MB | −18 % · 0 % |
| Primer cuadro (1.ª · 2.ª) | 12,4 · 9,4 s | 14,9 · 13,2 s | ruido |
| Listo (1.ª · 2.ª) | 47,4 · 46,9 s | 39,5 · 45,2 s | −17 % · −4 % |
| Completo (1.ª · 2.ª) | 48,1 · 47,8 s | 41,5 · 45,6 s | −14 % · −5 % |
| fps moviendo la cámara, general (1.ª · 2.ª) | 31,6 · 33,8 | 33,6 · 29,8 | ruido (GPU del PC) |
| fps moviendo la cámara, parque (1.ª · 2.ª) | 20,8 · 32,4 | 32,6 · 27,4 | ruido (GPU del PC) |
| fps en reposo, 25–35 s sin gestos | 10 | 10 | igual (T16) |
| Errores de consola | 0 | 0 | |

Por capa, en la calle del parque (3d-08): árboles de 3,83 M a 0,22 M triángulos dibujados y tráfico de 1,18 M a 0,63 M.
En la vista general los árboles ya iban en versión simple (de 1,27 M a 0,87 M). Ahí dominan las cintas de aceras, calzada y
ríos, que el modo ligero no toca. Detalle por capa en los JSON (`vistas › capas`).

**Lo que no bajó claramente:**

- **Pico de los procesos de Chromium.** Bajó 18 % en una corrida y nada en la otra. Ese pico lo dominan el proceso de la
  GPU (texturas: ortofoto, cielo, atlas) y lo que el navegador reserva al parsear los JSON grandes de la carga, que el modo
  ligero casi no cambia. Además, en este PC tiene ruido de cientos de MB entre corridas. El montón JS sí baja de forma
  constante (−28 a −29 % en el pico).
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
- **A nivel de calle (3d-08) es donde más se nota:** los edificios quedan como cajas lisas, de tonos apagados, sin
  ventanas ni balcones, y las copas del monte son simples. Es el compromiso de este modo. Si se quiere más detalle
  en el teléfono, la opción más barata es armar fachadas solo a menos de ~400 m (hoy 900 m), lo que costaría parte de
  la memoria de geometría ahorrada.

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
