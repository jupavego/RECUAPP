# Bosque completo de lejos (2026-12-29)

A más de unos 2,6 km (1,7 km en teléfono) el mapa dibujaba 1 de cada 8 árboles, ensanchado. Ahora dibuja los 82.559, cada uno en su
sitio y a su tamaño, con una copa lejana de 14 triángulos en vez de 36 (`scripts/bosque_lejano.mjs`).

«Antes» es lo publicado; «después» incluye también el árbol intermedio (`../arbol-intermedio`), que hasta ahora no estaba en `main`.
GPU: mediana de 6 rondas alternadas, GTX 750 Ti.

| Vista | Triángulos, escritorio | GPU, escritorio | Triángulos, teléfono emulado | GPU, teléfono emulado |
|---|---:|---:|---:|---:|
| General | 1,12 → 1,69 M | 13,2 → 14,4 ms | 0,94 → 1,51 M | 7,1 → 7,6 ms |
| Ladera oriental | 1,39 → 0,97 M | 8,9 → 7,4 ms | 1,69 → 0,78 M | 8,1 → 5,6 ms |
| Ladera occidental | 2,65 → 1,08 M | 15,9 → 9,0 ms | 1,27 → 0,68 M | 6,9 → 5,5 ms |

- **Costo:** al abrir se bajan 1,53 MB de teselas en vez de 1,06; la geometría cargada pasa de 5,5 a 10,7 MB. Tras las tres vistas, 7,6 MB en vez de 6,6.
- **Capturas:** arriba (o a la izquierda) antes; abajo (o a la derecha) después. Las nubes se mueven solas.
- **Sin probar:** un teléfono real. El «teléfono emulado» usa la GPU de este equipo.

Orden al rehornear: `hornear_teselas` → `compartir_arboles` → `bosque_lejano` → `hornear_hlod` → `compartir_arboles` → `arbol_intermedio`.
Repetir la medición: `medir.py --antes <dist> --despues <dist> [--movil]`, por la cola.
