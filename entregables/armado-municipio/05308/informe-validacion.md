# Informe de validación · Girardota (05308, id 49)

2026-12-22 15:39 · modo: validar lo ya generado · `python -I scripts/armar_municipio.py 05308`

**Resultado: sin errores.**

## Pasos

| paso | estado | s | métricas |
|---|---|---|---|
| `relieve` | ok |  | bbox=[-75.504, 6.303400000000001, -75.3883, 6.449299999999999], dif_bbox_grados=0.0, celdas=[513, 646], alt_min=1302.1, alt_max=2712.0, paso_m=25.0, tallado=True |
| `vias_edificios` | ok |  | vias=3196, edificios=44735, vias_fuera_del_recuadro=0.0, vias_cobertura=0.963, edificios_fuera_del_recuadro=0.0, edificios_cobertura=0.952 |
| `vias_meta` | ok |  | filas_vias=3196, filas_meta=3196 |
| `cauces` | ok |  | cauces=317, lagos=6 |
| `infraestructura` | ok |  | lineas=19, subs=3, plantas=4 |
| `catastro` | ok |  | construcciones=45675, tipo=arcgis, cobertura=0.952, pisos_max=7, pisos_medio=0.72 |
| `senalizacion` | ok |  | senales=218 |
| `ortofoto` | ok |  | bytes=1566331, px=[3072, 3872], proporcion_esperada=1.26, proporcion=1.26, fraccion_vacia=0.0007 |
| `ortofoto_niveles` | ok |  | origen=328d12a878, archivos=49 |
| `asentar` | ok |  | filas_rasante=3658, construcciones=45675 |
| `tallar` | ok |  | tallado=True, celdas_cambiadas=137956, cambio_max_m=12.6 |
| `asentar_2` | ok |  | filas_rasante=3658, construcciones=45675, brecha_mediana_m=1.3, brecha_p95_m=2.7, brecha_p99_m=3.75 |
| `red_vial` | ok |  | tramos=1329 |
| `red_vial_unificada` | ok |  | tramos=1937 |
| `red_vial_estado` | ok |  | tramos_sin_pavimentar=394 |
| `ordenar_viviendas` | ok |  | antes=45675, despues=45249, conservadas=0.9907 |
| `cercas` | ok |  | claves=['u', 'r'] |
| `jardines` | ok |  | jardines=7612, arboles=7612 |
| `pisos_imposibles` | ok |  | pisos_max_catastro=7, pisos_max_catastro-asentado=7, pisos_max_catastro-ordenado=7 |
| `pisos_locales` | ok |  | pisos_max_catastro=7, pisos_max_catastro-asentado=7, pisos_max_catastro-ordenado=7 |
| `calzada` | ok |  | principal=319, local=2525, acera=6547, cobertura_municipio=0.9954, cobertura_rasante=0.9949, vertices_medidos=43233 |
| `binarizar` | ok |  |  |
| `relieve_niveles` | ok |  |  |
| `precalcular_cauces` | ok |  | con_precalculo=True |

## Fuentes
31 archivos con huella en `manifiesto-fuentes.json`.

## Lo que no corre este orquestador
- `generar_barrios.py`: capa de manzanas del AMVA y nombres del PBOT 2020 de Girardota
- `generar_cantera.py`: la cantera de Girardota
- `proyectar_trafico_trapiche.py`: el peaje El Trapiche
- `estimar_trafico_vias.py`: calibrado con Girardota
- `generar_puntos.py`: puntos de interés de Girardota
- `generar_tanques.py`: patio de tanques de Girardota
- `generar_instalaciones_agua.py`: figura del PBOT de Girardota
- `generar_redes_agua.py`: geoportal de EPM (solo cubre su zona)
- `nivelar_plataformas.py`: plataformas de Girardota
- `generar_equipamientos_catastro.py`: necesita los puntos de interés del municipio (T48/T35)
- `generar_industrias_catastro.py`: necesita el inventario de industrias del municipio (T48/T35)
- `ordenar_manzanas.py`: su salida (edificios-ordenados) no la lee el mapa
- `generar_relieve_vectorial.py`: solo la usa una página de Girardota
- `precalcular_sin_industrias.py`: abre Chromium con la compilación del mapa (que sigue fija a Girardota, T48): se corre aparte, después de compilar
- `hornear_teselas.mjs / hornear_hlod.mjs`: necesitan el volcado del navegador (T41/T46): se corren aparte
