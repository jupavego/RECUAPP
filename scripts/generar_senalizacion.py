"""Cebras supuestas en las esquinas del casco urbano, que se suman a las señales reales de OSM en senales-<id>.json.

OSM trae muy pocos cruces peatonales (8 en todo el municipio) y Overture ninguno, así que las cebras del mapa 3D se reparten
en dos orígenes que el mapa distingue (origen 0 = dato de OSM, origen 1 = SUPUESTO de este script):

  · una cebra en cada brazo de una intersección urbana donde confluye una vía de jerarquía (trunk, primary, secondary,
    tertiary) o hay cuatro o más brazos; «urbana» = al menos MIN_CASAS construcciones a menos de RADIO_URBANO m;
  · nunca sobre vías de servicio, puentes, túneles ni brazos de menos de BRAZO_MIN m;
  · a DISTANCIA_CEBRA m del centro de la intersección, donde ya termina la esquina.

Es un supuesto de diseño (así se marcan las cebras en un casco urbano típico), no un levantamiento: no afirma que cada cruce
exista en la calle. Para que sea dato real hace falta el inventario de señalización del municipio.

Uso:  python -I scripts/generar_vias_meta.py && python -I scripts/generar_senalizacion.py [id_municipio]
"""
import json, math, sys
from collections import defaultdict
from pathlib import Path

from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
K = 100000
RADIO_URBANO = 50.0
MIN_CASAS = 14
BRAZO_MIN = 16.0
DISTANCIA_CEBRA = 7.5
JERARQUIA = {'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'motorway', 'motorway_link'}
EXCLUIDOS = {'service', 'footway', 'path', 'steps', 'track', 'bridleway', 'cycleway', 'pedestrian'}

relieve = json.loads((DATOS / f'relieve-{MUNICIPIO}.json').read_text(encoding='utf-8'))
OESTE, SUR, ESTE, NORTE = relieve['bbox']
M_LON, M_LAT = 111320 * math.cos(math.radians((SUR + NORTE) / 2)), 110574

vias = json.loads((DATOS / f'vias-{MUNICIPIO}.json').read_text(encoding='utf-8'))
meta = json.loads((DATOS / f'vias-meta-{MUNICIPIO}.json').read_text(encoding='utf-8'))
cat = json.loads((DATOS / f'catastro-{MUNICIPIO}.json').read_text(encoding='utf-8'))
senales = json.loads((DATOS / f'senales-{MUNICIPIO}.json').read_text(encoding='utf-8'))
senales['s'] = [s for s in senales['s'] if s[4] == 0]       # se descartan los supuestos de una corrida anterior


def xy(ix, iy):
    return ((ix / K - OESTE) * M_LON, (iy / K - SUR) * M_LAT)


# construcciones: un punto por huella (su primer vértice basta para una densidad a 50 m)
puntos = []
for e in cat['e']:
    if len(e) >= 3:
        puntos.append(Point(((e[1] / cat['k'] - OESTE) * M_LON, (e[2] / cat['k'] - SUR) * M_LAT)))
arbol_casas = STRtree(puntos)
print(f'{len(puntos)} construcciones para medir lo urbano')

# vías aptas, en metros: el nodo de una intersección es un extremo (o un vértice compartido) con otra vía a menos de TOCA m;
# vias-<id>.json se simplificó a 2 m, así que un cruce en T casi nunca comparte vértice con la vía que remata
TOCA = 3.0
lineas, jerarquia = [], []
for r, v in enumerate(vias['v']):
    m = meta['v'][r]
    tipo = meta['h'][m[8]]
    if v[0] > 1 or tipo in EXCLUIDOS or m[3] or m[4] < 0:      # servicio, senderos, puentes y túneles no llevan cebras
        continue
    pts, x, y = [(v[1], v[2])], v[1], v[2]
    for i in range(3, len(v) - 1, 2):
        x += v[i]; y += v[i + 1]
        pts.append((x, y))
    if len(pts) >= 2:
        lineas.append(LineString([xy(*p) for p in pts]))
        jerarquia.append(tipo in JERARQUIA)
arbol = STRtree(lineas)
candidatos = {}
for L in lineas:
    for q in (L.coords[0], L.coords[-1]):
        candidatos[(round(q[0] / 4), round(q[1] / 4))] = q
print(f'{len(lineas)} vías aptas, {len(candidatos)} extremos candidatos a intersección')

nuevas, vistos = [], 0
for P in candidatos.values():
    pt = Point(P)
    brazos = []      # (rumbo, jerarquía, largo disponible)
    for j in arbol.query(pt.buffer(TOCA)):
        L = lineas[j]
        if L.distance(pt) > TOCA:
            continue
        s = L.project(pt)
        for sentido, disponible in ((1, L.length - s), (-1, s)):
            if disponible < 1e-6 or (disponible < 8 and (s < TOCA or L.length - s < TOCA)):
                continue
            a, b = L.interpolate(s), L.interpolate(s + sentido * min(6, disponible))
            if (a.x, a.y) == (b.x, b.y):
                continue
            brazos.append((math.atan2(b.y - a.y, b.x - a.x), jerarquia[j], disponible))
    if len(brazos) < 3:
        continue
    if len(arbol_casas.query(pt.buffer(RADIO_URBANO))) < MIN_CASAS:
        continue
    if not (any(b[1] for b in brazos) or len(brazos) >= 4):
        continue
    vistos += 1
    for ang, _, largo in brazos:
        if largo < BRAZO_MIN:
            continue
        cx, cy = P[0] + math.cos(ang) * DISTANCIA_CEBRA, P[1] + math.sin(ang) * DISTANCIA_CEBRA
        nuevas.append([0, round((cx / M_LON + OESTE) * K), round((cy / M_LAT + SUR) * K), round(math.degrees(ang) % 360), 1])

# no repetir cebras a menos de 5 m una de otra, ni de un cruce real de OSM
conservadas, previas = [], [(xy(s[1], s[2])) for s in senales['s'] if s[0] == 0]
for s in nuevas:
    p = xy(s[1], s[2])
    if all(math.hypot(p[0] - q[0], p[1] - q[1]) > 5 for q in previas):
        conservadas.append(s)
        previas.append(p)
senales['s'] += conservadas
(DATOS / f'senales-{MUNICIPIO}.json').write_text(json.dumps(senales, separators=(',', ':')), encoding='utf-8')
print(f'{vistos} intersecciones urbanas, {len(conservadas)} cebras supuestas (de {len(nuevas)}), {sum(1 for s in senales["s"] if s[0] == 0 and s[4] == 0)} cruces reales de OSM')
