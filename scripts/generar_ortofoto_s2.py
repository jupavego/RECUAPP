"""Ortofoto propia desde Sentinel-2 L2A (Copernicus): percentil por píxel de escenas con poca nube, con máscara SCL,
recortada al recuadro del relieve y guardada como textura del terreno 3D (public/data/mapa3d/ortofoto-<id>.jpg).
Candidata A de T26; desde T2 (2026-12-13) es la ortofoto oficial del mapa y reemplaza la de EOX 2020 (no comercial).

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
     el antiguo generar_ortofoto.py de EOX) con remuestreo Lanczos y guarda el JPG.
  6. Antes de proyectar, atenúa los techos claros aislados fuera de la cabecera (--techos): a 10 m, una bodega o un
     techo blanco en una ladera se estira sobre el relieve y se ve como un parche blanco. Solo baja el brillo hacia el
     de su entorno de vegetación; dentro de los barrios (barrios-<id>.geojson) no toca nada.
     Después apaga la tierra descubierta (--tierra): lotes removidos y explanaciones crema o naranja (rojo > verde y
     claros) bajan de brillo y pasan a un tono tierra apagado, fuera de la cabecera, los edificios, las vías y la
     cantera. Sigue leyéndose como tierra (no se pinta potrero) y el rojo sigue ganando al verde: no salen árboles nuevos.
  7. Escribe un manifiesto JSON con escenas, fechas y parámetros (entregables/ortofoto-s2/ortofoto-<id>-manifiesto.json
     cuando la salida está en public/).

Uso:
  python -I scripts/generar_ortofoto_s2.py [id_municipio] [--salida RUTA] [--recuadro O S E N] [--ancho 3072]
         [--desde 2025-01-01] [--hasta 2026-12-10] [--max-escenas 36] [--solo-color]
  Por defecto escribe la textura del mapa, public/data/mapa3d/ortofoto-<id>.jpg (con --salida, en otra parte para
  pruebas). Con --solo-color se retoca el color o el suavizado sin volver a leer las escenas (usa la caché).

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
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
STAC = 'https://earth-search.aws.element84.com/v1'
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
    p.add_argument('municipio', nargs='?', default=municipio.DEFECTO, help='código DANE o número del municipio (scripts/municipios/)')
    p.add_argument('--recuadro', nargs=4, type=float, metavar=('OESTE', 'SUR', 'ESTE', 'NORTE'))
    p.add_argument('--ancho', type=int, help='por defecto el de la configuración del municipio (ortofoto.ancho)')
    p.add_argument('--salida')
    p.add_argument('--desde', help='por defecto el de la configuración del municipio (ortofoto.desde)')
    p.add_argument('--hasta', help='por defecto el de la configuración del municipio (ortofoto.hasta)')
    p.add_argument('--nube-escena', type=float, default=60, help='%% máximo de nube de la escena completa')
    p.add_argument('--max-escenas', type=int, default=36)
    p.add_argument('--percentil', type=float, default=35,
                   help='percentil por píxel (50 = mediana; 30-40 quita la bruma fina que la SCL no marca)')
    p.add_argument('--min-despejado', type=float, default=0.15, help='fracción mínima despejada del recuadro')
    p.add_argument('--margen-nube', type=int, default=3, help='píxeles de 10 m que se crece la máscara de nube')
    p.add_argument('--epsg', type=int, help='por defecto el de la configuración del municipio (ortofoto.epsg; 32618 = zona 18N)')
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
    p.add_argument('--techos', type=float, default=0.75,
                   help='fuerza del suavizado de techos claros aislados fuera de la cabecera (0 = no tocar, 1 = al tope)')
    p.add_argument('--techos-radio', type=float, default=80, help='m: radio del entorno con que se compara cada píxel')
    p.add_argument('--techos-pendiente', type=float, default=8,
                   help='grados: dentro de la cabecera solo se atenúa desde esta pendiente (rampa de 6°)')
    p.add_argument('--techos-tope-ladera', type=float, default=0.52,
                   help='luminancia máxima de un techo blanco en ladera dentro de la cabecera')
    p.add_argument('--techos-margen', type=float, default=0.10,
                   help='cuánto más claro que su entorno puede quedar un píxel antes de atenuarlo (luminancia 0-1)')
    p.add_argument('--tierra', type=float, default=0.85,
                   help='fuerza del apagado de la tierra descubierta fuera de techos, vías y cantera (0 = no tocar)')
    p.add_argument('--tierra-rg', type=float, default=0.02,
                   help='rojo − verde (0-1) desde el que un píxel claro cuenta como tierra (la vegetación queda < 0)')
    p.add_argument('--tierra-tope', type=float, default=0.36,
                   help='luminancia desde la que se comprime el brillo de la tierra (la vegetación anda en 0,2-0,3)')
    p.add_argument('--tierra-tono', type=float, nargs=3, default=[1.10, 1.0, 0.82], metavar=('R', 'G', 'B'),
                   help='proporción del tono tierra apagado al que se lleva el color')
    p.add_argument('--calidad', type=int, default=76,
                   help='calidad JPG; 76 deja la imagen en ~1,5 MB sin pérdida visible frente a 88')
    p.add_argument('--manifiesto', help='ruta del JSON con escenas, fechas y parámetros (por defecto junto a la salida, '
                                        'o entregables/ortofoto-s2/ si la salida está en public/)')
    a = p.parse_args()
    M = municipio.cargar(a.municipio)
    a.municipio = M.id
    for k in ('ancho', 'desde', 'hasta', 'epsg'):
        if getattr(a, k) is None:
            setattr(a, k, M.ortofoto[k])
    return a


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


def caja(x, r):
    """Media en una ventana cuadrada de lado 2r+1 (sumas acumuladas, bordes recortados)."""
    if r <= 0:
        return x
    h, w = x.shape
    s = np.zeros((h + 1, w + 1), np.float64)
    s[1:, 1:] = x.cumsum(0).cumsum(1)
    f0, f1 = np.clip(np.arange(h) - r, 0, h), np.clip(np.arange(h) + r + 1, 0, h)
    c0, c1 = np.clip(np.arange(w) - r, 0, w), np.clip(np.arange(w) + r + 1, 0, w)
    tot = s[f1][:, c1] - s[f0][:, c1] - s[f1][:, c0] + s[f0][:, c0]
    return (tot / ((f1 - f0)[:, None] * (c1 - c0)[None, :])).astype(np.float32)


def mascara_cabecera(municipio, crs, T, forma):
    """1 dentro de los barrios de la cabecera (public/data/mapa3d/barrios-<id>.geojson) y unos 50 m alrededor, con
    borde suave; 0 fuera. Si el municipio no tiene ese archivo, todo es 0 (el suavizado de techos vale en todas partes)."""
    ruta = RAIZ / f'public/data/mapa3d/barrios-{municipio}.geojson'
    if not ruta.exists():
        return np.zeros(forma, np.float32), None
    from rasterio.features import rasterize
    from rasterio.warp import transform_geom
    geos = [transform_geom('EPSG:4326', crs, f['geometry']) for f in json.loads(ruta.read_text(encoding='utf-8'))['features']]
    m = rasterize(geos, out_shape=forma, transform=T, fill=0, default_value=1, dtype='uint8').astype(bool)
    return np.clip(caja(crecer(m, 5).astype(np.float32), 3), 0, 1), ruta.relative_to(RAIZ).as_posix()


def pendiente_grados(municipio, crs, T, forma):
    """Pendiente del terreno (grados) en la rejilla UTM, a partir de public/data/mapa3d/relieve-<id>.json (int16 en
    decímetros, fila 0 al norte, ~25 m entre muestras). None si no hay relieve."""
    ruta = RAIZ / f'public/data/mapa3d/relieve-{municipio}.json'
    if not ruta.exists():
        return None
    import base64
    r = json.loads(ruta.read_text(encoding='utf-8'))
    z = np.frombuffer(base64.b64decode(r['dm']), np.int16).reshape(r['ny'], r['nx']).astype(np.float32) / 10
    o, s, e, n = r['bbox']
    dst = np.zeros(forma, np.float32)
    reproject(z, dst, src_transform=from_bounds(o, s, e, n, r['nx'], r['ny']), src_crs='EPSG:4326',
              dst_transform=T, dst_crs=crs, resampling=Resampling.bilinear)
    dz_y, dz_x = np.gradient(caja(dst, 2), RES)
    return np.degrees(np.arctan(np.hypot(dz_x, dz_y)))


def suavizar_techos(rgb, a, crs, T):
    """Atenúa las manchas claras aisladas fuera de la cabecera: techos y bodegas blancas en las laderas que, a 10 m y
    estirados sobre el relieve, se ven como parches blancos. Un píxel cuenta si es más claro que su entorno
    (media en --techos-radio m) por más de --techos-margen y el entorno es vegetación (oscuro). Solo se le baja el
    brillo hacia el entorno (no se borra ni se cambia el tono): la construcción sigue visible, más tenue.
    Dentro de los barrios de la cabecera lo claro es el tejido urbano y en lo plano no se toca; pero en ladera (pendiente
    de --techos-pendiente grados o más) los techos blancos (claros y casi sin color: no las tejas de barro) bajan hasta
    --techos-tope-ladera: en 3D un techo blanco grande en una loma, sin edificio modelado encima, se ve como una mancha
    estirada; queda gris claro, visible pero sin deslumbrar."""
    if a.techos <= 0:
        return rgb, {}
    lum = rgb.mean(0)
    entorno = caja(lum, max(1, round(a.techos_radio / RES)))
    cab, fuente = mascara_cabecera(a.municipio, crs, T, lum.shape)
    # peso 1 con entorno de vegetación (luminancia < 0,30), 0 cuando el entorno ya es claro (> 0,45: zona construida)
    veg = np.clip((0.45 - entorno) / 0.15, 0, 1)
    tope = entorno + a.techos_margen
    exceso = np.maximum(lum - tope, 0)
    pend = pendiente_grados(a.municipio, crs, T, lum.shape)
    ladera = np.zeros_like(lum) if pend is None else np.clip((pend - a.techos_pendiente) / 6, 0, 1)
    peso = a.techos * veg * (1 - cab)
    croma = rgb.max(0) - rgb.min(0)
    blanco = np.clip((0.22 - croma) / 0.10, 0, 1)          # 1 blanco o gris, 0 teja anaranjada o verde
    exceso_l = np.maximum(lum - a.techos_tope_ladera, 0) * blanco
    peso_l = ladera * cab
    nueva = lum - np.maximum(exceso * peso, exceso_l * peso_l)   # con techos=1 el píxel queda justo en el tope
    factor = np.where(lum > 1e-4, nueva / np.maximum(lum, 1e-4), 1).astype(np.float32)
    # el factor se suaviza en 30 m: píxel a píxel deja un moteado blanco y negro que el realce de nitidez exagera
    factor = np.minimum(caja(factor, 1), 1)
    tocados = (lum - nueva > 0.02)
    info = {'pixeles_atenuados_10m': int(tocados.sum()), 'fraccion': round(float(tocados.mean()), 5),
            'cabecera_protegida_en_plano': fuente, 'pixeles_atenuados_en_ladera_de_la_cabecera': int((exceso_l * peso_l > 0.02).sum())}
    print(f'techos claros atenuados: {info["pixeles_atenuados_10m"]} píxeles de 10 m ({tocados.mean():.2%})', flush=True)
    return rgb * factor[None], info


def rasterizar_compacto(ruta, crs, T, forma, poligonos, desde=1):
    """Rasteriza un JSON compacto del mapa ({'k', 'e'|'v': [[..., lon0, lat0, dlon, dlat, ...]]}) en la rejilla UTM:
    polígonos rellenos (edificios) o líneas (vías). Devuelve un bool o None si no existe el archivo."""
    if not ruta.exists():
        return None
    from rasterio.features import rasterize
    from rasterio.warp import transform_geom
    d = json.loads(ruta.read_text(encoding='utf-8'))
    k, geos = d['k'], []
    for a in d.get('e' if poligonos else 'v', []):
        p = np.cumsum(np.asarray(a[desde:], np.float64).reshape(-1, 2), 0) / k
        if len(p) < (3 if poligonos else 2):
            continue
        anillo = p.tolist() + ([p[0].tolist()] if poligonos else [])
        g = {'type': 'Polygon', 'coordinates': [anillo]} if poligonos else {'type': 'LineString', 'coordinates': anillo}
        geos.append(transform_geom('EPSG:4326', crs, g))
    if not geos:
        return np.zeros(forma, bool)
    return rasterize(geos, out_shape=forma, transform=T, fill=0, default_value=1, dtype='uint8', all_touched=True).astype(bool)


def atenuar_tierra(rgb, a, crs, T):
    """Apaga la tierra descubierta (lotes removidos, explanaciones, potreros pelados): crema o naranja, más roja que verde
    y clara. A 10 m y estirada sobre el relieve se ve como un parche que encandila (p. ej. junto al peaje El Trapiche).
    No la vuelve potrero: le baja el brillo por encima de --tierra-tope y le quita color hacia un tono tierra apagado
    (rojo > verde > azul), así que sigue leyéndose como terreno removido. Tampoco cambia dónde salen árboles: el mapa
    solo los pone donde el verde gana al rojo, y aquí el rojo sigue ganando.
    Un píxel cuenta como tierra si rojo − verde pasa de --tierra-rg (rampa de 0,04) y su luminancia de --tierra-tope
    − 0,08 (rampa de 0,08). No se tocan: la cabecera (barrios, con sus tejas de barro), los edificios del mapa y 10 m
    alrededor, el trazo de las vías (asfalto gris: no pasa el umbral de color, pero las destapadas sí), ni la cantera y 50 m alrededor (tiene su propio modelado)."""
    if a.tierra <= 0:
        return rgb, {}
    R, G, B = rgb
    lum = rgb.mean(0)
    forma = lum.shape
    rg = R - G
    tierra = np.clip((rg - a.tierra_rg) / 0.04, 0, 1) * np.clip((lum - (a.tierra_tope - 0.08)) / 0.08, 0, 1)
    proteger = mascara_cabecera(a.municipio, crs, T, forma)[0]
    fuera = []
    base = RAIZ / 'public/data/mapa3d'
    edif = rasterizar_compacto(base / f'edificios-{a.municipio}.json', crs, T, forma, True)
    if edif is not None:
        proteger = np.maximum(proteger, crecer(edif, 1)); fuera.append(f'edificios-{a.municipio}.json (+10 m)')
    vias = rasterizar_compacto(base / f'vias-{a.municipio}.json', crs, T, forma, False)
    if vias is not None:
        proteger = np.maximum(proteger, vias); fuera.append(f'vias-{a.municipio}.json (su trazo)')
    ruta_c = base / f'cantera-{a.municipio}.json'
    if ruta_c.exists():
        from rasterio.features import rasterize
        from rasterio.warp import transform_geom
        polis = [transform_geom('EPSG:4326', crs, {'type': 'Polygon', 'coordinates': [p + [p[0]]]})
                 for p in json.loads(ruta_c.read_text(encoding='utf-8')).get('alterada', [])]
        if polis:
            m = rasterize(polis, out_shape=forma, transform=T, fill=0, default_value=1, dtype='uint8').astype(bool)
            proteger = np.maximum(proteger, crecer(m, 5)); fuera.append(f'cantera-{a.municipio}.json (+50 m)')
    peso = a.tierra * tierra * (1 - proteger)
    # el peso se suaviza en 30 m (sin moteado), pero nunca alcanza píxeles donde el verde gana: la vegetación no se toca
    # (antes se crece un píxel, para que el borde de un parche no quede con su color de antes)
    p = peso.astype(np.float32)
    g = p.copy()
    g[1:] = np.maximum(g[1:], p[:-1]); g[:-1] = np.maximum(g[:-1], p[1:])
    h = g.copy()
    h[:, 1:] = np.maximum(h[:, 1:], g[:, :-1]); h[:, :-1] = np.maximum(h[:, :-1], g[:, 1:])
    peso = np.minimum(caja(h, 1), 1) * np.clip(rg / 0.02, 0, 1) * (1 - proteger)
    tope = a.tierra_tope
    lum_n = np.where(lum > tope, tope + (lum - tope) * 0.3, lum)
    tono = np.array(a.tierra_tono, np.float32)[:, None, None]
    tono = tono / tono.mean()
    # 70 % tono tierra apagado y 30 % el color propio (conserva la textura), a la luminancia nueva
    propio = rgb * (lum_n / np.maximum(lum, 1e-4))[None]
    nuevo = 0.7 * tono * lum_n[None] + 0.3 * propio
    out = rgb * (1 - peso[None]) + nuevo * peso[None]
    tocados = peso > 0.05
    info = {'pixeles_atenuados_10m': int(tocados.sum()), 'fraccion': round(float(tocados.mean()), 5),
            'hectareas': round(float(tocados.sum()) * RES * RES / 1e4, 1), 'protegidos': fuera + ['cabecera (barrios)']}
    print(f'tierra descubierta atenuada: {info["pixeles_atenuados_10m"]} píxeles de 10 m ({tocados.mean():.2%}, '
          f'{info["hectareas"]} ha)', flush=True)
    return np.clip(out, 0, 1), info


def colorear(a, oeste, sur, este, norte, cache, salida):
    with rasterio.open(cache) as src:
        refl = src.read([1, 2, 3]).astype(np.float32) / 10000.0
        cuenta = src.read(4)
        crs, T = src.crs, src.transform
        tags = src.tags()
    rgb = rodilla(refl * a.ganancia, a.rodilla)
    rgb = curva(rgb, a.contraste) ** a.gamma
    gris = rgb.mean(0, keepdims=True)
    rgb = np.clip(gris + (rgb - gris) * a.saturacion, 0, 1)
    rgb, techos = suavizar_techos(rgb, a, crs, T)
    rgb, tierra = atenuar_tierra(rgb, a, crs, T)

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
    # JPG normal, no progresivo: Chromium gasta ~180 MB más de pico al decodificar uno progresivo de este tamaño
    im.save(salida, quality=a.calidad, optimize=True)
    print(f'{a.ancho}x{alto}, {salida.stat().st_size / 1024:.0f} KB → {salida}')
    fechas = sorted(f for f in tags.get('fechas', '').split(',') if f)
    anios = sorted({f[:4] for f in fechas})
    rango = '-'.join([anios[0], anios[-1]]) if len(anios) > 1 else anios[0]
    print(f'Atribución: «Contains modified Copernicus Sentinel data {rango}»')
    # manifiesto: escenas, fechas y parámetros, para poder reproducir o auditar la imagen
    man = Path(a.manifiesto) if a.manifiesto else (
        RAIZ / f'entregables/ortofoto-s2/ortofoto-{a.municipio}-manifiesto.json' if 'public' in salida.parts
        else salida.with_suffix('.json'))
    man.parent.mkdir(parents=True, exist_ok=True)
    try:
        rel = salida.resolve().relative_to(RAIZ).as_posix()
    except ValueError:
        rel = str(salida)
    parametros = {k: getattr(a, k) for k in ('desde', 'hasta', 'nube_escena', 'max_escenas', 'percentil', 'min_despejado',
                                             'margen_nube', 'epsg', 'ganancia', 'rodilla', 'gamma', 'saturacion',
                                             'contraste', 'nitidez', 'techos', 'techos_radio', 'techos_margen', 'techos_pendiente', 'techos_tope_ladera',
                                             'tierra', 'tierra_rg', 'tierra_tope', 'tierra_tono', 'calidad')}
    man.write_text(json.dumps({
        'archivo': rel,
        'generado': time.strftime('%Y-%m-%d %H:%M'),
        'script': 'scripts/generar_ortofoto_s2.py',
        'fuente': 'Copernicus Sentinel-2 L2A (B02, B03, B04 a 10 m; SCL para nubes), COG de Earth Search / AWS Open Data',
        'catalogo_stac': tags.get('stac', STAC),
        'licencia': 'Aviso legal de datos Copernicus Sentinel (Reglamento Delegado (UE) 1159/2013): libre y gratuito, también comercial',
        'atribucion': f'Contains modified Copernicus Sentinel data {rango}',
        'atribucion_es': f'Contiene datos modificados de Copernicus Sentinel {rango}',
        'recuadro_lonlat': [oeste, sur, este, norte],
        'tamano_px': [a.ancho, alto],
        'georreferencia': 'rejilla lon/lat lineal sobre el recuadro (EPSG:4326), igual que relieve-<id>.json',
        'pasadas': len(fechas),
        'fechas': fechas,
        'escenas': sorted(e for e in tags.get('escenas', '').split(',') if e),
        'observaciones_limpias_por_pixel': {'minimo': int(cuenta.min()), 'mediana': int(np.median(cuenta))},
        'parametros': parametros,
        'suavizado_techos': techos,
        'tierra_descubierta': tierra,
        'bytes': salida.stat().st_size,
    }, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'manifiesto → {man}')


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
    salida = Path(a.salida) if a.salida else RAIZ / f'public/data/mapa3d/ortofoto-{a.municipio}.jpg'
    colorear(a, oeste, sur, este, norte, cache, salida)


if __name__ == '__main__':
    main()
