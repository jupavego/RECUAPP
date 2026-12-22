# T31 · Configuración por municipio — informe

22-dic-2026 · rama `claude/objective-pike-ecc08b` (sin unir a main, sin push) · complementa `t31-propuesta-esquema.md` (inventario y esquema, escritos antes de refactorizar).

## Lo que NO se cumple (o se cumple a medias)

El «listo cuando» de la ficha dice: *los scripts de ortofoto, relieve, vías y catastro corren solo con el código DANE y el archivo de configuración*. **No está cumplido del todo:**

1. **Catastro de otros municipios.** Solo existe el modo `arcgis` (servicio tipo AMVA: mismas capas de construcciones y mismos campos, configurables por nombre) y el modo `overture` (sin catastro: todo el municipio con huellas de Overture/OSM, sin pisos ni uso). **No está implementada la lectura del catastro de la Gobernación ni del IGAC** (otros formatos y campos); la ficha los nombra como fuente alterna. El modo `overture` sí corre, pero solo lo probé «en seco» con los datos de Girardota (ver abajo), no con un municipio real.
2. **Ningún script se ejecutó con un segundo municipio** (encargo: eso es T35). Que «corren con solo el DANE» está probado únicamente con Girardota, con un caso en seco y con pruebas de la configuración.
3. **Los scripts de red no se corrieron** (relieve AWS, Overpass/Overture de `generar_vias_edificios`, Sentinel-2 de `generar_ortofoto_s2`, `generar_cauces`, `generar_cercas`, `generar_jardines`, `generar_infraestructura`, `generar_redes_agua`, `red_vial_overture`). Quedaron parametrizados y compilan; sus valores resueltos se comprueban en `municipio_test.py` y `generar_ortofoto_s2.args()` se ejercitó (DANE, número, sin argumento, con opciones), pero **no los ejecuté de punta a punta**.
4. **Un municipio nuevo sigue necesitando datos puestos a mano**, que la configuración no puede inventar: `vias.igac` (archivo del IGAC en `insumos/`; sin él `red_vial_girardota.py` se detiene con un mensaje), `vias.calzada_zona` (centro y radio del casco en el modelo; sin él `generar_calzada.py` se detiene), exclusiones/uniones de OSM (vacías por defecto) y las canchas cubiertas / urbanizaciones (vacías en modo `overture`). El comando `nuevo <DANE>` da un borrador que dice qué falta.
5. **El código DANE no está en `municipios.json`** (ahí cada municipio es solo su posición, `id`). El puente DANE ↔ `id` es el campo `id` de cada archivo de configuración; `nuevo` lo saca del nombre en `insumos/plan_base/index.json`.
6. **La app (`src/app/features/mapa3d`) no se tocó**: sigue con `ID_MUNICIPIO = 49`, `CODIGO_DANE = '05308'` y los textos y sitios de Girardota. No está en el «listo cuando» de la ficha; es lo que viene en T48/T35.
7. **Diferencia ficha/encargo:** la ficha nombra «fuentes de catastro, PBOT y ortoimagen» y que el recuadro se «toma del límite oficial». Hice el recuadro **derivado** del límite oficial (no copiado al archivo), el PBOT es solo informativo (ningún script lo lee) y la ortoimagen solo configura EPSG, ancho y fechas (la fuente implementada sigue siendo Sentinel-2). La ficha también lista a T47 como dependencia; T47 no está unida a main y no dependo de ella.
8. **Presupuesto de bundle:** `npm run build` avisa que el bundle inicial pasa el tope de 700 kB por 3,19 kB. No toqué código de la app; no sé si ya venía así de main (no medí main).

## Qué quedó parametrizado

Archivo `scripts/municipios/<DANE>.json` (esquema en `scripts/municipio.py`; hoy solo `05308.json`). Módulo común `scripts/municipio.py`: `desde_argv()`, `cargar()`, `comprobar`, `ver`, `nuevo`.

- **Todos los scripts de la cadena** (24 que usaban `int(sys.argv[1]) … else 49`, más `generar_ortofoto_s2`, `red_vial_*`, `comparar_red_vial`) aceptan el código DANE o el número; sin argumento siguen usando Girardota.
- **Relieve:** zoom, paso y margen (`relieve`); el recuadro sale del límite oficial de `municipios.json` + el margen.
- **Ortofoto:** EPSG, ancho y fechas por defecto (`ortofoto`); las opciones de la línea de órdenes siguen mandando.
- **Vías:** ids de OSM excluidos, uniones de extremos, zona de la calzada (`vias`), archivo IGAC; los nombres `red-vial-<id>-*` y `vias-<id>` salen del `id`.
- **Catastro:** servicio, capas, nombres de campos, códigos de piscina/cancha/lote/uso, canchas cubiertas, zonas de urbanización, créditos (`catastro`); `cercas` y `jardines` leen el servicio de la configuración.
- **Edificios:** `edificios.fuente = overture` (única implementada).

## Qué sigue fijo a Girardota

- App: `ID_MUNICIPIO`, `CODIGO_DANE`, `puntos/49.json` en `equipamientos.ts`, «Girardota» en cámara, cielo, tráfico, `CASETA_SUB` en `redes.ts`, créditos y textos.
- Scripts: `generar_barrios.py` (capa Manzanas del AMVA y nombres del PBOT 2020), `generar_cantera.py`, `proyectar_trafico_trapiche.py`, `estimar_trafico_vias.py`, `generar_puntos.py`, `generar_referencias_juego.py`, `lamina_ortofoto.py`, `generar_poblacion_veredas.py`, `proyectar_poblacion_edad.py`, `nivelar_plataformas.py`, `extraer_proyeccion_*` (por defecto 05308 ya aceptaba el código), `precalcular_sin_industrias.py`, los `*.mjs` (`niveles_relieve`, `binarizar_rasante_calzada`, `precalcular_cauces`, `hornear_*`; aceptan un `id` numérico, no el DANE).
- Los diccionarios de códigos del IGAC en `red_vial_girardota.py` (superficie, tipo, acceso) son de Girardota y supuestos en parte; `cercas`/`jardines` usan campos y capa de predios del AMVA escritos en el código; `generar_vias_edificios.py`, `generar_catastro_3d.py` y `ordenar_*` conservan umbrales calibrados en Girardota.

## Cómo comprobé que Girardota no cambió

1. **Pruebas de la configuración** (`python -I scripts/municipio_test.py`, 8 pruebas en verde): cada valor de `05308.json` es el literal que antes estaba en el código; el recuadro con margen es igual, bit a bit, al que daba la aritmética anterior **y a la `bbox` de `relieve-49.json` publicado**; las formas de llamar (sin argumento, `49`, `05308`, con `--opciones`) dan el mismo municipio; un borrador de Abejorral (sin escribir nada) pasa `comprobar`.
2. **Versión anterior contra versión nueva, script por script**, desde el mismo estado: restauraba `public/` e `insumos/` con git, corría la versión de `HEAD` anterior al refactor, tomaba la huella (sha256) de todos los archivos generados, restauraba, corría la nueva y comparaba. Por la cola de TRADINGBOT, un proceso a la vez. **21 de 21 scripts dan exactamente los mismos archivos y el mismo código de salida:**

| script | resultado | archivos que cambian respecto a lo publicado (iguales en ambas versiones) | segs anterior/nuevo |
|---|---|---|---|
| generar_vias_meta | igual | 1 | 4/4 |
| generar_catastro_3d | igual | 1 | 24/27 |
| generar_ortofoto_niveles | igual | 0 | 36/37 |
| red_vial_girardota · unificada · estado · comparar_red_vial | igual | 1 · 0 · 0 · 0 | 11/11 · 9/9 · 8/8 · 39/33 |
| validar_vias · generar_senalizacion · generar_tanques | igual | 0 | 6/6 · 2/2 · 3/3 |
| generar_equipamientos_catastro · generar_industrias_catastro | igual | 2 · 0 | 13/15 · 11/11 |
| generar_relieve_vectorial · auditar_malla_vial · corregir_pisos_imposibles · tallar_corredores | igual | 1 · 1 · 0 · 0 | 4/4 · 1/1 · 1/1 · 11/14 |
| ordenar_manzanas · ordenar_viviendas · aplicar_pisos_locales | igual | 0 · 2 · 3 | 869/886 · 87/92 · 10/11 |
| asentar_vias_edificios · generar_calzada | igual | 3 · 1 | 57/59 · 13/13 |

   Que algunos scripts reescriban archivos distintos de lo publicado (columna 3) es una deriva que **ya existía**: la versión anterior produce exactamente lo mismo. No la investigué.
3. **Caso en seco del modo `overture`:** una configuración temporal (borrada) con `catastro.tipo = overture` sobre los datos de Girardota: `generar_catastro_3d.py` no baja nada y deja 44.735 construcciones de Overture (todas origen 2, 0 pisos), 0 piscinas, 0 canchas, 0 parcelas. Revertí todo con git.
4. `npm run build` completo (prebuild de licencias, teselas, headers, versiones, niveles) en verde por la cola (50 s); aviso de presupuesto en el punto 8. El prebuild reescribió `public/_headers` solo en saltos de línea; lo revertí.

`insumos/` y `public/` quedaron sin cambios en el commit (las corridas de comprobación escribían ahí y se restauraron con git).

## Qué no verifiqué

- Ejecución real de los scripts de red (punto 3) ni de ninguno con otro municipio.
- Revisión visual en localhost:4200: no hay cambio de app ni de datos publicados (los archivos generados son idénticos), así que no la hice.
- `nivelar_plataformas.py`, `generar_cantera.py` y similares (fijos a Girardota, sin tocar).
- Que `python -I` (modo aislado) funcione en todos: probé sin `-I` en la comparación; el `sys.path.insert` está puesto para que `import municipio` funcione con `-I`, y `municipio.py` y la prueba sí corrieron con `-I`.
- Líneas de ejecución en Windows con el `python` de la cola: este PC tiene dos Python y el de la cola no trae shapely; usé el de `Python312`.

## Rama y commits

Rama `claude/objective-pike-ecc08b`. Commits: `T31: inventario, esquema propuesto y módulo scripts/municipio.py…` y el del refactor (ver `git log`).
