# T49 · Prueba de rendimiento del mapa 3D (fase F9)

Una orden mide el mapa 3D de Recua App en el navegador, lo compara con la línea base guardada de `main` y marca en **rojo**
lo que empeoró. Reúne en `medir_rendimiento.py` lo que T40–T46 medían con scripts sueltos. Solo necesita `playwright` y `psutil`
(el venv de `scripts/linea_base`, ver su README).

## Cómo correrlo

```powershell
npm run test:rendimiento                          # compila, mide (3 corridas × 4 configuraciones) e informa
npm run test:rendimiento -- -Perfil rapido        # solo modo por defecto, escritorio y teléfono
npm run test:rendimiento -- -SinCompilar          # reutiliza dist/t49 (ya compilado)
npm run test:rendimiento -- -Solo movil/teselas   # una sola configuración
```

`correr.ps1` manda todo por la **cola de TRADINGBOT** (compilación 2 GB, medición 2,5 GB; un trabajo a la vez, prioridad IDLE) y
devuelve código 1 si hay rojos. Informe en consola (rojo/amarillo/verde) y en `corridas/ultimo-informe.html` y `.json`
(`corridas/` no va al repositorio). Si el trabajo dura más de 2 min, lánzalo en segundo plano y no lo mates.

| | tarda | RAM |
|---|---|---|
| compilar | ~1 min | 2 GB |
| `-Perfil rapido`, 3 corridas | ~11 min | pico de Chromium 1,5–2 GB (hay que tener ~2,5 GB libres al empezar) |
| completo, 3 corridas | ~35 min | pico 2,3 GB (`tiles0`) |

El guardián de memoria mata el navegador si la RAM libre baja de 1 GB (para no dañar la captura de TRADINGBOT): esa corrida se
descarta, se espera y se repite (hasta 3 intentos).

## Qué mide

Navegador nuevo y perfil vacío por corrida; compilación de producción servida en 127.0.0.1 **con las cabeceras (CSP) de
`vercel.json`**. Escritorio 1600 × 900; teléfono emulado 390 × 844 ×3, táctil, deviceMemory 4 (modo ligero), CPU ×4, «Fast 4G».
Cuatro configuraciones: `escritorio|movil` × `teselas` (por defecto) | `tiles0` (`?tiles=0`).

- **Carga:** primer cuadro, listo y completo (reloj de la página), descarga (MB y peticiones), tarea más larga y TBT, CPU del hilo
  principal hasta «completo», acuse y retraso al tocar (teléfono), montón JS tras GC, pico de Chromium.
- **Por vista fija de T25** (`scripts/linea_base/camaras.json`; 8 en escritorio, 3 en teléfono): tiempo de CPU por cuadro con
  `performance.now()` alrededor de `renderer.render` (no `requestAnimationFrame`, que no baja de 16,7 ms), percentiles
  50/90/95/99, el cuadro con `gl.finish()` (incluye la GPU), triángulos, llamadas y geometrías.
- **Entorno:** carga de CPU propia y **ajena**, RAM libre mínima y el renderizador GL. Va en cada informe.

No mide la memoria de la GPU (el navegador no la expone) ni el cuadro real del bucle de la app (con su interfaz): mide el costo de
dibujar la escena.

## Cuánto varía una misma versión (medido el 17-dic-2026)

Misma compilación (`main` 16212a04), 5 corridas (3 en `tiles0`), con el equipo cargado por otras sesiones (CPU ajena 31–61 % de
media, picos de 83 %). Dispersión = rango / mediana (sin los dos extremos con 5 corridas):

| métrica | escritorio | teléfono |
|---|---|---|
| triángulos, llamadas, descarga, peticiones | 0–0,5 % (determinista) | igual |
| CPU del hilo hasta «completo» | 15 % | 6 % |
| «completo» (reloj de la página) | 6 %, **pero una corrida de 5 salió +60 %** | 9 %, una de 5 salió +45 % |
| primer cuadro | 20–25 % | 3 % (una corrida de 5: ×2) |
| CPU por cuadro p50/p90/p99 | 6–40 % (p99 es lo más ruidoso) | 7–30 % |
| acuse al tocar p90 | — | 31 % (rango completo 66 %) |
| montón tras GC | 0,3 % | 4 % |
| pico de Chromium | 15 % | 4 % |

Conclusiones: lo determinista se vigila con umbral estrecho (1 %); los tiempos de reloj tienen **colas malas** por lo que corra en
el equipo, por eso se comparan **medianas de 3 corridas** y solo se pone rojo si además **la mejor de las 3 corridas nuevas también
queda peor** que la mediana de la base. Una corrida suelta nunca pinta rojo.

**Validación (misma versión, otra sesión):** tres corridas de `-Perfil rapido` contra la base dieron un falso rojo en p90/p95/p99 del
teléfono (+27 %, con la mediana p50 idéntica) porque las colas dependen de lo que corra en el equipo durante los 90 cuadros; por eso
esas tres percentiles tienen piso de 40 % (p50 sigue en 25 %). Con ese piso la misma versión sale sin rojo ni amarillo, y un empeoramiento
inventado (+25 % triángulos, +40 % CPU del hilo, +1,5 MB, +30 % «completo») sale en rojo.

## Reglas de rojo

Para cada métrica (menor es mejor): `umbral = máx(piso de la métrica, 2 × dispersión medida en la base)`, con pisos entre 1 % (triángulos,
descarga) y 30 % (tareas largas, acuse al tocar), definidos en `regla()`.

- **ROJO**: la mediana nueva pasa `base + umbral` **y** las 3 corridas nuevas quedan por encima de la mediana de la base.
- **AMARILLO**: la mediana pasa pero alguna corrida no (probable ruido: repetir), o la configuración **no es comparable** (ver abajo).
- Verde/gris: igual o mejor.

**Lo que no es comparable lo dice el informe, no lo esconde:** si el renderizador GL es distinto al de la base (la base se midió con
`NVIDIA GeForce GTX 750 Ti` por ANGLE/D3D11), o si la CPU ajena media pasa de 75 %, los tiempos y memorias pasan a amarillo con la
causa; triángulos y descarga siguen valiendo (no dependen del equipo). Otro PC u otra GPU: hay que crear su propia línea base.
Cifras de teléfono = escritorio con CPU ×4 y red limitada, **no** un teléfono real. Límite práctico: un empeoramiento de tiempos
menor que ~20–30 % en «completo» o ~25 % en cuadros no se distingue del ruido de este equipo; la CPU del hilo (más estable, 6–15 %)
y los triángulos, llamadas y descarga sí detectan cambios chicos.

## Actualizar la línea base a propósito

Cuando una mejora (o un cambio aceptado) cambia las cifras, **a mano y con motivo**; la base anterior queda en `historial`:

```powershell
npm run test:rendimiento -- -GuardarBase -Motivo "T50: teselas más finas; +0,3 MB de descarga, -20 % de CPU"
```

Mide con 3 corridas (para una base más firme: `python -I medir_rendimiento.py --dist dist/t49/browser --estudio-ruido 5 --solo <cfg>`
y luego `--desde-estudio corridas/estudio-ruido-<cfg>.json --guardar-base --motivo "..."`). Se versiona `linea-base.json` con el commit
y el motivo; sin `--motivo` no guarda. Se reemplaza solo lo medido (`-Solo` actualiza una configuración).

## Archivos

`medir_rendimiento.py` (medición, comparación, informe) · `correr.ps1` (compilar + cola + código de salida) · `linea-base.json`
(medianas, valores de cada corrida y entorno, por configuración) · `corridas/` (no versionado: informes y estudios de ruido).
Nota: `npm run build` regenera `public/_headers` con otros fines de línea; no es un cambio real.
