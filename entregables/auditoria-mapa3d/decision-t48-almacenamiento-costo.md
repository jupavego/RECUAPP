# Decisión T48: dónde servir las teselas de muchos municipios (almacenamiento y costo)

Preparado el 18-dic-2026 para el usuario. T48 depende de T31 (configuración por municipio) y no se ejecuta ahora; esto es solo para decidir con cifras.

## Qué pesa hoy un municipio (Girardota, medido en este árbol)

| | Tamaño | Archivos |
|---|---:|---:|
| Teselas (GLB con meshopt + `tileset.json` + JSON) | 204,5 MB en disco (210,6 MB solo GLB) | 1.192 (1.189 GLB, media 177 KB, máximo 2,7 MB) |
| Ortofoto por niveles | 2,6 MB (T45, AVIF) | ~50 |
| Resto de `public/data/mapa3d` (catastro, vías, cauces, etc.) | ~34 MB | ~40 |
| **`public/data/mapa3d` total** | **241 MB** | ~1.280 |
| `public/data` total / `dist` compilado | 255 MB / 279 MB | |

Cada re-horneado de teselas genera un juego completo nuevo de GLB (nombres con hash): +~230 MB en Git LFS por cada versión. T43, T44, T46 y el horneado de equipamientos ya hicieron varias.

## Costo por escenario (estimación; precios de la investigación F9, a verificar el día de decidir)

Precios usados (R2): 0,015 USD/GB-mes de almacenamiento (10 GB gratis), 0,36 USD por millón de lecturas (10 M gratis al mes), sin cobro de salida. Fuente: `investigacion-f9.md`, que a su vez los toma de la tarifa pública de Cloudflare; no los he consultado hoy.

Almacenamiento (≈ 0,26 GB por municipio, mismo tamaño que Girardota; otros municipios pueden pesar más o menos):

| Municipios | GB (1 versión) | USD/mes (1 versión) | GB (5 versiones retenidas) | USD/mes (5 versiones) |
|---:|---:|---:|---:|---:|
| 2 | 0,5 | 0 | 2,6 | 0 |
| 10 | 2,6 | 0 | 13 | 0,05 |
| 50 | 13 | 0,05 | 65 | 0,83 |
| 125 (Antioquia) | 32 | 0,33 | 160 | 2,25 |

El almacenamiento es casi irrelevante. Lo que puede costar son las **lecturas**.

Lecturas (supuesto mío, sin medir): ~300 peticiones de teselas por visita que explora el mapa (la primera visita de Girardota hace ~3 peticiones de teselas; recorrer el mapa pide muchas más). Fórmula: `USD = max(0, visitas × 300 × proporción_que_llega_a_R2 − 10 M) × 0,36 / 1 M`.

| Visitas al mes | Si el Worker de caché de T11 evita el 80 % | Sin caché (100 % llega a R2) |
|---:|---:|---:|
| 10.000 | 0 | 0 |
| 100.000 | 0 | ~7 USD |
| 1.000.000 | ~18 USD | ~100 USD |

## Alternativas

1. **R2 detrás del Worker de caché de T11 (lo que plantea T48).** Costo previsible, sin cobro de salida, rutas inmutables `/teselas/<DANE>/<versión>/`. Necesita activar R2 en la cuenta de Cloudflare (hasta donde sé, pide un medio de pago registrado aunque se use la capa gratis; el usuario debe hacerlo él).
2. **Dejar las teselas dentro de la app (Vercel + Cloudflare Pages).** Cada municipio suma ~255 MB a cada despliegue; con 10 municipios `dist` sería ~2,8 GB. Cloudflare Pages tiene un tope de archivos por sitio (recuerdo 20.000, a verificar) y ~1.280 archivos por municipio lo alcanzaría hacia el municipio 15. No escala.
3. **Seguir con Git LFS.** GitHub LFS gratis da 1 GiB de almacenamiento (a verificar): en esta máquina `.git/lfs` ya ocupa 656 MB y cada versión nueva suma ~230 MB. Para muchos municipios no es viable ni conviene.

## Qué necesito que decidas

1. **¿Aprobamos R2 con Worker de caché?** Mi recomendación: sí, con un tope de gasto mensual (por ejemplo 10 USD) y una alerta de facturación en Cloudflare. A las visitas actuales el costo esperado es cercano a 0.
2. **¿Sacamos también las teselas de Girardota de Git LFS** (y las servimos desde R2) para que cada re-horneado deje de crecer ~230 MB el repositorio? Mi recomendación: sí, pero en el mismo cambio que T48, no antes.
3. **Activar R2** y crear el cubo es una acción tuya (medio de pago y claves). Yo no la hago ni toco credenciales.

## Qué falta medir antes de fijar el costo real

- Peticiones de teselas por visita real (hoy es un supuesto).
- Proporción que atiende la caché del Worker (T11) en producción.
- Tamaño de otros municipios (el catastro y la forma cambian el total).
- Precios vigentes de Cloudflare R2 y límites de Pages/GitHub LFS el día de decidir.
