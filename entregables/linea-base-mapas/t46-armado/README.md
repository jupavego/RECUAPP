# T46 · Armado de la escena por tramos (fase F9)

# T46 · Armado del mapa 3D: por tramos, y jardines y ríos horneados en teselas

**Meta del plan: se cumple en la base real, pero no por T46.** «Tiempo en teléfono emulado a la mitad o menos»: los ~53 s eran de `?tiles=0`;
`main` con teselas ya abría en 24,3 s («completo», T49 con GPU real). Con jardines y ríos horneados baja a **13,7 s** (−44 %, no llega a la
mitad de 24 s). «Responde al tacto mientras carga»: parcial. Con T46 la tarea más larga del hilo principal cayó de ~4,4 s a ~0,9 s y el acuse
al tocar (p90) de 3–12 s a ~1–3 s (software, PC cargado), pero ~1 s de acuse sigue siendo lento.

| | Qué | Antes (`main`, T49 `linea-base.json`) | Después | Notas |
|---|---|---:|---:|---|
| **Horneado** | **Jardines** (desde nivel 3) y **ríos** (agua, orilla, soterrado; lagos no) | | | |
| | Descarga primera visita, escritorio / teléfono | 6,91 / 6,57 MB | **6,36 / 6,02 MB** | sin `jardines-49.json` (650 KB) |
| | «Completo», teléfono (GPU real) | 24,3 s | **13,7 s** | mi medidor (software, PC cargado): 24 → 16,2 y 25,3 s: ruido alto |
| | CPU hilo, teléfono / escritorio | 8,13 / 6,62 s | **6,48 / 6,8 s** | |
| | Bloqueo total (TBT), teléfono | 9,22 s | 5,24 s | |
| | Heap tras GC | 257–266 MB | 185 MB | |
| | Vista general (T44) | 2,62 M tri · 199 llamadas | **1,08 M · 152** | cumple ≤ 3 M y < 300 |
| | Vistas de cerca: llamadas de dibujo | 281 · 307 · 289 · 511 | **310 · 371 · 319 · 580** | **ROJO (+10…+13 %)**: cada tesela suma 3–4 mallas de ríos y 1 de jardines |
| | Cuadro GL p50 de cerca (calle del parque, noche) | 19 · 4 ms | 24,7 · 6,3 ms | **ROJO** en 3 de 7 vistas; consecuencia de las llamadas extra |
| | Teselas en disco (Git LFS) | 210,5 MB, 1.189 archivos | **237,4 MB**, 1.179 nuevos y 1.181 reemplazados | +26,9 MB: **no se ha hecho commit de ellas** |
| **No horneado** | Vías, calzada, aceras, edificios, fachadas, árboles | ya horneados (T41) | | |
| | Equipamientos (ubicar, modelos), tanques, industrias, rótulos | ~7–9 s de CPU de armado en el teléfono (despejar, modelos) | sin cambio | usan geometría de three.js (`modelarEquipamiento`) y puntos de la base de datos: horneado = otro generador; **tarea siguiente** |
| | Rutas/tráfico, efectos (nubes, niebla, pájaros) | tráfico ya bajo demanda (T42) | sin cambio | dependen del tiempo y de la cámara: no se hornean |
| | Terreno y rasante | T43 | sin cambio | |
| **Workers** | Nada se movió | | | three.js no corre en Worker. Lo que sí es cálculo de arreglos (`despejada` de equipamientos, `prepararVertices`, `teselar` de cintas) quedó **por tramos de 10 ms en el hilo principal**, no en Worker: ganó respuesta al tacto, no tiempo total |

Rojos y amarillos de `npm run test:rendimiento` tal cual (3 corridas, T49, GPU real): **teselas escritorio/teléfono: rojos solo en llamadas, geometrías y
cuadro GL de las vistas de cerca**; mejores: descarga, heap, completo/listo/CPU/TBT del teléfono, triángulos y llamadas de la vista general.
`tiles0` salió rojo en tiempos (+40 %): ese camino no usa el código nuevo, así que el equipo estaba cargado. El informe completo queda en
`entregables/linea-base-mapas/t49-rendimiento/corridas/ultimo-informe.html`. Advertencia que sigue en consola con escritorio: «cambió
«equipamientos» después del precálculo de industrias» (`anios.json` desactualizado respecto de `main`; no es de T46).

**Qué cambió:** ver abajo «Qué cambió en el código» (armado por tramos, T46 fase 1) y: `scripts/hornear_teselas.mjs` (grupos `jardines` y `ríos`; el nivel 3 y
las hojas llevan jardines; los lagos quedan fuera), `capas/teselas3d.ts` (materiales de jardines y agua), `capas/agua.ts` (`construirCauces(d, horneado)`:
con teselas solo arma `rios`, eje del agua, confluencias y lagos; los halos se arman 1,5 s tras «completo» o al tocar un río), `mapa3d.component.ts`.
Comprobado con `comprobar_rios.py`: 187 ríos seleccionables, eje con 143.428 puntos, halos armados tras la carga y selección de un río con su halo,
agua con sombreador del Río Medellín, 0 errores de consola. Capturas: escritorio frente a `?tiles=0` con el mismo build: de cerca 4,6–5,4 % de píxeles
distintos (T41 dio 4–7 %), vista general 34 % (nubes y árboles lejanos; los ríos se ven igual, algo más finos en el nivel 1).

**Cómo reproducirlo** (todo pesado por la cola de TRADINGBOT; el volcado y el horneado piden ~3 y ~4 GB libres, hubo que pausar vigilante, API y líderes
de TRADINGBOT con permiso del usuario; la captura no se tocó y se reiniciaron al terminar):
`ng build --output-path dist-volcar` → `python -I scripts/t41_volcar.py --dist dist-volcar/browser --salida entregables/linea-base-mapas/t46-armado/volcado` →
`node --max-old-space-size=8192 scripts/hornear_teselas.mjs --volcado <esa carpeta>` → `git checkout HEAD -- public/data/mapa3d/teselas/anios.json`
(el horneado borra la carpeta) → `node scripts/hornear_hlod.mjs` → `node scripts/generar_versiones_datos.mjs`. **Volcar con el código que se va a publicar:** una vez
volqué antes de mezclar `main` y salieron teselas desfasadas (errores de `anios.json` y catastro de 44.026 contra 44.040 construcciones, +40 % de CPU).
Hash del contenido: `tilesetVersion` del `tileset.json` (volcado de 335 MB, 6.433 mallas).

**Pendiente / no comprobado:** las llamadas de dibujo extra de cerca (se arreglan uniendo las mallas de ríos en una por tesela y los jardines con las
construcciones); equipamientos horneados; un teléfono real; `npm test`; año, noche y conducción no se repitieron con las teselas nuevas; T45 re-hornea después.
Recomendación: **unir solo si el coordinador acepta las llamadas extra de cerca (rojas) a cambio de −0,55 MB y −10 s de apertura en teléfono**; si no, primero unir mallas.

---

## Primera fase (armado por tramos)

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
