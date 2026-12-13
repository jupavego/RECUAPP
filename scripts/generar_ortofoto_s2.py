"""Ortofoto propia desde Sentinel-2 L2A (Copernicus): mediana por píxel de escenas con poca nube, con máscara SCL,
recortada al recuadro del relieve y guardada como textura del terreno 3D. Candidata A de T26, base de T2.

Licencia de los datos: Copernicus Sentinel (aviso legal de la UE, uso libre, también comercial). Atribución exigida:
«Contains modified Copernicus Sentinel data <años>» (en pantalla: «Contiene datos modificados de Copernicus Sentinel
<años>»). No usa nada de EOX ni de ningún servicio con licencia.

Cómo funciona (receta reproducible para cualquier municipio: solo cambia el recuadro):
  1. Busca en el catálogo STAC abierto de Earth Search (Element84, AWS Open Data) las escenas sentinel-2-l2a que tocan
     el recuadro entre --desde y --hasta con nube de escena < --nube-escena.
  2. Lee solo la ventana del recuadro de cada COG por HTTP (sin bajar escenas completas): primero la SCL (20 m) de todas,
     para medir cuánto del recuadro está despejado en cada fecha, y después B02, B03, B04 (10 m) de las --max-escenas
     más despejadas, todas sobre una misma rejilla UTM de 10 m.
  3. Enmascara nubes (SCL 8, 9, 10), sombras de nube (3), saturados y sin dato (0, 1), con un margen de --margen-nube
     píxeles, y saca la mediana por píxel de cada banda. Donde no queda ninguna observación limpia usa la mediana
     sin máscara de sombras/cirros (se reporta cuántos píxeles).
  4. Guarda la mediana en reflectancia (GeoTIFF uint16 en la caché) para poder retocar el color sin volver a leer.
  5. Pasa a color: reflectancia × --ganancia, curva de tono suave, gamma, saturación y un realce de nitidez leve;
     luego proyecta a la rejilla lon/lat del recuadro (--ancho px de ancho, el alto sale del recuadro como en
     generar_ortofoto.py) con remuestreo Lanczos y guarda el JPG.

Uso:
  python -I scripts/generar_ortofoto_s2.py [id_municipio] [--salida RUTA] [--recuadro O S E N] [--ancho 3072]
         [--desde 2025-01-01] [--hasta 2026-12-10] [--max-escenas 36] [--solo-color]
  Por defecto escribe entregables/prueba-fuentes-ortofoto/ortofoto-<id>-s2.jpg; para reemplazar la textura del mapa
  pasar --salida public/data/mapa3d/ortofoto-<id>.jpg (T2).

Requisitos: rasterio (GDAL), numpy, pillow, pystac-client. Memoria: unos 0,8 GB con 36 escenas y el recuadro de
Girardota (13 × 16 km); el uso de CPU es bajo (casi todo es esperar la red). Va por la cola de TRADINGBOT.
"""
import argparse, json, math, os, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.enums import Resampling
from rasterio.transform import from_origin, from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform_bounds, reproject
from PIL import Image, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
STAC = 'https://earth-search.aws.element84.com/v1'
UTM = CRS.from_epsg(32618)  # Girardota y casi toda Antioquia occidental/central: zona 18N. Ver --epsg.
RES = 10.0
MALAS_SCL = {0, 1, 3, 8, 9, 10}  # sin dato, saturado, sombra de nube, nube media, nube alta, cirro
NUBE_SCL = {8, 9, 10}

os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN', 'EMPTY_DIR')
os.environ.setdefault('CPL_VSIL_CURL_ALLOWED_EXTENSIONS', '.tif')
os.environ.setdefault('GDAL_HTTP_MULTIRANGE', 'YES')
os.environ.setdefault('GDAL_HTTP_MERGE_CONSECUTIVE_RANGES', 'YES')
os.environ.setdefault('GDAL_HTTP_MAX_RETRY', '5')
os.environ.setdefault('GDAL_HTTP_RETRY_DELAY', '2')
os.environ.setdefault('VSI_CACHE', 'TRUE')


def args():
    p = argparse.ArgumentParser()
    p.add_argument('municipio', nargs='?', type=int, default=49)
    p.add_argument('--recuadro', nargs=4, type=float, metavar=('OESTE', 'SUR', 'ESTE', 'NORTE'))
    p.add_argument('--ancho', type=int, default=3072)
    p.add_argument('--salida')
    p.add_argument('--desde', default='2025-01-01')
    p.add_argument('--hasta', default='2026-12-10')
    p.add_argument('--nube-escena', type=float, default=60, help='%% máximo de nube de la escena completa')
    p.add_argument('--max-escenas', type=int, default=36)
    p.add_argument('--percentil', type=float, default=35,
                   help='percentil por píxel (50 = mediana; 30-40 quita la bruma fina que la SCL no marca)')
    p.add_argument('--min-despejado', type=float, default=0.15, help='fracción mínima despejada del recuadro')
    p.add_argument('--margen-nube', type=int, default=3, help='píxeles de 10 m que se crece la máscara de nube')
    p.add_argument('--epsg', type=int, default=32618)
    p.add_argument('--hilos', type=int, default=6, help='lecturas HTTP simultáneas (no son procesos)')
    p.add_argument('--cache', default=str(Path(tempfile.gettempdir()) / 'recuapp-ortofoto-s2'))
    p.add_argument('--solo-color', action='store_true', help='usar la mediana ya guardada en la caché')
    # color
    p.add_argument('--ganancia', type=float, default=3.0, help='reflectancia × ganancia antes de la curva')
    p.add_argument('--rodilla', type=float, default=0.75, help='desde aquí las luces se comprimen en vez de quemarse')
    p.add_argument('--gamma', type=float, default=0.70)
    p.add_argument('--saturacion', type=float, default=1.3)
    p.add_argument('--contraste', type=float, default=0.20, help='fuerza de la curva S (0 = lineal)')
    p.add_argument('--nitidez', type=float, default=60, help='porcentaje del realce (UnsharpMask); 0 = sin realce')
    p.add_argument('--calidad', type=int, default=88)
    return p.parse_args()


def crecer(mascara, n):
    """Dilatación binaria simple (cuadrado de lado 2n+1) sin scipy."""
    if n <= 0:
        return mascara
    m = mascara.copy()
    for _ in range(n):
        a = m.copy()
        a[1:] |= m[:-1]; a[:-1] |= m[1:]; a[:, 1:] |= m[:, :-1]; a[:, :-1] |= m[:, 1:]
        m = a
    return m


def leer(href, crs, transform, ancho, alto, remuestreo, nodata=0):
    for intento in range(4):
        try:
            with rasterio.open(href) as src, WarpedVRT(src, crs=crs, transform=transform, width=ancho, height=alto,
                                                       resampling=remuestreo, nodata=nodata) as vrt:
                return vrt.read(1)
        except Exception as e:  # red inestable: reintentar
            if intento == 3:
                raise
            time.sleep(3 * (intento + 1))


def mediana(a, q=50):
    """Mediana por píxel de una pila uint16 donde 0 = sin observación; por filas para no duplicar memoria."""
    n, h, w = a.shape
    out = np.zeros((h, w), np.uint16)
    paso = max(1, 4_000_000 // (n * w))
    for f in range(0, h, paso):
        b = a[:, f:f + paso].astype(np.float32)
        b[b == 0] = np.nan
        with np.errstate(all='ignore'):
            import warnings
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                m = np.nanmedian(b, axis=0) if q == 50 else np.nanpercentile(b, q, axis=0)
        out[f:f + paso] = np.nan_to_num(m, nan=0).round().astype(np.uint16)
    return out


def construir_mediana(a, oeste, sur, este, norte, crs, cache):
    from pystac_client import Client
    x0, y0, x1, y1 = transform_bounds('EPSG:4326', crs, oeste, sur, este, norte, densify_pts=21)
    x0, y0 = math.floor(x0 / RES) * RES - 50, math.floor(y0 / RES) * RES - 50
    x1, y1 = math.ceil(x1 / RES) * RES + 50, math.ceil(y1 / RES) * RES + 50
    W, H = int((x1 - x0) / RES), int((y1 - y0) / RES)
    T = from_origin(x0, y1, RES, RES)
    print(f'rejilla UTM {W}×{H} px a {RES:.0f} m', flush=True)

    items = list(Client.open(STAC).search(collections=['sentinel-2-l2a'], bbox=[oeste, sur, este, norte],
                                          datetime=f'{a.desde}/{a.hasta}',
                                          query={'eo:cloud_cover': {'lt': a.nube_escena}}).items())
    # agrupar por fecha: el recuadro puede caer en dos teselas MGRS (en Girardota, 18NVN y 18NVM)
    fechas = {}
    for it in items:
        if str(it.properties.get('proj:code') or f"EPSG:{it.properties.get('proj:epsg')}") != f'EPSG:{crs.to_epsg()}':
            continue
        fechas.setdefault(it.datetime.strftime('%Y-%m-%d') + '_' + it.id.split('_')[0], []).append(it)
    print(f'{len(items)} escenas en {len(fechas)} pasadas', flush=True)

    # 1. SCL de todas las pasadas (20 m → rejilla de 10 m, vecino más cercano)
    def scl_de(clave):
        scl = np.zeros((H, W), np.uint8)
        for it in fechas[clave]:
            s = leer(it.assets['scl'].href, crs, T, W, H, Resampling.nearest)
            scl = np.where(scl == 0, s, scl)
        return clave, scl

    despejado = {}
    with ThreadPoolExecutor(a.hilos) as ex:
        for clave, scl in ex.map(scl_de, sorted(fechas)):
            despejado[clave] = float((~np.isin(scl, list(MALAS_SCL))).mean())
    elegidas = [c for c in sorted(despejado, key=despejado.get, reverse=True) if despejado[c] >= a.min_despejado]
    elegidas = elegidas[:a.max_escenas]
    print('elegidas:', ', '.join(f'{c[:10]}({despejado[c]:.0%})' for c in elegidas), flush=True)

    # 2. bandas de 10 m de las elegidas, enmascaradas (la SCL se vuelve a leer: es pequeña)
    n = len(elegidas)
    pila = {b: np.zeros((n, H, W), np.uint16) for b in ('red', 'green', 'blue')}
    # relleno para píxeles sin ninguna observación limpia: la escena más despejada donde no haya nube (ignora sombras)
    relleno = {b: np.zeros((H, W), np.uint16) for b in ('red', 'green', 'blue')}
    rango = np.full((H, W), 255, np.uint8)  # índice de la escena que dio el relleno (menor = más despejada)
    import threading
    cerrojo = threading.Lock()

    def bandas_de(i):
        clave = elegidas[i]
        scl = scl_de(clave)[1]
        mala = crecer(np.isin(scl, list(MALAS_SCL)), a.margen_nube)
        sin_nube = ~(crecer(np.isin(scl, [8, 9]), 1) | np.isin(scl, [0, 1]))
        vals = {}
        for b in ('red', 'green', 'blue'):
            v = np.zeros((H, W), np.uint16)
            for it in fechas[clave]:
                rb = it.assets[b].extra_fields.get('raster:bands', [{}])[0]
                off = rb.get('offset', 0.0)
                s = leer(it.assets[b].href, crs, T, W, H, Resampling.nearest)
                if off and not it.properties.get('earthsearch:boa_offset_applied'):
                    # línea base >= 04.00 sin armonizar: DN = (refl + 0.1) / 0.0001 → refl x 10000 sin desfase
                    # (Earth Search ya lo aplica y lo marca con earthsearch:boa_offset_applied)
                    s = np.where(s > 0, np.clip(s.astype(np.int32) + round(off / rb.get('scale', 1e-4)), 1, 65535),
                                 0).astype(np.uint16)
                v = np.where(v == 0, s, v)
            pila[b][i] = np.where(mala, 0, v)
            vals[b] = v
        with cerrojo:
            mejor = sin_nube & (vals['red'] > 0) & (rango > i)
            rango[mejor] = i
            for b in vals:
                relleno[b][mejor] = vals[b][mejor]
        return clave

    with ThreadPoolExecutor(a.hilos) as ex:
        for k, clave in enumerate(ex.map(bandas_de, range(n)), 1):
            print(f'  {k}/{n} {clave}', flush=True)
    cuenta = (pila['red'] > 0).sum(0).astype(np.uint8)
    res = []
    for b in ('red', 'green', 'blue'):
        m = mediana(pila[b], a.percentil)
        m[m == 0] = relleno[b][m == 0]
        res.append(m)
        del pila[b]
    sin = int((cuenta == 0).sum())
    print(f'observaciones limpias por píxel: mediana {int(np.median(cuenta))}, mínimo {int(cuenta.min())}; '
          f'{sin} píxeles ({sin / cuenta.size:.2%}) sin ninguna (rellenos sin máscara de sombras)', flush=True)
    perfil = dict(driver='GTiff', width=W, height=H, count=4, dtype='uint16', crs=crs, transform=T,
                  compress='deflate', tiled=True)
    with rasterio.open(cache, 'w', **perfil) as dst:
        for i, m in enumerate(res, 1):
            dst.write(m, i)
        dst.write(cuenta.astype(np.uint16), 4)
        dst.update_tags(fechas=','.join(c[:10] for c in elegidas), stac=STAC,
                        escenas=','.join(it.id for c in elegidas for it in fechas[c]))
    anios = sorted({c[:4] for c in elegidas})
    print('años de las escenas:', ', '.join(anios))


def curva(x, k):
    """Curva S suave centrada en 0,5 (k = 0 → identidad)."""
    if k <= 0:
        return x
    s = 1 / (1 + np.exp(-(x - 0.5) * (4 + 8 * k)))
    s0, s1 = 1 / (1 + np.exp((4 + 8 * k) / 2)), 1 / (1 + np.exp(-(4 + 8 * k) / 2))
    return (1 - k) * x + k * (s - s0) / (s1 - s0)


def rodilla(x, k):
    """Hasta k lineal; por encima comprime suave hacia 1 (techos y bodegas blancas no se queman)."""
    x = np.maximum(x, 0)
    return np.where(x < k, x, k + (1 - k) * np.tanh((x - k) / (1 - k)))


def colorear(a, oeste, sur, este, norte, cache, salida):
    with rasterio.open(cache) as src:
        refl = src.read([1, 2, 3]).astype(np.float32) / 10000.0
        crs, T = src.crs, src.transform
        tags = src.tags()
    rgb = rodilla(refl * a.ganancia, a.rodilla)
    rgb = curva(rgb, a.contraste) ** a.gamma
    gris = rgb.mean(0, keepdims=True)
    rgb = np.clip(gris + (rgb - gris) * a.saturacion, 0, 1)

    alto = round(a.ancho * ((norte - sur) * 110574) / ((este - oeste) * 111320 * math.cos(math.radians((sur + norte) / 2))))
    Td = from_bounds(oeste, sur, este, norte, a.ancho, alto)
    dst = np.zeros((3, alto, a.ancho), np.float32)
    for i in range(3):
        reproject(rgb[i], dst[i], src_transform=T, src_crs=crs, dst_transform=Td, dst_crs='EPSG:4326',
                  resampling=Resampling.lanczos)
    im = Image.fromarray((np.clip(dst, 0, 1).transpose(1, 2, 0) * 255).round().astype(np.uint8))
    if a.nitidez > 0:
        im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=int(a.nitidez), threshold=2))
    salida.parent.mkdir(parents=True, exist_ok=True)
    im.save(salida, quality=a.calidad)
    print(f'{a.ancho}x{alto}, {salida.stat().st_size / 1024:.0f} KB → {salida}')
    anios = sorted({f[:4] for f in tags.get('fechas', '').split(',') if f})
    print(f'Atribución: «Contains modified Copernicus Sentinel data {"-".join([anios[0], anios[-1]]) if len(anios) > 1 else anios[0]}»')


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    a = args()
    if a.recuadro:
        oeste, sur, este, norte = a.recuadro
    else:
        relieve = json.loads((RAIZ / f'public/data/mapa3d/relieve-{a.municipio}.json').read_text(encoding='utf-8'))
        oeste, sur, este, norte = relieve['bbox']
    crs = CRS.from_epsg(a.epsg)
    Path(a.cache).mkdir(parents=True, exist_ok=True)
    clave = f'{a.municipio}_{oeste:.4f}_{sur:.4f}_{este:.4f}_{norte:.4f}_{a.desde}_{a.hasta}_{a.max_escenas}_p{a.percentil:g}.tif'
    cache = Path(a.cache) / clave
    if not (a.solo_color and cache.exists()):
        construir_mediana(a, oeste, sur, este, norte, crs, cache)
    salida = Path(a.salida) if a.salida else RAIZ / f'entregables/prueba-fuentes-ortofoto/ortofoto-{a.municipio}-s2.jpg'
    colorear(a, oeste, sur, este, norte, cache, salida)


if __name__ == '__main__':
    main()
