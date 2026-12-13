# Línea base visual de los mapas (T25)

Capturas fijas del mapa 3D y del mapa 2D **tal como están antes de reemplazar la ortofoto (Sentinel-2 de EOX) y
el mapa 2D (Google Maps)**, para comprobar después que el resultado queda igual o mejor (T26, T27, T30).

- `camaras.json`: 8 vistas del 3D (posición y objetivo en lon/lat con altura sobre el relieve, hora, modo foto,
  ventana) y 4 del 2D (centro, zoom, capas, ventana).
- `capturar.py`: abre cada vista en Chromium sin interfaz, espera a que el mapa termine de cargar y guarda
  `entregables/linea-base-mapas/<carpeta>/<id>.png` y `medidas.json` (ortofoto, tiempos, bytes, peticiones a Google,
  memoria). La cámara se fija con `ng.getComponent` (solo existe en modo desarrollo) y `?hora=`: no hay gancho
  nuevo en la app, pero hay que capturar contra `ng serve`, no contra el sitio publicado.

## Repetir con la ortofoto nueva

1. `ng serve` en `http://localhost:4200` con el estado a comparar.
2. Por la cola de TRADINGBOT (ver `C:/Users/jo/.claude/CLAUDE.md`), una corrida a la vez:

   ```
   C:/Users/jo/Desktop/JP/TRADINGBOT/v2/.venv/Scripts/python.exe -m eim.operation.jobs --data-dir C:/Users/jo/Desktop/JP/TRADINGBOT/v2/data submit --name recuapp-linea-base-3d --cwd <worktree> --min-ram-mb 3000 -- <worktree>/scripts/linea_base/.venv/Scripts/python.exe -I <worktree>/scripts/linea_base/capturar.py --solo 3d --carpeta <fecha>-ortofoto-nueva
   ```

   y lo mismo con `--solo 2d --min-ram-mb 1500` (el 2D carga Google Maps: cada carga cuenta para la facturación).
3. Comparar las carpetas lado a lado; `medidas.json` trae las cámaras resueltas en coordenadas de la escena.

El mapa 3D sin interfaz pasa de 2,5 GB: el script abre un navegador por vista, lo cierra entre una y otra, espera
`--min-mb` disponibles antes de cada vista y lo mata si la memoria disponible baja de `--piso-mb` (1 GB).

Preparación: `python -m venv scripts/linea_base/.venv` y
`scripts/linea_base/.venv/Scripts/python.exe -m pip install playwright==1.49.1 psutil` (usa el Chromium 1148 de
`%LOCALAPPDATA%/ms-playwright`).
