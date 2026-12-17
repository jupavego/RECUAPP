"""Lee solo el recuadro de Girardota de la pancromática CBERS-4A (COG por HTTP). Con --leer baja; sin él, solo mide."""
import json, os, sys, urllib.request
from pathlib import Path
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',
                  GDAL_HTTP_MULTIRANGE='YES', GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES', GDAL_HTTP_MAX_RETRY='5',
                  GDAL_HTTP_RETRY_DELAY='2')
import rasterio
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds, Window
from urllib.parse import urlparse

salida = Path(sys.argv[1])
TOPE = 100e6
ESCENA = 'CBERS_4A_WPM_20240527_247_105_L2'
u = 'https://data.inpe.br/bdc/stac/v1/search?collections=CB4A-WPM-L2-DN-1&bbox=-75.55,6.25,-75.35,6.55&limit=200'
item = next(f for f in json.load(urllib.request.urlopen(u, timeout=120))['features'] if f['id'] == ESCENA)
href = item['assets']['BAND0']['href']
p = urlparse(href)
assert p.scheme == 'https' and p.hostname == 'data.inpe.br', href
r = urllib.request.urlopen(urllib.request.Request(href, headers={'Range': 'bytes=0-15'}), timeout=120)
print('estado', r.status, '| rango:', r.headers.get('Content-Range'))
if r.status != 206:
    sys.exit('el servidor no admite lectura por partes: no se lee')
with rasterio.open('/vsicurl/' + href) as src:
    print('crs', src.crs, '| tamaño', src.width, src.height, '| res', src.res, '|', src.dtypes[0], '| bloque', src.block_shapes[0],
          '| compresión', src.compression, '| nodata', src.nodata)
    b = transform_bounds('EPSG:4326', src.crs, -75.504, 6.3732, -75.3883, 6.4023, densify_pts=21)
    m = 0
    w = from_bounds(b[0] - m, b[1] - m, b[2] + m, b[3] + m, src.transform).round_offsets().round_lengths()
    w = w.intersection(Window(0, 0, src.width, src.height))
    bh, bw = src.block_shapes[0]
    total = n = 0
    for j in range(int(w.row_off) // bh, int(w.row_off + w.height - 1) // bh + 1):
        for i in range(int(w.col_off) // bw, int(w.col_off + w.width - 1) // bw + 1):
            t = src.get_tag_item(f'BLOCK_SIZE_{i}_{j}', 'TIFF', bidx=1)
            total += int(t or 0)
            n += 1
    print(f'ventana {int(w.width)} × {int(w.height)} px | {n} bloques | {total / 1e6:.1f} MB comprimidos a transferir')
    if '--leer' not in sys.argv:
        sys.exit(0)
    if not total or total > TOPE:
        sys.exit(f'supera el tope de {TOPE / 1e6:.0f} MB o no se pudo medir: no se lee')
    datos = src.read(1, window=w)
    perfil = dict(driver='GTiff', width=datos.shape[1], height=datos.shape[0], count=1, dtype=datos.dtype, crs=src.crs,
                  transform=src.window_transform(w), compress='deflate', tiled=True)
    with rasterio.open(salida, 'w', **perfil) as dst:
        dst.write(datos, 1)
    print('guardado', salida, f'{salida.stat().st_size / 1e6:.1f} MB | sin dato: {(datos == 0).mean():.1%}')
