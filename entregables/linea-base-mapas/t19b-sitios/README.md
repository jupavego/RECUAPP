# T19b · Sitios de Girardota en un archivo de datos

Medido el 15 de diciembre de 2026 en este PC. Se usó Chromium 1148 sin interfaz, a 1600 × 900, con densidad 1 y GPU por ANGLE/D3D11.
Las compilaciones, las mediciones y la comparación de capturas pasaron por la cola de TRADINGBOT, una a la vez. Se usaron
compilaciones de desarrollo, servidas en el puerto 4296, con los scripts de T19a (`../t19a-modulos/medir_t19a.py` y
`comparar_volcado.py`).

- **Antes:** `main` en f6241640 (T19a unido). Se sirvió `dist/t19a-despues` de la rama de T19a, cuyo árbol es idéntico al de
  f6241640: `git diff 91eff135 f6241640` sale vacío. Su volcado sale **igual bit a bit** al `despues.json` de T19a.
- **Después:** esta rama, compilada en `dist/t19b-despues`.

## Qué cambia

Lo propio de Girardota salió del código a **`public/data/mapa3d/sitios-49.json`**. El código ahora solo lee reglas genéricas,
por clave. Otro municipio solo necesita su `sitios-<id>.json`. Sin ese archivo, no hay sitios fijos y cada punto se ubica
como cualquier otro.

| Antes, en el código | Ahora |
|---|---|
| `SITIOS_FIJOS` (24 sitios con lat, lng, giro y huella) y `GIRO_CASCO` en `mapa3d.component.ts` | `sitios[]` del archivo. El giro va como número o como nombre (`"yaw": "casco"` → `giros.casco` = 0,6946) |
| `FUSIONES` (Señor caído → catedral, Mercado agroverde → parque) | `fusiones[]` |
| `PARTES` (las 3 partes de la sede de Comfama) + `PARTES_COMFAMA` | `partes[]`, con `"parte": "salud" / "colegio" / "piscina"`. El ancla sigue en el modelo (`PARTES_SEDE_INTEGRAL`, salud.ts) porque se calcula con la altura de su piso |
| `FOCOS_GENTE` (plaza de mercado 36, centrales 24 y 24) | `"gente": n` en el sitio, en el orden del archivo |
| Centrales de los camperos de ruta, por nombre | `"rutasVeredales": true` en el sitio |
| `PARQUE_LON/LAT`, centro de las casonas coloniales | `"centroHistorico": "Parque principal"` (toma su lat/lng) |
| 10 reglas por nombre en los modelos: `i. e. colombia`, `comfama`, `peaje`, `plaza de mercado`, `centro comercial`, `parqueadero santa ana`, `central de transporte\|parqueadero de buses`, `catedral`, `parque principal`, `innova` | `"modelo"` en el sitio (`ClaveModelo`): `colegio-urbano`, `sede-integral`, `peaje`, `plaza-mercado`, `centro-comercial`, `parqueadero-publico`, `central-veredal`, `catedral`, `parque-principal`. `innova` sobraba: ese punto ya cae en la regla de `parque` por su nombre |
| Medidas fijas de los modelos parametrizados (`[68, 30]`, `[44, 36]`, `[56, 46]`, `[60, 44]` / `[40, 36]` según el nombre) | Se arman a la huella `dim` del sitio, que da las mismas cifras. Sin `dim` (en el catálogo) usan las de siempre |
| Textos del tráfico con «peaje El Trapiche» | Usan el campo `peaje` de `trafico-trapiche-49.json` |

**Cómo se lee:**

- `utils/espacio-publico/sitios.ts` descarga el archivo y resuelve giros y anclas. Si una parte no encaja, avisa en la consola,
  en vez de romper la carga.
- `EdificiosPublicos.cargar` lo trae junto con `equipamientos-catastro-<id>.json`. Así, el número de descargas del mapa no cambia.
- `modelarEquipamiento(…, pedido?)` recibe `{ modelo, medidas }`. Cada módulo de categoría ofrece sus `especiales`:
  - turismo: peaje, catedral, parque principal, plaza de mercado, centro comercial, parqueadero y central veredal;
  - salud: sede integral;
  - educación: colegio urbano.
- El catálogo de edificios pide esos modelos con `Variante.modelo`. Sus nombres de muestra ya no son lugares de Girardota
  («Sede integral», «Colegio urbano», «Hospital», «Coliseo»…), y cada uno muestra el mismo modelo que antes.

`sitios-49.json` quedó registrado:

- en `fuentes.json`, con su capa y sus fuentes: propia (ortofoto Sentinel-2 y conocimiento local), catastro y OSM para el peaje;
- en los supuestos «Puntos de interés» y «Peaje El Trapiche»;
- en las versiones de datos (`versiones-datos.generado.ts`) y en los créditos regenerados.

`node scripts/comprobar_licencias.mjs` está **en regla**, con la misma advertencia de licencias por confirmar que ya tenía.

Las 24 entradas del archivo se compararon con `SITIOS_FIJOS` de HEAD: lat, lng, giro y huella son **idénticos**.

## No nombran sitios (`comprobar_nombres.mjs`)

El script busca en el **código**, sin contar los comentarios:

- cada nombre de la capa de puntos y de `sitios-49.json`;
- las palabras propias de esos nombres: Comfama, Trapiche, Inder, Aurelio, Santa Ana, Innova, Rosario…

Revisa `equipamientos.ts`, `mapa3d.component.ts` y los 16 módulos de `utils/espacio-publico/`. Resultado: **ninguno nombra un
sitio**. En los comentarios de los módulos quedó, como documentación, sobre qué lugar se hizo cada modelo.

Fuera del alcance de T19b, a la vista del coordinador:

- `mapa3d.component.ts` sigue cargando `trafico-trapiche-<id>.json`, porque así se llama el archivo que genera
  `scripts/proyectar_trafico_trapiche.py`.
- También nombra veredas en el clima y el avión: San Esteban, La Holanda, El Yarumo.
- Además están `centroDe('Girardota')` y `CASETA_SUB`.

Nada de eso es espacio público. Encaja con la configuración por municipio de T31.

`mapa3d.component.ts` pasa de 12.793 a 12.743 líneas y `equipamientos.ts` de 834 a 842 (+ `sitios.ts`, 77 líneas).

## Volcado antes/después (`comparar-volcado.json`)

| Capa | Mallas | Triángulos |
|---|---:|---:|
| equipamientos | 1 → 1 | 67.878 → 67.878 |
| auras | 4 → 4 | 191.564 → 191.564 |
| pines | 209 → 209 | — |
| piscinas | 2 → 2 | 11.574 → 11.574 |
| canchas | 3 → 3 | 999 → 999 |
| parcelas | 2 → 2 | 331.864 → 331.864 |
| jardines | 49 → 49 | 213.259 → 213.259 |
| **total** | | **817.138 → 817.138** |

**Resultado: IGUALES bit a bit.** Los 124 sitios quedan con la misma posición, el mismo giro, la misma losa, la misma huella y el
mismo pin.

## Capturas (las 8 vistas de T25 en modo foto, `comparar-capturas.json`)

| Vista | Píxeles que difieren | Triángulos dibujados | Llamadas |
|---|---:|---:|---:|
| 3d-01 general | 2,02 % | 8.190.585 → 8.190.585 | 544 → 544 |
| 3d-02 parque y catedral | 0,33 % | 3.950.928 → 3.950.940 | 287 → 287 |
| 3d-03 La Holanda | 0,10 % | 874.872 → 874.872 | 148 → 148 |
| 3d-04 peaje El Trapiche | 2,88 % | 3.159.401 → 3.159.401 | 319 → 319 |
| 3d-05 cantera | 3,82 % | 3.704.821 → 3.704.833 | 282 → 282 |
| 3d-06 vereda alta | 0,38 % | 1.291.340 → 1.291.340 | 197 → 197 |
| 3d-07 noche en la cabecera | 2,64 % | 5.303.887 → 5.303.875 | 436 → 436 |
| 3d-08 calle del parque | 0,43 % | 6.151.433 → 6.150.481 | 519 → 519 |

Por capa, solo difieren **gente** y **tráfico**, que se mueven. Los píxeles distintos son lo animado: nubes y sus sombras,
humo, agua de los ríos, gente y vehículos. Son menos que en T19a, donde la vista general difería un 10,3 % y el peaje un 14,3 %.

## Carga y consola

| | Antes | Después |
|---|---:|---:|
| primer cuadro | 11,1 s | 7,0 s |
| listo | 27,7 s | 23,1 s |
| pico de Chromium | 2.526 MB | 2.530 MB |
| errores de consola | 0 | 0 |

Se hizo una corrida de cada una. El ruido de este PC es de varios segundos, así que no se le atribuye mejora al cambio: se lee
un JSON de 7 KB más, dentro de una descarga que ya existía.

Las dos compilaciones pasan: `ng build --configuration development` y `npm run build` (prebuild con licencias, cabeceras,
rasante y versiones). Solo sale el aviso NG8102 de `AdminAportesComponent`, que ya existía.

## Repetir

1. Por la cola, con `--min-ram-mb 1600`: `ng build --configuration development --output-path dist/<nombre>`.
2. Por la cola, con `--min-ram-mb 3500`, con el venv de `scripts/linea_base`:
   `python -I ../t19a-modulos/medir_t19a.py --dist dist/<nombre>/browser --salida <x>.json --capturas <carpeta> --puerto 4296`.
3. `python -I ../t19a-modulos/comparar_volcado.py antes.json despues.json --salida comparar-volcado.json`.
4. Por la cola: `python -I ../t15-movil/comparar.py capturas-antes capturas-despues --salida comparar-capturas.json`.
5. `node comprobar_nombres.mjs` sale con 1 si el código vuelve a nombrar un sitio.
