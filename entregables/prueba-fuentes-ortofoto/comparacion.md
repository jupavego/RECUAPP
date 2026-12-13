# T26: prueba de fuentes para la ortofoto (cabecera de Girardota), 2026-12-12

Recuadro de la cabecera: lon -75.452 a -75.440, lat 6.372 a 6.384 (unos 1,3 × 1,3 km). Lámina: `lamina-cabecera.png`.
Los recortes `recorte-*.png` están a la escala de la textura del mapa (unos 4,2 m por píxel), salvo la B (1600 px, unos 0,8 m por píxel en la muestra).

| | Actual | A: mosaico propio Sentinel-2 | B: IGAC / CartoAntioquia 2010 |
|---|---|---|---|
| Fuente | EOX «Sentinel-2 cloudless 2020» (teselas z15) | Copernicus Sentinel-2 L2A, COG de Earth Search (AWS Open Data), procesado por nosotros | Ortofoto Copacabana/Girardota 2010 Z4 (IGAC, Gobernación, AMVA), servicio ImageServer de GeoMedellín |
| Fecha | 2020 | 36 pasadas, 2025-01 a 2026-12 (percentil 35 por píxel) | 2010 |
| Resolución | 10 m nativos, remuestreados | 10 m nativos (B02, B03, B04), remuestreo Lanczos y realce leve | 15 cm urbano, 40 cm rural |
| Licencia | CC BY-NC-SA 4.0 | Aviso legal de datos Copernicus (libre, gratuito, sin restricción de uso) | Ficha dice «Abierta CC BY SA», pero el campo de limitación de uso trae el contrato del convenio CartoAntioquia: «sin fines de comercialización»; el IGAC tiene el derecho exclusivo de comercializarla |
| Uso comercial | No | Sí | No (por contrato); dudoso en el mejor caso |
| Atribución | «Sentinel-2 cloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)» | «Contiene datos modificados de Copernicus Sentinel 2025-2026» | Citar a las entidades del convenio |
| Nubes | Ninguna visible | Ninguna: máscara SCL (nube, cirro, sombra) con margen; mínimo 9 y mediana 27 observaciones limpias por píxel, 0 huecos | Ninguna |
| Color | Verde oscuro, algo apagado | Más claro y natural en techos; vegetación un poco lavada en la vista completa y una bruma leve en el sur del municipio | Natural, de foto aérea |
| Nitidez | Borrosa (z15 suavizada) | Claramente más nítida que la actual: se leen manzanas, la cancha, bodegas y cantera | Muy superior: calles y casas individuales; pero 16 años desactualizada |

## Otras fuentes revisadas (candidata C)

- **IGAC, Colombia en Mapas / mapas.igac.gov.co**: la carpeta `imagenes` solo publica la ortoimagen de Solano (Caquetá); no hay ortoimagen de Girardota descargable. La licencia CC BY 4.0 de la Res. 616/2020 cubre los datos abiertos del IGAC, pero la página de datos abiertos no la declara para ortoimágenes. Queda documentado: no hay B utilizable.
- **GeoMedellín 2024 (10 cm, CC BY-SA 4.0 declarada)**: solo cubre Medellín; no llega a Girardota.
- **OpenAerialMap (CC BY 4.0)**: 0 imágenes en el recuadro del municipio.
- No probadas por licencia: Planet NICFI (no comercial), Maxar Open Data (CC BY-NC), Esri/Google/Bing (de pago).

## Recomendación para T1

**Usar la candidata A (mosaico propio de Sentinel-2 L2A).** Es la única con uso comercial claro, es más reciente (2025-2026) y queda más nítida que la actual en la cabecera, sin nubes. Se reproduce para cualquier municipio cambiando solo el recuadro (`scripts/generar_ortofoto_s2.py`). La B se ve mucho mejor, pero es de 2010 y su contrato prohíbe el uso comercial: solo valdría si la Alcaldía o el IGAC entregan por escrito una ortofoto reciente con licencia abierta (vale la pena pedirla en la reunión; sería una mejora posterior sobre la cabecera, no un bloqueo).

## Ajuste final de la candidata A (2026-12-13)

- **Percentil 35 en vez de mediana:** quita la bruma lechosa del sur del municipio (una franja verde azulada sobre las veredas altas) sin oscurecer de más. Techos y vegetación quedan casi iguales y el sur gana contraste. Queda como valor por defecto del script.
- **Color de la vegetación:** `--gamma 0.70 --contraste 0.20` (ganancia 3,0, saturación 1,3, rodilla 0,75). También se probaron 2,8/0,72/1,25/0,25 (más apagada) y 3,0/0,68/1,2/0,15 (más lavada); esta es la más natural y también queda por defecto.

## En el mapa 3D (vistas de T25)

Las capturas con la candidata A están en `entregables/linea-base-mapas/t26-candidata-a/` (mismas cámaras y ventana que `2026-12-12/`) y las láminas `antes-despues-<vista>.png`, en esta carpeta. La candidata se cargó con el interruptor solo de desarrollo `?ortofoto=s2`, que lee `public/data/mapa3d/ortofoto-49-s2.jpg`, un archivo temporal que no está en el commit. Pico de Chromium: 2,5 a 2,6 GB por vista, una a la vez por la cola de TRADINGBOT, contra una compilación de desarrollo servida en estático.

| Vista | Qué se ve con la candidata A |
|---|---|
| 3d-01 general | Más clara y con más textura en las laderas (se distinguen potreros, cultivos y rastrojos); el verde es un poco más amarillo que el de EOX. Sin nubes ni bruma en el sur. Igual o mejor. |
| 3d-02 parque y catedral | Igual de legible; la cantera y los potreros del norte tienen más contraste. Hay algunas manchas claras al nordeste, junto a la quebrada: techos blancos de 10 m estirados sobre el relieve. Equivalente. |
| 3d-07 noche | Prácticamente igual; desaparecen manchas rojizas y moradas que tenía la de EOX al suroeste. Igual o mejor. |
| 3d-08 calle del parque | La ladera del fondo se ve más definida, pero aparece una mancha blanca en la loma, detrás de los edificios (una bodega o un techo claro a 10 m). Algunos árboles cambian de amarillo a verde porque el mapa toma su tono de la ortofoto. Equivalente, con ese detalle por revisar. |

Conclusión: en las cuatro vistas la candidata A queda igual o mejor que la actual y no trae fallos nuevos, salvo las manchas claras de techos grandes en laderas, que se ven de cerca. En T2 se pueden suavizar si molestan, bajando `--rodilla` o atenuando los píxeles muy claros fuera del área urbana. El crédito en pantalla todavía dice «Sentinel-2 © EOX»: hay que cambiarlo con T2/T4.

## Reproducir la candidata A

```
python -m pip install rasterio pystac-client numpy pillow
python -I scripts/generar_ortofoto_s2.py 49 --hilos 4 --salida <ruta>.jpg      # unos 4 min, ~0,8 GB, poca CPU
python -I scripts/generar_ortofoto_s2.py 49 --solo-color --gamma 0.7 ...       # retocar color sin volver a leer
python -I scripts/lamina_ortofoto.py <ruta>.jpg <igac2010.jpg> entregables/prueba-fuentes-ortofoto
python -I scripts/lamina_vistas_3d.py 2026-12-12 t26-candidata-a entregables/prueba-fuentes-ortofoto "Después: candidata A" 3d-01-general 3d-02-parque-catedral 3d-07-noche-cabecera 3d-08-calle-parque
```

En este equipo va por la cola de TRADINGBOT (`--min-ram-mb 1500`). Para T2: `--salida public/data/mapa3d/ortofoto-49.jpg` y
actualizar la entrada de la ortofoto en `public/data/fuentes.json` (licencia y atribución de Copernicus).
Nota técnica: Earth Search ya resta el desfase BOA de la línea base ≥ 04.00 (`earthsearch:boa_offset_applied`); el script lo respeta.

## Resultado (T2, 2026-12-13)

La candidata A quedó como ortofoto oficial: `public/data/mapa3d/ortofoto-49.jpg` (1,58 MB, la de EOX pesaba 1,61), con
suavizado de techos claros, JPG calidad 76 y manifiesto en `entregables/ortofoto-s2/ortofoto-49-manifiesto.json`.
El interruptor `?ortofoto=s2` se retiró. Vistas y láminas: `entregables/linea-base-mapas/t2-ortofoto-s2/` (ver `notas.md`).
