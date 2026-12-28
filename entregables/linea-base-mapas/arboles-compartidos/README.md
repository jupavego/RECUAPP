# Un solo juego de modelos de árbol (2026-12-28)

Cada tesela del mapa 3D traía su propia copia de los modelos de árbol. Ahora los 14 modelos van una sola vez en
`public/data/mapa3d/teselas/arboles.glb` (158 KB) y las teselas guardan solo dónde va cada árbol.

Orden al rehornear: `hornear_teselas.mjs` → `hornear_hlod.mjs` → `compartir_arboles.mjs`.

| Medido | Antes | Después |
|---|---:|---:|
| Peso de las teselas | 227,1 MB | 143,9 MB |
| Descarga tras cinco vistas, escritorio | 31,07 MB | 24,68 MB |
| Descarga tras cinco vistas, teléfono emulado | 22,63 MB | 18,82 MB |
| Descarga al abrir | 0,98 MB | 1,06 MB |
| Geometría en memoria, calle del parque, escritorio | 83,7 MB | 76,3 MB |
| Geometría en memoria, calle del parque, teléfono emulado | 64,9 MB | 61,3 MB |

- **Imagen:** 0 píxeles distintos en cinco vistas, en escritorio y en teléfono. Se dibujan solo los árboles, con luz fija,
  porque el agua, los autos y el sol cambian entre corridas. Una segunda corrida de «antes» (control) también dio 0.
- **Datos:** las 1.189 teselas se compararon una por una con las anteriores (`horneado.json`).
- **Fallo de red:** si la primera descarga de `arboles.glb` falla, se reintenta y no queda ningún árbol sin modelo.
- **Velocidad:** una corrida por versión y con otros programas en marcha; las diferencias son ruido.
- **Sin probar:** un teléfono real, y `hornear_teselas.mjs --solo-validar` (el volcado de la escena no está en este equipo).

Repetir la medición: ver el comienzo de `comparar.py`.
