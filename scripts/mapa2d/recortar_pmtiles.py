"""Recorta el mapa base de Protomaps (teselas vectoriales de OpenStreetMap, ODbL) a un municipio y su entorno.

Hace lo mismo que `pmtiles extract --bbox … --maxzoom …`, pero con varios recuadros según el zoom: los zooms bajos
cubren un área grande (todo el departamento) y los altos solo el municipio, para que el archivo quede liviano
(Cloudflare Pages no acepta archivos de más de 25 MiB). Lee el archivo remoto por rangos HTTP: no descarga el planeta.

Receta para otro municipio: cambiar los --nivel y la --salida, y volver a correr. Ejemplo (Girardota):

    python -I scripts/mapa2d/recortar_pmtiles.py --salida public/data/mapa/base/girardota.pmtiles \
        --nivel 0-8:-77.2,5.3,-73.6,9.4 --nivel 9-12:-75.80,6.10,-75.10,6.62 \
        --nivel 13-14:-75.62,6.25,-75.28,6.52 --nivel 15-15:-75.53,6.30,-75.37,6.46

Necesita `pip install pmtiles requests`. La fuente por defecto es la compilación diaria de build.protomaps.com
(se prueba hacia atrás desde hoy hasta encontrar una publicada).
"""
import argparse
import datetime as dt
import functools
import gzip
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from pmtiles.tile import (Compression, TileType, deserialize_directory, deserialize_header, find_tile,
                          zxy_to_tileid)
from pmtiles.writer import Writer

SESION = requests.Session()
SESION.headers['User-Agent'] = 'recortar-pmtiles (mapa base municipal)'


def fuente_por_defecto():
    hoy = dt.date.today()
    for d in range(0, 15):
        url = f'https://build.protomaps.com/{(hoy - dt.timedelta(days=d)):%Y%m%d}.pmtiles'
        r = SESION.head(url, timeout=30)
        if r.status_code == 200:
            return url
    sys.exit('No se encontró una compilación reciente en build.protomaps.com')


class Remoto:
    """Lee un PMTiles remoto por rangos; guarda en memoria los directorios ya leídos."""

    def __init__(self, url):
        self.url = url
        self.h = deserialize_header(self.rango(0, 127))
        self.meta = self.rango(self.h['metadata_offset'], self.h['metadata_length'])
        if self.h['internal_compression'] == Compression.GZIP:
            self.meta = gzip.decompress(self.meta)
        self.meta = json.loads(self.meta)

    def rango(self, ini, largo):
        for intento in range(4):
            try:
                r = SESION.get(self.url, headers={'Range': f'bytes={ini}-{ini + largo - 1}'}, timeout=60)
                r.raise_for_status()
                return r.content
            except requests.RequestException:
                if intento == 3:
                    raise

    @functools.lru_cache(maxsize=4096)
    def directorio(self, ini, largo):
        return deserialize_directory(self.rango(ini, largo))  # ya descomprime (gzip)

    def ubicar(self, tid):
        ini, largo = self.h['root_offset'], self.h['root_length']
        for _ in range(4):
            e = find_tile(self.directorio(ini, largo), tid)
            if e is None:
                return None
            if e.run_length == 0:
                ini, largo = self.h['leaf_directory_offset'] + e.offset, e.length
            else:
                return self.h['tile_data_offset'] + e.offset, e.length
        return None


def teselas(z, oeste, sur, este, norte):
    n = 2 ** z
    def x(lon): return min(n - 1, max(0, int((lon + 180) / 360 * n)))
    def y(lat):
        r = math.radians(lat)
        return min(n - 1, max(0, int((1 - math.asinh(math.tan(r)) / math.pi) / 2 * n)))
    for tx in range(x(oeste), x(este) + 1):
        for ty in range(y(norte), y(sur) + 1):
            yield z, tx, ty


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--fuente', help='URL del PMTiles de origen (por defecto, la compilación diaria de Protomaps)')
    ap.add_argument('--salida', required=True)
    ap.add_argument('--nivel', action='append', required=True,
                    help='zmin-zmax:oeste,sur,este,norte (repetible)')
    a = ap.parse_args()

    url = a.fuente or fuente_por_defecto()
    print(f'fuente: {url}', flush=True)
    src = Remoto(url)

    pedidas = {}
    niveles = []
    for nv in a.nivel:
        zz, caja = nv.split(':')
        z0, z1 = map(int, zz.split('-'))
        o, s, e, n = map(float, caja.split(','))
        niveles.append({'zoom': [z0, z1], 'recuadro': [o, s, e, n]})
        for z in range(z0, z1 + 1):
            for t in teselas(z, o, s, e, n):
                pedidas[zxy_to_tileid(*t)] = t
    ids = sorted(pedidas)
    print(f'{len(ids)} teselas pedidas', flush=True)

    with ThreadPoolExecutor(8) as ex:
        ubic = list(ex.map(src.ubicar, ids))
    pares = [(tid, u) for tid, u in zip(ids, ubic) if u]
    with ThreadPoolExecutor(8) as ex:
        datos = list(ex.map(lambda p: src.rango(*p[1]), pares))

    salida = Path(a.salida)
    salida.parent.mkdir(parents=True, exist_ok=True)
    with open(salida, 'wb') as f:
        w = Writer(f)
        for (tid, _), d in zip(pares, datos):
            w.write_tile(tid, d)
        h = src.h
        zs = [pedidas[t][0] for t, _ in pares]
        o = min(nv['recuadro'][0] for nv in niveles); s = min(nv['recuadro'][1] for nv in niveles)
        e = max(nv['recuadro'][2] for nv in niveles); n = max(nv['recuadro'][3] for nv in niveles)
        cab = {
            'tile_type': TileType.MVT, 'tile_compression': h['tile_compression'],
            'min_zoom': min(zs), 'max_zoom': max(zs),
            'min_lon_e7': int(o * 1e7), 'min_lat_e7': int(s * 1e7),
            'max_lon_e7': int(e * 1e7), 'max_lat_e7': int(n * 1e7),
            'center_zoom': 12,
            'center_lon_e7': int((o + e) / 2 * 1e7), 'center_lat_e7': int((s + n) / 2 * 1e7),
        }
        meta = dict(src.meta)
        meta['recorte'] = {'fuente': url, 'niveles': niveles, 'fecha': dt.date.today().isoformat()}
        w.finalize(cab, meta)

    tam = salida.stat().st_size
    print(f'{len(pares)} teselas escritas en {salida} — {tam / 2**20:.2f} MiB', flush=True)
    por_z = {}
    for (tid, _), d in zip(pares, datos):
        z = pedidas[tid][0]
        por_z.setdefault(z, [0, 0])
        por_z[z][0] += 1; por_z[z][1] += len(d)
    for z in sorted(por_z):
        print(f'  z{z}: {por_z[z][0]} teselas, {por_z[z][1] / 2**20:.2f} MiB')


if __name__ == '__main__':
    main()
