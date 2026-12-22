# T31 · Inventario y propuesta de esquema (antes de refactorizar)

22-dic-2026. Rama `claude/objective-pike-ecc08b`.

## Inventario: lo que hoy está fijo a Girardota o al AMVA

**Scripts (los de ortofoto, relieve, vías y catastro)**

| Dónde | Qué está fijo |
|---|---|
| ~25 scripts (`generar_relieve`, `generar_vias_*`, `generar_calzada`, `asentar_vias_edificios`, `generar_catastro_3d`…) | número de municipio `49` como valor por defecto; ninguno acepta el código DANE |
| `generar_relieve.py` | margen 0,012°, zoom 13, paso 25 m (iguales para todos, pero sin lugar donde cambiarlos) |
| `generar_ortofoto_s2.py` | EPSG 32618 (zona 18N), rango de fechas, 3072 px, comentario de teselas MGRS 18NVN/18NVM |
| `generar_vias_edificios.py` | 4 ids de OSM excluidos (cancha junto a La Ferrería), 1 unión de extremos (E R La Holanda), Overture como única fuente de edificios |
| `generar_calzada.py` | zona de la unión: círculo de 900 m en (170, −60) del modelo (casco urbano de Girardota) |
| `red_vial_girardota.py` (+ `red_vial_unificada/estado`) | archivo IGAC `igac_vias_girardota.geojson`, `ID_MUNICIPIO = 49`, ruta `vias-49.json`, `red-vial-49-google.html`, diccionarios de códigos IGAC (supuestos) |
| `generar_catastro_3d.py` | servicio ArcGIS del AMVA `Girardota_Catastro`, capas 4 y 5, nombres de campos (`PK_PREDIOS`, `NO_PISOS`…), códigos 020/077/L, 3 canchas cubiertas por coordenada, zona de urbanización Llano Azul |
| `generar_cercas.py`, `generar_jardines.py` | mismo servicio del AMVA copiado a mano |
| `generar_barrios.py` | capa «Manzanas» del AMVA y nombres de barrios del PBOT 2020 (figura 1-2): datos solo de Girardota |
| `generar_cantera.py`, `proyectar_trafico_trapiche.py`, `estimar_trafico_vias.py`, `generar_puntos.py`, `generar_referencias_juego.py`, `lamina_ortofoto.py`, `generar_poblacion_veredas.py` | sitios, peaje, DANE `05308` y recuadros escritos en el código: son de Girardota por naturaleza |
| `*.mjs` (`niveles_relieve`, `binarizar_rasante_calzada`, `precalcular_cauces`, `hornear_*`) | id `49` por defecto |

**App (`src/app/features/mapa3d`)**: un solo `ID_MUNICIPIO = 49` y `CODIGO_DANE = '05308'` en `mapa3d.component.ts` gobiernan todas las rutas de datos; el resto fijo son textos y sitios («Girardota» en cámara, cielo, tráfico, redes `CASETA_SUB`, créditos, `puntos/49.json` y `-49` en `equipamientos.ts`). Eso es T48/T35, no este encargo.

## Esquema propuesto: `scripts/municipios/<DANE>.json`

```
esquema, dane (texto de 5 cifras), id, nombre, departamento
relieve    {margen_grados, zoom, paso_m}          el recuadro sale del límite oficial (municipios.json, campo b) + margen; no se copia
ortofoto   {fuente, epsg, ancho, desde, hasta}
vias       {igac|null, osm_ids_excluidos[], uniones[], calzada_zona [x,z,radio]|null}
edificios  {fuente: overture}
catastro   tipo arcgis: {servicio, capas, campos, codigos, canchas_cubiertas, zonas_urbanizacion, creditos}
           tipo overture: sin catastro, solo las huellas de Overture/OSM
pbot       informativo
```

Los scripts aceptan el código DANE o el número (`python -I scripts/generar_relieve.py 05308`); sin argumento siguen usando Girardota. Un módulo `scripts/municipio.py` lee, valida (`comprobar`) y genera borradores (`nuevo <DANE>`, solo con datos locales).

Decisión de diseño: el recuadro **no** se guarda en el archivo para que no pueda quedar distinto del límite oficial.
