# T19a · Un módulo por tipo de espacio público

Medido el 15 de diciembre de 2026 en este PC (Chromium 1148 sin interfaz, 1600 × 900, densidad 1, GPU por ANGLE/D3D11). Las
compilaciones, mediciones y la comparación de capturas pasaron por la cola de TRADINGBOT. Son compilaciones de desarrollo,
servidas en el puerto 4295.

- **Antes:** `main` en e4da9ba3 (con T14 unido), compilado en `dist/t19a-antes`.
- **Después:** esta rama, compilada en `dist/t19a-despues`.

## Qué cambia

Es un cambio interno: se movió código de sitio, sin cambiar lo que dibuja. La geometría, las posiciones, los giros, los
materiales, los nombres de sitios y el orden de los números al azar son los mismos.

**Interfaz común** ([`utils/espacio-publico/espacio.ts`](../../../src/app/features/mapa3d/utils/espacio-publico/espacio.ts)):
cada tipo implementa `EspacioPublico`:

- `cargar(http, municipio)` descarga sus datos;
- `construir(datos, entorno)` arma sus mallas;
- `mostrar(visible)` las muestra u oculta;
- `liberar()` suelta geometrías, materiales y texturas.

Lo que un módulo necesita del componente llega en un `EntornoEspacio`: relieve, proyección, veredas, calzada, distancia a la
vía, capas (T12), teselas (T13), registro para el alzado por vereda y `ceder`. Así los módulos no conocen el componente.
Cada tipo sigue armando **una malla por material, no una por sitio**, así que las llamadas de dibujo no cambian.

**Espacio público del catastro**, antes dentro de `mapa3d.component.ts`:

| Módulo | Qué arma | Mallas |
|---|---|---|
| `piscinas.ts` | lámina de agua y borde (antes `construirPiscinas`, con `TOPE_PISCINA`) | 2 |
| `canchas.ts` | placa, grama, terraza y cubierta (antes `construirCanchas` y `texturaCancha`) | 3 |
| `parcelas.ts` | suelo desvanecido y setos (antes `construirParcelas`, mulberry32(4242), teselas T13) | 2 |
| `jardines.ts` | césped, patios y matas por tesela (antes `construirJardines`, por tandas de 25 ms) | 49 |

**Equipamientos**, los 124 sitios:

- `edificios-publicos.ts` arma la malla única de los edificios con su losa, el neón (auras) y los iconos. Antes era
  `construirEquipamientos`; mueve con él `materialConLadrillo`, `AjusteCatastro` y el tipo `SitioEquipamiento`. Los giros
  al azar siguen saliendo de mulberry32(5150) en el orden de los puntos.
- Los modelos por categoría salen de `utils/equipamientos.ts` a un módulo cada uno, todos con la interfaz
  `ModeladorCategoria` (`categoria` + `modelar`):

| Módulo | Sitios en Girardota | Qué modela |
|---|---:|---|
| `educacion.ts` | 40 | escuela rural o urbana, I. E. Colombia |
| `patrimonio.ts` | 30 | estación, yacimientos, hallazgos, sitios arqueológicos |
| `deporte.ts` | 21 | coliseo, canchas, placas, piscina, pistas |
| `turismo.ts` | 14 | peaje, catedral, parque principal, plaza de mercado, centro comercial, parqueaderos, central veredal, iglesias |
| `salud.ts` | 10 | centros de salud, hospital, sede Comfama (`PARTES_COMFAMA`) |
| `cultura.ts` | 7 | casa de la cultura, biblioteca |
| `justicia.ts` | 2 | policía, personería |

- `ensamble.ts` reúne lo que comparten: `Modelo`, `Ensamble` y los colores.
- `modelarEquipamiento` conserva su firma y despacha esas siete categorías por un mapa. Servicios, industria, vivienda,
  vehículos, vías, agua, naturaleza y gente siguen en `equipamientos.ts`: no son espacio público. Las páginas que la usan
  (mapa 3D, catálogo de edificios, pueblo) no cambian.

**El componente** solo orquesta:

- instancia los cinco módulos;
- pone su `cargar` en la descarga, sin cambiar el orden de las fuentes;
- llama a `construir` en el mismo punto de la carga de siempre;
- engancha los equipamientos a la selección, la cámara, los pines y el modo foto;
- llama a `liberar` al salir.

`mapa3d.component.ts` pasa de 13.227 a 12.793 líneas (−434) y `equipamientos.ts` de 1.596 a 834.

**Lo que no se tocó:** la ubicación de los equipamientos (`ubicarEquipamientos`, `SITIOS_FIJOS`, conjuntos deportivos,
despeje de vías) sigue en el componente. Llevar los sitios de Girardota a un archivo de datos es T19b. Tampoco cambian el
detalle por distancia (T14), el modo ligero (T15), el reposo (T16), las teselas (T13) ni los halos del modo foto.

## Volcado antes/después (`medir_t19a.py`, `comparar_volcado.py` → `comparar-volcado.json`)

Por cada malla de las capas de espacio público, el volcado guarda una huella FNV-1a de los bytes de posición, índice, color,
uv y los demás atributos. También guarda material, sombra, matriz e instancias. De los 124 sitios guarda posición, giro,
radio, losa, huella y pin; además, el inicio de cada sitio en la malla, las cajas de la cámara y los iconos.

| Capa | Mallas | Triángulos |
|---|---:|---:|
| equipamientos (edificios públicos) | 1 → 1 | **67.878 → 67.878** |
| auras | 4 → 4 | 191.564 → 191.564 |
| pines (iconos) | 209 → 209 | — |
| piscinas | 2 → 2 | 11.574 → 11.574 |
| canchas | 3 → 3 | 999 → 999 |
| parcelas | 2 → 2 | 331.864 → 331.864 |
| jardines | 49 → 49 | 213.259 → 213.259 |
| **total** | | **817.138 → 817.138** |

**Resultado: IGUALES bit a bit, con 0 diferencias.** Siguen los 124 sitios, en las mismas posiciones y con los mismos giros.
Los «~68.000 triángulos» del plan son la malla de los edificios de los equipamientos.

## Capturas (las 8 vistas de T25 en modo foto; `capturas-antes/`, `capturas-despues/`, `comparar-capturas.json`)

Porcentaje de píxeles que difieren en más de 16 niveles (`../t15-movil/comparar.py`):

| Vista | Píxeles que difieren | Triángulos dibujados (M) | Llamadas |
|---|---:|---:|---:|
| 3d-01 general | 10,32 % | 8,19 → 8,19 | 544 → 543 |
| 3d-02 parque y catedral | 0,29 % | 3,95 → 3,95 | 287 → 287 |
| 3d-03 La Holanda | 0,46 % | 0,87 → 0,87 | 148 → 148 |
| 3d-04 peaje El Trapiche | 14,34 % | 3,16 → 3,16 | 319 → 320 |
| 3d-05 cantera | 5,09 % | 3,70 → 3,70 | 282 → 282 |
| 3d-06 vereda alta (El Yarumo) | 1,53 % | 1,29 → 1,29 | 197 → 197 |
| 3d-07 noche en la cabecera | 2,43 % | 5,30 → 5,30 | 436 → 435 |
| 3d-08 calle del parque | 0,98 % | 6,15 → 6,15 | 519 → 518 |

**Lo que difiere es animado.** `diferencias-3d-01-general.png` y `diferencias-3d-04-peaje-trapiche.png` marcan en blanco los
píxeles que cambian:

- nubes, cielo y bruma, y sus sombras sobre el terreno;
- el humo de las chimeneas y la estela del avión;
- el agua que corre en los ríos.

Por capa, los triángulos dibujados solo cambian en **pájaros, gente y tráfico**, que se mueven. Todas las demás capas,
incluido el espacio público, dibujan lo mismo en cada vista.

- La vista general y el peaje difieren más que en T14 (1,6 % y 3 %) porque las nubes y sus sombras cayeron en otro sitio
  del encuadre.
- A la vista, edificios, canchas, piscinas, jardines, vías y árboles quedan iguales.

## Carga y consola

| | Antes | Después |
|---|---:|---:|
| primer cuadro | 7,1 s | 6,5 s |
| listo | 21,8 s | 23,9 s |
| completo | 22,4 s | 24,4 s |
| pico de procesos de Chromium | 2.685 MB | 3.223 MB |
| errores de consola | 0 | 0 |

Una corrida de cada una. En este PC estas cifras tienen ruido de ±1,5 s y cientos de MB (ver T10, T14, T15). El cambio no
agrega trabajo: el mismo código se llama desde otro archivo.

`ng build --configuration development` pasa. Solo da el aviso NG8102 de `AdminAportesComponent`, que ya existía y no es del
mapa.

## Repetir

1. Por la cola, `--min-ram-mb 1600`: `ng build --configuration development --output-path dist/<nombre>`.
2. Por la cola, `--min-ram-mb 3500`, con el venv de `scripts/linea_base`:
   `python -I entregables/linea-base-mapas/t19a-modulos/medir_t19a.py --dist dist/<nombre>/browser --salida <x>.json --capturas <carpeta>`.
3. `python -I comparar_volcado.py antes.json despues.json --salida comparar-volcado.json`. Sale con código 1 si algo difiere.
4. Por la cola: `python -I ../t15-movil/comparar.py capturas-antes capturas-despues --salida comparar-capturas.json`.

T19b y T19 pueden usar el mismo volcado para comprobar que la escena no cambia.
