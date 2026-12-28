# Auditoría: huecos entre andén, calzada y terreno (mapa 3D)

Fecha: 2026-12-28. **Estado: diagnóstico, medición y camino elegido. El prototipo no está conectado a la app y no hay imágenes de antes y después.**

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
| **B. Faldones** (primera versión) | **1,1 %** | **8,0 %** | 0,03 % | 1,89 M de triángulos en todo el municipio; 22 ms por hoja de media y 504 ms la peor, en Node |
| C. Malla única con triangulación restringida | no medido | no medido | no medido | Rehacer relieve y hornear de nuevo |

Con B, calzada-terreno baja a 25,0 % y uniones a 7,1 %. Son cifras de cálculo sobre la geometría, no de lo visto en pantalla.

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
- Puentes genéricos (`construirPuentes`): el pasamanos mide 2,4 m de grueso y termina a 9,4 m sobre el andén; una casa de un piso mide 3 m. Es lo más desproporcionado que se halló en el código. **No se cambió: hay que preguntarlo**, porque el usuario pidió que esos puentes se vean.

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

## Pendiente

1. Terminar `utils/faldones.ts`: la copia actual quedó a medio editar y no compila (partir los lados largos y repartir el armado entre cuadros).
2. Conectarlo en `capas/teselas3d.ts` detrás de `?faldones=1` y volver a medir con `scripts/medir_huecos.mjs --faldones` (hoy ese script no arranca, porque importa el archivo anterior).
3. Compilar, y comparar con las mismas cámaras: Calle 7, parque, Calle 6, retorno, intercambio, vereda en ladera, puente y cruce a desnivel.
4. Comprobar puentes, puertas, ríos, tráfico y rendimiento. **Nada de esto se ha comprobado.**
5. Decidir con el usuario qué hacer con lo que pisa el andén y con las barandas de los puentes.
