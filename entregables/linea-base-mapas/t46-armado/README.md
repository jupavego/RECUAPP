# T46 · Armado de la escena por tramos (fase F9)

> **ALCANCE: T46 está INCOMPLETA.** El plan pedía hornear en teselas lo que hoy se arma al abrir y mover a Web Workers lo que quede,
> con el tiempo en teléfono emulado a la mitad o menos. Lo entregado es otra cosa: el armado **por tramos** (cede el hilo cada ~10 ms),
> que quita las tareas largas y mejora la respuesta al tacto pero **no baja el tiempo total** (queda en 21–24 s antes y después; la meta
> de «mitad o menos» ya la cumplía `main` frente a los ~53 s, que son de `?tiles=0`). **No se horneó nada más en teselas ni se usó ningún
> Worker**: jardines (`jardines-49.json`, ~650 KB), ríos, vías, árboles y equipamientos siguen armándose en el navegador. Razón técnica:
> no se llegó a medir ni intentar; lo que se ve en el perfil como más caro (terreno 1,7 s, ríos 1,2 s, equipamientos 1,0 s) usa objetos de
> three.js que un Worker no puede crear, así que habría que hornearlo en teselas, no moverlo. Falta: hornear jardines y ríos (palanca
> hacia los 4 MB de T45) y llevar a Workers lo que no usa three.js. `npm run test:rendimiento` no existe en este árbol.

Recua App · mapa 3D de Girardota. Medido el 17-dic-2026 en este PC (4 núcleos, **sin GPU real**: Chromium con render por software,
así que el tiempo por cuadro no es el de un teléfono), con el equipo muy cargado por otras sesiones (CPU 80–100 %) y con el vigilante,
la API en papel y los líderes de TRADINGBOT detenidos (con permiso del usuario) mientras corrían las compilaciones y mediciones; se
reiniciaron al terminar y quedaron corriendo (la captura no se tocó). Producción servida con las cabeceras (CSP) de `vercel.json`.
Teléfono emulado: 390 × 844 ×3, CPU ×4, «Fast 4G», modo ligero. **Estado: construido y medido en este árbol, sin commit ni push.**

## En pocas palabras

- **Los «~53 s» del plan son del modo `?tiles=0`** (hoy 53–59 s en teléfono emulado). Con teselas, que es lo normal desde T42,
  `main` ya abre en **20–27 s** (reloj de la página hasta «completo»): ya está por debajo de la mitad. T46 no lo bajó más: queda igual
  dentro del ruido del equipo (21–24 s antes y después).
- **Lo que sí cambió es que la página ya no se congela.** La tarea más larga del hilo principal bajó de **3,7–4,9 s a ~0,9 s**, no
  queda ninguna de más de 1 s (antes 4–5), el tiempo bloqueado (TBT) bajó de **15–20 s a 8,6–9,1 s** y el acuse al tocar (p90)
  de **3,2–12 s a 0,8–1,4 s**.
- **No se llegó a «responde al tacto» del todo:** ~1 s de acuse sigue siendo lento. Lo que queda son sobre todo los cuadros que
  se dibujan al cerrar cada etapa (en software ~1 s cada uno; en una GPU real serían mucho menos, pero no se pudo medir) y pasos
  que no se partieron.
- **Hornear más en teselas o pasar a Web Workers no se hizo**: con teselas lo pesado ya no es geometría que se decodifique sino
  construcción de capas con objetos de three.js (terreno, ríos, equipamientos), que un worker no puede crear. Lo que sí se podría
  mover a un worker (consultas de rasante de `despejarDeVias`, `teselar` de las cintas, `prepararVertices`) queda como siguiente paso.

## Antes y después (teléfono emulado, modo por defecto)

Corridas independientes, navegador nuevo y perfil vacío; «antes» = `main` en `1dc87062`.

| | antes (3 corridas + 1 con cámara fija) | después (3 corridas finales) |
|---|---:|---:|
| «Completo» (reloj de la página), s | 20,3 · 26,7 · 20,9 · 26,7 | 23,6 · 24,4 · 24,0 |
| Primer cuadro, s | 9,2 · 9,2 · 11,5 · 10,0 | 9,7 · 9,8 · 9,5 |
| Tarea más larga, ms | 4.315 · 4.444 · 3.709 · 4.874 | 919 · 947 · 919 |
| Tareas > 1 s | 4 · 5 · 4 · 5 | 0 · 0 · 0 |
| Bloqueo total (TBT) hasta «completo», s | 15,0 · 19,4 · 16,3 · 19,9 | 8,6 · 9,1 · 8,9 |
| Acuse al tocar, p90, ms | 5.282 · 4.150 · 12.167 · 3.223 | 1.420 · 843 · 1.395 |
| CPU del hilo hasta la vista inicial, s | 10,3 · 9,3 · 11,0 · 9,3 | 8,9 · 8,9 · 8,9 |
| Montón JS tras GC / pico de Chromium, MB | 257 / 1.100–1.230 | 262–270 / 1.160–1.185 |

Escritorio (1 corrida): tarea más larga 1.411 → 648 ms, TBT 6,9 → 3,0 s, completo 9,2 → 7,7 s.

Con `?tiles=0` (todo se arma en el navegador): 58,9 s «antes» y 65,5 s «después» de reloj (ruido: CPU igual, 21,4 s vs 21,5 s;
misma escena: 317 llamadas, 5.458.385 triángulos). Sin errores de consola después; antes sí salía el de `pintarResalte` con los toques.

**La escena no cambia:** escritorio 220 llamadas y 2.802.260 triángulos antes y después; comparación de capturas
(`comparar.py`, % de píxeles que cambian más de 24 niveles): inicial 1,15 %, general 1,26 %, parque 0,59 %, calle del parque 0,89 %
(nubes, agua, autos); **teléfono 0,01 %** (cámara fija). Capturas en `capturas/` (antes | después | diferencia ×4).

## Dónde se iba el tiempo (línea base, teléfono, `?perf` + tareas largas)

| Tarea larga (ms) | Etapa | Causa |
|---:|---|---|
| 4.315 | terreno (construir) | malla fina, cavidades, vértices por vereda, teselas, sombra, proxy, cantera: todo síncrono |
| 3.108 | equipamientos (ubicar) | `despejarDeVias`: 121 consultas por intento a la rasante |
| 1.655 | cauces | `construirCauces` entero + `teselar` de las cintas |
| 1.199 | equipamientos (modelos) + tanques | pasos encadenados sin ceder el hilo |

Perfil de CPU (`perfil-antes.json` / `perfil-despues.json`, compilación de desarrollo): `consultar` (rasante) 1,0 s, `factorDetalle`
0,7 s (leía `clientHeight`: obligaba a recalcular el diseño de la página), `prepararVertices` 0,8 s, `teselar` 1,0 s. El perfil
total pasó de 34,9 a 32,2 s de muestras.

## Qué cambió en el código

- `utils/ceder.ts` (nuevo): `cedente()` cede el hilo cada ~10 ms dentro de bucles largos.
- `capas/relieve.ts`: `construirTerreno`, `cavidades`, `prepararVertices` y la cantera por tramos (la tarea de 4,3 s).
  `pintarResalte` ya no falla si llega antes de pintar el terreno.
- `capas/equipamientos.ts`: `despejarDeVias` por tramos y con salida temprana (`despejada`: se detiene en el primer punto que no
  cumple; mismo resultado, muchas menos consultas); la colocación cede por tiempo.
- `capas/agua.ts` y `utils/teselas-cintas.ts`: `construirCauces` por tramos; `teselar` es ahora un generador y hay
  `teselarPorTramos` (`teselar` de siempre da lo mismo).
- `capas/camara.ts`: `factorDetalle()` usa `renderer.getSize` en vez de `clientHeight`.
- `pages/mapa3d/mapa3d.component.ts`: `construir` es asíncrono y las capas encadenadas ceden el hilo entre pasos.

## Cómo se midió (`medir_t46.py`)

Tareas largas con `PerformanceObserver('longtask')`; respuesta al tacto con un toque real por CDP (`Input.dispatchTouchEvent`) cada
~0,7 s desde el segundo 3 (acuse del navegador y retraso del primer `pointerdown` en la página); etapas de `?perf` (T40). Perfil:
`perfil_t46.py`. Resumen: `resumen.py`, `estaciones.py` (qué etapa contiene cada tarea larga), `comparar.py`. Todo por la cola de
TRADINGBOT; las corridas están en `*.json`.

Los toques de la prueba mueven la cámara (el mapa los recibe); por eso la captura del teléfono se toma tras fijarla.

## Sin comprobar / pendiente

- Un teléfono real y una GPU real: el ~1 s de los cuadros de cierre de etapa y la compilación de sombreadores (`setProgram`, 1,2 s de
  `onFirstUse` en el perfil) son de render por software.
- `npm test` y la compilación con `npm run build` completa (se usó `ng build`; el `prebuild` no corrió). Sí se comprobó que
  producción con las cabeceras de `vercel.json` no da ningún mensaje de consola, en el modo por defecto y en `?tiles=0`.
- Conducción, año y noche no se repitieron; no cambió código de esas rutas.
- Siguiente paso: mover a un worker lo que no usa three.js (`despejarDeVias`, `teselar` de cintas, `prepararVertices`) y partir
  `drapearPrecalculado`, los modelos de equipamientos/industrias y los tanques; medir el efecto de los cuadros de etapa con GPU.
- No se tocó `public/data` ni las teselas: no hay archivos nuevos para Git LFS.
