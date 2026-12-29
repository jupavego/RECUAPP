# Biomas en el mapa 3D: cómo manejarlos con el menor consumo

Investigación del 28 de diciembre de 2026. Compara lo que hay en internet y GitHub con lo que el mapa 3D ya hace.
Las cifras «medidas» salen de leer los 1.189 GLB de `public/data/mapa3d/teselas`; no se cambió código ni se midieron cuadros por segundo.

## Conclusión

Lo más rentable no es una librería nueva. Es dejar de guardar los mismos modelos de árbol en cada tesela y usar modelos
más simples a media distancia. Las dos cosas se hacen con las herramientas que ya están instaladas.

## Qué hay hoy

Three.js 0.187 (WebGL), 3d-tiles-renderer 0.5.5, glTF-Transform y meshoptimizer. Hay 82.559 árboles instanciados y horneados en teselas,
tres versiones de detalle, perfiles de equipo y ajuste en marcha. Es buena parte de lo que recomiendan las fuentes.

| Nivel | Distancia | Teselas | Peso total | Modelos de árbol (solo ellos) | Posiciones y colores de árboles | Triángulos de árboles | Triángulos del resto |
|---|---|---:|---:|---:|---:|---:|---:|
| 2 | 1,8–3,3 km | 63 | 13,5 MB | 2,8 MB | 1,1 MB | 13,5 M | 0,9 M |
| 3 | 0,9–1,8 km | 221 | 45,7 MB | 8,3 MB | 1,9 MB | 13,5 M | 3,6 M |
| 4 | menos de 0,9 km | 884 | 164,5 MB | **64,9 MB** | 2,3 MB | 31,9 M | 8,2 M |

Son totales de todo el municipio, no lo que dibuja una vista.

- **Los modelos se repiten.** Los 64,9 MB del nivel 4 son copias de 12 bloques distintos que suman 96 KB (con las partes que comparten búfer, unos 160 KB). En los tres niveles
  son unos 76 MB repetidos, un tercio del tileset. En una muestra de 45 teselas del nivel 4, comprimidas con brotli, son el 37 % de la descarga.
- **La media distancia es cara.** En el nivel 2 cada árbol lleva unos 163 triángulos; en el nivel 1, unos 20.
- **Las posiciones casi no pesan.** Generarlas en la GPU ahorraría como mucho 2,3 MB en el nivel 4.

## Estado al 29 de diciembre de 2026

- **Paso 1, hecho:** un solo `arboles.glb`; las teselas bajan de 227 a 144 MB (`entregables/linea-base-mapas/arboles-compartidos`).
- **Paso 2, hecho:** árbol intermedio de 35 a 80 triángulos (`entregables/linea-base-mapas/arbol-intermedio`).
- **Añadido:** bosque completo de lejos, 82.559 árboles en vez de 10.537 (`entregables/linea-base-mapas/bosque-lejano`). Hace innecesario por ahora el paso 4.
- **Pendientes:** paso 3 (biomas como datos) y paso 5 (impostores).

Las cifras de «Qué hay hoy» son de antes de estos cambios.

## Qué hacer, en orden

1. **Un solo juego de modelos de árbol para todas las teselas.** La tesela guarda qué modelo usa y dónde va cada árbol; la app pone la geometría compartida
   en `reconectar()` (`capas/teselas3d.ts`). Ahorra descarga y memoria de la GPU sin cambiar la imagen.
   Cuidado: el cargador libera la geometría al soltar una tesela, así que hay que apartar la compartida antes. También hay que ajustar
   el validador de `hornear_teselas.mjs` y volver a generar `hornear_hlod.mjs`.
2. **Un modelo intermedio de 40 a 60 triángulos para los niveles 2 y 3**, hecho con el simplificador de meshoptimizer o a mano.
   A 50 triángulos, el nivel 2 pasaría de 13,5 M a unos 4,1 M. Cambia la imagen: hay que comparar capturas.
3. **Biomas como datos, no como código.** Hoy las especies y las cotas (1.900 y 2.100 m) están escritas en `vegetacion.ts`, y la siembra
   se calcula en el navegador antes de volcarla. Conviene una tabla por bioma (rango de altitud, especies y peso, separación, altura)
   y sembrar en un script, con semilla fija. No acelera el dibujo, pero sirve para montar otros municipios.
4. **Manto de bosque para lo lejano.** Donde el bosque es continuo, una textura o una malla de dosel puede reemplazar árboles sueltos. Solo si, tras 1 y 2,
   la vista general sigue pesada.
5. **Impostores octaédricos: solo una prueba.** Sirven con modelos de miles de triángulos. Los de este mapa tienen entre 5 y 1.228, y el recorte por
   transparencia perjudica a las GPU de celular.

Cada paso se compara con `npm run test:rendimiento`, por la cola de TRADINGBOT.

## Repositorios

Licencia y último cambio consultados en GitHub el 28-dic-2026.

| Repositorio | Licencia | Último cambio | Para este mapa |
|---|---|---|---|
| [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | dic-2026 | **Usar** (ya instalado): simplificar los modelos medios |
| [donmccurdy/glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | MIT | dic-2026 | **Usar** (ya instalado): quitar la geometría repetida |
| [NASA-AMMOS/3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) | Apache-2.0 | dic-2026 | **Seguir**: ya está en 0.5.5, la última |
| [agargaro/instanced-mesh](https://github.com/agargaro/instanced-mesh) | MIT | dic-2026 | **No por ahora**: descarta árbol por árbol en la CPU y las teselas ya descartan por zona. Habría que adaptar el sombreador propio |
| [agargaro/batched-mesh-extensions](https://github.com/agargaro/batched-mesh-extensions) | MIT | jun-2026 | **Reserva**: uniría especies en una llamada, si las llamadas vuelven a ser el límite |
| [agargaro/octahedral-impostor](https://github.com/agargaro/octahedral-impostor) | MIT | nov-2025 | **Solo prueba**: su autor lo describe como inacabado |
| [dgreenheck/ez-tree](https://github.com/dgreenheck/ez-tree) | MIT | jul-2026 | **Opcional**: genera especies fuera de línea; hay que simplificarlas |
| [jakobholmelund/webgpu-biome](https://github.com/jakobholmelund/webgpu-biome) | MIT | dic-2026 | **Referencia**: pide WebGPU y un computador |
| [momentchan/false-earth](https://github.com/momentchan/false-earth) | MIT | jul-2026 | **Referencia**: pasto con cómputo y dibujo indirecto en WebGPU |
| [SamG-Coder/SmartImposter](https://github.com/SamG-Coder/SmartImposter) | MIT | dic-2026 | **Solo ideas** (biomas y sucesión del bosque): Rust, Vulkan y trazado de rayos |
| [Geodan/i3dm.export](https://github.com/Geodan/i3dm.export) | MIT | ago-2026 | **Referencia**: de PostGIS a teselas con instancias; su función la cumple `hornear_teselas.mjs` |

## Datos para decidir qué bioma va dónde

| Fuente | Aporta | Licencia |
|---|---|---|
| [CHMv2, Meta y WRI](https://registry.opendata.aws/dataforgood-fb-forestsv2/) | Altura del dosel: dónde hay árboles y qué tan altos | CC BY 4.0 |
| [ESA WorldCover 2021](https://registry.opendata.aws/esa-worldcover-vito/index.html) | Cobertura a 10 m: bosque, pasto, cultivo | CC BY 4.0 |
| [MapBiomas Colombia 3](https://colombia.mapbiomas.org/en/productos/) | Cobertura anual 1985–2024 con 25 clases | CC BY (el sitio no precisa la versión) |
| [RESOLVE Ecoregions 2017](https://developers.google.com/earth-engine/datasets/catalog/RESOLVE_ECOREGIONS_2017) | Bioma general; muy grueso para un municipio | CC BY 4.0 |
| Ecosistemas de Colombia, IDEAM | El más apropiado por sus clases | **Sin confirmar**: una [copia de terceros](https://source.coop/tyler/colombia-ecosystems-map) la marca como no declarada |

Hoy el bosque se deduce del color de la ortofoto. CHMv2 permitiría distinguir bosque de potrero verde. Solo se usa al hornear: no llega al navegador.

## Técnicas de referencia

- **Horizon Zero Dawn (GDC 2017).** Mapas de densidad por capa, umbral con patrón fijo y resultado siempre igual. Sus «ecotopos» definen especies, reparto y
  color ([diapositivas](https://www.slideshare.net/guerrillagames/gpubased-procedural-placement-in-horizon-zero-dawn)). Es el modelo del paso 3, pero en un script.
- **Bosque de impostores en Three.js.** 200.000 árboles: malla, malla simplificada desde 15 unidades e impostor desde 100. No publica mediciones
  ([foro](https://discourse.threejs.org/t/a-forest-of-octahedral-impostors/85735)).
- **Partir el bosque en grupos.** Un autor dice que ganó el triple de cuadros al dividir una malla única en 20
  ([foro](https://discourse.threejs.org/t/procedural-instanced-forest-high-performance-real-trees/88610)). Las teselas ya hacen esto.
- **Transparencia en celulares.** Descartar píxeles reduce la ventaja de las GPU por mosaicos
  ([Imagination](https://docs.imgtec.com/starter-guides/powervr-architecture/html/topics/rules/do-not-use-discard.html)). Los árboles opacos de hoy son buena elección;
  la excepción es `alphaHash`, junto a las construcciones.

## WebGPU: todavía no

Permitiría descartar árboles en la GPU. Pero el [manual de Three.js](https://threejs.org/manual/pages/webgpurenderer.html) aún lo llama experimental y no admite
`onBeforeCompile`, que el mapa usa en unos diez lugares (agua, relieve, edificios, tráfico, árboles). Habría que reescribirlos.
La [cobertura en celulares](https://web.dev/blog/webgpu-supported-major-browsers) también es parcial: Android 12 y iOS 26 en adelante.

## Sin comprobar

- Cuánto bajan la memoria de la GPU y el tiempo por cuadro con los pasos 1 y 2: hay que medirlo.
- La precisión de CHMv2 en Girardota.
- La licencia oficial del mapa de ecosistemas del IDEAM.
