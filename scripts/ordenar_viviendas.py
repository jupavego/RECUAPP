"""Ordena las viviendas del mapa 3D a la luz del catastro: cada casa en un sitio posible y con una puerta a la que se puede llegar.

Corre después de scripts/asentar_vias_edificios.py (que alinea las casas con su vía y fija su piso en la acera) y trabaja sobre su
salida. Pasos, en metros locales:

  1. Posición. El catastro (urbano y rural) es la fuente de verdad: no se mueve. Del complemento (Overture/OSM, origen 2), que
     rellena lo que el catastro no trae, se quitan las huellas que repiten una construcción del catastro (traslape ≥ DUPLICADO
     de su área), las que repiten otra del complemento (≥ DUPLICADO_COMPLEMENTO de la menor) y las que caen sobre la calzada
     (≥ SOBRE_VIA de su área). Del catastro solo se quitan los duplicados exactos (≥ DUPLICADO_CATASTRO de la menor).
     Después, ninguna construcción puede pisar la calzada dibujada (más HOLGURA_VIA): se corre hacia afuera de la vía (hasta
     EMPUJE_MAX m, sin montarse sobre otra); si no cabe, se le recorta lo que pisa la vía (si queda al menos RESTO_MIN de su área
     y AREA_MIN m²); si tampoco, se quita y, si es del catastro, se reporta.
  2. Muros libres. Un muro con otra construcción pegada (a menos de SEPARACION m afuera) es medianera: ahí no hay ventanas ni
     puerta. Los demás muros de al menos LARGO_FACHADA m son fachada.
  3. Acceso. Cada vivienda tiene un punto de acceso físico: el muro libre que da hacia la vía más cercana (cualquier clase,
     incluidos los senderos), de frente a ella y sin otra construcción en medio. La puerta va en el punto del muro más cercano
     a esa vía. Si la vía es principal o local y está a menos de GARAJE_MAX m, la casa puede tener garaje.

Entradas:  public/data/mapa3d/catastro-asentado-<id>.json, vias-<id>.json, rasante-<id>.json, relieve-<id>.json
Salidas:   public/data/mapa3d/catastro-ordenado-<id>.json
               el formato del catastro asentado, sin las construcciones quitadas, y dos listas alineadas con "e":
               "a": acceso = muro × 1000 + posición de la puerta en el muro (0-99) × 10 + garaje (0/1), o -1;
                    el muro i va del vértice i al i+1 del anillo tal como se decodifica (incluido un cierre repetido).
               "f": muros de fachada como máscara de bits (bit i = muro i, solo los 31 primeros).
           insumos/asentamiento/ordenar-<id>.json: conteos y las construcciones del catastro que se quitaron por estar casi enteras sobre la vía.

Uso:      python -I scripts/ordenar_viviendas.py [id_municipio]   (por defecto 49 = Girardota)
Requiere: pip install shapely numpy
"""
import json, math, sys, time
from collections import Counter
from pathlib import Path

import numpy as np
import shapely
from shapely.affinity import translate
from shapely.geometry import Polygon
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from corredores_viales import calzadas, ejes, marco  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
K = 1_000_000

DUPLICADO = 0.25              # fracción del área de una casa del complemento cubierta por el catastro: es la misma casa
DUPLICADO_COMPLEMENTO = 0.5   # entre dos del complemento, fracción de la menor
DUPLICADO_CATASTRO = 0.85     # entre dos del catastro, fracción de la menor
SOBRE_VIA = 0.2               # fracción del área de una casa del complemento sobre la calzada: se quita
HOLGURA_VIA = 0.3             # m a cada lado de la calzada que ninguna construcción puede pisar
EMPUJE_MAX = 4.0              # m que se puede correr una casa para salir de la calzada
TRASLAPE_TOLERADO = 1.0       # m² de traslape nuevo con otra construcción que se acepta al correrla
RESTO_MIN = 0.35              # si no cabe corriéndola, se recorta lo que pisa la vía si queda al menos esta fracción…
AREA_MIN = 10.0               # …y al menos estos m²; si no, se quita
SEPARACION = 0.7              # m: a menos de esto afuera de un muro hay otra construcción → medianera
LARGO_FACHADA = 2.5           # m: muro libre más corto no lleva fachada
LARGO_PUERTA = 1.6            # m: muro libre más corto no lleva puerta
GARAJE_MAX = 9.0              # m del muro a una vía principal o local para que quepa un garaje
CASA_EN_MEDIO = 25.0          # m de castigo si hay otra construcción entre la puerta y la vía
DE_ESPALDAS = 10.0            # m de castigo por muro que no mira hacia la vía (×(1 − coseno))

t0 = time.time()
M = marco(DATOS, MUNICIPIO)
OESTE, SUR, M_LON, M_LAT = M
cat = json.loads((DATOS / f'catastro-asentado-{MUNICIPIO}.json').read_text(encoding='utf-8'))
k = cat['k']


def anillo(e):
    v = np.asarray(e[1:], dtype=np.int64).reshape(-1, 2).cumsum(axis=0) / k
    return np.c_[(v[:, 0] - OESTE) * M_LON, (v[:, 1] - SUR) * M_LAT]


anillos = [anillo(e) if len(e) >= 7 else np.zeros((0, 2)) for e in cat['e']]
polis = np.array([shapely.make_valid(Polygon(a)) if len(a) >= 3 else Polygon() for a in anillos], dtype=object)
area = shapely.area(polis)
origen = np.asarray(cat['r'])
N = len(polis)
print(f'{N} construcciones ({time.time() - t0:.0f} s)')

# ── 1. posición ───────────────────────────────────────────────────────────
quitar = np.zeros(N, bool)
motivo = Counter()
arbol = STRtree(polis)
ia, ib = arbol.query(polis, predicate='intersects')
par = ia < ib
ia, ib = ia[par], ib[par]
inter = shapely.area(shapely.intersection(polis[ia], polis[ib]))
orden = np.argsort(-inter)
for a, b, s in zip(ia[orden], ib[orden], inter[orden]):
    if s <= 0 or quitar[a] or quitar[b]:
        continue
    ra, rb = origen[a], origen[b]
    if (ra == 2) != (rb == 2):                         # complemento contra catastro: manda el catastro
        c = a if ra == 2 else b
        if s >= DUPLICADO * area[c]:
            quitar[c] = True; motivo['complemento que repite el catastro'] += 1
    else:
        menor = a if area[a] <= area[b] else b
        umbral = DUPLICADO_COMPLEMENTO if ra == 2 else DUPLICADO_CATASTRO
        if s >= umbral * area[menor]:
            quitar[menor] = True; motivo['complemento repetido' if ra == 2 else 'catastro repetido'] += 1

calz, clases_calz = calzadas(DATOS, MUNICIPIO, M, HOLGURA_VIA)
calz = np.array(calz, dtype=object)
arbol_calz = STRtree(calz)
ci, vi = arbol_calz.query(polis, predicate='intersects')
sobre = np.zeros(N)
if len(ci):
    np.add.at(sobre, ci, shapely.area(shapely.intersection(polis[ci], calz[vi])))
# el complemento que cae de lleno sobre la calzada no es una casa: es un error de la huella
for i in np.nonzero(sobre > 0)[0]:
    if not quitar[i] and area[i] > 0 and origen[i] == 2 and sobre[i] >= SOBRE_VIA * area[i]:
        quitar[i] = True; motivo['complemento sobre la calzada'] += 1

# ninguna construcción pisa la calzada: se empuja hacia afuera de la vía y, si no cabe, se le recorta lo que la pisa
lineas_eje = np.array([L for _, L in ejes(DATOS, MUNICIPIO, M)], dtype=object)
arbol_eje = STRtree(lineas_eje)
cambiada = np.zeros(N, bool)
arreglo = Counter()
quitadas_catastro = []


def zona_via(g):
    idx = arbol_calz.query(g, predicate='intersects')
    return shapely.union_all(calz[idx]) if len(idx) else None


def traslape(g, i):
    js = [j for j in arbol.query(g.buffer(EMPUJE_MAX + 1)) if j != i and not quitar[j]]
    return float(shapely.area(shapely.intersection(g, polis[js])).sum()) if js else 0.0


for i in np.argsort(-sobre):
    if sobre[i] <= 0.05:
        break
    if quitar[i] or area[i] <= 0:
        continue
    p = polis[i]
    zona = zona_via(p)
    if zona is None:
        continue
    pisa = p.intersection(zona)
    if pisa.area <= 0.05:
        continue
    # sentido del empuje: del eje de la vía más cercana hacia la casa
    q = shapely.get_coordinates(shapely.shortest_line(pisa.centroid, lineas_eje[arbol_eje.nearest(pisa.centroid)]))[1]
    v = np.array([p.centroid.x - q[0], p.centroid.y - q[1]])
    if np.hypot(*v) < 0.2:
        v = np.array([p.centroid.x - pisa.centroid.x, p.centroid.y - pisa.centroid.y])
    v = v / (np.hypot(*v) or 1)
    base, nuevo = traslape(p, i), None
    for d in np.arange(0.25, EMPUJE_MAX + 0.01, 0.25):
        g = translate(p, v[0] * d, v[1] * d)
        if zona_via(g) is None and traslape(g, i) <= base + TRASLAPE_TOLERADO:
            nuevo = g; arreglo['empujadas'] += 1
            break
    if nuevo is None:
        resto = p.difference(zona_via(p.buffer(1)))
        partes = [g for g in getattr(resto, 'geoms', [resto]) if g.geom_type == 'Polygon']
        mayor = max(partes, key=lambda g: g.area) if partes else None
        if mayor is not None and mayor.area >= max(AREA_MIN, RESTO_MIN * area[i]):
            g = Polygon(mayor.exterior).simplify(0.15)
            if g.is_valid and not g.is_empty and g.geom_type == 'Polygon':
                nuevo = g; arreglo['recortadas'] += 1
    if nuevo is None:
        quitar[i] = True; arreglo['quitadas (casi todo sobre la vía)'] += 1
        if origen[i] != 2:
            quitadas_catastro.append(int(i))
        continue
    if nuevo.geom_type != 'Polygon':           # una huella en varias partes: queda la mayor
        nuevo = max(getattr(nuevo, 'geoms', []), key=lambda g: g.area)
    polis[i] = nuevo
    anillos[i] = np.asarray(nuevo.exterior.coords)[:-1]
    cambiada[i] = True
# último pase: lo que aún toque la calzada (colas que deja la simplificación, casas que otra vía alcanza) se recorta sin simplificar
vivas = np.nonzero(~quitar & (shapely.area(polis) > 0))[0]
a2, b2 = arbol_calz.query(polis[vivas], predicate='intersects')
for i in sorted(set(vivas[a2].tolist())):
    p = polis[i]
    zona = zona_via(p)
    if zona is None or p.intersection(zona).area <= 0.05:
        continue
    resto = p.difference(zona.buffer(0.05))
    partes = [g for g in getattr(resto, 'geoms', [resto]) if g.geom_type == 'Polygon']
    mayor = max(partes, key=lambda g: g.area) if partes else None
    if mayor is None or mayor.area < AREA_MIN:
        quitar[i] = True; arreglo['quitadas (casi todo sobre la vía)'] += 1
        if origen[i] != 2:
            quitadas_catastro.append(int(i))
        continue
    g = Polygon(mayor.exterior)
    polis[i] = g if g.is_valid else g.buffer(0)
    anillos[i] = np.asarray(polis[i].exterior.coords)[:-1]
    cambiada[i] = True
    arreglo['recortadas en el último pase'] += 1
quedan_sobre = 0
vivas = np.nonzero(~quitar & (shapely.area(polis) > 0))[0]
a2, b2 = arbol_calz.query(polis[vivas], predicate='intersects')
if len(a2):
    s2 = shapely.area(shapely.intersection(polis[vivas][a2], calz[b2]))
    quedan_sobre = len(set(a2[s2 > 0.05].tolist()))
reales_sobre_via = quitadas_catastro
print(f'posición: {int(quitar.sum())} quitadas {dict(motivo)}; sobre la calzada: {dict(arreglo)}; '
      f'quedan {quedan_sobre} pisándola ({time.time() - t0:.0f} s)')

# ── 2 y 3. muros libres y acceso ─────────────────────────────────────────
quedan = np.nonzero(~quitar & (area > 0))[0]
arbol_q = STRtree(polis[quedan])
vias = ejes(DATOS, MUNICIPIO, M)
lineas = np.array([L for _, L in vias], dtype=object)
clase_via = np.array([c for c, _ in vias])
arbol_vias = STRtree(lineas)

# todos los muros de las construcciones que quedan
dueno, muro, A, B, sentido = [], [], [], [], []
for i in quedan:
    r = anillos[i]
    n = len(r)
    sgn = 1.0 if np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]) > 0 else -1.0
    for j in range(n):
        a, b = r[j], r[(j + 1) % n]
        if math.dist(a, b) < 1e-6:
            continue
        dueno.append(i); muro.append(j); A.append(a); B.append(b); sentido.append(sgn)
dueno, muro, A, B = np.array(dueno), np.array(muro), np.array(A), np.array(B)
D = B - A
L = np.hypot(D[:, 0], D[:, 1])
U = D / L[:, None]
NRM = np.c_[U[:, 1], -U[:, 0]] * np.array(sentido)[:, None]   # normal hacia afuera (anillo antihorario: derecha del sentido)
print(f'{len(L)} muros ({time.time() - t0:.0f} s)')

# muestras a 20, 50 y 80 % del muro, SEPARACION m hacia afuera: libre si no caen dentro de otra construcción
libre = np.zeros((len(L), 3), bool)
for q, f in enumerate((0.2, 0.5, 0.8)):
    P = A + D * f + NRM * SEPARACION
    pi, ti = arbol_q.query(shapely.points(P), predicate='intersects')
    ocupado = np.zeros(len(L), bool)
    otro = quedan[ti] != dueno[pi]
    ocupado[pi[otro]] = True
    libre[:, q] = ~ocupado
n_libre = libre.sum(axis=1)
fachada = (n_libre >= 2) & (L >= LARGO_FACHADA)
candidato = (n_libre >= 1) & (L >= LARGO_PUERTA)
print(f'muros: {int(fachada.sum())} de fachada, {int((n_libre == 0).sum())} medianeras ({time.time() - t0:.0f} s)')

# vía más cercana a la mitad libre de cada muro candidato
cand = np.nonzero(candidato)[0]
med = A[cand] + D[cand] * 0.5 + NRM[cand] * 0.5
vi, dist = arbol_vias.query_nearest(shapely.points(med), return_distance=True, all_matches=False)
ci = vi[0]; li = vi[1]
dist_c = np.full(len(cand), np.inf); via_c = np.full(len(cand), -1)
dist_c[ci] = dist; via_c[ci] = li
cerca = shapely.get_coordinates(shapely.shortest_line(shapely.points(med), lineas[via_c]))[1::2]
hacia = cerca - med
hl = np.maximum(np.hypot(hacia[:, 0], hacia[:, 1]), 1e-9)
coseno = np.where(dist_c < 0.3, 1.0, (hacia[:, 0] * NRM[cand, 0] + hacia[:, 1] * NRM[cand, 1]) / hl)
# ¿otra construcción entre la puerta y la vía?
tramos = shapely.linestrings(np.stack([med + NRM[cand] * 0.3, cerca], axis=1))
bi, bt = arbol_q.query(tramos, predicate='intersects')
tapado = np.zeros(len(cand), bool)
tapado[bi[quedan[bt] != dueno[cand][bi]]] = True
puntaje = dist_c + DE_ESPALDAS * (1 - coseno) + CASA_EN_MEDIO * tapado + (2 - n_libre[cand]) * 3
print(f'acceso: {len(cand)} muros candidatos, {int(tapado.sum())} con otra construcción en medio ({time.time() - t0:.0f} s)')

acceso = np.full(N, -1, dtype=np.int64)
mascara = np.zeros(N, dtype=np.int64)
for w in np.nonzero(fachada)[0]:
    if muro[w] < 31:
        mascara[dueno[w]] |= 1 << int(muro[w])
mejor = {}
for q, w in enumerate(cand):
    i = dueno[w]
    if i not in mejor or puntaje[q] < puntaje[mejor[i]]:
        mejor[i] = q
garajes = 0
sin_via = 0
for i, q in mejor.items():
    w = cand[q]
    # puerta: el punto del muro más cercano a la vía, sin pegarse a las esquinas ni caer donde el muro es medianera
    t = float(np.clip(np.dot(cerca[q] - A[w], U[w]) / L[w], 0.2, 0.8))
    muestras = (0.2, 0.5, 0.8)
    if not libre[w][min(range(3), key=lambda s: abs(muestras[s] - t))]:
        t = min((f for f, ok in zip(muestras, libre[w]) if ok), key=lambda f: abs(f - t))
    carro = int(clase_via[via_c[q]] <= 1 and dist_c[q] <= GARAJE_MAX and L[w] >= 5.5 and not tapado[q])
    garajes += carro
    sin_via += int(tapado[q] or coseno[q] < 0)
    acceso[i] = int(muro[w]) * 1000 + min(99, int(round(t * 100))) * 10 + carro
    if muro[w] < 31:
        mascara[i] |= 1 << int(muro[w])                # el muro de la puerta siempre lleva fachada
con = int((acceso[quedan] >= 0).sum())
print(f'puertas: {con} de {len(quedan)} viviendas, {garajes} con garaje, {sin_via} sin vista directa a la vía ({time.time() - t0:.0f} s)')

# ── salidas ──────────────────────────────────────────────────────────────
def codificar(cabeza, pts):
    ent = [(round((x / M_LON + OESTE) * k), round((y / M_LAT + SUR) * k)) for x, y in pts]
    out = [cabeza, ent[0][0], ent[0][1]]
    for (ax, ay), (bx, by) in zip(ent, ent[1:]):
        out += [bx - ax, by - ay]
    return out


for i in np.nonzero(cambiada & ~quitar)[0]:
    cat['e'][i] = codificar(cat['e'][i][0], anillos[i].tolist())
sel = [i for i in range(N) if not quitar[i]]
salida = {kk: ([v[i] for i in sel] if isinstance(v, list) and len(v) == N else v) for kk, v in cat.items()}
salida['a'] = [int(acceso[i]) for i in sel]
salida['f'] = [int(mascara[i]) for i in sel]
destino = DATOS / f'catastro-ordenado-{MUNICIPIO}.json'
destino.write_text(json.dumps(salida, separators=(',', ':')), encoding='utf-8')
informe = {
    'construcciones': N, 'quitadas': dict(motivo), 'quedan': len(sel), 'con_puerta': con, 'con_garaje': garajes,
    'muros_fachada': int(fachada.sum()), 'medianeras': int((n_libre == 0).sum()),
    'catastro_quitado_por_via': [{'indice': i, 'origen': int(origen[i]), 'lon': round(float(polis[i].centroid.x / M_LON + OESTE), 6),
                                'lat': round(float(polis[i].centroid.y / M_LAT + SUR), 6), 'fraccion': round(float(sobre[i] / area[i]), 2)}
                               for i in reales_sobre_via],
}
d_inf = RAIZ / 'insumos/asentamiento'
d_inf.mkdir(parents=True, exist_ok=True)
(d_inf / f'ordenar-{MUNICIPIO}.json').write_text(json.dumps(informe, ensure_ascii=False, indent=1), encoding='utf-8')
print(f'  {destino.name}: {destino.stat().st_size / 1e6:.1f} MB · listo en {time.time() - t0:.0f} s')
