# Tablas de T41 (generadas por resumir_t41.py)

## Bytes del tileset por nivel

| Nivel | Lado | Error geométrico | Teselas | MB | MB gzip | MB brotli | Triángulos (M, con instancias) | Árboles |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 4000 m | 40 | 20 | 1,92 | 0,95 | 0,91 | 0,36 | 10388 |
| 2 | 2000 m | 22 | 63 | 13,27 | 6,50 | 5,83 | 14,24 | 82720 |
| 3 | 1000 m | 11 | 221 | 40,51 | 20,48 | 18,90 | 16,17 | 82720 |
| 4 | 500 m | 0 | 884 | 153,59 | 76,26 | 63,10 | 37,65 | 82720 |
| **total** | | | 1188 | 209,28 | 104,18 | 88,75 | | |

## Vista inicial: bytes por la red (gzip del servidor local; en producción, brotli)

| | hoy | teselas (?tiles=1) |
|---|---:|---:|
| `/data/` en total (MB) | 6,49 | **6,47** |
| de ello, teselas (MB / peticiones) | — | 1,09 / 22 |
| peticiones a `/data/` | 30 | 50 |

Archivos que hoy se bajan y con teselas no: `mapa3d/calzada-49.bin` (1071 KB), `mapa3d/vias-estado-49.json` (43 KB)

## CPU y memoria al cargar (escritorio 1600×900, perfil vacío, `?perf` de T40)

| | «completo», s | vista inicial lista, s | CPU hilo principal hasta «completo», s | … hasta vista inicial, s | … hasta quieto, s | montón JS tras GC, MB | pico Chromium, MB | triángulos dibujados (M) | llamadas |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| hoy | 20,9 | 24,1 | 15,1 | 17,0 | 19,6 | 619 | 2213 | 8,30 | 575 |
| teselas | 12,8 | 16,0 | 7,6 | 9,5 | 11,5 | 316 | 1335 | 3,22 | 455 |
| hoy, de noche | 20,9 | 25,4 | 15,1 | 17,8 | 20,3 | 620 | 2200 | 8,30 | 576 |
| teselas, de noche | 10,8 | 14,0 | 7,4 | 9,3 | 11,4 | 317 | 1335 | 3,22 | 458 |

## Vistas fijas: lo que se dibuja

| Vista | hoy: triángulos (M) / llamadas | teselas: triángulos (M) / llamadas | teselas cargadas (acumulado) |
|---|---:|---:|---:|
| 3d-01-general | 8,19 / 546 | 3,04 / 448 | 20 (1,09 MB) |
| 3d-02-parque-catedral | 3,96 / 286 | 2,48 / 285 | 56 (10,41 MB) |
| 3d-04-peaje-trapiche | 3,16 / 320 | 2,49 / 320 | 92 (15,25 MB) |
| 3d-05-cantera | 3,71 / 281 | 3,29 / 299 | 100 (16,53 MB) |
| 3d-08-calle-parque | 6,15 / 520 | 5,82 / 525 | 124 (20,70 MB) |

## Capturas: diferencia por píxel (hoy frente a teselas)

| Vista | diferencia media (0–255) | píxeles que cambian > 24 |
|---|---:|---:|
| 3d-01-general | 11,9 | 19,2 % |
| 3d-02-parque-catedral | 3,7 | 4,3 % |
| 3d-04-peaje-trapiche | 4,3 | 4,0 % |
| 3d-05-cantera | 4,6 | 5,9 % |
| 3d-07-noche-cabecera-noche | 2,2 | 1,9 % |
| 3d-08-calle-parque | 3,7 | 4,3 % |
| inicial | 11,9 | 19,2 % |

## Año y clic (teselas)

- 2018: el catastro del año pide 39945 construcciones; las teselas cargadas dibujan 39945 (0 que no tocan) en 242 mallas; cajas de cámara y luces: 39945.
- 2050: el catastro del año pide 41073 construcciones; las teselas cargadas dibujan 41073 (0 que no tocan) en 242 mallas; cajas de cámara y luces: 41073.
- 2025: el catastro del año pide 40667 construcciones; las teselas cargadas dibujan 40667 (0 que no tocan) en 242 mallas; cajas de cámara y luces: 40667.
- Clic: {"rayos": 5, "indice": 6214, "punto": [18.6, 158.1, -187.4], "dentroDeLaHuella": true, "distanciaAlContornoM": 2.33, "pisos": 1}
