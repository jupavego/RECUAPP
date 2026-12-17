"""Capas municipales de Tolima, Valle del Cauca, Córdoba, Sucre, Bolívar, Cesar y Norte de Santander.

Salen del MGN 2018 del DANE que ya está en insumos/geografia (capa por clase: cabecera, centro poblado
y rural, que aquí se unen por municipio). La capa no trae nombres: se toman de
insumos/santander/sispt_entidades.json por código DANE. Escribe insumos/croquis/<depto>_municipios.geojson,
que lee generar_croquis_santander.py.

Uso:  python -I generar_capas_dane.py
"""
import json, pathlib

import shapefile
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

INS = pathlib.Path(__file__).resolve().parents[2] / 'insumos'
DEPTOS = {'73': 'tolima', '76': 'valle', '23': 'cordoba', '70': 'sucre', '13': 'bolivar',
          '20': 'cesar', '54': 'nortesantander'}

sispt = json.loads((INS / 'santander' / 'sispt_entidades.json').read_text(encoding='utf-8'))
nombres = {e['idEntidadTerritorial']: e['nombreEntidadTerritorial'].split(',')[0].strip().upper()
           for d in sispt for e in d['entidadesTerritoriales']}

partes = {}
capa = shapefile.Reader(str(INS / 'geografia' / 'dane_cnpv2018' / 'clase' / 'MGN_ANM_MPIOCL'), encoding='latin1')
for i, r in enumerate(capa.iterRecords(fields=['DPTO_CCDGO', 'MPIO_CDPMP'])):
    if r['DPTO_CCDGO'] in DEPTOS:
        partes.setdefault(r['MPIO_CDPMP'], []).append(shape(capa.shape(i).__geo_interface__).buffer(0))

for cod, dep in DEPTOS.items():
    feats = []
    for mpio in sorted(m for m in partes if m.startswith(cod)):
        g = unary_union(partes[mpio]).buffer(.0003).buffer(-.0003).simplify(.001)
        polys = [g] if g.geom_type == 'Polygon' else list(g.geoms)
        geom = mapping(unary_union([p for p in polys if p.area > 1e-5]))
        feats.append({'type': 'Feature', 'geometry': geom, 'properties': {'MPIO_CDPMP': mpio, 'MPIO_CNMBR': nombres[mpio]}})
    (INS / 'croquis' / f'{dep}_municipios.geojson').write_text(
        json.dumps({'type': 'FeatureCollection', 'features': feats}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(dep, len(feats), 'municipios')
