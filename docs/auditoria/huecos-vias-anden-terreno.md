# Auditoría: huecos entre andén, calzada y terreno (mapa 3D)

Fecha: 2026-12-28. **Estado: faldones y puentes a escala activados por defecto en la rama, por decisión del usuario (2026-12-28). Se apagan con `?faldones=0` y `?puentes=lejos`. Sin unir a `main` ni publicar.**

Las medidas son metros de la escena; en vertical, 1,6 m de la escena equivalen a 1 m real. Se midió lo que el mapa muestra por defecto: las 884 hojas horneadas (`teselas/n4-*.glb`) sobre la malla del relieve.

## Tipos de hueco y causas

| Tipo | Borde | Mediana | p95 | Se nota (> 15 cm) | Causa en el código |
|---|---|---|---|---|---|
| Andén-calzada | 1.123 km | 0,23 | 0,28 | 89,7 % | El andén va un bordillo (0,24 m) más alto y nadie dibuja la cara: `calzada.ts` › `mallas`, `vias.ts` › `agregarCintaRasante` |
| Andén-terreno | 1.083 km | 2,09 | 6,70 | 95,7 % | Lámina sin espesor sobre celdas de ~25 m que no pueden seguir la rasante |
| Calzada-terreno | 101 km | 1,91 | 4,72 | 99,8 % | La misma, donde no hay andén |
| Uniones de la misma superficie | 475 km | 0,12 | 1,38 | 19,2 % | Piezas montadas (los cruces van 6 cm encima) y saltos de altura; no se revisó caso por caso |
| Separación horizontal | 0,5 km | 0,6 en planta | 2,4 | casi todo | Tramos sueltos donde el andén no toca la calzada |

En las esquinas (a menos de 14 m de un nudo) las uniones empeoran: 45,3 % se notan. Casi nada está enterrado: 0,55 % del andén y 0,03 % de la calzada. Los máximos (37 m, cerca de 6.4222, -75.4627) parecen datos raros de la rasante; no se investigaron.

## Caminos comparados

| Camino | Andén-calzada que se nota | Andén-terreno que se nota | Calzada tapada por el terreno | Costo |
|---|---|---|---|---|
| Hoy | 89,7 % | 95,7 % | 0,03 % | - |
| A. Corredor `?aplanar=1` solo | 82,1 % | 87,5 % | **26,5 %** (9,8 % por más de 20 cm) | ~570 mil triángulos con 10 teselas (medido el 17-dic) |
| **B. Faldones** (activos) | **1,0 %** | **7,9 %** | 0,03 % | 2,02 M de triángulos en todo el municipio, pero solo se arman las hojas cercanas (~7 a 9 mil por hoja) |
| C. Malla única con triangulación restringida | no medido | no medido | no medido | Rehacer relieve y hornear de nuevo |

Con B, calzada-terreno baja a 21,2 % y uniones a 5,0 %. Son cifras de cálculo sobre la geometría; lo visto en pantalla está más abajo.

**Recomendado: B.** Desde cada borde libre baja una cara: bordillo entre andén y calzada; canto y talud de tierra hacia el terreno. No mueve lo existente, no exige hornear y se puede apagar. El corredor no conviene como base porque sube el terreno por encima de la calzada.

## Lo que se monta sobre la vía y las proporciones

Medido con `scripts/medir_invasiones.mjs` contra la rasante, desde 20 cm de invasión.

| Elemento | Sobre la calzada | Solo sobre el andén |
|---|---|---|
| Construcciones | 1 (0,4 m) | 1.064 |
| Equipamientos | 5 (hasta 5,8 m; ese es el peaje, que va sobre la vía a propósito) | 9 |
| Árboles (tronco), de 82.559 | 0 | 1.391 |
| Cercas rurales | 660 m de 1.191 km | - |

Los otros cuatro equipamientos: 6.375578, -75.453576 (3,5 m); 6.408246, -75.428772 (3,2 m); 6.327952, -75.424567 (3,2 m); 6.369359, -75.446395 (1,4 m). No se midieron copas de árboles, fábricas, postes ni señales.

- Calzada: 9 m de mediana en principales y 7 m en locales. Hay 47 cambios bruscos de ancho (más de 1 m, a razón de más de 25 cm por metro de vía) en 164.769 puntos.
- Puentes genéricos (`construirPuentes`): tenían medidas para verse desde lejos (baranda de 9,4 m de alto, pasamanos de 2,4 m de grueso, bordillo de 1,2 m, calzada de 5,5 m en una vía de 9 m). Ahora van a escala (`?puentes=lejos` vuelve a las anteriores): baranda de 1,4 m, postes de 0,2 m cada 4 m y calzada del ancho de la vía. [Antes y después](puente-antes-despues.jpg), con los faldones también encendidos. La altura del tablero y la viga de 4,5 m no cambian.

## Fuentes y licencias

No se copió código de ninguna.

| Fuente | Licencia | Qué aporta |
|---|---|---|
| [robick/osm-road-mesh](https://github.com/robick/osm-road-mesh) | Apache-2.0 | Paredes laterales recorriendo el borde del polígono: la idea de B |
| [Cesium](https://github.com/CesiumGS/cesium) ([foro](https://community.cesium.com/t/skirts-tablecloth-overhangs/1864)) | Apache-2.0 | Faldones para tapar grietas grandes del terreno |
| [godot-road-generator](https://github.com/TheDuckCow/godot-road-generator) | MIT | Aplanar el terreno hasta la vía con margen y transición |
| [Unreal, Landscape Splines](https://dev.epicgames.com/documentation/en-us/unreal-engine/landscape-splines-in-unreal-engine) | documentación | Subir o bajar el terreno con caída lateral |
| [3dfier](https://github.com/tudelft3d/3dfier) | GPL-3.0: solo la idea | Triangulación restringida y polígonos cosidos: el camino C |
| [OSM2World](https://github.com/tordanik/OSM2World) ([hoja de ruta 2026](https://osm2world.org/blog/2026/06/03/ptf-roadmap-2026-osm-3d-terrain/)) | MIT | Muros y discontinuidades del terreno siguen en su lista de pendientes |
| [CARLA, modo OpenDRIVE](https://carla.readthedocs.io/en/0.9.9/adv_opendrive/) | MIT (código) | Muros en los bordes de la vía y altura fija de andén |
| [A/B Street](https://github.com/a-b-street/abstreet) | Apache-2.0 | Solo se comprobó la licencia |

## Comprobación del prototipo

Imágenes con las mismas cámaras (arriba sin faldones, abajo con ellos): [ciudad](huecos-antes-despues-1.jpg) · [intercambio, puente, ladera y desnivel](huecos-antes-despues-2.jpg).

**Que no tape nada** (`scripts/comprobar_faldones.mjs`, todo el municipio, 2,20 millones de m² de talud en planta):

| Qué | Tapado |
|---|---|
| Ríos y quebradas | 228 m² |
| Otras calzadas | 6 m² |
| Senderos y vías sin pavimento | 212 m² |
| Paños de fachada a ras de su andén (donde van las puertas), de 4.074 | 9, el peor 1,4 m |
| Los demás paños (costados, traseras, sótanos y pisos altos), de 327.483 | 3.260 tienen el talud más de 0,2 m por encima de su base |

**Rendimiento** (este equipo, 540 x 960 a densidad doble, cámara quieta y girando; una corrida de cada una):

| Lugar | Cuadro, mediana sin / con | Dibujo, mediana sin / con | Triángulos sin / con |
|---|---|---|---|
| Centro | 16,7 / 16,7 ms | 9,5 / 9,8 ms | 2,06 / 2,10 M |
| Ladera | 16,7 / 16,7 ms | 6,3 / 6,8 ms | 1,02 / 1,04 M |
| Puente | 16,7 / 16,7 ms | 7,9 / 7,8 ms | 1,51 / 1,55 M |

Se mantiene en 60 cuadros por segundo. Armarlos cuesta ~90 ms de procesador por hoja, repartidos en cuadros de 5 ms, con un paso suelto de hasta 64 ms. La memoria de JavaScript subió entre 89 y 157 MB en esta corrida (incluye basura sin recoger). **No se probó en un teléfono.**

**Peatones y tráfico en los puentes:** antes cruzaban por la vía de abajo, tapada por el puente. Ahora siguen el tablero (`vias.ts` › `tableroEn`) en los 21 puentes genéricos: 539 puntos de recorrido, todos a la altura del tablero, hasta 5,4 m más arriba que antes. [Antes y después](puente-peatones.jpg).

**Conducir uno mismo:** el carro va por el tablero (`conduccion.ts` › `tablero`) y no atraviesa la baranda. Probado con las teclas en los 21 puentes, ida y vuelta: llega siempre y no se hunde; en el de 6.37947, -75.46548 da un salto de ~2,5 m si corta la curva de la entrada. La vía inferior que se pudo recorrer pasa por debajo sin saltar al tablero; otras dos no se probaron. [Antes y después](puente-conduciendo.jpg). La avioneta toma también el tablero como suelo (sin probar).

## Pendiente

1. Calzada-terreno: queda visible en el 21 % de esos 101 km; no se revisó caso por caso.
2. En la ladera hay un cruce cuya calzada sale en picos (x -4053, z 2968). Ya estaba así: es la forma horneada de la calzada y los faldones no la arreglan.
3. Bajar la memoria y el paso suelto de 64 ms, y probar en un teléfono, antes de publicar.
4. El puente de 6.35808, -75.49879 tiene un extremo a ~9 m de la vía más cercana y ~3 m sobre el terreno: quien llegue por esa vía pasa por debajo. Es su trazado de siempre; no se cambió.
5. Decidir con el usuario cuándo publicar, y qué hacer con lo que pisa el andén.
