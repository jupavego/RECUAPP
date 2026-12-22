"""Etiquetas de OpenStreetMap que vias-<id>.json descarta: carriles, sentido, superficie, puentes/túneles/capa, velocidad,
nombre, andén y tipo exacto de vía; y los puntos de señalización (cruces peatonales, semáforos, ceda el paso, pare, paraderos).

    public/data/mapa3d/vias-meta-<id>.json
        {"n": [nombres], "h": [tipos highway], "v": [[carriles, sentido, superficie, puente, capa, vmax, nombre, anden, tipo], ...]}
        un renglón por cada vía de vias-<id>.json, en el mismo orden (vias-<id>.json no se toca, así rasante, tráfico y puentes
        siguen cuadrando).
          carriles   0 = sin dato
          sentido    0 doble · 1 un solo sentido, el del trazado · -1 un solo sentido, contra el trazado
          superficie 0 sin dato · 1 pavimentada · 2 afirmada (grava) · 3 tierra
          puente     0 no · 1 puente · 2 viaducto · 3 túnel · 4 vado/alcantarilla
          capa       OSM layer (0 a nivel; ≥1 elevada; ≤-1 bajo tierra)
          vmax       km/h, 0 sin dato
          nombre     índice en "n", -1 sin nombre
          anden      0 sin dato · 1 ambos lados · 2 izquierda · 3 derecha · 4 sin andén
          tipo       índice en "h"
    public/data/mapa3d/senales-<id>.json
        {"k": 1e5, "s": [[tipo, lon*k, lat*k, rumbo°|-1, origen], ...]}  tipo: 0 cruce peatonal, 1 semáforo, 2 ceda el paso, 3 pare,
        4 paraderos. origen: 0 dato de OSM, 1 supuesto (lo coloca generar_senalizacion.py)

La consulta completa de Overpass queda en insumos/geografia/osm-vias-etiquetas-<id>.json (se baja si falta o con --bajar).

Uso:  python -I scripts/generar_vias_meta.py [id_municipio] [--bajar]
Datos © colaboradores de OpenStreetMap (ODbL).
"""
import json, math, sys, time, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path

from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
CRUDO = RAIZ / f'insumos/geografia/osm-vias-etiquetas-{MUNICIPIO}.json'
K = 100000
MUESTRAS = 9              # puntos por vía para votar qué vía de OSM es
TOLERANCIA_M = 4.0        # vias-<id>.json se simplificó a 2 m: un vértice a más de esto no es esa vía

relieve = json.loads((DATOS / f'relieve-{MUNICIPIO}.json').read_text(encoding='utf-8'))
OESTE, SUR, ESTE, NORTE = relieve['bbox']
M_LON, M_LAT = 111320 * math.cos(math.radians((SUR + NORTE) / 2)), 110574

CLASE = {   # igual que generar_vias_edificios.py
    'motorway': 0, 'motorway_link': 0, 'trunk': 0, 'trunk_link': 0, 'primary': 0, 'primary_link': 0, 'secondary': 0,
    'secondary_link': 0, 'tertiary': 0, 'tertiary_link': 0, 'residential': 1, 'unclassified': 1, 'service': 1,
    'living_street': 1, 'track': 2, 'footway': 2, 'path': 2, 'steps': 2, 'bridleway': 2, 'cycleway': 2, 'pedestrian': 2,
}
SUPERFICIE = {
    'asphalt': 1, 'paved': 1, 'concrete': 1, 'concrete:plates': 1, 'concrete:lanes': 1, 'paving_stones': 1, 'sett': 1,
    'cobblestone': 1, 'bricks': 1, 'metal': 1, 'wood': 1,
    'gravel': 2, 'fine_gravel': 2, 'compacted': 2, 'pebblestone': 2,
    'unpaved': 3, 'ground': 3, 'dirt': 3, 'earth': 3, 'mud': 3, 'sand': 3, 'grass': 3,
}


def bajar():
    r = json.loads((DATOS / f'relieve-{MUNICIPIO}.json').read_text(encoding='utf-8'))
    o, s, e, n = r['bbox']
    q = (f'[out:json][timeout:180];(way["highway"]({s},{o},{n},{e});node["highway"]({s},{o},{n},{e});'
         f'node["crossing"]({s},{o},{n},{e});node["traffic_signals"]({s},{o},{n},{e}););out geom tags;')
    servidores = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
                  'https://overpass.private.coffee/api/interpreter']
    for i in range(6):
        try:
            req = urllib.request.Request(servidores[i % 3], data=urllib.parse.urlencode({'data': q}).encode(),
                                         headers={'User-Agent': 'recuapp-poc/0.1'})
            CRUDO.write_bytes(urllib.request.urlopen(req, timeout=240).read())
            return
        except Exception as ex:
            print(servidores[i % 3], ex)
            time.sleep(8)
    sys.exit('Overpass no respondió')


if '--bajar' in sys.argv or not CRUDO.exists():
    bajar()
elementos = json.loads(CRUDO.read_text(encoding='utf-8'))['elements']


def xy(lon, lat):
    return ((lon - OESTE) * M_LON, (lat - SUR) * M_LAT)


# ── vías de OSM con su clase y etiquetas ─────────────────────────────────
ways, lineas = [], []
for e in elementos:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'highway' not in t or t['highway'] not in CLASE or len(e.get('geometry', [])) < 2:
        continue
    ways.append(e)
    lineas.append(LineString([xy(g['lon'], g['lat']) for g in e['geometry']]))
arbol = STRtree(lineas)
print(f'{len(ways)} vías de OSM con etiquetas')

nombres, tipos = [], []


def indice(lista, valor):
    if valor not in lista:
        lista.append(valor)
    return lista.index(valor)


def entero(v, defecto=0):
    try:
        return int(float(str(v).split(';')[0].split()[0]))
    except (ValueError, IndexError):
        return defecto


def etiquetas(w):
    """Renglón de metadatos de la vía de OSM `w`; el sentido se expresa respecto al trazado de `linea_via` (la de vias-<id>.json)."""
    t = w['tags']
    ow = t.get('oneway')
    if t.get('junction') in ('roundabout', 'circular') and ow is None:
        ow = 'yes'
    sentido = 1 if ow in ('yes', 'true', '1') else -1 if ow in ('-1', 'reverse') else 0
    puente = 0
    if t.get('bridge') in ('viaduct',):
        puente = 2
    elif t.get('bridge') not in (None, 'no'):
        puente = 4 if t.get('bridge') == 'low_water_crossing' else 1
    elif t.get('tunnel') not in (None, 'no'):
        puente = 3
    elif t.get('ford') == 'yes' or t.get('highway_ford'):
        puente = 4
    capa = entero(t.get('layer'))
    if puente in (1, 2) and capa < 1:
        capa = 1
    if puente == 3 and capa > -1:
        capa = -1
    sw = t.get('sidewalk') or t.get('sidewalk:both') or ''
    anden = {'both': 1, 'yes': 1, 'left': 2, 'right': 3, 'no': 4, 'none': 4, 'separate': 0}.get(sw, 0)
    if not anden:
        izq, der = t.get('sidewalk:left'), t.get('sidewalk:right')
        anden = 1 if izq == 'yes' and der == 'yes' else 2 if izq == 'yes' else 3 if der == 'yes' else 0
    nombre = t.get('name')
    return [entero(t.get('lanes')), sentido, SUPERFICIE.get(t.get('surface'), 0), puente, capa, entero(t.get('maxspeed')),
            indice(nombres, nombre) if nombre else -1, anden, indice(tipos, t['highway'])]


def deltas(v, k):
    x, y, pts = v[1], v[2], [(v[1] / k, v[2] / k)]
    for i in range(3, len(v) - 1, 2):
        x += v[i]; y += v[i + 1]
        pts.append((x / k, y / k))
    return pts


# ── cada vía de vias-<id>.json ← la vía de OSM que más la cubre ──────────
vias = json.loads((DATOS / f'vias-{MUNICIPIO}.json').read_text(encoding='utf-8'))
filas, sin_par = [], 0
estadistica = Counter()
for v in vias['v']:
    pts = [xy(lon, lat) for lon, lat in deltas(v, vias['k'])]
    L = LineString(pts)
    votos = Counter()
    for k in range(MUESTRAS):
        p = L.interpolate((k + 0.5) / MUESTRAS, normalized=True)
        mejor, dm = None, TOLERANCIA_M
        for j in arbol.query(p.buffer(TOLERANCIA_M)):
            if CLASE[ways[j]['tags']['highway']] != v[0]:
                continue
            d = lineas[j].distance(p)
            if d < dm:
                mejor, dm = j, d
        if mejor is not None:
            votos[mejor] += 1
    if not votos:
        sin_par += 1
        filas.append([0, 0, 0, 0, 0, 0, -1, 0, indice(tipos, {0: 'unclassified', 1: 'unclassified', 2: 'path'}[v[0]])])
        continue
    j = votos.most_common(1)[0][0]
    fila = etiquetas(ways[j])
    if fila[1]:   # sentido respecto al trazado: coseno entre el rumbo de la vía del mapa y el de OSM en el punto medio
        p = L.interpolate(0.5, normalized=True)
        s = lineas[j].project(p)
        a, b = lineas[j].interpolate(max(0, s - 2)), lineas[j].interpolate(s + 2)
        s2 = L.project(p)
        c, d = L.interpolate(max(0, s2 - 2)), L.interpolate(s2 + 2)
        if (b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y) < 0:
            fila[1] = -fila[1]
    filas.append(fila)
    estadistica['con_par'] += 1
print(f'{len(filas)} vías del mapa: {estadistica["con_par"]} con su vía de OSM, {sin_par} sin par')

# ── señales puntuales ─────────────────────────────────────────────────────
vias_calle = [(LineString([xy(lon, lat) for lon, lat in deltas(v, vias['k'])]), v[0]) for v in vias['v'] if v[0] <= 1]
arbol_calle = STRtree([l for l, _ in vias_calle])


def rumbo_via(x, y):
    """Rumbo (° desde el este, antihorario) de la calle más cercana a (x, y) en metros, o -1."""
    p = Point(x, y)
    mejor, dm = None, 15
    for j in arbol_calle.query(p.buffer(15)):
        d = vias_calle[j][0].distance(p)
        if d < dm:
            mejor, dm = j, d
    if mejor is None:
        return -1
    L = vias_calle[mejor][0]
    s = L.project(p)
    a, b = L.interpolate(max(0, s - 3)), L.interpolate(min(L.length, s + 3))
    return round(math.degrees(math.atan2(b.y - a.y, b.x - a.x)) % 360)


senales = []
for e in elementos:
    if e['type'] != 'node':
        continue
    t = e.get('tags', {})
    tipo = (0 if t.get('highway') == 'crossing' or 'crossing' in t else 1 if t.get('highway') == 'traffic_signals' or 'traffic_signals' in t
            else 2 if t.get('highway') == 'give_way' else 3 if t.get('highway') == 'stop' else 4 if t.get('highway') == 'bus_stop' else None)
    if tipo is None:
        continue
    x, y = xy(e['lon'], e['lat'])
    senales.append([tipo, round(e['lon'] * K), round(e['lat'] * K), rumbo_via(x, y), 0])
print('señales de OSM:', dict(Counter(s[0] for s in senales)))

(DATOS / f'vias-meta-{MUNICIPIO}.json').write_text(
    json.dumps({'n': nombres, 'h': tipos, 'v': filas}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
(DATOS / f'senales-{MUNICIPIO}.json').write_text(json.dumps({'k': K, 's': senales}, separators=(',', ':')), encoding='utf-8')
c = Counter()
for f in filas:
    c['carriles'] += f[0] > 0; c['sentido'] += f[1] != 0; c['superficie'] += f[2] > 0; c['puente'] += f[3] > 0
    c['nombre'] += f[6] >= 0; c['vmax'] += f[5] > 0
print('renglones con dato:', dict(c))
