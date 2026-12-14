# T11 · Caché permanente para los datos del mapa

Medido el 14-dic-2026 en este PC con la compilación de **producción** (`npm run build`) servida en `127.0.0.1:4282`
por `medir_cache.py`, que emula las cabeceras de Vercel y cuenta **en el servidor** cada petición a `/data/`.
Chromium sin interfaz, perfil nuevo, ruta `/mapa3d?perf`. Datos crudos: `antes.json`, `despues.json`.
Captura de la segunda visita (mapa completo, servido desde la caché): `segunda-visita.png`.

## Resultado

| Métrica | Antes (`max-age=0`) | Después (T11) | Meta |
|---|---|---|---|
| `revalida`: peticiones de `/data/` que se vuelven a preguntar en la **segunda visita** | **29** (29 × 304) | **0** (ninguna llega al servidor) | 0 |
| ídem al **recargar** la pestaña | 29 | **0** | — |
| primera visita: descargas de `/data/` | 29 (~18,9 MB sin comprimir) | 29 (las mismas, ahora con `?v=`) | — |
| `listo` (s) primera / segunda / recarga | 16,6 / 16,5 / 15,7 | 17,7 / 16,9 / 16,5 | — |

- Las 29 peticiones de la primera visita salen todas versionadas (`sin_version` vacío en `despues.json`).
- La consola trae los mismos dos avisos de siempre (GoTrue `lock`, `PCFSoftShadowMap`); ningún error.
- `listo` no cambia: en red local las descargas pesan 0,4 s (T8). En recuaapp.com la ganancia es la red: quien
  vuelve ya no hace 29 viajes de ida y vuelta (antes ~29 × RTT, en serie con lo demás) ni descarga nada.

## Cómo funciona

1. **Huella por contenido, sin renombrar archivos.** `scripts/generar_versiones_datos.mjs` (en el `prebuild`, después
   del comprobador de licencias y de las cabeceras de Cloudflare) calcula un sha256 (10 hex) de cada archivo de
   `public/data/` que el build copia (respeta los `ignore` de `angular.json`) y escribe
   `src/app/core/datos/versiones-datos.generado.ts` (175 archivos + 13 carpetas). Si cambia un archivo, cambia solo
   su huella: solo ese se vuelve a descargar. `fuentes.json` y el manifiesto de licencias no se tocan.
2. **La app pide siempre `data/x?v=<huella>`** (`src/app/core/datos/url-datos.ts`):
   - `versionarDatosInterceptor` (en `app.config.ts`) añade la huella a todo GET de HttpClient a `data/…`: el mapa 3D,
     el mapa 2D, el plan, la portada… no cambiaron sus direcciones.
   - Lo que no pasa por HttpClient usa `urlDatos(…)`: ortofoto (`cargarImagen`) y avión (`GLTFLoader`) del mapa 3D
     (2 líneas + 1 import en `mapa3d.component.ts`), el avión del catálogo, y en el mapa libre (MapLibre) el PMTiles,
     los glifos (plantilla `{fontstack}/{range}` → huella de la carpeta) y la ortofoto.
   - Lo que no está en el manifiesto (otra carpeta, otro dominio, Supabase) sale igual: nada de API ni de datos de
     usuario se cachea.
3. **Cabeceras.**
   - `vercel.json`: regla `/data/(.*)` **con `has: query v`** → `Cache-Control: public, max-age=31536000, immutable`.
     Sin `?v=`, Vercel sigue con su `max-age=0, must-revalidate`; `index.html` y las rutas no cambian.
   - `public/_headers` (Cloudflare Pages, generado desde `vercel.json`): `/data/*` → la misma cabecera. Pages no puede
     condicionar por parámetros, así que allí vale para toda la carpeta. Para que lo que llegue **sin** `?v=` no quede
     guardado un año, el Worker (`infra/cloudflare-worker/respaldo.js`) le pone `max-age=0, must-revalidate` a
     `/data/` sin `?v=` cuando responde desde Pages. **Falta pegar el Worker en Cloudflare** (no se desplegó).
   - Los JS/CSS de Angular ya llevan huella en el nombre; el manifiesto queda en un chunk compartido
     (`chunk-*.js`), que cambia cuando cambian datos o código.

## Cómo regenerar / repetir

- Tras cambiar algo en `public/data/`: `npm run build` lo regenera solo; a mano `node scripts/generar_versiones_datos.mjs`
  (`--comprobar` solo verifica). Si dos ramas chocan en `versiones-datos.generado.ts`, se resuelve volviendo a correrlo.
- Medir (por la cola de TRADINGBOT, `--min-ram-mb 3000`; venv con playwright y psutil, p. ej. el de `scripts/linea_base`):

  ```
  python -m eim.operation.jobs ... submit --name recuapp-t11-cache --min-ram-mb 3000 -- <venv>/python.exe -I \
    entregables/linea-base-mapas/t11-cache/medir_cache.py --dist dist/recuapp/browser --cabeceras vercel \
    --salida entregables/linea-base-mapas/t11-cache/despues.json --captura .../segunda-visita.png
  ```
  `--cabeceras antes` reproduce el comportamiento previo (todo `max-age=0`).
- Comprobar en producción tras desplegar: `curl -sI "https://recuaapp.com/data/mapa3d/relieve-49.json?v=<huella>"`
  debe traer `cache-control: public, max-age=31536000, immutable`; sin `?v=`, `max-age=0`.

## Regla para código nuevo

Todo `data/…` pedido fuera de HttpClient (`new Image`, `fetch`, `GLTFLoader`, MapLibre) debe ir envuelto en
`urlDatos(…)`; si no, en Vercel solo pierde la caché larga, pero en Pages podría quedarse un año (lo cubre el Worker).
