# T37 · Cauces precalculados

Medido el 14-dic-2026 en este PC (como T8: build de **producción**, Chromium sin interfaz a 1600 × 900, `?perf`, 3 vueltas
frío + caliente, con la captura de TRADINGBOT corriendo). Datos crudos de T8 en `../t8-etapas/medidas-local.json`.

| Métrica | T8 (antes) | T37 (después) |
|---|---|---|
| Etapa «cauces» (`construirCauces`) | **4,30 s** (4,07–4,73) | **0,65 s** (0,59–0,73; mediana de 6) |
| `listo` | 21,1 s | 17,6 s (16,5–18,8) |
| primer cuadro | 24,5 s | 20,4 s (17,8–22,3) |

No llega a la meta de 0,5 s; ver «Qué falta» abajo.

## Dónde se iba el tiempo (marcas temporales dentro de `construirCauces`, ya quitadas)

| Parte | Antes | Después |
|---|---|---|
| apartar el agua y la orilla de las vías (`apartarDeVias` ×2) | 1,12 s | 0,01 s |
| drapear agua, orilla y halo sobre el relieve (`drapearCinta` ×3) | 1,38 s | 0,25 s |
| orilla (armar la cinta de 9 columnas) | 0,16 s | 0,09 s |
| mallas (`crearCinta` orilla y agua, textura, `registrarCapa`) | 0,58 s | 0,09 s |
| confluencias (buscar la boca de 746 extremos contra el Medellín) | 0,40 s | 0,02 s |
| teñir el agua del Medellín (28 bocas, 42 industrias) | 0,62 s | 0,07 s |
| cintas de dos columnas (`agregarCinta`, sin tocar) | 0,10 s | 0,09 s |

## Qué cambió

- `scripts/precalcular_cauces.mjs` agrega a `public/data/mapa3d/cauces-49.json` la clave `p`: qué bordes se corren hacia el
  eje (y cuánto) y qué segmento de vía (tramo, punto) fija el techo de cada vértice o muestra. Es **solo planta**; el mapa
  proyecta cada punto sobre su segmento con las cuentas de `Rasante.consultar`/`alturaCalzada` y toma las alturas de la
  rasante y el relieve tal como quedan tras `nivelarPlazas`. El código del cálculo está en
  `src/app/features/mapa3d/utils/cauces-cintas.ts` (lo usan el script, vía esbuild, y el componente).
- **Orden:** correr el script después de `generar_cauces.py` y de la cadena que reescribe `rasante-49.json`
  (asentar_vias_edificios → tallar_corredores → …). Si no se corre, el mapa lo detecta por huellas (filas, planta de la
  cinta, forma de la rasante), avisa en la consola y hace el cálculo completo de antes: se ve igual, tarda ~2,5 s más.
- Archivo: 96 KB → 717 KB (gzip 33 → 111 KB; brotli ≈ 93 KB). JSON de enteros con diferencias; no hizo falta binario.
- El resto son optimizaciones **exactas** (mismo resultado): `alturaEn`/`alturaSuelo` sin desestructurar ni cierres,
  `sueloXZ` para los millones de muestras de los cauces, arreglos tipados, y descartes por distancia al cuadrado y por
  recuadros en confluencias y teñido.

## Aspecto igual

- Verificación numérica (parámetro temporal, ya quitado): agua de 2 columnas, agua drapeada, orilla y halo del camino
  precalculado contra el cálculo completo: **diferencia 0** en los 1,5 M de valores.
- Huella de la geometría (build de desarrollo, antes = `f20c19d0`): los 76 objetos de ríos, lagos, halos y confluencias
  tienen **atributos idénticos bit a bit** (posición, uv, tinte, mancha, índices), igual `aguaPos`, las 1951 capas que suben
  con su vereda y los 187 ríos. Solo difiere la escala X de las 28 espumas, que se anima en cada cuadro.
- Capturas 3d-01, 3d-04, 3d-05 y 3d-08: `../t37-cauces-antes/` y `../t37-cauces-despues/`.
  `comparacion-*.png` = antes | después | en rojo los píxeles que cambian más de 8 niveles (0,1–6 %): son solo lo animado
  (humo y nubes, las hebras del agua que corren, el color del Medellín que va cambiando al azar). Orillas, trazado y ancho
  de los cauces coinciden.

## Qué falta para 0,5 s (~0,15 s)

1. **Halo diferido (~0,12 s):** el halo (502 k vértices drapeados) solo se dibuja al pasar el cursor, elegir un río o con
   la capa «sistema hídrico»; podría armarse la primera vez que se necesite (hay que registrar su capa con el alzado de
   veredas que haya en ese momento).
2. **`agregarCinta` (~0,09 s):** `pesoBorde`/`idEn` por fila; las veredas de cada fila podrían ir también en el precálculo.
3. Lo demás es armar mallas de ~1,6 M vértices y muestrear el relieve en 1,15 M puntos; con el recolector de basura la
   etapa oscila ±0,07 s entre cargas.
