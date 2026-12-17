"""Agrega las siluetas de Santander, Boyacá, Cundinamarca, Caldas, Risaralda, Quindío, Tolima, Valle del Cauca, Córdoba, Sucre, Bolívar,
Cesar y Norte de Santander (estos siete desde generar_capas_dane.py) al croquis del tablero, en la misma proyección que Antioquia.

Capa: municipios del MGN publicados por la Unidad para las Víctimas (ArcGIS, servicio
Caracterizacion/Consulta, capa 1), descargados en insumos/santander/croquis/:
  santander_municipios.geojson  (DPTO_CCDGO='68', 87 municipios)
  antioquia_referencia.geojson  (DPTO_CCDGO='05', solo para calibrar)
croquis-antioquia.json no guarda su proyección, así que se recupera ajustando por mínimos cuadrados
los centroides de los 125 municipios de Antioquia (x = a·lon + b, y = c·lat + d) y se aplica a Santander.
Escribe croquis.json: el de Antioquia más Santander, con claves «68:NOMBRE» para no chocar con los
nombres repetidos (Barbosa, Rionegro, Concepción…). Solo hay que volver a correrlo si cambia una capa.

Uso:  python -I generar_croquis_santander.py
"""
import json, pathlib, sys

aqui = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(aqui))
from generar_croquis import clave, dp, TOL
CAPAS = aqui.parents[1] / 'insumos' / 'santander' / 'croquis'
INS = aqui.parents[1] / 'insumos'
# (código DANE, departamento, subregión del croquis, capa). Cada clave del croquis es «DANE:NOMBRE».
DEPTOS = [('68', 'Santander', 'SANTANDER', CAPAS / 'santander_municipios.geojson'),
          ('15', 'Boyacá', 'BOYACA', INS / 'boyaca' / 'croquis' / 'boyaca_municipios.geojson'),
          ('25', 'Cundinamarca', 'CUNDINAMARCA', INS / 'croquis' / 'cundinamarca_municipios.geojson'),
          ('17', 'Caldas', 'CALDAS', INS / 'croquis' / 'caldas_municipios.geojson'),
          ('66', 'Risaralda', 'RISARALDA', INS / 'croquis' / 'risaralda_municipios.geojson'),
          ('63', 'Quindío', 'QUINDIO', INS / 'croquis' / 'quindio_municipios.geojson'),
          ('73', 'Tolima', 'TOLIMA', INS / 'croquis' / 'tolima_municipios.geojson'),
          ('76', 'Valle del Cauca', 'VALLE DEL CAUCA', INS / 'croquis' / 'valle_municipios.geojson'),
          ('23', 'Córdoba', 'CORDOBA', INS / 'croquis' / 'cordoba_municipios.geojson'),
          ('70', 'Sucre', 'SUCRE', INS / 'croquis' / 'sucre_municipios.geojson'),
          ('13', 'Bolívar', 'BOLIVAR', INS / 'croquis' / 'bolivar_municipios.geojson'),
          ('20', 'Cesar', 'CESAR', INS / 'croquis' / 'cesar_municipios.geojson'),
          ('54', 'Norte de Santander', 'NORTE DE SANTANDER', INS / 'croquis' / 'nortesantander_municipios.geojson')]
MARGEN = 20


def centroide(anillos):
    cx = cy = A = 0
    for r in anillos:
        for (x1, y1), (x2, y2) in zip(r, r[1:]):
            c = x1 * y2 - x2 * y1
            A += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c
    return cx / (3 * A), cy / (3 * A)


def exteriores(g):
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    return [[tuple(c[:2]) for c in p[0]] for p in polys]


def ajuste(us, vs):
    n = len(us); mu, mv = sum(us) / n, sum(vs) / n
    a = sum((u - mu) * (v - mv) for u, v in zip(us, vs)) / sum((u - mu) ** 2 for u in us)
    return a, mv - a * mu


def contornos(municipios):
    """Silueta exterior de cada departamento: unión de sus municipios (cierra las rendijas que deja la
    simplificación con un buffer de ida y vuelta). Necesita shapely."""
    import re
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    grupos = {}
    for m in municipios.values():
        for anillo in re.findall(r'M([^Z]+)Z', m['d']):
            pts = [tuple(map(float, xy.split())) for xy in anillo.split('L')]
            if len(pts) >= 3:
                grupos.setdefault(m.get('departamento', 'Antioquia'), []).append(Polygon(pts).buffer(0))
    res = {}
    for dep, polys in grupos.items():
        u = unary_union(polys).buffer(1.5, join_style='mitre').buffer(-1.5, join_style='mitre')
        partes = [u] if u.geom_type == 'Polygon' else [g for g in u.geoms if g.area > 50]
        res[dep] = ''.join('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in list(g.exterior.coords)[:-1]) + 'Z' for g in partes)
    return res


def main():
    base = json.loads((aqui / 'croquis-antioquia.json').read_text(encoding='utf-8'))
    ref = json.loads((CAPAS / 'antioquia_referencia.geojson').read_text(encoding='utf-8'))['features']
    lon, lat, xs, ys = [], [], [], []
    for f in ref:
        k = clave(f['properties']['MPIO_CNMBR'])
        m = base['municipios'].get(k) or base['municipios'].get(k.replace('SANTAFE', 'SANTA FE'))
        if not m:
            continue
        c = centroide(exteriores(f['geometry']))
        lon.append(c[0]); lat.append(c[1]); xs.append(m['x']); ys.append(m['y'])
    a, b = ajuste(lon, xs); c, d = ajuste(lat, ys)
    err = max(((a * u + b - x) ** 2 + (c * v + d - y) ** 2) ** .5 for u, v, x, y in zip(lon, lat, xs, ys))
    print(f'calibración con {len(xs)} municipios de Antioquia; error máximo de centroide {err:.1f} u.')
    proy = lambda u, v: (a * u + b, c * v + d)

    out = dict(base['municipios'])
    xmin = ymin = xmax = ymax = 0
    total = 0
    for cod, dep, sub, capa in DEPTOS:
        feats = json.loads(capa.read_text(encoding='utf-8'))['features']
        total += len(feats)
        for f in feats:
            partes, rs = [], []
            for r in exteriores(f['geometry']):
                q = [proy(*p) for p in r]
                m = max(range(len(q)), key=lambda i: (q[i][0] - q[0][0]) ** 2 + (q[i][1] - q[0][1]) ** 2)
                p = dp(q[:m + 1], TOL)[:-1] + dp(q[m:], TOL)
                if len(p) < 4:
                    continue
                rs.append(p)
                partes.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in p[:-1]) + 'Z')
                xmin = min(xmin, *(x for x, _ in p)); ymin = min(ymin, *(y for _, y in p))
                xmax = max(xmax, *(x for x, _ in p)); ymax = max(ymax, *(y for _, y in p))
            x, y = centroide(rs)
            nombre = f['properties']['MPIO_CNMBR']
            out[cod + ':' + clave(nombre)] = {'nombre': nombre, 'subregion': sub, 'departamento': dep,
                                              'd': ''.join(partes), 'x': round(x, 1), 'y': round(y, 1)}
    _, _, w, h = map(float, base['viewBox'].split())
    x0, y0 = min(0, xmin - MARGEN), min(0, ymin - MARGEN)
    vb = f'{x0:.0f} {y0:.0f} {max(w, xmax + MARGEN) - x0:.0f} {max(h, ymax + MARGEN) - y0:.0f}'
    res = {'viewBox': vb, 'departamentos': contornos(out), 'fuente': base.get('fuente', '') + ' + MGN (Unidad para las Víctimas, ArcGIS)', 'municipios': out}
    (aqui / 'croquis.json').write_text(json.dumps(res, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print('croquis.json:', len(out), 'municipios (', total, 'fuera de Antioquia ), viewBox', vb)


if __name__ == '__main__':
    main()
