# T26: prueba de fuentes para la ortofoto (cabecera de Girardota), 2026-12-12

Recuadro de la cabecera: lon -75.452 a -75.440, lat 6.372 a 6.384 (unos 1,3 × 1,3 km). Lámina: `lamina-cabecera.png`.
Los recortes `recorte-*.png` están a la escala de la textura del mapa (unos 4,2 m por píxel), salvo la B (1600 px, unos 0,8 m por píxel en la muestra).

| | Actual | A: mosaico propio Sentinel-2 | B: IGAC / CartoAntioquia 2010 |
|---|---|---|---|
| Fuente | EOX «Sentinel-2 cloudless 2020» (teselas z15) | Copernicus Sentinel-2 L2A, COG de Earth Search (AWS Open Data), procesado por nosotros | Ortofoto Copacabana/Girardota 2010 Z4 (IGAC, Gobernación, AMVA), servicio ImageServer de GeoMedellín |
| Fecha | 2020 | 36 pasadas, 2025-01 a 2026-12 | 2010 |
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

Antes de T2 conviene terminar el ajuste de color: probar `--percentil 35` (quita la bruma fina que la SCL no marca; la corrida quedó lanzada) y bajar un poco el brillo de la vegetación (`--gamma 0.7`, `--contraste 0.2`), y revisarla en las vistas 3D de T25 (3d-02, 3d-07, 3d-08), que esta prueba no alcanzó a capturar.

## Reproducir la candidata A

```
python -m pip install rasterio pystac-client numpy pillow
python -I scripts/generar_ortofoto_s2.py 49 --hilos 4 --salida <ruta>.jpg      # unos 4 min, ~0,8 GB, poca CPU
python -I scripts/generar_ortofoto_s2.py 49 --solo-color --gamma 0.7 ...       # retocar color sin volver a leer
python -I scripts/lamina_ortofoto.py <ruta>.jpg <igac2010.jpg> entregables/prueba-fuentes-ortofoto
```

En este equipo va por la cola de TRADINGBOT (`--min-ram-mb 1500`). Para T2: `--salida public/data/mapa3d/ortofoto-49.jpg` y
actualizar la entrada de la ortofoto en `public/data/fuentes.json` (licencia y atribución de Copernicus).
Nota técnica: Earth Search ya resta el desfase BOA de la línea base ≥ 04.00 (`earthsearch:boa_offset_applied`); el script lo respeta.
