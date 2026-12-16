# T42 · El mapa 3D carga por teselas para todos

Recua App · fase F9. Desde T42 el mapa 3D, sin ningún parámetro, carga por teselas (OGC 3D Tiles 1.1 + glTF, T41).
**Para volver atrás:** `?tiles=0` arma todo en el navegador, como antes. Medido el 16-dic-2026 en este PC (4 núcleos,
GTX 750 Ti) con los servicios de TRADINGBOT corriendo y el de líderes apagado, compilación de producción, navegador
nuevo y perfil vacío. El teléfono es emulado (390 × 844, CPU ×4, red «Fast 4G»), no un aparato real.

## Antes y después

| | Escritorio antes | Escritorio teselas | Teléfono antes | Teléfono teselas |
|---|---:|---:|---:|---:|
| Primer cuadro, s | 6,3 | 5,4 | 17,0 | 16,6 |
| Carga completa, s | 23,2 | 11,2 | 44,6 | 29,6 |
| CPU del hilo principal hasta la vista inicial, s | 20,6 | 9,9 | 21,6 | 11,1 |
| Memoria de JavaScript, MB | 620 | 253 | 594 | 252 |
| Pico de Chromium al abrir, MB | 2.285 | 1.253 | 2.177 | 1.164 |
| `/data/` en la primera visita, MB | 6,19 | 4,99 | 5,92 | 4,99 |
| Total de la primera visita, MB | 9,12 | 7,96 | 8,85 | 7,96 |

**La meta de 4 MB no se alcanzó** (4,99 MB de datos). Lo que más pesa: ortofoto (1,5 MB), jardines (0,65), relieve
(0,6), rasante (0,57) y el modelo del avión (0,25, entra porque se ve en la vista inicial).

## Qué se dejó de bajar o de armar al abrir

- Ya no se bajan: `calzada-49.bin` (1.046 kB), `catastro-ordenado-49.json` (909 kB), `cercas-49.json` (277 kB, en
  escritorio) y `vias-estado-49.json` (42 kB).
- Llegan cuando la cámara se acerca a menos de 3 km (o al conducir): tráfico, parcelas, cercas y las cajas de las
  construcciones (que además se piden de noche).
- El modelo del avión se pide la primera vez que el avión entra en pantalla.
- El año ya no necesita el catastro: `public/data/mapa3d/teselas/anios.json` (lo genera `scripts/precalcular_anios.py`).
  Si no casa con el catastro o con las veredas, el mapa avisa en consola y baja el catastro como antes.

## Caché del cargador

| Perfil | Error en pantalla | Se sueltan teselas por encima de | Tope |
|---|---:|---:|---:|
| Escritorio | 16 px | 160 MB | 256 MB |
| Modo ligero (T15) | 24 px | 64 MB | 112 MB |

- Recorrido de 25 paradas por el municipio (escritorio): la caché llegó como máximo a **55 MB**; soltó 770 teselas.
- Al salir a otra página (`/interactuemos`): la memoria de JavaScript baja de 334 a **36 MB** y no queda ningún lienzo.
  Los búferes de instancias de los árboles no los soltaba el cargador; ahora se liberan al descargar cada tesela.

## Lo que se comprobó

- Año 2018, 2025 y 2050: se dibujan exactamente las construcciones que pide el año (39.945, 40.667 y 41.073).
- Clic sobre una construcción (rasgo `_FEATURE_ID_0`): cae dentro de su huella del catastro.
- Noche: luces del pueblo con 40.667 cajas.
- Comprobador de licencias en regla; las teselas entran ahora a los créditos en pantalla.

## Capturas

`capturas/<vista>.jpg`: antes | teselas | diferencia ×4.

| Vista | Píxeles que cambian > 24 |
|---|---:|
| Parque, peaje, calle del parque, cantera | 4–6 % (agua, autos, gente, nubes, follaje) |
| Noche | 1 % |
| General e inicial (escritorio y teléfono) | **20 %** |

De cerca se ve igual. **De lejos se nota la simplificación de T41** (1 de cada 8 árboles, más grandes; techos sin
muros; sin aceras), y con T42 es lo que ve todo el mundo al abrir.

## Ajuste tras la revisión: atasco al acercarse

- Al cruzar los 3 km, tráfico, parcelas y catastro se armaban en el mismo instante: la pantalla quedaba quieta **1,2 s**.
  Ahora van por tandas y una cosa tras otra; la pausa más larga medida al acercarse quedó en **0,15 a 0,37 s** (según la
  tanda que se mida: el catastro y el primer dibujo de lo nuevo siguen siendo tareas enteras).
- Una tesela cuya descarga fallaba no se volvía a pedir y dejaba un hueco hasta recargar. Ahora se reintenta a los 2, 5,
  15, 30 y 60 s, y al volver la conexión. Probado cortando la red a propósito: las 20 que fallaron llegaron.

## Fallo al publicar: la política de seguridad bloqueaba las teselas

- En producción las teselas no se abrían: su descompresor usa WebAssembly y la CSP no lo permitía. No se vio antes porque
  ni `ng serve` ni el servidor de medición envían esas cabeceras.
- Se añadió `'wasm-unsafe-eval'` a `script-src` en `vercel.json` (y `public/_headers`, que se genera de él). Permite
  compilar WebAssembly; no permite `eval` de JavaScript.
- Antes de publicar cambios del mapa, probar la compilación con las cabeceras de `vercel.json`.

## Sin comprobar

- Un teléfono real.
- Conducción, lista accesible (T20) y reposo (T16) no se probaron uno por uno.
- `npm test` no se corrió.

## Pendiente de decidir

- **Color al mover el año:** con teselas, las construcciones que no son de 2025 conservan su color en todos los años
  (antes algunas cambiaban). No se recuperó: habría que volver a pintar los vértices en cada cambio de año.

## Qué queda para después

- **T43:** relieve y ortofoto por niveles (2,1 MB de la primera visita).
- **T46:** hornear jardines, rasante, ríos, edificios públicos e industrias.
- **T47:** ajustar el presupuesto de caché con equipos reales.
- **Despliegue:** comprobar que Cloudflare Pages baje los objetos de Git LFS; sin ellos la copia de respaldo no carga
  las teselas. Revisar el cupo de LFS de GitHub.

## Repetir la medición

Todo por la cola de TRADINGBOT (ver `C:/Users/jo/.claude/CLAUDE.md`), con un Python que tenga playwright, psutil,
numpy y pillow:

```
node scripts/generar_versiones_datos.mjs && npm run build
python -I scripts/precalcular_anios.py          # solo si cambió el catastro, las veredas o la regla del año
python -I entregables/linea-base-mapas/t42-cargador/medir_t42.py --dist dist/recuapp/browser --variante teselas --plataforma escritorio --salida entregables/linea-base-mapas/t42-cargador/teselas-escritorio.json --recorrido --salir --noche
python -I entregables/linea-base-mapas/t42-cargador/comparar.py
```
