# T47 · Presupuesto automático según el equipo — informe

Rama `claude/hungry-hellman-f23f5d` (sin unir a main, sin push). Commits: `b8596bb7` (perfiles y ajuste), `5a40818f` (el ajuste decide con el percentil 70), `6aba60e5` (`?ajuste=1` para medirlo con `?perf`).

## Lo que NO se cumple del «listo cuando»

> «Tres perfiles calibrados con teléfonos reales y un ajuste en marcha que mantiene 30 cuadros al mover la cámara.»

1. **«Calibrados con teléfonos reales»: NO.** No hay ninguna medición en un teléfono real. T17 se cerró el 15-dic sin ellas y T47 no las pudo suplir. Los umbrales del perfil `bajo` (memoria ≤ 2 GB, `MAX_TEXTURE_SIZE` ≤ 4096, lista de GPU modestas Mali/Adreno/PowerVR/VideoCore/SwiftShader) salen de conocimiento general, **no están calibrados ni verificados en equipos reales**. Todo lo medido es un Chromium de escritorio (GTX 750 Ti vía ANGLE) con teléfono emulado (390×844 ×3, táctil, memoria 4 GB, CPU frenada ×4 y ×8).
2. **«Mantiene 30 cuadros»: NO demostrado.** El ajuste actúa (sube escalones 3–4 bajo CPU ×8 y en la página real en 4200, donde llegó al escalón 4 con ratio 0,75), pero en la emulación no mejora de forma consistente los cuadros: con CPU ×8, `movil-medio` con ajuste frente a sin ajuste dio 26,9 vs 31,9 ms (01-general, mejor), 43,9 vs 20,5 ms (02-parque, peor) y 23,3 vs 32,1 ms (08-calle, mejor). Entre corridas la CPU ajena del equipo varió entre 30 y 50 % (la captura de TRADINGBOT y otras sesiones), así que la comparación es ruidosa y no permite afirmar que sostiene 30 cuadros. Con CPU ×4 el perfil medio ya queda cerca (p50 18–32 ms; 2–33 % de cuadros por encima de 36 ms según la vista).
3. **Primera medición con el ajuste inválida:** el ajuste nunca actuó porque `?perf` enciende `ritmoPleno`, que lo apaga. Esas corridas se conservan como `resultados-ajuste-no-ejercitado.json`; valen solo como medida de los perfiles sin ajuste. Se añadió `?ajuste=1` para forzarlo al medir.
4. **T49 sobre el commit final (`527d8b5e`, solo `movil/teselas`, `despues-t49-solo-movil-teselas.json`):** el rojo de `cpu_p99_ms` **no se repite** (10,2 → 9,8 ms, ok): era ruido. Aparecen dos rojos de conteo de geometrías (`02-parque-catedral` 328 → 351 y `08-calle-parque` 513 → 536), sin efecto en tiempos ni memoria; el mismo contador osciló entre corridas (343/529 en `b8596bb7`, ok en `5a40818f`) y también se movió en el código sin tocar de «antes», y **la misma medición sobre el código previo a T47 (`1d26e21a`) da el mismo rojo** (349 y 534 geometrías; `t49-solo-movil-teselas-codigo-previo-1d26e21a.json`): es deriva de la línea base de `main`, no de T47. La corrida completa (`despues-t49.json`) midió `5a40818f`; `6aba60e5` solo añade una bandera inactiva por defecto.
5. **No verificado:** memoria de GPU real; Safari/Firefox (no exponen `deviceMemory`; una GPU Apple no se clasifica como `bajo`); KTX2/ETC1S **no se adoptó** (ver abajo); el efecto visual de `bajo` sobre fotos de teléfono real.

## Qué se hizo

- Tres perfiles (`utils/perfil-equipo.ts`): `alto` (escritorio), `medio` (= el antiguo modo ligero, sin cambios) y `bajo`. Cada uno fija: `errorTarget` y tope de caché de teselas (los dos números del cargador), tamaño del mapa de sombra, densidad de píxeles máxima, suavizado, ancho de la textura del terreno, resolución del terreno y la foto, distancia de fachadas, densidad de tráfico y de bosque. `?perfil=alto|medio|bajo` lo fuerza; `?ligero=1|0` sigue funcionando; si el contexto WebGL se perdió en la sesión, abre en `bajo`.
- Ajuste en marcha (`utils/ajuste-cuadros.ts`): mide los intervalos entre cuadros solo mientras la cámara se mueve (ventana de 24); si el percentil 70 supera 36 ms sube un escalón y tras 5 ventanas holgadas baja uno. Escalones: 1 densidad de píxeles 1; 2 `errorTarget` ×1,6; 3 sombra sin repintar mientras se mueve (máx. 2 s); 4 densidad 0,75. No actúa en modo fotografía ni con `ritmoPleno`. `?ajuste=0` lo apaga.
- En `bajo` la textura del terreno pasa de 3072 a 2048 px: de 60,5 MB a 26,9 MB (−56 %) **sin descarga adicional** (es el lienzo donde se pintan las teselas de foto). Es la alternativa adoptada a KTX2/ETC1S de la nota de la ficha, que sigue sin adoptarse (2,7× el tamaño de AVIF, ≈ +0,3 MB en la primera visita) porque el grueso de esa memoria era este lienzo y no las texturas de foto.
- Pruebas: `npm run test:perfiles` (7/7).

## Cifras

### T49 (`npm run test:rendimiento -- -Perfil rapido`, medianas de 3 corridas contra `linea-base.json`, que no se tocó)

| | ok | mejor | amarillo | rojo |
|---|---|---|---|---|
| Antes (`1d26e21a`, `antes-t49.json`) | 112 | 3 | 2 | 1 |
| Después (código `5a40818f`, `despues-t49.json`) | 116 | 1 | 0 | 1 |

- **Rojo de «antes»:** `escritorio/teselas 08-calle-parque.geometrias` 1065 → 1092 (y amarillos en `05-cantera` y `07-noche-cabecera`): contador de geometrías del mapa de escritorio con el código de `main` sin tocar; es deriva de la línea base, no de T47 (T47 no cambia nada del escritorio por defecto).
- **Rojo de «después»:** `movil/teselas 01-general.cpu_p99_ms` 10,2 → 16,5 ms; al repetirlo solo en esa configuración dio 9,8 ms (ok): ruido. Ver punto 4 para los conteos de geometrías.
- Sin regresiones de tiempo, memoria ni descarga atribuibles; no hay avisos. Descarga de la primera visita sin cambios (el perfil `bajo` no descarga más).

### Perfiles (`resultados.json`, `medir_t47.py`; 14 s de cámara en círculo por vista; emulación, ruidosa)

| config | textura terreno | caché (uso/tope) | sombra | montón JS | pico Chromium | «completo» |
|---|---|---|---|---|---|---|
| escritorio-alto | 60,5 MB | 63,5/256 MB | 4096 | 367 MB | 1754 MB | 4,6 s |
| movil-medio (CPU×4) | 60,5 MB | 45,6/112 MB | 2048 | 313 MB | 1503 MB | 9,7 s |
| movil-bajo (CPU×4) | **26,9 MB** | 48,3/**80** MB | 1024 | 313 MB | 1334 MB | 10,1 s |

Cuadros al mover (p50 por vista 01/02/08, ms): escritorio 16,7/16,7/17,3 (≈60 fps); medio ×4 con ajuste 18,5/21,0/31,9 (sin ajuste 17,8/18,5/22,3); bajo ×4 con ajuste 17,9/26,4/20,7 (sin ajuste 18,2/18,7/20,8). El perfil `bajo` ahorra memoria (textura −56 %, pico de Chromium −11 %) pero en esta emulación, limitada por CPU, no gana cuadros frente a `medio`: su valor esperado está en GPU/memoria de teléfonos modestos, que aquí no se pudo medir.

## Archivos

`medir_t47.py` (mide perfiles), `resultados.json`, `resultados-ajuste-no-ejercitado.json`, `antes-t49.json`, `despues-t49.json`, `despues-t49.log.txt`, `capturas/` (medio vs bajo).

## Pendiente para cerrar de verdad T47

Medir y calibrar en 2–3 teléfonos reales (gama baja, media y alta; con `?perf`), ajustar los umbrales de `elegirPerfil` y los escalones con esos datos, y actualizar la línea base de geometrías de `movil/teselas` (deriva previa a T47; no se tocó `linea-base.json`).
