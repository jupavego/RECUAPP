# T16 · El mapa 3D descansa cuando nadie lo toca

Medido el 14-dic-2026 en este PC (Chromium 1148 sin interfaz, 1600 × 900, GPU por ANGLE/D3D11), todo por la cola de
TRADINGBOT. «Antes» = `main` en a05e0b47 (con T10, T13 y T39); «después» = esta rama. Compilaciones de desarrollo
(`ng build --configuration development`), servidas en el puerto 4292.

## Resultado

| | Antes | Después |
|---|---:|---:|
| Cuadros por segundo, 3–13 s tras el último gesto | 30,0 | 30,0 |
| **Cuadros por segundo en reposo (25–45 s sin gestos)** | 29,8 | **10,0** |
| **CPU en reposo, total Chromium (% de un núcleo)** | 76,1 | **48,2** (−37 %) |
| · proceso de la pestaña | 46,8 | 30,3 |
| · proceso de la GPU | 27,9 | 17,1 |
| Primer cuadro tras mover el ratón en reposo (5 pruebas) | 1,5–18,7 ms | **1,1–1,4 ms** |
| Cuadros en el segundo siguiente al gesto | 30 | 57–58 |
| **Cuadros en 5 s con la pestaña oculta** | 163 | **0** |
| Agua del río (`offset.y` por segundo; esperado 0,6) en reposo · en uso | 0,601 · 0,601 | 0,600 · 0,600 |
| Reloj de los pájaros (s por segundo) en reposo · en uso | 1,001 · 1,001 | 1,000 · 0,999 |
| Modo fotografía, reposo 25–35 s | 30 fps | 30 fps (no baja) |
| `ritmoPleno = true` (= `?ritmo=pleno`), reposo 25–35 s | 30 fps | 30 fps (no baja) |
| `?perf`, reposo 25–35 s | 30 fps | 30 fps (no baja) |
| Errores de consola · pico de memoria de Chromium | 0 · 3,45 GB | 0 · 3,40 GB |

Datos crudos en `antes.json` y `despues.json`. La CPU es la de los procesos de Chromium (psutil), en este PC con la
captura de TRADINGBOT corriendo al lado: las cifras tienen ruido de unos puntos. No baja a un tercio porque el
compositor y `requestAnimationFrame` siguen latiendo a 60 Hz (cada latido sin dibujo cuesta poco, pero no cero) y
porque el sombreado de cada cuadro dibujado no cambia. En un teléfono o un portátil con batería la diferencia de
la GPU es la que más se nota.

Los 30 cuadros del «antes» en el segundo tras el gesto tienen una explicación probable, que no se comprobó: el ratón
quedaba sobre un elemento encima del lienzo y el mapa no lo contaba como uso. Ahora cualquier gesto en la página cuenta
(ver abajo) y el mapa sube a 60.

## Qué cambió (solo el bucle de dibujo y la detección de actividad, en `mapa3d.component.ts`)

- **Reposo a 10 cuadros por segundo.** El ritmo era 60 en uso y 30 tras un segundo quieto. Ahora, tras 20 s
  (`REPOSO_MS`) sin gestos ni movimiento de cámara, baja a 10 (`REPOSO_FPS`).
- **Actividad.** Ya contaban la cámara que se mueve, un vuelo, la conducción, el hover del lienzo, la rueda y las
  transiciones de la hora del día. Se añade un oyente en captura sobre `document` para `pointerdown`, `pointermove`,
  `wheel`, `keydown` y `touchstart`. Así cuenta también lo que se toca fuera del lienzo: paneles de capas, buscador,
  botones y teclado. Si el mapa estaba en reposo, el oyente adelanta el próximo cuadro al siguiente refresco de pantalla
  (`proximoCuadro = 0`). No hay que esperar el turno de 100 ms: el primer cuadro sale en ~1 ms.
- **Pestaña oculta.** `document.hidden` corta el dibujo, igual que el lienzo fuera de la vista. Los navegadores ya
  frenan `requestAnimationFrame` en pestañas ocultas, pero no todos ni siempre. Chromium sin interfaz, por ejemplo,
  siguió dibujando 163 cuadros en 5 s. La prueba fuerza `document.hidden` y dispara `visibilitychange`, porque sin
  interfaz no se puede ocultar de verdad una pestaña.
- **Paso de animación.** El tope de `dt` era 0,1 s. Ahora es `max(0,1, 1,5 × intervalo)`, o sea 0,15 s en reposo y
  0,1 s en los demás casos. A 10 cuadros por segundo los cuadros llegan cada 100–117 ms; con el tope viejo, agua,
  nubes, pájaros y niebla habrían ido algo más lentos. Medido: el agua avanza 0,600 por segundo en reposo y en uso.
- **Casos de ritmo pleno** (no bajan de 30):
  - Modo fotografía, para capturas y grabaciones de pantalla.
  - Vuelos y recorridos de cámara: mueven la cámara y cuentan como actividad.
  - Conducción.
  - Bandera explícita `ritmoPleno`. Se enciende con `?ritmo=pleno`, con `?perf` o `?capas`, o desde la consola
    (`ng.getComponent(document.querySelector('app-mapa3d')).ritmoPleno = true`).
- **Grabadores de video.** Los de `video-alcaldes` y `video-territorio` (receptor en el puerto 9979) no se afectan:
  detienen el bucle, usan un reloj virtual y llaman a `renderizar()` ellos mismos.

## Cómo se ve a 10 cuadros por segundo

Las animaciones van por tiempo, no por cuadro: la velocidad del agua y de los pájaros es la misma en reposo y en uso,
como muestra la tabla. Son de movimiento lento visto de lejos (corriente del río, nubes, bancos de niebla, bandada a
varios cientos de metros), y a 10 cuadros por segundo siguen continuas, sin saltos ni frenazos. Al volver de una
pausa el paso tiene tope, así que tampoco hay saltos. Si de cerca se nota «a saltos» la bandada o el tráfico, basta
con subir `REPOSO_FPS` a 15. Lo más fino de juzgar es la fluidez vista por una persona: no se grabó video para revisarla.

## Pendiente que se vio de paso (no se tocó)

`ajustarResolucion` promedia el tiempo entre cuadros. En reposo ese promedio sube a ~100 ms (ya subía a 33 ms con el
reposo de 30). En pantallas de alta densidad (`ratioMax > 1,25`) el primer arrastre tras el reposo baja la resolución
aunque la GPU dé abasto, y la recupera 250 ms después de soltar. Pasaba igual antes de T16.

## Repetir

1. `ng build --configuration development --output-path dist/<nombre>` del estado a medir, por la cola
   (`--min-ram-mb 2500`).
2. Por la cola, `--min-ram-mb 3500` (Chromium llega a ~3,4 GB), con el venv de `scripts/linea_base`:
   `python -I entregables/linea-base-mapas/t16-reposo/medir_t16.py --dist dist/<nombre>/browser --salida <archivo>.json`.
   Tarda unos 5 min.
