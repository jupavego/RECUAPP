# T46 · Armado de la escena por tramos (fase F9)

# T46 · Armado del mapa 3D: por tramos, y jardines y ríos horneados en teselas

## Equipamientos y sus modelos horneados (18-dic-2026, encima de 13c87e61) — leer primero

**Estado: hecho y funcionando; la diferencia de luz tenía causa y está corregida. «Listo» NO se cumple del todo (15,3 s frente a 12,2 s) y quedan rojos atribuibles. Recomendación: unir 13c87e61 y dejar este paso aparte hasta decidir (ver abajo).**

| | Qué | Antes (13c87e61) | Después | Notas |
|---|---|---:|---:|---|
| **Horneado** | **Edificios de los equipamientos** (una malla con colores por vértice y el ladrillo de la catedral) en las teselas de nivel 3 y 4 + **ubicación precalculada** de los 124 sitios (`public/data/mapa3d/equipamientos-ubicados-49.json`, 35 kB) | se ubicaban y armaban al abrir | **horneados**; si algo cambia (firma o `VERSION_EQUIPAMIENTOS`) la app avisa en consola y arma todo como antes | `scripts/precalcular_equipamientos.py` abre `?tiles=0&precalcular=equipamientos` |
| | «equipamientos (ubicar)», teléfono emulado | 2.332 ms | **2 ms** | escritorio: 526 → 2 ms |
| | «equipamientos (modelos)», teléfono emulado | 968 ms | **486 ms** | escritorio: 183 → 20 ms; lo que queda son cajas, neón e iconos |
| | «Completo», teléfono (T49, GPU real, 3 corridas) | 13,7–17,7 s (13c87e61; `main`: 24,3 s) | **15,3 s** (−37 % contra `main`) | **«mitad o menos» (≤ 12,2 s) no se cumple** |
| | CPU hilo, teléfono / escritorio | 6,29 / 4,62 s (`main`: 8,13 / 6,62) | **5,25 / 3,96 s** | |
| | Acuse al tocar mientras carga (p90, teléfono) | ~0,9–1,5 s | 0,9 s (máx. 1,9 s) | **«< 300 ms» no se cumple**: queda el terreno (4,9 s seguidos, T43) y industrias (1,2 + 0,4 s) |
| | «Completo», escritorio | 5,8 s (`main`: 7,7) | **5,2 s** | |
| | Heap tras GC, teléfono | 185 MB | 167 MB | |
| | Teselas en Git LFS | 229 MB, 1.189 archivos | **238 MB de GLB**, 1.189 archivos (193 cambiaron: niveles 3 y 4, raíz T44) | verificado con `git lfs ls-files` |
| | Llamadas de dibujo de cerca (7 vistas) | 288·159·346·296·251·539·385 | **294·159·353·304·252·547·394** (+0…+2 %) | cada tesela cercana suma 1–2 mallas de equipamientos |
| **ROJOS de `test:rendimiento`** (tal cual) | 12 → **18 métricas en rojo** | | | escritorio/teselas: llamadas de las 7 vistas, geometrías de peaje, Yarumo, calle del parque y noche, **cuadro GL de la noche 5,5 ms (umbral 4 ± 1; antes pasaba)**; teléfono: llamadas de parque y calle del parque, geometrías de calle del parque; `?tiles=0`: llamadas de 01-general (517 vs 511) y de calle del parque, triángulos de Yarumo. Contra `main` los triángulos y todo lo de carga salen «mejor». |
| **Año, noche, conducción** | `modos_t46.py` (escritorio) | | **bien** | 2018 / 2025 / 2050: 39.940 / 40.658 / 41.063 construcciones dibujadas = exactamente las del catastro (0 fuera del año); jardines 61.679 triángulos; noche cambia agua y orilla; conducción (carro) funciona; **0 mensajes de consola** |
| **Equipamientos: cursor, leyenda, noche** | `equipamientos_t46.py` → `equipamientos.json`, capturas `eq-*.png` | | **bien, con una salvedad** | 6 de 7 sitios responden al cursor con el mismo índice en teselas y en `?tiles=0` (en el 12 solo respondió con teselas); la leyenda oculta/muestra las mallas horneadas; de noche la diferencia media con `?tiles=0` es 1,4 por canal (30) |
| **No horneado** | Industrias (ubicar 1,2 s + modelos 0,4 s en el teléfono), tanques, rótulos, terreno (4,9 s), señales, puentes | sin cambio | | siguientes candidatos: industrias (mismo patrón) y terreno (T43) |

**Diferencia de luz: RESUELTA (solo código, sin volver a hornear).** Causa: la cuantización de posiciones deja una escala de nodo **distinta en cada eje** (p. ej. 0,1 · 0,05 · 0,1; la primera malla 0,0079 · 0,0013 · 0,0013) y three lleva las normales al mundo con la inversa traspuesta de esa escala, así que las normales guardadas en metros reales se tuercen en toda cara no alineada con un eje (paredes giradas, bordes de losa, cilindros). Color de la losa del sitio 80: 152,150,136 horneada contra 109,113,108 armada; **tras la corrección: 109,113,107 contra 109,113,108**. Arreglo: `corregirNormales` (en `capas/teselas3d.ts`) guarda las normales de las mallas de equipamientos premultiplicadas por la escala (n' ∝ s·n) al conectarlas: una pasada por los vértices al cargar la tesela. Descartado con pruebas: color de vértice (idéntico), material, sombras, orden de dibujo, espacio de color. Comparación píxel a píxel de la malla horneada contra la armada en el navegador **sobre las mismas teselas** (`equipamientos_t46.py`, variante `sinpre`, 7 sitios): 0,25–0,9 % de píxeles distintos en 6 sitios; el sitio 12 sale con 16 % por el terreno (la textura del suelo llegó en otro momento; el monumento es igual: `eq-teselas-12.png` y `eq-sinpre-12.png`). De noche (sitio 30) 2,9 %.

**Rojos 12 → 17/18, con cifras (dos tandas completas de T49, 3 corridas cada una, con CPU ajena de 18–44 %):**

| | 13c87e61 | tanda 1 (equipamientos) | tanda 2 (+ normales corregidas) | Lectura |
|---|---:|---:|---:|---|
| Rojos | 12 | 18 | 17 | |
| `?tiles=0` (no usa el código nuevo) | 2 | 3 (01-general.llamadas 517 vs 511) | 2 (los mismos de 13c87e61) | **ruido**: el rojo extra no se repitió |
| Cuadro GL p50 de la noche (umbral 4 ± 1) | pasaba (~4) | 5,5 ms | 6 ms | **efecto de los equipamientos** (se repite) |
| Llamadas de cerca, 7 vistas | 288·159·346·296·251·539·385 | 294·159·353·304·252·547·394 | 293·159·353·304·252·547·394 | **efecto** (+0…+2 %, igual en las dos tandas) |
| Teléfono: llamadas del parque | pasaba (~190) | 198 | 198 | **efecto** (+8, se repite) |
| Teléfono: geometrías de la calle del parque | 513 | 513 | 535 | variable entre tandas; sigue rojo como en 13c87e61 |
| «Completo» teléfono / escritorio | 13,7–17,7 / 5,8 s | 15,3 / 5,2 s | **15,3 / 4,8 s** | −37 % contra `main` (24,3 s); «mitad» no se cumple |
| CPU hilo teléfono / escritorio | 6,29 / 4,62 s | 5,25 / 3,96 s | 5,37 / 4,06 s | |

Atribuible a los equipamientos horneados: **cuadro GL de la noche, llamadas de cerca (+0…+2 %) y las del parque en el teléfono**. Ruido: lo de `?tiles=0` y las geometrías de la calle del parque. Descarga, heap, triángulos, «completo» y CPU salen «mejor» que `main`.

**Separabilidad:** el horneado de equipamientos va en commits propios encima de 13c87e61 (`545b8891`, el de las normales y el del informe); **13c87e61 queda como candidato firme de unión** y se puede unir sin ellos: la ubicación precalculada y `construirHorneado` solo se usan si existe `equipamientos-ubicados-49.json` y su firma casa.

**Recomendación:** unir 13c87e61 (jardines y ríos) y el armado por tramos. Equipamientos horneados gana ~1,5 s de «completo» y ~1 s de CPU en el teléfono y deja el patrón para industrias, a cambio de +0…+2 % de llamadas de cerca, el cuadro GL de la noche en rojo (6 ms) y 24 mallas más; mezclarlo es decisión del usuario (la luz distinta ya no es el obstáculo).

**Qué debe repetir T45 con su conjunto limpio** (esta vuelta toca `teselas/*`, `edificios.json`, `anios.json`, `hornear_teselas.mjs`, `versiones-datos.generado.ts` y añade `equipamientos-ubicados-49.json`): (1) compilar con el conjunto limpio (`ng build --output-path dist-volcar`), (2) `python -I scripts/precalcular_equipamientos.py --dist dist-volcar/browser`, (3) `node scripts/generar_versiones_datos.mjs`, (4) `scripts/t41_volcar.py` y `scripts/hornear_teselas.mjs` (≈ 3 y 4 GB libres), (5) `git checkout HEAD -- public/data/mapa3d/teselas/anios.json` (el horneado lo borra) y regenerarlo con `precalcular_anios.py` si cambió el catastro, (6) `hornear_hlod.mjs` y `generar_versiones_datos.mjs`, (7) compilar y medir. Si cambia algo de lo que lista `DATOS_UBICACION` en `capas/equipamientos.ts` o la lógica de ubicación, hay que repetir el paso 2 (y subir `VERSION_EQUIPAMIENTOS` si cambió la lógica).

**Trampas encontradas:** `precalcular_equipamientos.py` falla si la firma tiene huellas ausentes de más (en Girardota faltan 14 `.bin` que no existen; el umbral es 15); dos sitios usan una ficha armada al vuelo (suma textos de sitios incluidos) y no estaban en la lista de puntos: se guarda su texto (`ficha`) y se busca el punto por nombre; si falla la lectura del precálculo se ve en consola «…se ubican y arman los equipamientos como antes» (así lo descubrí: 2.332 ms de «ubicar» seguían allí); con servicios del bot arriba el volcado se queda sin memoria (la guardiana cierra Chromium).

## Estado de las metas de la vuelta anterior (jardines y ríos)

- **«Tiempo en teléfono emulado a la mitad o menos»: NO se cumple.** Base real de `main` con teselas: 24,3 s («completo», T49, GPU real; los ~53 s eran de `?tiles=0`).
  Con T46: **13,7 s en una corrida y 17,7 s en la última** (−44 % y −27 %; el equipo estaba cargado por otras sesiones). Para llegar a ≤ 12 s hace falta lo de abajo.
- **«Responde al tacto mientras carga»: parcial.** La tarea más larga del hilo principal bajó de ~4,4 s a ~0,9–1,0 s, pero el acuse al tocar sigue en ~0,9–1,5 s (p90) mientras carga.
- **Jardines y ríos horneados: hecho** (commit de las teselas y del código en esta rama; ver «Commits»). Con **llamadas de dibujo de cerca aún por encima de la base (+2…+9 %)**, ROJO en T49.
- **Siguiente tarea propuesta (hecha después; ver arriba): hornear equipamientos y sus modelos** (~7–9 s de CPU de armado en el teléfono: `despejarDeVias` y `modelarEquipamiento`). Estimación: 1–1,5 días
  (generador propio de teselas para piezas con instancias, volcado + horneado y validación) y bajaría el teléfono a ~8–10 s «completo» y el acuse a < 300 ms. No incluida aquí.

| | Qué | Antes (`main`, T49 `linea-base.json`) | Después | Notas |
|---|---|---:|---:|---|
| **Horneado** | **Jardines** (desde nivel 3, dentro de la primitiva de edificios) y **ríos** (agua; orilla dentro de la primitiva de aceras locales; soterrado; lagos no) | | | |
| | Descarga primera visita, escritorio / teléfono | 6,91 / 6,57 MB | **6,36 / 6,02 MB** | sin `jardines-49.json` (650 KB) |
| | «Completo», escritorio | 7,7 s | **5,8 s** | |
| | «Completo», teléfono (GPU real) | 24,3 s | **13,7–17,7 s** | −27…−44 % |
| | CPU hilo, teléfono / escritorio | 8,13 / 6,62 s | **6,29 / 4,62 s** | |
| | Bloqueo total (TBT), teléfono | 9,22 s | 6,82 s | |
| | Heap tras GC, escritorio / teléfono | 257 / 266 MB | 186 / 185 MB | |
| | Vista general (T44) | 2,62 M tri · 199 llamadas | **1,09 M · 152** | cumple ≤ 3 M y < 300 |
| | Vistas de cerca: llamadas de dibujo (parque, Holanda, peaje, cantera, Yarumo, calle del parque, noche) | 281 · 154 · 307 · 289 · 243 · 511 · 361 | **287 · 159 · 346 · 296 · 251 · 539 · 385** | **ROJO (+2…+13 %)**. Antes de unir mallas: 310 · 174 · 371 · 319 · 276 · 580 · 410 (+10…+13 %) |
| | Cuadro GL p50 de cerca | | | **ya no sale rojo** (antes: calle del parque 19 → 24,7 ms; noche 4 → 6,3 ms) |
| | Triángulos de cerca | | | mejores en las 6 vistas (≈ −2…−15 %) |
| | Teselas en disco (Git LFS) | 210,5 MB, 1.189 archivos | **229 MB**, 1.189 archivos, **ya en el commit de esta rama** | verificado con `git lfs ls-files` (1.189 de `teselas/`) |
| **No horneado** | Vías, calzada, aceras, edificios, fachadas, árboles | ya horneados (T41) | | |
| | Equipamientos (ubicar, modelos), tanques, industrias, rótulos | ~7–9 s de CPU de armado en el teléfono (despejar, modelos) | sin cambio | usan geometría de three.js (`modelarEquipamiento`) y puntos de la base de datos: horneado = otro generador; **tarea siguiente** |
| | Rutas/tráfico, efectos (nubes, niebla, pájaros) | tráfico ya bajo demanda (T42) | sin cambio | dependen del tiempo y de la cámara: no se hornean |
| | Terreno y rasante | T43 | sin cambio | |
| **Workers** | Nada se movió | | | three.js no corre en Worker. Lo que sí es cálculo de arreglos (`despejada` de equipamientos, `prepararVertices`, `teselar` de cintas) quedó **por tramos de 10 ms en el hilo principal**, no en Worker: ganó respuesta al tacto, no tiempo total |

**Por qué quedan llamadas extra de cerca:** el agua de los ríos usa un sombreador propio (tinte del Río Medellín, textura animada) y no puede compartir primitiva
con nada; cada tesela con río suma 1 llamada (+1 el tramo soterrado en unas pocas). Los jardines (mismo material que las construcciones) y la orilla (mismo material que
las aceras locales, con el color por vértice) ya se unieron a esas primitivas: de +10…+13 % se bajó a +2…+9 %. Los 9 materiales de agua que hay en una vista son el piso que no
se puede quitar sin partir el sombreador. **Alternativa si hay que dejar T49 en verde:** unir el agua de las 4 teselas de nivel 2 más cercanas en una malla por nivel (pierde la selección fina del río) o
subir los umbrales de llamadas de la vista de cerca en `linea-base.json` en +9 % a cambio de −0,55 MB y −6…−10 s en teléfono.

**Prueba de año, noche y conducción con las teselas nuevas** (`modos_t46.py`, escritorio, `modos.json` y `capturas/png/modos-*.png`; 0 mensajes de consola):
- Año 2018 / 2025 / 2050: construcciones dibujadas **39.940 / 40.658 / 41.063 = exactamente las que pide el catastro (0 fuera de año)**; los jardines (rasgo especial 65535) se siguen dibujando en los tres (61.679 triángulos en la vista del parque).
- Noche: el agua y la orilla cambian de color con la luz (`7c7c7c` frente a `ffffff` de día; `sinLuz` 0,20), y los jardines siguen en la vista del parque.
- Conducción (carro, `alternarConduccion` + `empezarEnCentro`): arranca, el ciclo del día avanza (amanecer) y el agua y los jardines responden a la luz, sin errores.
- No medido: tiempo de cuadro en teléfono real; viaje largo conduciendo entre teselas.

Rojos y amarillos de `npm run test:rendimiento` tal cual (3 corridas, T49, GPU real): **teselas escritorio/teléfono: rojos solo en llamadas y geometrías de las vistas de cerca (12 métricas, 11 de escritorio y 1 de teléfono)**; mejores: descarga, heap, completo/listo/CPU/TBT del teléfono, triángulos y llamadas de la vista general.
`tiles0` quedó con 2 rojos (triángulos del Yarumo y llamadas de la calle del parque; no es el camino con teselas). El informe completo queda en
`entregables/linea-base-mapas/t49-rendimiento/corridas/ultimo-informe.html`. `anios.json` se regeneró y la advertencia de la consola desapareció (ver «Cómo reproducirlo»).

**Qué cambió:** ver abajo «Qué cambió en el código» (armado por tramos, T46 fase 1) y: `scripts/hornear_teselas.mjs` (grupos `jardines` y `ríos`; el nivel 3 y
las hojas llevan jardines; los lagos quedan fuera), `capas/teselas3d.ts` (materiales de jardines y agua), `capas/agua.ts` (`construirCauces(d, horneado)`:
con teselas solo arma `rios`, eje del agua, confluencias y lagos; los halos se arman 1,5 s tras «completo» o al tocar un río), `mapa3d.component.ts`.
Comprobado con `comprobar_rios.py`: 187 ríos seleccionables, eje con 143.428 puntos, halos armados tras la carga y selección de un río con su halo,
agua con sombreador del Río Medellín, 0 errores de consola. Capturas: escritorio frente a `?tiles=0` con el mismo build: de cerca 4,6–5,4 % de píxeles
distintos (T41 dio 4–7 %), vista general 34 % (nubes y árboles lejanos; los ríos se ven igual, algo más finos en el nivel 1).

**Cómo reproducirlo** (todo pesado por la cola de TRADINGBOT; el volcado y el horneado piden ~3 y ~4 GB libres, hubo que pausar vigilante, API y líderes
de TRADINGBOT con permiso del usuario; la captura no se tocó y se reiniciaron al terminar). **Orden exacto, con el código que se va a publicar:**
1. `python -I scripts/precalcular_sin_industrias.py --dist <build>` (ahora abre `?tiles=0&precalcular=sin-industrias`: sin `tiles=0` desde T42 nunca terminaba) y `node scripts/generar_versiones_datos.mjs`.
2. `ng build --output-path dist-volcar` → `python -I scripts/t41_volcar.py --dist dist-volcar/browser --salida entregables/linea-base-mapas/t46-armado/volcado`.
3. `node --max-old-space-size=8192 scripts/hornear_teselas.mjs --volcado <esa carpeta>` (**borra `teselas/` entera, `anios.json` incluido**) → `git checkout HEAD -- public/data/mapa3d/teselas/anios.json`
   → `node scripts/hornear_hlod.mjs` → `node scripts/generar_versiones_datos.mjs`.
4. `ng build --output-path dist-hornear` → `python -I scripts/precalcular_anios.py --dist dist-hornear/browser` (regenera `anios.json` con el catastro y el código de esta rama)
   → `node scripts/generar_versiones_datos.mjs` → `node scripts/comprobar_licencias.mjs` → compilar otra vez (la huella de `anios.json` entra en la compilación).
**`anios.json` queda regenerado en esta rama**: la advertencia «cambió «equipamientos» después del precálculo de industrias» ya no sale (consola con 0 mensajes). Quien vuelva a hornear debe repetir el paso 4.
**Volcar con el código que se va a publicar:** una vez volqué antes de mezclar `main` y salieron teselas desfasadas (catastro de 44.026 contra 44.040 construcciones, +40 % de CPU).
Hash del contenido: `tilesetVersion` del `tileset.json`.

**Cambios del horneado en esta vuelta:** `fusionar()` en `hornear_teselas.mjs` pone los jardines en la primitiva `edificios/tesela` (rasgo 65535 = «sin año», el filtro de año los deja y el clic los ignora)
y la orilla de los ríos en `aceras/acera local` con color por vértice (`colorVertices`, `materialPara` lo lee); en el nivel 1 (sin aceras) la orilla sigue sola. La validación excluye 65535 del recuento de construcciones.

**Commits:** el código y las teselas (1.189 archivos en LFS, 229 MB) van en esta rama; no se ha empujado ni mezclado con `main`.

**Pendiente / no comprobado:** equipamientos horneados (siguiente tarea); un teléfono real; `npm test` completo; cuadro GL medido solo con GPU de escritorio; T45 re-hornea después de esta rama (repetir pasos 1–4).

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
