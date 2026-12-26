"""Datos del submódulo «Malla vial» de las fichas de Planeación, Infraestructura y Tránsito: tramos de Girardota (de cruce
a cruce) con su barrio o vereda, lo visto en fotos de calle, y los ríos y casas simplificadas del mapa 3D liviano.
El relieve y la imagen satelital son los mismos archivos del mapa 3D.

    public/data/mapa3d/malla-vial-49.json

Uso (después de generar vías, barrios, catastro ordenado y red vial unificada):  python -I scripts/generar_malla_vial.py
Datos © colaboradores de OpenStreetMap (ODbL), IGAC (CC BY 4.0), DANE, catastro AMVA y PBOT de Girardota.
"""
import base64, json, math, struct
from collections import defaultdict
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parent.parent
PUB = RAIZ / 'public/data'
M3 = PUB / 'mapa3d'


def leer(p):
    return json.loads(p.read_text(encoding='utf-8'))


relieve = leer(M3 / 'relieve-49.json')
O, S, E, N = relieve['bbox']
LON0, LAT0 = (O + E) / 2, (S + N) / 2
MLON, MLAT = 111320 * math.cos(math.radians(LAT0)), 110574


def xz(lon, lat):
    """Metros del modelo: x al oriente, z al sur (igual que el mapa 3D)."""
    return ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)


def deltas(a, k, desde):
    x, y = a[desde], a[desde + 1]
    pts = [xz(x / k, y / k)]
    for i in range(desde + 2, len(a) - 1, 2):
        x += a[i]; y += a[i + 1]
        pts.append(xz(x / k, y / k))
    return pts


def a_metros(geom):
    from shapely.ops import transform
    return transform(lambda x, y, z=None: (tuple((v - LON0) * MLON for v in x), tuple(-(v - LAT0) * MLAT for v in y)), geom)


# ── zonas ────────────────────────────────────────────────────────────────
zonas = []          # {'t': 'b'|'v', 'n': nombre, 'g': geometría en metros}
for f in leer(M3 / 'barrios-49.geojson')['features']:
    p = f['properties']
    nombre = p['nombre'] or ('Urbano norte (sin nombre en el PBOT)' if p['codigo'] == '018' else 'Urbanizaciones al sur de Santana')
    zonas.append({'t': 'b', 'n': nombre, 'g': a_metros(shape(f['geometry'])).buffer(0), 'medio': p['confianza'] != 'alta'})
for f in leer(PUB / 'mapa/poblacion/veredas-05308.geojson')['features']:
    n = f['properties']['nombre'].replace('Jamundi', 'Jamundí').replace('San Andres', 'San Andrés').replace('El Paraiso', 'El Paraíso') \
        .replace('Mercedes Abrego', 'Mercedes Ábrego').replace(' De Los ', ' de los ')
    zonas.append({'t': 'v', 'n': n, 'g': a_metros(shape(f['geometry'])).buffer(0), 'medio': False})

barrios = [i for i, z in enumerate(zonas) if z['t'] == 'b']
veredas = [i for i, z in enumerate(zonas) if z['t'] == 'v']
arbol_b = STRtree([zonas[i]['g'] for i in barrios])
arbol_v = STRtree([zonas[i]['g'] for i in veredas])
municipio = unary_union([z['g'] for z in zonas]).buffer(120)


def zona_de(p):
    """Barrio si la vía pasa a ≤ 45 m de sus manzanas (los barrios son manzanas: la calle va entre ellas); si no, vereda."""
    P = Point(p)
    j = arbol_b.nearest(P)
    db = zonas[barrios[j]]['g'].distance(P)
    if db <= 45:
        return barrios[j]
    for k in arbol_v.query(P, predicate='intersects'):
        return veredas[k]
    k = arbol_v.nearest(P)
    dv = zonas[veredas[k]]['g'].distance(P)
    if min(db, dv) > 200:
        return -1
    return barrios[j] if db < dv else veredas[k]


# ── vías ─────────────────────────────────────────────────────────────────
vias = leer(M3 / 'vias-49.json')
meta = leer(M3 / 'vias-meta-49.json')
lineas = []          # {'pts', 'meta', 'clase', 'igac'}
for v, m in zip(vias['v'], meta['v']):
    lineas.append({'pts': deltas(v, vias['k'], 1), 'm': m, 'clase': v[0], 'solo_igac': False})

# estado oficial de la superficie (IGAC) ya casado con la red en red_vial_unificada.py
unif = leer(M3 / 'red-vial-49-unificada.geojson')['features']
igac_geo, igac_est = [], []
for f in unif:
    p = f['properties']
    g = [xz(*c[:2]) for c in f['geometry']['coordinates']]
    if p['fuente'] == 'igac':
        lineas.append({'pts': g, 'm': None, 'clase': 0 if 'secundaria' in p['tipo'] or 'Troncal' in p['tipo'] else 1,
                       'solo_igac': True, 'estado': p['estado'], 'tipo_igac': p['tipo']})
    elif p['estado'] != 'sin_dato':
        igac_geo.append(LineString(g)); igac_est.append(p['estado'])
arbol_igac = STRtree(igac_geo)

# cortes: en cada vértice compartido y donde un extremo cae sobre otra vía (T sin vértice por la simplificación)
L = [LineString(l['pts']) for l in lineas]
arbol_l = STRtree(L)
cortes = defaultdict(list)          # línea → distancias a lo largo
for i, l in enumerate(lineas):
    for p in (l['pts'][0], l['pts'][-1]):
        for j in arbol_l.query(Point(p).buffer(3.0)):
            if j == i:
                continue
            P = Point(p)
            if L[j].distance(P) <= 3.0:
                s = L[j].project(P)
                if 4 < s < L[j].length - 4:
                    cortes[int(j)].append(s)
usos = defaultdict(set)
for i, l in enumerate(lineas):
    for q in l['pts']:
        usos[(round(q[0]), round(q[1]))].add(i)
for i, l in enumerate(lineas):
    s = 0
    for k in range(1, len(l['pts']) - 1):
        s += math.dist(l['pts'][k - 1], l['pts'][k])
        if len(usos[(round(l['pts'][k][0]), round(l['pts'][k][1]))]) > 1:
            cortes[i].append(s)


def puntos_entre(pts, a, b):
    """Trozo de la poli-línea entre las distancias a y b."""
    out, s = [], 0
    for k in range(1, len(pts)):
        p, q = pts[k - 1], pts[k]
        d = math.dist(p, q)
        if d == 0:
            continue
        if s + d >= a and s <= b:
            t0, t1 = max(0, (a - s) / d), min(1, (b - s) / d)
            p0 = (p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0)
            p1 = (p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1)
            if not out or math.dist(out[-1], p0) > 0.01:
                out.append(p0)
            out.append(p1)
        s += d
    return out


def densa(pts, paso=20):
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, math.ceil(math.dist(a, b) / paso))
        out += [(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) for t in range(1, n + 1)]
    return out


def largo(pts):
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def por_zona(pts):
    """Parte el tramo donde cambia de barrio o vereda; los pedazos de menos de 60 m se quedan con el vecino."""
    d = densa(pts)
    z = [zona_de(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) for a, b in zip(d, d[1:])]
    runs = []
    for k, zz in enumerate(z):
        lk = math.dist(d[k], d[k + 1])
        if runs and runs[-1][0] == zz:
            runs[-1][2] = k + 1; runs[-1][3] += lk
        else:
            runs.append([zz, k, k + 1, lk])
    while len(runs) > 1:
        j = min(range(len(runs)), key=lambda i: runs[i][3])
        if runs[j][3] >= 60:
            break
        v = j - 1 if j == len(runs) - 1 or (j and runs[j - 1][3] >= runs[j + 1][3]) else j + 1
        a, b = sorted((j, v))
        runs[a:b + 1] = [[runs[v][0], runs[a][1], runs[b][2], runs[a][3] + runs[b][3]]]
        k = 1
        while k < len(runs):
            if runs[k][0] == runs[k - 1][0]:
                runs[k - 1][2] = runs[k][2]; runs[k - 1][3] += runs[k][3]; del runs[k]
            else:
                k += 1
    for zz, a, b, _ in runs:
        yield zz, d[a:b + 1]


SENDA = {'footway': 'Sendero peatonal', 'path': 'Sendero', 'steps': 'Escaleras', 'track': 'Camino', 'pedestrian': 'Vía peatonal',
         'cycleway': 'Ciclorruta', 'bridleway': 'Camino de herradura'}
JERARQUIA = {'trunk': 0, 'trunk_link': 0, 'primary': 0, 'primary_link': 0, 'secondary': 1, 'tertiary': 1}

tramos = []
for i, l in enumerate(lineas):
    total = L[i].length
    cs = [0] + sorted(cortes[i]) + [total]
    limpios = [cs[0]]
    for c in cs[1:]:
        if c - limpios[-1] >= 8:
            limpios.append(c)
    if len(limpios) == 1:
        limpios.append(total)
    limpios[-1] = total
    for a, b in zip(limpios, limpios[1:]):
        pts = puntos_entre(l['pts'], a, b)
        if len(pts) < 2 or largo(pts) < 6:
            continue
        medio = LineString(pts).interpolate(0.5, normalized=True)
        if not municipio.contains(medio):
            continue
        for z, p in por_zona(pts):
            t = {'z': z, 'p': p, 'L': round(largo(p))}
            if l['solo_igac']:
                t.update(nom=None, j=1 if l['clase'] == 0 else 2, tipo=l['tipo_igac'], sup=l['estado'], fs='IGAC',
                         sen=0, car=0, vmax=0, pte=0, igac=1)
            else:
                m = l['m']
                h = meta['h'][m[8]]
                j = 3 if l['clase'] == 2 else JERARQUIA.get(h, 2)
                sup, fs = {1: 'pavimentada', 2: 'afirmada', 3: 'sin_pavimentar'}.get(m[2]), 'OSM'
                Lp = LineString(p)
                mid = Lp.interpolate(0.5, normalized=True)
                for k in arbol_igac.query(mid.buffer(8)):
                    if igac_geo[k].distance(mid) <= 8 and igac_geo[k].distance(Lp.interpolate(0.2, normalized=True)) <= 15:
                        sup, fs = igac_est[k], 'IGAC'
                        break
                t.update(nom=meta['n'][m[6]] if m[6] >= 0 else None, j=j,
                         tipo=SENDA.get(h, ['Vía nacional o autopista', 'Vía secundaria o terciaria', 'Calle o vía local', ''][j]),
                         sup=sup or 'sin_dato', fs=fs if sup else None, sen=m[1], car=m[0], vmax=m[5], pte=m[3], igac=0)
            tramos.append(t)

# ── vecindad: tramos que se tocan en sus extremos o en un cruce ───────────
nodos = defaultdict(set)
TOC = [LineString(t['p']) for t in tramos]
arbol_t = STRtree(TOC)
for i, t in enumerate(tramos):
    vec = set()
    for p in (t['p'][0], t['p'][-1]):
        P = Point(p)
        for j in arbol_t.query(P.buffer(4)):
            if j != i and TOC[j].distance(P) <= 4:
                vec.add(int(j))
    nodos[i] |= vec
    for j in vec:
        nodos[j].add(i)


def cruces(i, extremo):
    P = Point(tramos[i]['p'][extremo])
    ns = []
    for j in nodos[i]:
        n = tramos[j]['nom']
        if n and n != tramos[i]['nom'] and TOC[j].distance(P) <= 4 and n not in ns:
            ns.append(n)
    return ns[0] if ns else None


# código provisional: barrio/vereda + consecutivo, ordenado de norte a sur
def sigla(n):
    partes = [p for p in n.replace('(', ' ').split() if p.lower() not in ('el', 'la', 'las', 'los', 'de', 'del')]
    s = ''.join(p[0] for p in partes[:3]) if len(partes) > 1 else partes[0][:3]
    return s.upper().translate(str.maketrans('ÁÉÍÓÚ', 'AEIOU'))


siglas, usadas = {}, set()
for i, z in enumerate(zonas):
    s = ('B-' if z['t'] == 'b' else 'V-') + sigla(z['n'])
    base, k = s, 2
    while s in usadas:
        s = f'{base}{k}'; k += 1
    usadas.add(s); siglas[i] = s
siglas[-1] = 'X'
cuenta = defaultdict(int)
for i in sorted(range(len(tramos)), key=lambda i: (tramos[i]['z'], tramos[i]['p'][0][1])):
    t = tramos[i]
    cuenta[t['z']] += 1
    t['cod'] = f"{siglas[t['z']]}-{cuenta[t['z']]:03d}"
for i, t in enumerate(tramos):
    t['de'], t['a'] = cruces(i, 0), cruces(i, -1)
    t['v'] = sorted(nodos[i])
for t in tramos:
    t['p'] = [round(c) for p in t['p'] for c in p]

# ── casas: un bloque orientado por construcción [x, z, ancho, fondo, ángulo, alto] ──
cat = leer(M3 / 'catastro-ordenado-49.json')
casas, huellas = [], []
for e in cat['e']:
    pts = deltas(e, cat['k'], 1)
    if len(pts) < 3:
        continue
    huella = Polygon(pts)
    huellas.append(huella)
    r = Polygon(pts).minimum_rotated_rectangle
    if r.geom_type != 'Polygon':
        continue
    c = list(r.exterior.coords)
    w, d = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    ang = math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])
    # el bloque se encoge hasta el área real de la construcción, para que no se meta a la calle
    f = math.sqrt(min(1, huella.area / r.area)) if r.area else 1
    w, d = w * f, d * f
    casas += [round(r.centroid.x), round(r.centroid.y), round(w * 10), round(d * 10), round(ang * 1000), round(max(e[0], 2.6) * 10)]

# ── ancho de cada tramo: el nominal de su clase, sin pasarse de las fachadas en el casco urbano ──
arbol_h = STRtree(huellas)
for t in tramos:
    pts = list(zip(t['p'][::2], t['p'][1::2]))
    urbano = t['z'] >= 0 and zonas[t['z']]['t'] == 'b'
    w = [9.5, 9, 7 if urbano else 5.5, 2.4][t['j']]
    anden = 0
    if urbano and t['j'] < 3:
        d = []
        for q in densa(pts, 8):
            P = Point(q)
            j = arbol_h.nearest(P)
            d.append(huellas[j].distance(P))
        libre = sorted(d)[len(d) // 4]          # medio ancho disponible (cuartil bajo)
        w = min(w, max(3.6, 2 * libre - 1))
        anden = max(0, min(1.8, libre - w / 2))
    t['w'], t['an'], t['u'] = round(w, 1), round(anden, 1), int(urbano)

# ── lo visto en fotos de calle: se anota en el tramo que pasa por el punto ──
for o in leer(RAIZ / 'insumos/malla-vial/observaciones-fotos-49.json')['observaciones']:
    P = Point(xz(o['lon'], o['lat']))
    i = int(arbol_t.nearest(P))
    if TOC[i].distance(P) > 15:
        print('  observación sin tramo a menos de 15 m:', o['lat'], o['lon'])
        continue
    t = tramos[i]
    t['obs'] = {k: o[k] for k in ('fecha', 'nota', 'anden', 'lineas') if k in o}
    if 'superficie' in o:
        t['sup'], t['fs'] = o['superficie'], 'foto'
    if o.get('anden') and not t['an']:
        t['an'] = 1.2
    elif o.get('anden') is False:
        t['an'] = 0
    print(f"  foto en {t['cod']} {t['nom'] or ''}")

# ── ríos ─────────────────────────────────────────────────────────────────
cau = leer(M3 / 'cauces-49.json')
rios = [[c[0]] + [round(v) for p in deltas(c, cau['k'], 2) for v in p] for c in cau['c']]

contornos = []
for z in zonas:
    # los barrios son manzanas sueltas: se cierran las calles de en medio para que el área se lea como una sola
    g = z['g'].buffer(45).buffer(-30) if z['t'] == 'b' else z['g']
    g = g.simplify(7)
    ps = g.geoms if g.geom_type == 'MultiPolygon' else [g]
    contornos.append([[round(v) for p in q.exterior.coords for v in p] for q in ps])

# vías que bordean o llegan a cada zona sin ser «de» ella: rozan sus manzanas/límite o empalman con un tramo suyo
borde = []
for i, z in enumerate(zonas):
    g = z['g'].buffer(45 if z['t'] == 'b' else 15)
    propios = [k for k, t in enumerate(tramos) if t['z'] == i]
    cerca = {int(k) for k in arbol_t.query(g, predicate='intersects')} | {j for k in propios for j in nodos[k]}
    borde.append(sorted(k for k in cerca if tramos[k]['z'] != i))

datos = {
    'geo': [LON0, LAT0, MLON, MLAT],   # para volver de metros del modelo a longitud y latitud
    'zonas': [{'t': z['t'], 'n': z['n'], 'medio': z['medio'], 'c': c, 'borde': b} for z, c, b in zip(zonas, contornos, borde)],
    'tramos': tramos,
    'casas': base64.b64encode(struct.pack(f'<{len(casas)}h', *casas)).decode(),
    'rios': rios,
}
(M3 / 'malla-vial-49.json').write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

veh = [t for t in tramos if t['j'] < 3]
print(f"{len(tramos)} tramos ({len(veh)} vehiculares), {sum(t['L'] for t in tramos) / 1000:.0f} km; sin zona {sum(t['z'] < 0 for t in tramos)}; casas {len(casas) // 6}")
for i, z in enumerate(zonas):
    ts = [t for t in tramos if t['z'] == i]
    print(f"  {z['t']} {z['n']}: {len(ts)} tramos, {sum(t['L'] for t in ts) / 1000:.1f} km")
from collections import Counter
print(Counter(t['sup'] for t in tramos))
