# Auditoría: relieve e integración con edificios y estructuras (mapa 3D)

Fecha: 2026-12-02. Alcance de esta primera fase: equipamientos con losa. Casas del catastro, vías, piscinas y tanques quedan para la fase 2.

## Qué pasa en la zona del parqueadero de camperos

`construirEquipamientos()` (`mapa3d.component.ts:6545`) muestrea la huella en una cuadrícula de 5 × 5 y apoya la losa en el **punto más alto** más 1 m. Bajo la losa mete una caja hasta el punto más bajo. El terreno no se toca.

En una ladera eso levanta un podio de pared vertical en el lado bajo, con las calles al nivel original. Es el muro blanco que se ve junto al centro comercial y el parqueadero. Por eso la zona queda inaccesible: los accesos llegan al pie de un muro.

| Sitio | Huella (m) | Desnivel en la huella | Podio visible (con +1 m) |
|---|---|---|---|
| Parqueadero de buses veredal (camperos) | 60 × 44 | 10,8 m | 11,8 m |
| Central de transporte veredal (calle 5B) | 40 × 36 | 9,2 m | 10,2 m |
| Parqueadero Santa Ana | 56 × 46 | 10,4 m | 11,4 m |
| Centro comercial (manzana del parque) | 29 × 23 | 5,7 m | 6,7 m |

Las alturas ya llevan la exageración del relieve ×1,6 (`EXAGERACION`, línea 33). Medidas en el mapa en vivo, 124 equipamientos, 89 con losa.

## Alcance del problema (equipamientos con losa)

Los peores, en metros de desnivel dentro de la huella: la escuela rural Faustino Zapata (35), La Holanda parte alta (32), la pista de patinaje (31), la cancha sintética del Inder (27), el colegio Cenforma (24), el Coliseo Metropolitano (24), la Plaza de Mercado (19), el Parque principal (18) y la piscina del Inder (17). Es un defecto del método, no de una zona. Todo equipamiento con losa en ladera tiene el mismo muro.

## Causa raíz

El terreno es una malla fija (`relieve-49.json`) y las estructuras se acomodan a ella con `max()`. Lo correcto, y lo que hacen los motores de juego y las herramientas de ciudad, es lo inverso: **la estructura aplana su terreno** y la malla se transforma con un talud suave. Además, `asentar_vias_edificios.py` calcula la rasante contra esa malla; si el terreno cambia después, las vías ya no casan. La nivelación tiene que ocurrir antes, en los datos del relieve.

## Qué existe afuera (verificado por búsqueda)

No encontré una librería lista para three.js. Sí hay patrones aplicables:

- **Unity Terrain Tools, Slope Flatten**: aplana conservando la pendiente media bajo el pincel ([documentación](https://docs.unity3d.com/Packages/com.unity.terrain-tools@2.0/manual/effects-slope-flatten.html)).
- **`TerrainFlattener` de S1MAPI** (mod de Unity): aplana bajo la huella a una cota objetivo, con `blendDistance` para el talud, y **solo baja el terreno, nunca lo sube**, para no crear muros de tierra ([API](https://ifbars.github.io/S1MAPI/api/S1MAPI.Building.Structural.TerrainFlattener.html)).
- **World Creator, filtro Flatten con Border Blend**: interpola hacia una cota con distancia de mezcla configurable ([docs](https://docs.world-creator.com/reference/terrain/filters/general/flatten)).
- **CityEngine, modelado sobre terreno**: los edificios se acomodan al terreno en el propio generador ([tutorial](https://doc.arcgis.com/en/cityengine/2025.1/tutorials/tutorial-14b-advanced-polygonal-modeling.htm)).
- **OSM2World** ([repo](https://github.com/tordanik/OSM2World)): con SRTM el terreno atraviesa los edificios. Un colaborador de GSoC lo resolvió recortando la huella del terreno, aún sin integrar ([nota](https://community-cdn.openstreetmap.org/t/gsoc-indoor-tagging-support-for-osm2world/90100/1)). Su hoja de ruta de 2026 incluye asumir planicie o pendiente de vías y aguas ([blog](https://osm2world.org/blog/2026/06/03/ptf-roadmap-2026-osm-3d-terrain/)). No hay solución terminada que copiar.
- **Cesium ClippingPolygon**: oculta terreno dentro de una huella, no lo aplana ([tutorial](https://cesium.com/learn/cesiumjs-learn/cesiumjs-clipping-polygons/)). No aplica a nuestra malla propia.

La fórmula que repiten todas: `h = mix(cota, h_original, smoothstep(0, d_mezcla, distancia_a_la_huella))`, con distancia con signo a la huella.

## Propuesta de corrección

1. **Nivelar en los datos (la buena).** Un paso nuevo antes de `asentar_vias_edificios.py` que "estampe" cada huella en `relieve-49.json`:
   - cota objetivo = mediana de la huella (corte y relleno parejos), no el máximo;
   - talud con `smoothstep` y pendiente máxima ~1:2, y el mismo trato para las vías principales que bordean la huella;
   - orden de estampado por área, y los sitios vecinos (central, parqueadero, centro comercial) se resuelven juntos para no pelear;
   - el mapa deja la losa a la cota del terreno nivelado, sin caja de podio.
2. **Parche inmediato en el mapa (sin regenerar datos).** Cambiar `Math.max(...alturas)` por una cota cercana a la mediana y limitar el podio visible a ~1,5 m, con un talud corto en vez de pared. Reduce el muro, pero deja zonas de corte donde la losa se hunde. Es transitorio.
3. **Compuerta de auditoría.** Un script que recorra equipamientos, piscinas, tanques y casas y reporte todo lo que supere un umbral de podio o de hundimiento. Se corre después de cada regeneración, como ya pasa con `conflictos-49.geojson`.

## Pendiente en la fase 2 (sin medir todavía)

- Casas del catastro: `n` (piso) contra terreno, pisos sobre media ladera.
- Piscinas y tanques: usan el mismo `max()`.
- Vías: tramos que flotan o se entierran, y pendiente máxima transitable.
- Si el estampado cambia la cota de calles ya asentadas.

## Riesgos

- Estampar ~89 huellas puede mover vías cercanas; hay que correr toda la cadena del skill `asentar-vias-edificios` después.
- La cadena pesada (asentar vías, ordenar viviendas) va por la cola de TRADINGBOT, un proceso, ~1,2 GB.
- Catastro y vías son datos reales: no se cambian, solo el terreno.

## Resultado de la fase 1 (2026-12-02)

Implementada la nivelación en los datos (`scripts/nivelar_plataformas.py`) y corrida toda la cadena. Podio visible medido en el mapa: parqueadero de buses veredal 11,8 → 3,7 m, central de transporte 10,2 → 1,3 m, Santa Ana y centro comercial 1 m, catedral 1 m. Quedan la Plaza de Mercado (~10 m) y el Parque principal (7 m) por la malla de ~25 m y los vecinos de distinto nivel, y varias escuelas rurales con barrancos en el DEM. Siguiente: fase 2 (casas, piscinas, tanques, vías) y densificar el relieve localmente.

## Resultado de la fase 2 (2026-12-02)

Medido sobre los datos y en el mapa en vivo (alturas en pantalla, ya con ×1,6):

- **Tanques:** sin problema (25 tanques, solo uno con más de 2 m de diferencia bajo la base). No se tocaron.
- **Casas del catastro y complemento:** 3 452 casas tenían el piso más de 3 m por encima de todo su terreno (hasta 62 m de muro en el peor caso), casi todas del complemento OSM/Overture, junto a vías que van por la cresta mientras la casa queda en la pendiente. Ahora el piso no pasa de `TOPE_PISO_SOBRE_TERRENO` (1,5 m) sobre el punto más alto de su huella: flotando 3 452 → 0; exposición p95 15,0 → 9,0 m, p99 22,2 → 13,6 m, máximo 62 → 35 m.
- **Piscinas (536):** el muro visible tenía una mediana de 3,3 m (298 de más de 3 m). Ahora el agua va a la mediana del contorno, con tope `TOPE_PISCINA` (1,2 m) sobre el punto más bajo: muro visible de ~1,3 m.
- **Pendiente de vías:** no se midió (queda para una fase 3).

Dato no resuelto: al comparar con los archivos del último commit salen más casas flotando que antes (1 585 → 2 425 entre las comunes), pero `scripts/asentar_vias_edificios.py` y `scripts/red_vial_estado.py` tienen cambios sin commitear que no son de esta fase, así que no se pudo aislar cuánto viene de la nivelación y cuánto de esos cambios. El tope de piso corrige el síntoma en ambos casos.

## Resultado de la fase 3: vías (2026-12-02)

Medido sobre `rasante-49.json` y el relieve (metros reales; la pendiente es de la rasante del eje).

Hallazgo: la calzada se asentaba en el borde más alto de su sección para que el terreno no la atravesara (`alza` en `asentar_vias_edificios.py`). En las vías principales, de hasta 34 m de ancho en ladera, eso las dejaba sobre terraplenes: de los 1 943 puntos con el eje a más de 6 m sobre el terreno, el 87 % estaba pegado al borde alto de la sección (desnivel transversal mediano 13,6 m en 34 m de ancho). Es el mismo defecto de los podios de las losas.

Corrección probada: `nivelar_plataformas.py` con `CORREDORES=1` (opcional; por defecto solo nivela las losas) abre corredores en el relieve a lo largo de las 147 vías principales (114 km, sin puentes, viaductos, túneles ni vías a otra capa): anula la pendiente transversal en 25 m a cada lado del eje, mezcla de vuelta en 25 m más, con corte o relleno máximo de 10 m por nodo. Es el equivalente de las splines de paisaje de Unreal.

| Vías principales (117 km) | Antes | Ahora |
|---|---|---|
| Eje sobre el terreno, mediana | 1,90 m | 1,15 m |
| Eje sobre el terreno, p95 | 7,2 m | 3,0 m |
| Puntos con el eje a más de 6 m | 1 943 | 281 |
| Pendiente mediana | 7,3 % | 5,6 % |
| Pendiente p95 | 29,8 % | 21,9 % |
| Tramos de más de 12 % (ventana 60 m) | 21,9 km | 14,8 km |
| Tramos de más de 20 % (ventana 60 m) | 6,5 km | 3,4 km |

Los 281 puntos que quedan son pasos elevados reales (desnivel transversal mediano 0,8 m): puentes y rampas de pasos a desnivel.

Sin resolver: las vías locales (711 km) no cambian. El 18 % de su longitud pasa de 20 % de pendiente en ventana de 60 m (21 km pasan de 30 %), pero en el monte antioqueño eso es en buena parte real, y el eje solo supera 6 m sobre el terreno en el 0,4 % de los puntos. Abrir corredores en todas movería ~20 % del relieve; si se hace, que sea solo en el casco urbano. La pendiente de las vías principales que sigue sobre 12 % (14,8 km) viene del propio terreno de la malla de 25 m.

Nota: mientras se medía esto apareció `scripts/tallar_corredores.py`, que talla el relieve a lo largo de las vías con mínimos cuadrados y puede bajar del terreno. Es el camino normal para los corredores (corre después de `nivelar_plataformas.py` y de `asentar_vias_edificios.py`); el aplanado simple de `CORREDORES=1` queda como alternativa y fue lo que produjo la tabla de arriba. No usar los dos a la vez.
