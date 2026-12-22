"""Archivo de estado vial para el mapa 3D: los tramos de vías que NO están pavimentados. El mapa los repinta encima del asfalto.

    public/data/mapa3d/vias-estado-49.json   {"k": 1e6, "v": [[estado, clase, x0, y0, dx, dy, ...], ...]}

estado: 1 mixta / afirmado (grava), 2 sin pavimentar (tierra)
clase:  0 vía principal, 1 vía local (los senderos ya se dibujan de tierra y no se repintan)
Las coordenadas son enteros (grados × k), la primera pareja absoluta y el resto como diferencias.

Fuentes, por orden de confianza:
  1. la etiqueta `surface` de OpenStreetMap de cada vía (public/data/mapa3d/vias-meta-49.json, scripts/generar_vias_meta.py): es
     local, de calle por calle (551 vías con dato);
  2. el estado de la superficie del IGAC (red-vial-49-unificada.geojson, 1:100.000: 62 tramos), solo donde OSM no dice nada:
     a los tramos del IGAC se les resta lo que OSM ya describe (a TOLERANCIA_M del eje de una vía con `surface`).

Uso: python scripts/red_vial_unificada.py && python scripts/generar_vias_meta.py && python scripts/red_vial_estado.py
"""
import json, math, sys
from pathlib import Path

from shapely.geometry import LineString
from shapely.ops import unary_union

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / 'public/data/mapa3d'
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
ID_MUNICIPIO = municipio.desde_argv().id
K = 1000000
ESTADOS = {'afirmada': 1, 'sin_pavimentar': 2}
CLASES = {'principal': 0, 'local': 1}
SUPERFICIE_A_ESTADO = {2: 1, 3: 2}      # meta: 2 afirmada, 3 tierra; la pavimentada (1) no se repinta
TOLERANCIA_M = 4.0
LAT0 = 6.38
M_LON, M_LAT = 111320 * math.cos(math.radians(LAT0)), 110574


def metros(lon, lat):
    return (lon * M_LON, lat * M_LAT)


def fila(estado, clase, pts):
    ent = [(round(x * K), round(y * K)) for x, y in pts]
    f = [estado, clase, ent[0][0], ent[0][1]]
    for (ax, ay), (bx, by) in zip(ent, ent[1:]):
        f += [bx - ax, by - ay]
    return f


# la geometría sale de la rasante (los ejes ya suavizados y partidos en los cruces en T, que son los que dibuja el mapa), no de vias-49.json
rasante = json.loads((DATOS / f'rasante-{ID_MUNICIPIO}.json').read_text(encoding='utf-8'))
filas, km = [], {1: 0.0, 2: 0.0}
fuente = {'osm': 0.0, 'igac': 0.0}
con_dato = []                            # geometrías (m) de las vías con `surface` en OSM, de cualquier tipo
for v, mr in zip(rasante['v'], rasante['m']):
    sup = mr[4]
    if v[0] > 1 or not sup:
        continue
    pts, x, y = [(v[1] / rasante['k'], v[2] / rasante['k'])], v[1], v[2]
    for i in range(3, len(v) - 1, 2):
        x += v[i]; y += v[i + 1]
        pts.append((x / rasante['k'], y / rasante['k']))
    if len(pts) < 2:
        continue
    con_dato.append(LineString([metros(*p) for p in pts]))
    if sup in SUPERFICIE_A_ESTADO:
        e = SUPERFICIE_A_ESTADO[sup]
        filas.append(fila(e, v[0], pts))
        largo = LineString([metros(*p) for p in pts]).length / 1000
        km[e] += largo; fuente['osm'] += largo
resta = unary_union(con_dato).buffer(TOLERANCIA_M)

for f in json.loads((DATOS / f'red-vial-{ID_MUNICIPIO}-unificada.geojson').read_text(encoding='utf-8'))['features']:
    p = f['properties']
    if p['fuente'] != 'igac+osm' or p['estado'] not in ESTADOS or p.get('clase_osm') not in CLASES:
        continue
    g = LineString([metros(x, y) for x, y in f['geometry']['coordinates']]).difference(resta)
    for t in ([g] if g.geom_type == 'LineString' else list(getattr(g, 'geoms', []))):
        if t.is_empty or t.length < 15:
            continue
        pts = [(x / M_LON, y / M_LAT) for x, y in t.coords]
        filas.append(fila(ESTADOS[p['estado']], CLASES[p['clase_osm']], pts))
        km[ESTADOS[p['estado']]] += t.length / 1000; fuente['igac'] += t.length / 1000
(DATOS / f'vias-estado-{ID_MUNICIPIO}.json').write_text(json.dumps({'k': K, 'v': filas}, separators=(',', ':')), encoding='utf-8')
print(f"{len(filas)} tramos: mixta {km[1]:.1f} km, sin pavimentar {km[2]:.1f} km (OSM {fuente['osm']:.1f} km, IGAC sin dato en OSM {fuente['igac']:.1f} km)")
