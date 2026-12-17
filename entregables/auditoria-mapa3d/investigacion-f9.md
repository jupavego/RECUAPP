# Investigación previa a la fase F9 «Nivel motor cartográfico»

15 de diciembre de 2026. Revisión de GitHub, especificaciones y foros para elegir cómo atacar los tres frentes pendientes: carga por partes, teléfonos modestos y escala a muchos municipios.

## Conclusión en una línea

No conviene inventar un formato ni un cargador propio. La práctica de la industria es **OGC 3D Tiles 1.1 con contenido glTF**, servido como archivos estáticos desde una CDN. En three.js existe un cargador abierto y maduro, **3DTilesRendererJS**, que empezó en NASA-JPL. Nuestro trabajo se concentra en **generar bien las teselas** desde los datos propios.

## 1. Carga por partes

| Pieza | Lo que usa la industria | Para RECUA APP |
|---|---|---|
| Formato | OGC 3D Tiles 1.1: árbol de teselas con «error geométrico» por nivel; el visor calcula el error en pantalla y solo pide lo que hace falta (HLOD). Contenido en glTF. | Adoptarlo. Es estándar abierto: se lee también en Cesium, QGIS y ArcGIS, lo que le suma valor ante una alcaldía. |
| Cargador en three.js | `3d-tiles-renderer` (NASA-AMMOS/3DTilesRendererJS): elige teselas por error en pantalla, cola por prioridad, caché LRU con tope de bytes, plugins de terreno quantized-mesh, superposición de imágenes XYZ/TMS y `BatchedTilesPlugin`, que agrupa llamadas con `BatchedMesh` (exige three r170+; tenemos 0.187). | Usarlo en vez de escribir el cargador. T42 pasa de «escribir» a «integrar». |
| Generar edificios | `pg2b3dm` (Geodan): de PostGIS a 3D Tiles 1.1, árbol quadtree, metadatos por edificio; probado con 9,7 M de edificios del 3D BAG holandés. | Referencia y alternativa. Pide PostGIS y .NET; nuestra cadena es Node y Python, así que la opción principal es generar el glTF nosotros (abajo). |
| Generar árboles | `i3dm.export` (Geodan): árboles instanciados por tesela. Desde 3D Tiles 1.1 el formato i3dm está obsoleto: se usa glTF con `EXT_mesh_gpu_instancing`. | Árboles por tesela con instancias glTF, usando los modelos del catálogo y sus dos niveles de T14. |
| Armar glTF y tileset | `glTF-Transform` (Node) para escribir, simplificar y comprimir glTF; `3d-tiles-tools` (CesiumGS) para validar, empaquetar y servir tilesets. | Generador en Node con glTF-Transform, a partir de los binarios y precálculos que ya existen (T9, T37, T38). |
| Terreno | Quantized-mesh (formato de Cesium) o mallas glTF por niveles; RTIN/«Martini» para mallar un ráster de alturas con pocos triángulos. | Relieve como teselas glTF mallado con RTIN desde nuestro modelo de elevación; la ortofoto propia como pirámide XYZ (GDAL) superpuesta con el plugin de imágenes. |

## 2. Teléfonos modestos

- **El mayor ahorro no es el dibujo, es dejar de armar en el navegador.** Hoy buena parte de la escena (calles asentadas, fachadas, árboles, sitios) se calcula al abrir. Un motor profesional lo trae «horneado» en las teselas. Eso ataca directamente los ~53 s del teléfono emulado. T40 debe medir cuánto de ese tiempo es armado y cuánto es descarga o dibujo.
- **Lo que quede por calcular va a Web Workers.** El worker no puede crear objetos de three.js: produce arreglos tipados y los transfiere sin copiarlos; el hilo principal solo arma la malla.
- **Compresión.** Meshopt reduce la geometría y decodifica muy rápido, incluso en un worker. KTX2 deja las texturas comprimidas también en la memoria de la GPU. Su modo ETC1S pesa poco pero pierde calidad, y UASTC conserva calidad pero pesa más. Para la ortofoto hay que probar antes de elegir.
- **Presupuesto por equipo.** El tope de la caché LRU es un límite duro: si lo visible no cabe, se queda con teselas gruesas y deja de refinar. Es justo el comportamiento que queremos en un teléfono de gama baja. El perfil de cada equipo se reduce a dos números: tope de bytes y error en pantalla aceptado.

## 3. Escala a muchos municipios

- Las teselas son archivos estáticos: van a un almacenamiento de objetos detrás de la CDN.
- **Cloudflare R2:**
  - No cobra salida de datos: $0,015 por GB al mes.
  - Las lecturas cuestan unos $0,36 por millón, después de 10 M gratis al mes.
  - En teselas, el costo depende del número de peticiones más que de los bytes.
  - Mitigación: el Worker de caché de T11 delante (lo cacheado en el borde no lee de R2) y teselas no demasiado pequeñas.
  - Requiere dominio propio en la misma cuenta de Cloudflare, que ya tenemos.
- Rutas versionadas `/teselas/<DANE>/<versión>/` con caché inmutable, como en T11.

## 4. Prueba de rendimiento continua

- La práctica común es Playwright o Puppeteer con una sesión de CDP. Se mide el tiempo de CPU de cada cuadro con `performance.now()` (rAF no baja de 16,7 ms y esconde el margen), se registran percentiles 90/95/99 y se falla si se pasa una línea base guardada.
- El software GL (SwiftShader) sirve para comparar cambios, no para cifras absolutas. En este PC se puede usar la GPU real, siempre por la cola de trabajos.

## Riesgos a vigilar

- **Convivencia con la escena actual.** Coordenadas locales (no ECEF), sombras, niebla, selección de sitios con clic, modo foto y halos. Hace falta una prueba de concepto antes del generador completo (T50).
- **Licencias.** Las bibliotecas candidatas son abiertas, pero cada una debe pasar el comprobador de T33 antes de unirse.
- **Versiones.** 3DTilesRendererJS cambió de API entre 0.4 y 0.5: hay que fijar la versión.
- **Ortofoto en KTX2.** Puede verse peor en ETC1S. Decidir con capturas lado a lado, como en T27.

## Fuentes

- [NASA-AMMOS/3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) · [plugins](https://raw.githubusercontent.com/NASA-AMMOS/3DTilesRendererJS/master/src/three/plugins/README.md) · [Cesium: mejoras al renderer de three.js](https://cesium.com/blog/2024/09/11/enhancements-to-the-threejs-3d-tiles-renderer/)
- [Especificación 3D Tiles (CesiumGS)](https://github.com/CesiumGS/3d-tiles/blob/main/specification/README.adoc) · [OGC 3D Tiles](https://portal.ogc.org/files/92685)
- [Geodan/pg2b3dm](https://github.com/geodan/pg2b3dm) · [i3dm.export](https://geodan.github.io/i3dm.export)
- [CesiumGS/3d-tiles-tools](https://docsearch.algolia.com/mcp/docs/repo/cesiumgs/3d-tiles-tools) · [py3dtiles](https://pypi.org/project/py3dtiles/6.0.0/)
- [cesium-martini (RTIN)](https://github.com/mlim15/cesium-martini) · [Foro Cesium: generar quantized-mesh abierto](https://community.cesium.com/t/what-are-open-source-and-or-modestly-priced-paths-to-offline-quantized-mesh-3d-terrain-self-hosting/9084)
- [glTF-Transform meshopt](https://cdn.jsdelivr.net/npm/@gltf-transform/extensions@4.3.0/src/ext-meshopt-compression/meshopt-compression.ts) · [KTX2 en three.js](https://discourse.threejs.org/t/compressing-a-gltf-textures-with-ktx2/40638.md)
- [Geometría en Web Workers](https://salivity.github.io/three.js/article/offload-three-js-geometry-generation-to-web-workers) · [Transferibles](https://discourse.threejs.org/t/trouble-reconstructing-geometry-from-web-worker/21423.md)
- [Precios de Cloudflare R2](https://developers.cloudflare.com/r2/pricing)
- [Pruebas de rendimiento en CI para three.js](https://3lens.vercel.app/guide/advanced/ci)
