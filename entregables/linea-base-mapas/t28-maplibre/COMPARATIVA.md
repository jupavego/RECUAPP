# Mapa 2D: Google Maps (2026-12-12) frente a MapLibre + PMTiles (T28)

| | Google (línea base) | MapLibre (T28) |
|---|---|---|
| Tiempo hasta el mapa completo | 1,9 s | 1,33 s (mediana de 3; 1,33 / 2,13 / 1,33) |
| Peticiones al abrir el mapa | 71 (34 a Google) | 11 (0 a Google) |
| Bytes al abrir el mapa | 495 KB | 346 KB |
| Peticiones por vista (02, 03, 04) | 18 / 18 / 18 | 6 / 7 / 4 |
| Peticiones a Google en toda la sesión | 91 | 3 (Google Fonts de `index.html`, ajeno al mapa) |
| Clave y facturación | sí | no |

- Recorte del mapa base: `public/data/mapa/base/girardota.pmtiles`, 10,06 MiB (z0-15). Se lee por rangos: solo
  baja lo que se ve. Se regenera con `scripts/mapa2d/recortar_pmtiles.py`.
- MapLibre suma un fragmento perezoso de ~250 KB comprimidos (`mapa-component`) y `maplibre-gl.css` (8 KB comprimidos).
  Se bajan con la sección del mapa y no se cuentan en «al abrir el mapa».
- MapLibre usa teselas de 512 px: el zoom 12 de Google equivale al 11 de MapLibre (`capturar.py` ya lo convierte).

## Diferencias visuales para revisar
- Menos nombres de veredas en el mapa base: Google rotula muchas «Vda. …»; OpenStreetMap tiene menos lugares con
  nombre. Los nombres de las veredas siguen saliendo en la etiqueta al pasar el mouse y en los filtros.
- El fondo es crema y verde de la marca, sin el sombreado de montaña que Google pone en «Mapa»; el relieve está en
  «Relieve».
- «Satélite» solo cubre Girardota: usa la ortofoto del 3D, que hoy es Sentinel-2 de EOX (no comercial, T2).
