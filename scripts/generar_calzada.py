"""Superficie de las vías del mapa 3D como una sola unión (calzada y acera), en vez de un contorno por cruce.

Problema que resuelve: cada cruce armaba su propio contorno con las vías que llegaban y las recortaba en su boca. Con dos
cruces a pocos metros, una Y cerrada (boca a 20 m del centro) o una calle que se curva antes del cruce, los contornos vecinos
no coincidían y salían cuñas, astillas y huecos. Aquí, como en StreetGen o en los city builders, la superficie de la calle es
la unión de todas las vías con su ancho real en cada punto; los cruces salen solos de esa unión.

Pasos, en metros locales:
  1. Cada vía de la rasante (scripts/asentar_vias_edificios.py) se ensancha con su media calzada a cada lado (wa, wb) punto a
     punto; un disco en cada extremo cierra los quiebres y deja redondo el fin de una vía sin salida. Igual con el borde de la
     acera (aa, ab). Los puentes, viaductos, túneles y rampas de un paso a desnivel quedan fuera: siguen como cintas.
  2. Calzada = unión de todas; esquinas con bordillo curvo por cierre morfológico (ensanchar y angostar RADIO m): rellena el
     rincón entre dos vías que llegan a un cruce, cualquiera sea su ángulo. Principal = cierre de las principales; local = el
     resto. Se quitan las construcciones (catastro ordenado).
  3. Acera = unión de los bordes de acera, con el mismo cierre (RADIO + ancho de acera), menos la calzada y las construcciones.
     También se le quita la calzada de las obras a desnivel (desniveles-<id>.json) donde llegan al suelo: al pie de una rampa, el
     andén de la calle vecina no la cruza.
  4. Recorte de cada vía en un cruce (3 o más vías en el nudo): donde su sección deja de estar cubierta por las otras vías del
     nudo (con su cierre). Ahí terminan su cinta y sus rayas de carril; dentro del cruce solo queda la unión, sin rayas.

Entradas:  public/data/mapa3d/rasante-<id>.json, catastro-ordenado-<id>.json, desniveles-<id>.json (si existe)
Salida:    public/data/mapa3d/calzada-<id>.json
             {"k": 1e6, "principal": [pol, ...], "local": [...], "acera": [...], "cortes": [[ini, fin], ...]}
             pol = [anillo exterior, huecos...], anillo = [lon0, lat0, dlon, dlat, ...] (enteros, × k, diferencias);
             cortes en dm, por fila de la rasante (mismo orden), metros que se quitan a su cinta al principio y al final.

Uso:       python -I scripts/generar_calzada.py [id_municipio]   (por defecto 49 = Girardota)
           Corre después de asentar_vias_edificios.py y de ordenar_viviendas.py (cada vez que cambien vías o casas).
           Después: node scripts/binarizar_rasante_calzada.mjs (el mapa lee calzada-<id>.bin y rasante-<id>.bin, T9) y los
           precálculos (precalcular_cauces.mjs, precalcular_sin_industrias.py).
Requiere:  pip install shapely numpy
"""
import json, math, sys, time
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, Point, MultiPolygon

t0 = time.time()
RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
M = municipio.desde_argv()
MUNICIPIO = M.id
DATOS = RAIZ / 'public/data/mapa3d'

RADIO = 5.0            # m: radio del bordillo curvo de las esquinas (cierre morfológico)
HOLGURA_CASA = 0.2     # m que la superficie se queda antes de una fachada
SIMPLIFICA = 0.12      # m de tolerancia al simplificar los anillos
CORTE_MAX = 30.0       # m: lo más que se recorta la cinta de una vía en un cruce
CUBIERTO = 0.97        # fracción de la sección cubierta por las otras vías para seguir recortando
LEVANTE_MAX = 0.3      # m: una vía levantada más que esto (rampa de un paso a desnivel) sigue como cinta
# zona de la unión: (x, z) del modelo del mapa 3D y radio (m); fuera de ella las vías siguen como cintas con cruces propios
# T31: vias.calzada_zona de scripts/municipios/<DANE>.json; el radio se puede cambiar con el segundo argumento sin «--»
_pos = [a for a in sys.argv[1:] if not a.startswith('--')]
if not M.vias['calzada_zona']:
    sys.exit(f'{M.nombre}: falta vias.calzada_zona [x, z, radio_m] en scripts/municipios/{M.dane}.json (centro del casco urbano en el modelo del mapa)')
ZONA = (float(M.vias['calzada_zona'][0]), float(M.vias['calzada_zona'][1]), float(_pos[1]) if len(_pos) > 1 else float(M.vias['calzada_zona'][2]))
Q = 4                  # segmentos por cuarto de círculo en los buffers

ras = json.loads((DATOS / f'rasante-{MUNICIPIO}.json').read_text(encoding='utf-8'))
K = ras['k']
LON0, LAT0 = None, None


def puntos(v):
    a = np.cumsum(np.array(v[1:], float).reshape(-1, 2), axis=0) / K
    return a


todas = [puntos(v) for v in ras['v']]
cat = np.concatenate(todas)
LON0, LAT0 = float(cat[:, 0].mean()), float(cat[:, 1].mean())
M_LON, M_LAT = 111320 * math.cos(math.radians(LAT0)), 110574.0


def a_metros(ll):
    return np.c_[(ll[:, 0] - LON0) * M_LON, (ll[:, 1] - LAT0) * M_LAT]


def a_grados(xy):
    return np.c_[xy[:, 0] / M_LON + LON0, xy[:, 1] / M_LAT + LAT0]


# zona donde se dibuja la unión (por ahora el casco urbano): un círculo alrededor de un punto del modelo del mapa 3D, que
# tiene su origen en el centro del recuadro del relieve
rel = json.loads((DATOS / f'relieve-{MUNICIPIO}.json').read_text(encoding='utf-8'))
o_, s_, e_, n_ = rel['bbox']
lon_r, lat_r = (o_ + e_) / 2, (s_ + n_) / 2
CENTRO_ZONA = a_metros(np.array([[lon_r + ZONA[0] / (111320 * math.cos(math.radians(lat_r))), lat_r - ZONA[1] / 110574.0]]))[0]

# ── 1. polígono de cada vía ────────────────────────────────────────────────
filas = []
for n, v in enumerate(ras['v']):
    P = a_metros(todas[n])
    W = np.cumsum(np.array(ras['w'][n], float).reshape(-1, 4), axis=0) / 10
    m = ras['m'][n] if 'm' in ras else [0] * 8
    lev = (ras.get('l') or [0] * len(ras['v']))[n] / 100
    fuera = np.min(np.hypot(*(P - CENTRO_ZONA).T)) > ZONA[2]
    elevada = fuera or m[0] in (1, 2, 3) or m[1] != 0 or lev > LEVANTE_MAX
    filas.append(dict(clase=v[0], P=P, wa=W[:, 0], wb=W[:, 1], aa=W[:, 2], ab=W[:, 3], elevada=elevada))


def cinta(P, da, db):
    """Polígono de la vía: un cuadrilátero por segmento (normales promediadas en los vértices, sin huecos en las curvas) y un
    disco en cada extremo."""
    n = len(P)
    if n < 2:
        return None
    T = np.gradient(P, axis=0) if n > 2 else np.repeat(P[1:] - P[:1], 2, axis=0)
    T /= np.maximum(np.hypot(T[:, 0], T[:, 1]), 1e-9)[:, None]
    R = np.c_[T[:, 1], -T[:, 0]]                  # derecha del sentido del trazado = lado a
    # inglete: en una curva el borde se aleja un poco más del eje (como las cintas del mapa)
    f = np.ones(n)
    if n > 2:
        E = np.diff(P, axis=0)
        E /= np.maximum(np.hypot(E[:, 0], E[:, 1]), 1e-9)[:, None]
        f[1:-1] = 1 / np.maximum(0.6, np.sum(T[1:-1] * E[:-1], axis=1))
    A = P + R * (da * f)[:, None]
    B = P - R * (db * f)[:, None]
    quads = shapely.polygons(np.stack([A[:-1], A[1:], B[1:], B[:-1], A[:-1]], axis=1))
    partes = list(quads[shapely.is_valid(quads)])
    for k in (0, n - 1):
        partes.append(Point(P[k]).buffer(max(0.5, min(da[k], db[k])), Q))
    return shapely.union_all(partes)


suelo = [i for i, f in enumerate(filas) if not f['elevada']]
calz = {i: cinta(filas[i]['P'], filas[i]['wa'], filas[i]['wb']) for i in suelo}
acer = {i: cinta(filas[i]['P'], np.maximum(filas[i]['aa'], filas[i]['wa']), np.maximum(filas[i]['ab'], filas[i]['wb'])) for i in suelo}
calz = {i: g for i, g in calz.items() if g is not None and not g.is_empty}
print(f'{len(calz)} vías a nivel de {len(filas)} ({time.time() - t0:.0f} s)')

# calzada de las obras a desnivel en los segmentos que van a menos de PIE_OBRA m de la vía a nivel más cercana
PIE_OBRA = 0.75
pies = []
archivo_obras = DATOS / f'desniveles-{MUNICIPIO}.json'
if archivo_obras.exists():
    def cota(n):
        return np.cumsum(np.array(ras['y'][n], float).reshape(-1, 4), axis=0)[:, :2].mean(axis=1) / 100
    arbol_ejes = shapely.STRtree([LineString(filas[i]['P']) for i in suelo if len(filas[i]['P']) > 1])
    ejes = [i for i in suelo if len(filas[i]['P']) > 1]
    for n in json.loads(archivo_obras.read_text(encoding='utf-8'))['filas']:
        f, y = filas[n], cota(n)
        for k in range(len(f['P']) - 1):
            medio = (f['P'][k] + f['P'][k + 1]) / 2
            j = ejes[int(arbol_ejes.nearest(Point(medio)))]
            cerca_y = cota(j)[np.argmin(np.hypot(*(filas[j]['P'] - medio).T))]
            if abs((y[k] + y[k + 1]) / 2 - cerca_y) < PIE_OBRA:
                pies.append(LineString(f['P'][k:k + 2]).buffer((f['wa'][k] + f['wb'][k]) / 2, cap_style='flat'))
    print(f'{len(pies)} segmentos de obra a ras de suelo ({time.time() - t0:.0f} s)')
pies = shapely.union_all(pies)

# construcciones
cas = json.loads((DATOS / f'catastro-ordenado-{MUNICIPIO}.json').read_text(encoding='utf-8'))
huellas = []
for e in cas['e']:
    if len(e) < 7:
        continue
    xy = a_metros(np.cumsum(np.array(e[1:], float).reshape(-1, 2), axis=0) / cas['k'])
    if len(xy) >= 3:
        p = Polygon(xy)
        huellas.append(p if p.is_valid else p.buffer(0))
zona_casas = Point(CENTRO_ZONA).buffer(ZONA[2] + 60)
huellas = [h.buffer(HOLGURA_CASA, 2) for h in huellas if h.intersects(zona_casas)]
arbol_casas = shapely.STRtree(huellas)
print(f'{len(huellas)} construcciones ({time.time() - t0:.0f} s)')


def cerrar(g, r):
    return g.buffer(r, Q).buffer(-r, Q)


# ── 2 y 3. calzada y acera, por teselas ────────────────────────────────────
# todo el municipio de una vez tarda demasiado (cierres y diferencias sobre una geometría enorme): se trabaja por teselas de
# TESELA m con un margen que alcanza a ver las vías y casas vecinas, y cada resultado se recorta a su tesela
TESELA, MARGEN = 400.0, 3 * RADIO + 15
ids_calz = list(calz)
arbol_calz = shapely.STRtree([calz[i] for i in ids_calz])
todo_xy = np.concatenate([filas[i]['P'] for i in ids_calz]) if ids_calz else np.zeros((1, 2))
x0, y0 = todo_xy.min(axis=0) - TESELA
x1, y1 = todo_xy.max(axis=0) + TESELA
principal, local, acera = [], [], []
area_c = area_e = 0.0
for tx in np.arange(x0, x1, TESELA):
    for ty in np.arange(y0, y1, TESELA):
        caja = shapely.box(tx, ty, tx + TESELA, ty + TESELA)
        cerca = [ids_calz[k] for k in arbol_calz.query(caja.buffer(MARGEN))]
        if not cerca:
            continue
        todo = shapely.union_all([calz[i] for i in cerca])
        princ = shapely.union_all([calz[i] for i in cerca if filas[i]['clase'] == 0])
        casas = shapely.union_all([huellas[k] for k in arbol_casas.query(caja.buffer(MARGEN))])
        todo_c = cerrar(todo, RADIO)
        princ_c = cerrar(princ, RADIO).intersection(todo_c)
        borde = shapely.union_all([acer[i] for i in cerca if acer.get(i) is not None] + [todo_c])
        ac = cerrar(borde, RADIO).difference(todo_c)
        lo = todo_c.difference(princ_c)
        if not casas.is_empty:
            princ_c, lo, ac = princ_c.difference(casas), lo.difference(casas), ac.difference(casas)
        ac = ac.difference(pies)
        area_c += todo.intersection(caja).area
        area_e += todo_c.intersection(caja).area
        for g, dest in ((princ_c, principal), (lo, local), (ac, acera)):
            g = g.intersection(caja)
            if not g.is_empty:
                dest.append(g)
print(f'calzada: {area_c / 1e6:.2f} km2, esquinas +{(area_e - area_c) / 1e3:.0f} mil m2 ({time.time() - t0:.0f} s)')

# ── 4. recorte de cada vía en sus cruces ────────────────────────────────────
nudo = defaultdict(list)                 # extremo → [(fila, 0 inicio | 1 fin)]
for i in calz:
    P = filas[i]['P']
    for lado, q in ((0, P[0]), (1, P[-1])):
        nudo[(round(q[0] * 2), round(q[1] * 2))].append((i, lado))
cortes = [[0, 0] if i in calz else None for i in range(len(filas))]
arbol = shapely.STRtree([calz[i] for i in suelo if i in calz])
indice = [i for i in suelo if i in calz]
for clave, lista in nudo.items():
    if len(lista) < 3:
        continue
    centro = Point(clave[0] / 2, clave[1] / 2)
    for i, lado in lista:
        otras = [calz[j] for j, _ in lista if j != i]
        # también las vías que pasan por el nudo sin terminar en él (no debería haber tras cerrar las T, por si acaso)
        cerca = [indice[k] for k in arbol.query(centro.buffer(CORTE_MAX))]
        otras += [calz[j] for j in cerca if j != i and all(j != jj for jj, _ in lista) and calz[j].distance(centro) < 0.5]
        zona = cerrar(shapely.union_all(otras), RADIO)
        f = filas[i]
        P = f['P'] if lado == 0 else f['P'][::-1]
        wa, wb = (f['wa'], f['wb']) if lado == 0 else (f['wb'][::-1], f['wa'][::-1])
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        T = np.gradient(P, axis=0) if len(P) > 2 else np.repeat(P[1:] - P[:1], 2, axis=0)
        T /= np.maximum(np.hypot(T[:, 0], T[:, 1]), 1e-9)[:, None]
        R = np.c_[T[:, 1], -T[:, 0]]
        corte = 0.0
        # se recorre de a 0,5 m desde el nudo hasta que la sección asoma fuera de las otras vías
        for d in np.arange(0, min(CORTE_MAX, s[-1] * 0.45), 0.5):
            k = min(np.searchsorted(s, d, side='right') - 1, len(P) - 2)
            u = (d - s[k]) / max(s[k + 1] - s[k], 1e-9)
            q = P[k] + (P[k + 1] - P[k]) * u
            r = R[k] + (R[k + 1] - R[k]) * u
            a_ = wa[k] + (wa[k + 1] - wa[k]) * u
            b_ = wb[k] + (wb[k + 1] - wb[k]) * u
            sec = LineString([q + r * a_, q - r * b_])
            if sec.length < 1e-6 or zona.intersection(sec).length < CUBIERTO * sec.length:
                break
            corte = d
        cortes[i][lado] = round(corte * 10)
lista_c = [x for c in cortes if c for x in c if x]
print(f'cortes: {len(lista_c)} extremos recortados en cruces, mediana {np.median(lista_c or [0]) / 10:.1f} m ({time.time() - t0:.0f} s)')

# ── salida ─────────────────────────────────────────────────────────────────
def anillo(coords):
    ll = np.round(a_grados(np.asarray(coords)[:-1]) * K).astype(np.int64)
    return np.r_[ll[:1], np.diff(ll, axis=0)].ravel().tolist()


def poligonos(lista):
    """Polígonos de las teselas (simplificados; las líneas y puntos que deja el recorte se descartan)."""
    out = []
    pila = [g.simplify(SIMPLIFICA) for g in lista]
    while pila:
        p = pila.pop()
        if hasattr(p, 'geoms'):
            pila.extend(p.geoms)
            continue
        if p.geom_type != 'Polygon' or p.area < 1.0:
            continue
        out.append([anillo(p.exterior.coords)] + [anillo(h.coords) for h in p.interiors if Polygon(h).area > 0.5])
    return out


salida = {'k': K, 'principal': poligonos(principal), 'local': poligonos(local), 'acera': poligonos(acera), 'cortes': cortes}
destino = DATOS / f'calzada-{MUNICIPIO}.json'
destino.write_text(json.dumps(salida, separators=(',', ':')), encoding='utf-8')
print(f'  {destino.name}: {destino.stat().st_size / 1e6:.1f} MB; polígonos: {len(salida["principal"])} principal, '
      f'{len(salida["local"])} local, {len(salida["acera"])} acera; listo en {time.time() - t0:.0f} s')
