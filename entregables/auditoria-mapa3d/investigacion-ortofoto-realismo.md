# Ortofoto y realismo del suelo en el mapa 3D de Girardota

16 de diciembre de 2026. Investigación previa para Recua App. No se cambió código de la app, no se descargaron modelos y no se instaló nada. Con autorización, se probó CBERS-4A: miniaturas y unos 92 MB de una escena.

## Conclusión

1. **El límite es la foto de origen.** Sentinel-2 ve a 10 m por píxel. De lejos se ve bien; a 160 m de ancho, el terreno son 16 × 10 datos reales estirados (38 × 24 píxeles de textura).
2. **Lo más barato y visible:** dos arreglos propios, sin descargar nada. Dejar el tono «horneado» en el JPG (hoy en iPhone la foto saldría un 28 % más oscura) y añadir al suelo una textura de detalle generada en el shader.
3. **La mejora real de resolución** está en el satélite chino-brasileño **CBERS-4A** (2 m en blanco y negro, 8 m en color, licencia CC BY 4.0, gratis). De las dos pasadas que cubren Girardota, la de febrero de 2025 está nublada; la de mayo de 2024 se probó: **mejora mucho donde está despejada** (occidente y cabecera), pero el oriente tiene velo de nubes (ver «Resultado de la prueba 2»).
4. La **superresolución** con modelos inventa detalle plausible. Solo como segunda opción, con SEN2SR (licencia CC0).

## 1. Qué hay hoy

| Aspecto | Valor |
|---|---|
| Fuente | Sentinel-2 L2A (B02, B03, B04), 36 pasadas 2025-2026, percentil 35 por píxel. `scripts/generar_ortofoto_s2.py` |
| Licencia | Copernicus: libre, también comercial, con atribución |
| Resolución nativa | **10 m** |
| Archivo | `public/data/mapa3d/ortofoto-49.jpg`: 3072 × 3872 px, 4,17 m/px (ampliada 2,4 veces), 1,57 MB, JPG calidad 76 |
| Recuadro | 12,8 × 16,1 km |
| Retoques | color, gamma, nitidez, techos claros atenuados, tierra descubierta apagada |
| Relieve | 513 × 646 muestras cada 25 m; la fuente (AWS Terrain Tiles) es de unos 30 m |
| Cómo se aplica | `capas/relieve.ts`: se pinta en un lienzo de 3072 px con `brightness(1.4) contrast(0.95) saturate(1.1)`, encima van veredas, límites y vecinos, y ese lienzo es la textura de un `MeshStandardMaterial` |
| Ya tiene | anisotropía máxima, oclusión por vértice en cañadas, sombras, sombra de nubes, color de tierra en paredes casi verticales |

### Capturas

- Recortes de la textura como la pinta el terreno: [`ortofoto-capturas/textura-lejos-media-cerca.jpg`](ortofoto-capturas/textura-lejos-media-cerca.jpg).
- **Lejos:** [vista general](../linea-base-mapas/t2-ortofoto-s2/3d-01-general.png). Se ve bien; no hace falta más resolución.
- **Media:** [vereda El Yarumo](../linea-base-mapas/t2-ortofoto-s2/3d-06-vereda-alta-el-yarumo.png). Manchas suaves sin textura entre los árboles.
- **Cerca:** [parque desde el aire](../linea-base-mapas/t2-ortofoto-s2/3d-02-parque-catedral.png) (parches borrosos a la derecha y arriba) y [a nivel de calle](../linea-base-mapas/t2-ortofoto-s2/3d-08-calle-parque.png). En la cabecera casi todo el suelo está tapado por edificios y calles: el problema pesa en lotes, laderas y veredas.

Las capturas 3D son del 13 de diciembre, anteriores a las teselas (T41/T42); la textura del terreno no ha cambiado. No hice capturas nuevas: cada vista pide más de 2 GB y había unos 0,5 GB libres. Falta una vista rural a nivel del suelo.

### Hallazgos al revisar el código

- **iPhone y iPad (probable, sin probar en un equipo):** Safari tiene `ctx.filter` apagado por defecto ([datos de compatibilidad de MDN](https://github.com/mdn/browser-compat-data/blob/main/api/CanvasRenderingContext2D.json)). Ahí el aclarado no se aplicaría: brillo medio 68,6 en vez de 95,7.
- **Memoria (estimada):** la textura ocupa unos 63 MB en la GPU con mipmaps. En memoria del navegador hay además la foto decodificada y tres lienzos del mismo tamaño, unos 190 MB, más 12 MB del mapa de veredas. Duplicar la resolución en una sola textura multiplicaría eso por cuatro: solo es viable por teselas.
- Los píxeles quemados por el aclarado son el 0,05 %: no es un problema.

## 2. Mejorar la foto

### 2.1 Fuentes con más resolución

| Fuente | Resolución | Licencia | Cubre Girardota | Veredicto |
|---|---|---|---|---|
| [CBERS-4A WPM, INPE](https://data.inpe.br/stac/browser/) | 2 m pancromática, 8 m color | CC BY 4.0 (la declara el catálogo STAC) | Sí: nivel L2, dos pasadas (24-25/02/2025, nublada; 26-27/05/2024, casi despejada). L4 (ortorrectificado), 28/11/2023, solo parte | **Probar** |
| Ortofoto 2010 [Z4](https://www.medellin.gov.co/giscatalogacion/srv/api/records/d889e5cf-e9a7-44d9-b5e6-2601e99644ab) / [Z5](https://www.medellin.gov.co/giscatalogacion/srv/api/records/b29042d7-fddf-488b-b71d-9fdd55ae74ec) (IGAC, CartoAntioquia) | 15 cm urbano, 40 cm rural | La ficha dice CC BY-SA, pero T26 halló que el contrato prohíbe comercializar | Sí | No usar |
| [IGAC, Colombia en Mapas](https://www.colombiaenmapas.gov.co) | variable | Cada dato tiene la suya; las descargas de imagen muestran un aviso de uso gubernamental, no compartible con privados | No encontré una reciente | No usar sin permiso escrito. No pude leer la Res. 616/2020 (PDF escaneado) |
| [Satellogic EarthView](https://huggingface.co/datasets/satellogic/EarthView) | 1 m | CC BY 4.0, acceso con condiciones | Sin comprobar; son muestras sueltas | Poco probable |
| [OpenAerialMap](https://openaerialmap.org/legal) | variable | CC BY 4.0, revisar cada imagen | No (0 imágenes, T26) | No |
| Vuelo de dron + [ODM](https://github.com/OpenDroneMap/ODM) (16/12/2026, AGPL-3.0 la herramienta) | 3-10 cm | Las imágenes son de quien las encarga | Lo que se vuele | La mejor calidad real; pide permiso de vuelo y costo. Ofrecerlo a la alcaldía |
| Google, Bing, Esri | alta | De pago o sin reventa | Sí | Excluidas |

**Cómo se usaría CBERS:** no reemplaza a Sentinel. Se toma el color de la ortofoto actual (reciente y sin nubes) y se le inyecta solo el detalle fino de la banda de 2 m (pan-sharpening por filtro pasa altos, unas líneas de numpy; alternativa: [Orfeo ToolBox](https://github.com/orfeotoolbox/OTB), 16/12/2026, Apache-2.0). Es detalle medido, no inventado.

Riesgos:
- **Nubes:** el catálogo no informa la nubosidad. Vistas las miniaturas (16/12/2026, autorizado), solo sirve la pasada de mayo de 2024. Hay una nube pequeña al suroeste del recuadro y puede haber velo fino, sobre todo al oriente: a unos 390 m por píxel no se puede descartar. [Recortes](ortofoto-capturas/cbers-miniaturas-girardota.jpg). Cada par de fechas del catálogo es la misma imagen repetida.
- **Registro:** L2 no está ortorrectificado; en montaña puede desplazarse decenas de metros. Habría que alinearlo contra Sentinel y el relieve.
- **Peso de la descarga:** la pancromática completa pesa 2,3 GB. Si el archivo permite leer solo el recuadro (como hacemos con Sentinel), estimo menos de 100 MB, porque solo hace falta la pancromática. Sin confirmar.
- **Fecha:** un techo o un lote puede haber cambiado desde 2024-2025.

Cabe en el equipo si se procesa por ventanas (estimado: menos de 1,5 GB, un proceso).

### Resultado de la prueba 2 (CBERS-4A, 16/12/2026)

[Comparación en cuatro sitios](ortofoto-capturas/cbers-2m-comparacion.jpg) (hoy, CBERS, fusión) · [franja completa](ortofoto-capturas/cbers-2m-franja.jpg) · guiones en [`prueba-cbers/`](prueba-cbers/).

Escena `CBERS_4A_WPM_20240527_247_105_L2`, banda pancromática, franja de 12,8 × 3,2 km (lat 6,374 a 6,402).

| Criterio | Resultado |
|---|---|
| Detalle | En cabecera se leen calles y manzanas; en la ladera occidental, casas, caminos y árboles que hoy son manchas. En el peaje mejora menos |
| Nubes | Velo sobre la parte oriental, que la miniatura no mostraba. Solo en el 52 % de las celdas de 500 m coincide el detalle fino con Sentinel (medida indirecta de dónde sirve) |
| Desfase de origen | Unos 100 m al sur y 250 m al oriente, variable con el relieve |
| Error tras alinear | Mediana 4,7 m, pero 1 de cada 10 mosaicos pasa de 32 m (máximo 64 m). **No cumple** los 5 m en toda la franja |
| Descarga | 91 MB. El archivo está en filas de 115 km, no en bloques: el recuadro completo serían unos 500 MB |

- La fusión conserva el color de Sentinel y solo añade detalle: donde hay velo queda como hoy, no se blanquea.
- Para usarlo faltaría: alinear mejor (mosaicos más pequeños o corrección con el relieve), una máscara que apague el detalle donde haya nube y revisar el borde entre zona nítida y borrosa.
- El Yarumo quedó fuera de la franja. No revisé el norte ni el sur del municipio.
- Una sola textura no aguanta 2 m: hace falta la pirámide de T43.

### 2.2 Superresolución (detalle estimado, no medido)

| Proyecto | Última actividad | Código / pesos | Qué hace | Veredicto |
|---|---|---|---|---|
| [ESAOpenSR/SEN2SR](https://github.com/ESAOpenSR/SEN2SR) · [pesos](https://huggingface.co/tacofoundation/SEN2SR) | 07/11/2026 | CC0 / CC0 | 10 m → 2,5 m; versión Lite con red convolucional | La única que probaría |
| [ESAOpenSR/opensr-model](https://github.com/ESAOpenSR/opensr-model) · [pesos](https://huggingface.co/simon-donike/RS-SR-LTDF) | 04/12/2026 | MIT / MIT | Difusión latente, da mapa de incertidumbre | Demasiado lenta sin GPU moderna |
| [ESAOpenSR/SRGAN](https://github.com/ESAOpenSR/SRGAN) | 07/11/2026 | Apache-2.0 / revisar ficha | GAN, 10 m → 2,5 m | Alternativa |
| [ESAOpenSR/opensr-utils](https://github.com/ESAOpenSR/opensr-utils) · [opensr-test](https://github.com/ESAOpenSR/opensr-test) | 22/10/2026 · 07/04/2025 | MIT | Procesar áreas grandes; medir alucinaciones | Apoyo |
| [allenai/satlas-super-resolution](https://github.com/allenai/satlas-super-resolution) | 23/03/2026 | Apache-2.0 / **no declarada** | Varias fechas → 1,25 m aprox.; entrenado en EE. UU. | No: licencia de pesos sin declarar; su propio README muestra objetos inventados |
| [worldstrat](https://github.com/worldstrat/worldstrat) · [HighRes-net](https://github.com/ServiceNow/HighRes-net) | 02/03/2024 · 15/07/2022 | BSD-3 / sin licencia clara | Superresolución con varias fechas | Solo referencia |
| [lanha/DSen2](https://github.com/lanha/DSen2) | 11/11/2024 | GPL-3.0 | Solo 20 m → 10 m | No sirve |
| [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) · [HAT](https://github.com/XPixelGroup/HAT) · [SwinIR](https://github.com/JingyunLiang/SwinIR) | 06/08/2024 · 02/06/2024 · 14/05/2024 | BSD / Apache | Entrenados con fotos comunes | No: inventan formas que no son del terreno |

Para SEN2SR:
- Hay que instalar PyTorch y descargar los pesos (se pide permiso antes).
- Necesita también la banda B08 (infrarrojo), que la caché actual no guarda: cambio pequeño en el script.
- La GTX 750 Ti (2 GB) no cuenta; en CPU con 2 procesos estimo que la versión Lite es viable para este recuadro. Sin medir.
- Se entrenó sobre todo con imágenes de Norteamérica y Europa: en laderas tropicales puede fallar.
- **Para alcaldías:** habría que decir en pantalla «imagen realzada con un modelo», y no usarla para medir ni para afirmar que existe algo.

**Sin modelo:** componer las 36 pasadas directamente a 5 m aprovecharía los pequeños desfases entre fechas. Es real y gratis, pero espero muy poca ganancia.

## 3. Más realismo en la superficie

| Opción | Qué mejora | Descarga / memoria | Cuadros en teléfono | Esfuerzo | ¿Real? |
|---|---|---|---|---|---|
| **A. Tono horneado en el JPG** | Igual aspecto en todos los equipos; un lienzo menos | 0 / baja | Sin cambio | Pequeño | No cambia el dato |
| **B. Textura de detalle procedural** según el color del suelo (pasto, bosque, tierra, urbano) | Quita lo borroso de cerca | 0 / ~1 MB | Poco (estimado: menos de 5 %); apagar en modo ligero | Pequeño-medio | **Inventado**, solo grano; no cambia el color medio |
| C. Igual, con texturas [ambientCG](https://ambientcg.com) o [Poly Haven](https://polyhaven.com) (CC0) | Más natural que B | 0,3-1 MB / 5-10 MB | 2-4 lecturas más por píxel | Medio | Inventado |
| D. Mapa de normales y oclusión horneados desde el relieve ([RVT_py](https://github.com/EarthObservation/RVT_py), 15/12/2026, Apache-2.0) | Conserva la forma cuando T43 simplifique la malla | ~1 MB / por tesela | Casi nada | Medio | Real (30 m), no añade detalle nuevo |
| E. Sombreado direccional horneado | Más volumen | 0 | Nada | Pequeño | Choca con el ciclo de día y noche: **no** |
| F. Oclusión en pantalla, [n8ao](https://github.com/N8python/n8ao) (05/12/2026, CC0) | Contacto entre edificios y suelo | Pequeña / varios búferes | **Alto** | Medio | No recomendado |
| G. Atmósfera y nubes, [takram/three-geospatial](https://github.com/takram-design-engineering/three-geospatial) (27/05/2026, MIT) | Lejanía más creíble | Varios MB | Medio-alto | Grande | Ya hay niebla y nubes: no ahora |

B y C se montan sobre el `onBeforeCompile` que ya tiene el terreno. Para organizarlo mejor existe [THREE-CustomShaderMaterial](https://github.com/FarazzShaikh/THREE-CustomShaderMaterial) (12/10/2025, MIT), aunque no es necesario. Los halos verdes del modo foto no se tocan.

### Otros proyectos revisados

| Proyecto | Última actividad | Licencia | Para qué |
|---|---|---|---|
| [NASA-AMMOS/3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) | 15/12/2026 | Apache-2.0 | Ya se usa (0.5.5); trae superposición XYZ |
| [mapbox/martini](https://github.com/mapbox/martini) · [delatin](https://github.com/mapbox/delatin) | 24/06/2026 · 15/07/2025 | ISC | Mallado del relieve (T43) |
| [KTX-Software](https://github.com/KhronosGroup/KTX-Software) · [basis_universal](https://github.com/BinomialLLC/basis_universal) | 14/12/2026 · 07/12/2026 | Apache-2.0 (KTX con partes de otras) | Texturas comprimidas |
| [glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | 10/12/2026 | MIT | Ya se usa |
| [rio-tiler](https://github.com/cogeotiff/rio-tiler) · [GDAL](https://github.com/OSGeo/gdal) · [PMTiles](https://github.com/protomaps/PMTiles) | 15/12 · 16/12 · 11/12/2026 | BSD-3 / MIT / BSD-3 | Pirámide de teselas |
| [OmniCloudMask](https://github.com/DPIRD-DMA/OmniCloudMask) | 19/11/2026 | MIT | Máscara de nubes, útil para CBERS (no trae banda de nubes) |
| [IceCreamYou/THREE.Terrain](https://github.com/IceCreamYou/THREE.Terrain) · [geo-three](https://github.com/tentone/geo-three) · [three-geo](https://github.com/w3reality/three-geo) | 10/12/2026 · 05/04/2026 · 25/02/2025 | MIT | Referencias de mezcla de texturas y teselas |
| [mapterhorn](https://github.com/mapterhorn/mapterhorn) | 16/12/2026 | BSD-3 (datos con sus licencias) | Relieve abierto; comprobar si mejora los 30 m en Colombia |

## 4. Cómo encaja con T43

T43 aún no tenía cambios sin confirmar en su copia al revisarla. Conviene sumar esto:

1. **La textura actual lleva más que la foto.** Velos y límites de veredas, vecinos en gris, contorno, resalte y modo foto se pintan en el mismo lienzo. Una pirámide de solo foto los pierde: hay que dejarlos como capa aparte de baja resolución que el shader mezcle. Los árboles además leen la foto (`vegetacion.ts`, a 1536 px).
2. **Hornear el tono en las teselas** (opción A).
3. **KTX2 no sirve con el plugin de superposición.** En la 0.5.5 instalada, `ImageOverlayPlugin` recompone cada tesela en un lienzo sin comprimir. Dos caminos: XYZ en JPG/WebP con el plugin, o la textura KTX2 dentro del glTF de cada tesela de terreno (`KHR_texture_basisu`). Si la malla y la imagen comparten niveles, prefiero lo segundo. ETC1S pesa menos pero puede verse peor: decidir con capturas.
4. **Usar la misma rejilla lon/lat del relieve** para la pirámide, en vez de Mercator XYZ, porque las teselas están en coordenadas locales. Comprobar que el plugin lo admite antes de decidirlo.
5. **Dejar el nivel máximo como parámetro.** Hoy, unos 4-5 m/px bastan (no generar más: sería ampliar). Con CBERS, un nivel de unos 2 m/px: estimo 600 teselas de 256 px y 12 MB en total, de las que un teléfono baja solo las cercanas.
6. **Hornear normales por tesela** desde el relieve completo (opción D), para que los niveles gruesos no se vean planos.
7. **Comprobar que la textura de detalle** y el material que envuelve el plugin no se pisan.

## 5. Recomendación, por beneficio frente a costo

1. **Tono horneado** (A). Arreglo pequeño; puede ir dentro de T43.
2. **Textura de detalle procedural** (B). Sin descargas ni licencias.
3. **CBERS-4A a 2 m** en la zona despejada, después de que T43 tenga la pirámide, mejorando la alineación.
4. **Pirámide, normales y compresión** dentro de T43.
5. **SEN2SR Lite**, solo si CBERS falla.
6. **Pedir a la alcaldía** una ortofoto reciente con licencia escrita, u ofrecer un vuelo de dron de la cabecera.

No recomiendo: superresolución con modelos de fotos comunes, sombreado direccional horneado ni efectos de pantalla completa.

### Dos pruebas pequeñas

**Prueba 1, detalle en el shader** (sin descargas). En una rama aparte, aplicar B y capturar `3d-06`, `3d-08` y una vista rural nueva a ras de suelo, con y sin detalle. Pasa si de cerca se ve mejor, de lejos no cambia y los cuadros en teléfono emulado bajan menos de 5 %.

**Prueba 2, CBERS** (hecha en parte; resultado en 2.1):
1. Miniaturas: **hecho** el 16/12/2026. Candidata: `CBERS_4A_WPM_20240527_247_105_L2`.
2. Franja con cabecera y peaje: **hecho** (91 MB). Falta el resto del recuadro.

Pasa si en tres recortes (cabecera, El Yarumo, peaje) se distinguen cosas que hoy no, con un desfase menor de 5 m frente a las vías.

## Decisiones pendientes

1. CBERS: **decidido** el 16/12/2026, se espera a que T43 tenga la pirámide antes de leer el resto del recuadro (unos 500 MB, pedir permiso de nuevo).
2. Textura de detalle (B): probada (ver sección 6). Falta decidir si entra, y con qué intensidad.

## 6. Resultado de la prueba 1: textura de detalle (16/12/2026)

Prototipo en la rama `claude/detalle-suelo` (copia `.claude/worktrees/detalle-suelo`, sin commit): `utils/detalle-suelo.ts` (nuevo) y 3 líneas en `capas/relieve.ts`. Textura de 256 × 256 generada en el navegador; matas en lo verde, grano fino en tierra y teja. `?detalle=0|1`; va apagada en modo ligero.

[Comparación sin y con detalle](detalle-suelo/comparacion.jpg) · [capturas y medidas](detalle-suelo/) · guion [`medir_detalle.py`](detalle-suelo/medir_detalle.py).

**Aspecto**
- A ras de suelo y a 90 m en zona rural: la mancha lisa pasa a verse como pasto y rastrojo. Es la mejora buscada.
- Vereda desde 600 m: mejora leve.
- Cabecera y calle del parque: casi no cambia (el suelo está tapado).
- Vista general: igual a simple vista (las diferencias fuertes son nubes en movimiento).
- El grano se ve algo marcado, tipo musgo, en la vista a ras de suelo. Se puede bajar la intensidad.

**Rendimiento** (GTX 750 Ti, compilación de desarrollo, mediana de 10 tandas alternadas; tiempo de dibujo por cuadro forzando a la GPU a terminar)

| Vista | Escena completa: sin → con | Cambio | Solo el terreno: cambio |
|---|---|---|---|
| General | 8,42 → 8,59 ms | +2,1 % | +5,9 % |
| Parque y catedral | 10,00 → 10,06 ms | +0,8 % | +2,5 % |
| Vereda El Yarumo | 3,62 → 3,66 ms | +0,8 % | +6,9 % |
| Calle del parque | 19,91 → 19,94 ms | +0,4 % | +3,9 % |
| Rural a ras de suelo | 2,59 → 2,64 ms | +2,0 % | +3,5 % |
| Rural a 90 m | 3,34 → 3,38 ms | +0,5 % | +4,9 % |
| Teléfono emulado (3 vistas, 585 × 1176) | 2,0 a 5,2 ms | −0,4 a +1,4 % | +0,8 a +2,9 % |

**Recursos**
- Descarga: nada, salvo el código (estimado: 1 a 2 kB).
- GPU: una textura de 175 kB con mipmaps (calculado).
- Al abrir: generar la textura tarda unos 17 ms en este PC (medido en Node; la primera vez, 41 ms). En un teléfono, estimo 2 a 4 veces más.
- Memoria de Chromium: no medida por separado (con y sin comparten la misma carga).

**Lo que no dice esta prueba:** el teléfono emulado usa la tarjeta gráfica de este PC. Falta medir en un teléfono real antes de encenderlo también en modo ligero.

### Segunda versión: grano suavizado (16/12/2026)

Pedida por el usuario. En lo verde la intensidad baja a algo más de la mitad y las matas van a medias con el grano fino. [Sin detalle, primera versión y suavizada](detalle-suelo/comparacion-suavizado.jpg).

- Desaparece el aspecto de musgo. A ras de suelo todavía se nota el grano; a 90 m y desde la vereda la diferencia frente a no tener detalle ya es pequeña.
- La tabla de rendimiento es de la primera versión. No volví a medir: el shader hace las mismas lecturas de textura y una mezcla más.

### Tercera versión: punto medio (16/12/2026) — la elegida

Pedida por el usuario: intensidad entre la primera y la suavizada (peso 0,25 + 0,45 verde + 0,18 rojizo; matas a tres cuartos). [Las cuatro versiones juntas](detalle-suelo/comparacion-suavizado.jpg). A ras de suelo y a 90 m se lee como pasto sin aspecto de musgo; desde la vereda sigue siendo sutil. Compila y captura sin errores (pico de Chromium 1714 MB). Rendimiento sin medir de nuevo: mismo costo de lecturas que la primera.

