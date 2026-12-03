# Malla vial del mapa 3D: de dónde sale lo que se dibuja

Generado por `scripts/auditar_malla_vial.py` con los datos de `public/data/mapa3d/`. No lo edite a mano: vuelva a correr el script.

## Cobertura de los datos de OpenStreetMap, por clase de vía

Fracción de los kilómetros de cada clase que traen el dato (`vias-meta-49.json`).

| Clase | Vías | km | Carriles | Sentido | Superficie | Nombre | Vel. máx. | Andén |
|---|---|---|---|---|---|---|---|---|
| principales | 211 | 117 | 64 % | 47 % | 97 % | 87 % | 29 % | 0 % |
| locales | 2461 | 715 | 2 % | 2 % | 21 % | 6 % | 1 % | 0 % |
| senderos | 524 | 159 | 9 % | 0 % | 15 % | 12 % | 0 % | 3 % |

Lo que no trae dato se dibuja con el supuesto de siempre: ancho de la clase recortado al hueco entre fachadas, doble sentido y asfalto.

## Qué se hace con cada dato

| Dato | Efecto en el 3D |
|---|---|
| Carriles | Ancho de la calzada: carriles × 3,5 m + 0,6 m de berma por lado, entre el mínimo de la clase y su tope (`asentar_vias_edificios.py`) |
| Superficie (`surface`) | Repinta de grava o tierra las vías que no son asfalto: 68 km afirmado y 72 km tierra (`red_vial_estado.py`; el IGAC solo completa donde OSM no dice nada) |
| Puente, viaducto y capa | 115 vías elevadas: tablero recto entre estribos, vigas de borde, pilas y barandas; 38 vías (puentes y sus accesos) suben a un paso a desnivel (0.5, 1.3, 1.7, 1.9 m) |
| Tipo de sendero (`footway`, `steps`, `cycleway`, `path`, `track`) | Ancho y cara propios: andén peatonal, escalera, ciclorruta, sendero de tierra y camino |
| Señales puntuales | Cruces peatonales, semáforos con ciclo de 60 s, pare y ceda el paso |
| Sentido (`oneway`) | Guardado en `vias-meta`; todavía no cambia el tráfico, que sigue infiriendo la doble calzada por geometría |
| Nombre, velocidad máxima, andén | Guardados en `vias-meta`; aún sin uso visual |

## Señalización

| Elemento | Origen | Cantidad |
|---|---|---|
| cruces peatonales | OpenStreetMap | 8 |
| cruces peatonales | supuesto | 191 |
| semáforos | OpenStreetMap | 1 |
| ceda el paso | OpenStreetMap | 14 |
| pare | OpenStreetMap | 2 |
| paraderos | OpenStreetMap | 2 |

- Los cruces de OSM son pocos (8 en todo el municipio). Las cebras **supuestas** se colocan en cada brazo de una intersección urbana con jerarquía o de cuatro brazos (`generar_senalizacion.py`): es una convención de diseño, no un inventario de lo que hay en la calle.
- OSM tiene **un solo semáforo** en el municipio (Carrera 15 con Calle 5b). El intercambio del Viaducto no trae ninguno: si existen, hace falta el inventario de señalización de Tránsito para ubicarlos.

## Lo que no existe en las bases (y por tanto no se dibuja)

- Inventario oficial de semáforos, señales verticales y demarcación horizontal.
- Andenes mapeados: solo 7 vías de OSM llevan `sidewalk`. El mapa los deduce del hueco entre calzada y fachada.
- Pasarelas peatonales y túneles: OSM los marca (`bridge` en `footway`, 4 `tunnel`), pero el mapa los dibuja a nivel.
- IGAC: 62 tramos a escala 1:100.000; el código de tipo de vía no tiene diccionario oficial.
