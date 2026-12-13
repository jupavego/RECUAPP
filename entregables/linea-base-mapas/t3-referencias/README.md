# T3: referencias libres de la cantera, los tanques y 6 pines (2026-12-13)

Criterio del usuario: no mover nada de lo ya ubicado; solo cambiar la referencia a fuentes sin problema de licencia
(conocimiento propio, OpenStreetMap, Copernicus Sentinel-2). Ninguna geometría cambió: `tanques-49.json` regenerado
es idéntico byte a byte; `cantera-49.json` y las coordenadas de los pines no se tocaron.

| Lámina | Qué muestra |
|---|---|
| `cantera-contornos-2020-vs-2025.jpg` | Arriba: Sentinel-2 2019-2020 (`cantera-s2-2019-2020.jpg`, 12 pasadas, manifiesto al lado). Abajo: la ortofoto del mapa (Sentinel-2 2025-2026). Rojo foso, cian lago, amarillo corte NE, naranja plataforma O, magenta rampa. |
| `tanques-sobre-s2-2025-2026.jpg` | Tanques de `tanques-49.json` (rojo) sobre la ortofoto, con catastro (blanco) y red vial (azul) de control. |
| `pines-sobre-osm-y-s2.jpg` | Los 6 pines de conocimiento local (rojo) con los polígonos de OpenStreetMap (amarillo) sobre la ortofoto. |

Hallazgos:

- **Cantera:** los contornos coinciden con el estado de 2019-2020 (el lago trazado cae sobre el lago de entonces).
  En 2025-2026 la cantera cambió: el lago se achicó y pasó al sureste, y hay un acopio gris al centro-este. No es un
  error de ubicación (la ortofoto vieja y la nueva difieren 4-8 m por correlación de imagen) sino de fecha. Forma
  conservada: el usuario decidió dejarla así (2026-12-13), es dibujo propio sin implicaciones de licencia.
- **Tanques:** caen sobre el patio claro de tanques; a 10 m/px no se distinguen uno a uno, así que el diámetro no se
  puede comprobar con imagen libre.
- **Pines:** Plaza de Mercado y la central de la calle 5B caen sobre sus polígonos de OSM (< 2 m). El Coliseo queda
  25 m al oeste del polígono de la sede del INDER en OSM (que cubre la cubierta grande). Parqueadero de buses veredal,
  Centro comercial y Parqueadero Santa Ana no tienen objeto en OSM: conocimiento local.

Recorte 2019-2020: `python -I scripts/generar_ortofoto_s2.py 49 --recuadro -75.4520 6.3790 -75.4380 6.3920
--desde 2019-01-01 --hasta 2020-12-31 --max-escenas 12 --tierra 0 --techos 0 --ancho 400 --salida <archivo>`.
Contiene datos modificados de Copernicus Sentinel 2019-2020 y 2025-2026; polígonos © colaboradores de OpenStreetMap.
