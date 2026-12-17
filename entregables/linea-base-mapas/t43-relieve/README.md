# T43 · Relieve y ortofoto por niveles (fase F9)

Estado: construido y medido en este árbol de trabajo (`claude/t43-relieve-ortofoto-4c227b`), **sin confirmar ni subir** (nada en `main`).

## Qué se resolvió

Antes, todo el municipio bajaba el relieve completo (`relieve-49.json`, 605 KB) y la ortofoto completa (`ortofoto-49.jpg`, 1,53 MB) en la primera visita, y el terreno se dibujaba siempre con los 660 480 triángulos de la cuadrícula de 25 m.

Ahora (solo en el modo por defecto, el de teselas de T42):

| Pieza | Cómo | Peso |
|---|---|---|
| Relieve | `relieve-49.bin`: mismos datos, **sin pérdida** (predictor plano + zigzag + gzip), se comprueba contra el JSON en cada `prebuild` | 268 KB (antes 605 KB) |
| Ortofoto, base | `ortofoto/49/base.webp`, la mitad de ancho (1536 px) | 498 KB |
| Ortofoto, detalle | 48 teselas JPEG de 512 px (con 16 px de margen) que solo se bajan cerca de la cámara y se pegan sobre la misma textura de siempre | ≈ 50 KB cada una; las 48 suman 2,07 MB |
| Terreno | mallado RTIN («Martini») por tramos de 64 celdas, con 3 niveles de detalle | índices alternos sobre la misma rejilla, sin descargas |

Con la cámara lejos bajan 7 teselas de ortofoto (351 KB) y el terreno dibuja ≈ 0,40 M triángulos en lugar de 0,66 M. Al acercarse (calle del parque) llegan 23 teselas (1,16 MB) y la ortofoto queda a resolución completa donde se mira.

## Cifras, antes y después (Chromium sin GPU, caché vacía, con las cabeceras de `vercel.json`)

| | antes | ahora |
|---|---|---|
| Datos + teselas en la primera visita, escritorio | 5,04 MB | **4,04 MB** (−1,00) |
| Total de la primera visita, escritorio | 8,04 MB | **7,05 MB** (−0,99) |
| Datos + teselas, móvil | 5,04 MB | **3,70 MB** (−1,34) |
| Total, móvil | 8,04 MB | **6,71 MB** (−1,33) |
| Triángulos de terreno, vista general | 660 480 | ≈ 400 000 |
| Recorrido completo (suma de todo lo bajado en las 8 vistas) | 41,39 MB | 41,29 MB |
| Montón tras GC / pico de Chromium (escritorio) | 254 / 1445 MB | 259 / 1560 MB |

Lectura honesta: la primera carga baja ≈ 1 MB (≈ 12 %) en escritorio y ≈ 1,3 MB (≈ 17 %) en móvil. Lo que se ahorra en la vista general se vuelve a bajar si el usuario recorre todo el municipio, por eso el recorrido completo queda igual. El terreno es solo una parte pequeña de los triángulos de la escena (edificios, árboles y vías dominan), así que el total de triángulos baja ≈ 7 %. Los tiempos de carga de estas corridas (28 s en `antes`, 14 s en `ahora` en escritorio) **no son comparables**: se midieron con OBS ocupando casi toda la CPU. Una corrida anterior con la máquina libre dio 9,4 s (antes) y 9,8 s (ahora), es decir, sin diferencia apreciable.

`?tiles=0` (modo anterior): 6,22 MB de datos, 9,18 MB en total, 8,3 M triángulos en la vista general, sin ninguna tesela de terreno (`terreno.pedidas = 0`). Se comporta como antes: carga `relieve-49.json` y `ortofoto-49.jpg` enteros.

## Sin grietas

* `comprobar_grietas.mjs` recorre el relieve real con el mismo `rtin.ts` del mapa y, para cada tramo y cada nivel, comprueba que (1) todos los triángulos miran hacia arriba, (2) suman exactamente el área del tramo y (3) el contorno son justo las aristas de la orilla. Resultado: **sin grietas**. Los bordes de cada tramo se conservan siempre a máxima resolución, así que dos tramos vecinos de niveles distintos comparten los mismos vértices y no hacen falta faldones. Los tramos con el hueco de la cantera se quedan siempre completos.
* En las capturas no se ven costuras ni parches girados; la diferencia con el «antes» está en nubes (se mueven con el tiempo), cielo y pequeñas variaciones del terreno simplificado.

## Qué se ajustó tras mirar las capturas

Con el peso inicial de 1,5 el terreno simplificado subía sobre las quebradas anchas y les comía un poco las orillas. Se subió a 3 (`PESO_ARRIBA` en `terreno-niveles.ts`): el error de subir pesa el doble que el de hundirse. Costó ≈ 15 % más de triángulos en los niveles bajos (nivel 3 m: 410 k → 470 k).

## Diferencias con el plan

* **No se hicieron teselas glTF de relieve ni se usó el plugin de imágenes de `3d-tiles-renderer`.** La aplicación necesita la rejilla de alturas completa en memoria (`alturaEn`: calles, casas, árboles, clics, cámara), así que teselas glTF de terreno se sumarían a la descarga en lugar de reemplazarla (estimación, no se generaron ni midieron). Mantener el relieve como un binario de 268 KB y mallar por niveles en el cliente evita descargas extra y no necesita faldones.
* La ortofoto es una pirámide propia en la rejilla local del mapa (no XYZ Web Mercator), pegada sobre el mismo lienzo que ya usaban los velos, los vecinos, el modo foto y la cantera. Así no hubo que tocar esos efectos.
* GDAL: no hace falta instalarlo. `rasterio` ya trae GDAL 3.12.2 y con él se hizo todo. No se instaló ni descargó nada.

## Qué se comprobó y qué no

Comprobado: tsc; `prebuild` (licencias, bin = json sin pérdida, pirámide = `ortofoto-49.jpg`, versiones); compilación de producción; corridas con las cabeceras (CSP) de `vercel.json`, sin ningún mensaje en consola, en escritorio y móvil, modo por defecto y `?tiles=0`; cambio de año, clic sobre una construcción, modo noche y salida del mapa (liberación de memoria); comparación de capturas antes/después (`capturas/`).

No comprobado: GPU real (todo con renderizado por software); `npm test`; la vista final en la web publicada (no se subió nada); navegadores distintos de Chromium.

## Archivos

* Código: `capas/terreno-niveles.ts`, `capas/relieve.ts` (parches de ortofoto), `utils/rtin.ts`, `utils/relieve-binario.ts`, `utils/niveles-carga.ts`, `pages/mapa3d/mapa3d.component.ts`.
* Generadores: `scripts/niveles_relieve.mjs` (relieve binario y comprobación), `scripts/generar_ortofoto_niveles.py` (pirámide). Datos: `public/data/mapa3d/relieve-49.bin`, `public/data/mapa3d/ortofoto/49/`.
* Medición: `medir_t43.py` (reutiliza la de T42, con cabeceras de `vercel.json`), `comparar.py`, `comprobar_grietas.mjs`, resultados `*.json` y láminas `capturas/*.jpg` (antes | ahora | diferencia ×4).

## Añadido: textura de detalle del suelo (de la sesión «Investigar ortofoto y realismo»)

`utils/detalle-suelo.ts` (copiado tal cual de la rama `claude/detalle-suelo`) más una llamada `ponerDetalleSuelo(material, this.c.ligero)` en `capas/relieve.ts`. Es una textura de 256×256 generada en el navegador (no baja nada) que añade grano en la tierra y matas en lo verde, y se apaga en modo ligero (`?detalle=0|1` la fuerza). Como T43 sigue usando un solo material de terreno (solo cambia los índices por nivel), el gancho se porta sin cambios, y la cantera lo hereda al encadenar su `onBeforeCompile`. Resultado: compila, sin errores en consola, con las mismas cifras de descarga (4,04 MB de datos) y la misma cantidad de teselas; capturas en `capturas/detalle-*.jpg`. Medida de costo por cuadro: la de esa sesión (+0,4 % a +2,1 %, GTX 750 Ti); aquí no se midió y falta probar en un teléfono real.
