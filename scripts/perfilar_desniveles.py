"""Perfila a mano los intercambios a desnivel sobre la rasante (rampas, viaductos y las vías a nivel que empalman con ellos).

Problema que resuelve: asentar_vias_edificios.py levanta un puente solo si cruza otra vía de una capa inferior, y siempre lo mismo
(ALTO_PASO). Una rampa marcada como puente que no cruza nada queda pegada al suelo, y los accesos que se levantan no coinciden en
sus nudos con los que no: salen escalones de metros donde la vía es continua. Aquí cada obra lleva su perfil (cotas supuestas,
escritas en scripts/desniveles/<id>.json), se empalma con la obra o la vía a la que llega y las vías a nivel vecinas vuelven a su terreno.

Entradas:  public/data/mapa3d/{relieve,rasante,vias}-<id>.json, scripts/desniveles/<id>.json
Salidas:   public/data/mapa3d/rasante-<id>.json (mismas filas, en el mismo orden; las de las obras, con su eje suavizado y su perfil)
           public/data/mapa3d/desniveles-<id>.json, lo que dibuja la app (utils/desniveles.ts):
             {"k": 1e7, "filas": [filas de la rasante que ya no se dibujan como cinta], "obras": [{"n", "p": [lon0, lat0, dlon, ...],
              "y": [cm sobre el mínimo del relieve, sin exagerar], "w": media calzada (m), "andenes": [lado a, lado b] (m),
              "raya", "postes", "cede": obra a la que cede el paso o null, "llega", "sale"}]}
Lado a = (-tz, tx) en el modelo (derecha de quien avanza por la obra), como en la rasante.

Uso:       python -I scripts/perfilar_desniveles.py [id_municipio] [--ver]     (--ver: solo informa, no escribe)
           Corre después de asentar_vias_edificios.py y antes de generar_calzada.py. Se puede repetir: da el mismo resultado.
           Si las teselas ya están horneadas: node scripts/ajustar_teselas_desniveles.mjs (o volver a hornear).
Requiere:  numpy, shapely (un proceso, segundos)
"""
import base64, json, math, sys
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
VER = '--ver' in sys.argv
if VER: sys.argv.remove('--ver')
ID = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
EXAG = 1.6                 # exageración vertical del mapa
EPS, PERALTE, BORDILLO, SUBIDA_ACERA = 0.35, 0.06, 0.15, 0.8      # los de asentar_vias_edificios.py
PASO = 4.0                 # m entre puntos del eje de una obra
MURO = 0.3                 # m de grueso del muro bajo
JUNTO, LEJOS = 10.0, 18.0  # m entre ejes: hasta JUNTO la obra va a la altura de la otra; desde LEJOS, a la suya
suave = lambda t: t * t * (3 - 2 * t)
ABRE = 4.5, 14.0           # m de cada borde de una vía con «se_abre» al eje de la otra: hasta ahí, a su altura; desde ahí, en su terreno
RELLENO = 1.0              # m que una vía a nivel puede subir sobre su terreno para suavizar
PICO = 0.5                 # m que el nudo de una vía de afuera puede sobresalir de la recta entre sus vecinos: más es un pico del asentado

leer = lambda n: json.loads((DATOS / n).read_text(encoding='utf-8'))
cfg = json.loads((RAIZ / f'scripts/desniveles/{ID}.json').read_text(encoding='utf-8'))
rel, ras, vias = leer(f'relieve-{ID}.json'), leer(f'rasante-{ID}.json'), leer(f'vias-{ID}.json')
O, S, E, N = rel['bbox']; NX, NY, MIN = rel['nx'], rel['ny'], rel['min']
ALT = np.frombuffer(base64.b64decode(rel['dm']), '<i2').astype(float).reshape(NY, NX) / 10 - MIN
LON0, LAT0 = (O + E) / 2, (S + N) / 2
MLON, MLAT = 111320 * math.cos(math.radians(LAT0)), 110574
xz = lambda lon, lat: ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)


def suelo(x, z):
    """Terreno dibujado: el mayor entre la bilineal y la malla de triángulos (como en asentar_vias_edificios.py)."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    fx = np.clip((x / MLON + LON0 - O) / (E - O), 0, 1) * (NX - 1)
    fy = np.clip((N - LAT0 + z / MLAT) / (N - S), 0, 1) * (NY - 1)
    i = np.minimum(np.floor(fx).astype(int), NX - 2); j = np.minimum(np.floor(fy).astype(int), NY - 2)
    t, u = fx - i, fy - j
    a, b, c, d = ALT[j, i], ALT[j, i + 1], ALT[j + 1, i], ALT[j + 1, i + 1]
    bil = a * (1 - t) * (1 - u) + b * t * (1 - u) + c * (1 - t) * u + d * t * u
    tri = np.where(t + u <= 1, a + (b - a) * t + (c - a) * u, d + (c - d) * (1 - t) + (b - d) * (1 - u))
    return np.maximum(bil, tri)


def polilinea(v, k, desde=1):
    lon, lat, out = v[desde], v[desde + 1], []
    out.append(xz(lon / k, lat / k))
    for i in range(desde + 2, len(v), 2):
        lon += v[i]; lat += v[i + 1]; out.append(xz(lon / k, lat / k))
    return out


filas = [np.array(polilinea(v, ras['k'])) for v in ras['v']]
anchos = lambda i: np.cumsum(np.array(ras['w'][i], float).reshape(-1, 4), 0) / 10
altos = lambda i: np.cumsum(np.array(ras['y'][i], float).reshape(-1, 4), 0) / 100
diferencias = lambda m: np.r_[m[:1], np.diff(m, axis=0)].ravel().tolist()
largos = lambda P: np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]


def fila(a, b):
    """Fila principal de la rasante que une los nudos a y b (lat, lon), y si va de b a a."""
    pa, pb = np.array(xz(a[1], a[0])), np.array(xz(b[1], b[0]))
    mejor = None
    for i, P in enumerate(filas):
        if ras['v'][i][0] != 0: continue
        for inv, Q in ((False, P), (True, P[::-1])):
            d = max(np.hypot(*(Q[0] - pa)), np.hypot(*(Q[-1] - pb)))
            if d < 4 and (mejor is None or d < mejor[0]): mejor = (d, i, inv)
    if not mejor: sys.exit(f'sin vía principal entre {a} y {b}')
    return mejor[1:]


def trazado(a, b):
    """Vértices de OSM (vias-<id>.json) entre dos nudos: no cambian aunque este script se repita."""
    pa, pb = xz(a[1], a[0]), xz(b[1], b[0])
    mejor = None
    for v in vias['v']:
        if v[0] != 0: continue
        P = polilinea(v, vias['k'])
        da, db = [math.dist(q, pa) for q in P], [math.dist(q, pb) for q in P]
        i, j = int(np.argmin(da)), int(np.argmin(db)); d = max(da[i], db[j])
        if i != j and d < 4 and (mejor is None or d < mejor[0]): mejor = (d, P[i:j + 1] if i < j else P[j:i + 1][::-1])
    if not mejor: sys.exit(f'sin trazado de OSM entre {a} y {b}')
    return mejor[1]


def redondear(P, radio):
    out = [P[0]]
    for k in range(1, len(P) - 1):
        p = np.array(P[k]); u, v = np.array(P[k - 1]) - p, np.array(P[k + 1]) - p
        lu, lv = np.hypot(*u), np.hypot(*v)
        giro = math.pi - math.acos(float(np.clip(u @ v / (lu * lv), -1, 1)))
        if giro < 0.02: out.append(tuple(p)); continue
        d = min(radio * math.tan(giro / 2), 0.48 * lu, 0.48 * lv)
        for t in np.linspace(0, 1, max(3, math.ceil(giro / 0.06)) + 1):
            out.append(tuple((1 - t) ** 2 * (p + u / lu * d) + 2 * t * (1 - t) * p + t * t * (p + v / lv * d)))
    out.append(P[-1])
    return out


def densificar(P):
    P = [q for k, q in enumerate(P) if k == 0 or math.dist(q, P[k - 1]) > 1e-6]
    L = LineString(P); n = max(1, math.ceil(L.length / PASO))
    return np.array([L.interpolate(L.length * k / n).coords[0] for k in range(n + 1)])


def curva(cotas, s):
    """Interpolación cúbica monótona (Fritsch-Carlson): pasa por las cotas sin lomos entre ellas."""
    X, Y = np.array(cotas, float).T; h = np.diff(X); d = np.diff(Y) / h; m = np.zeros(len(X))
    for k in range(1, len(X) - 1):
        if d[k - 1] * d[k] > 0:
            a, b = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
            m[k] = (a + b) / (a / d[k - 1] + b / d[k])
    m[0], m[-1] = d[0], d[-1]
    s = np.clip(s, X[0], X[-1]); k = np.clip(np.searchsorted(X, s, 'right') - 1, 0, len(h) - 1); t = (s - X[k]) / h[k]
    return ((2 * t**3 - 3 * t**2 + 1) * Y[k] + (t**3 - 2 * t**2 + t) * h[k] * m[k] + (3 * t**2 - 2 * t**3) * Y[k + 1] + (t**3 - t**2) * h[k] * m[k + 1])


def rumbos(P):
    T = np.gradient(P, axis=0); return T / np.maximum(np.hypot(*T.T), 1e-9)[:, None]


def a_nivel(P, W):
    """Alturas [ya, yb, yaa, yab] de una vía pegada a su terreno (los mismos pasos de asentar_vias_edificios.py)."""
    T = rumbos(P); NA = np.c_[-T[:, 1], T[:, 0]]
    en = lambda off: suelo(*(P + NA * np.asarray(off)[:, None]).T)
    c = suelo(*P.T)
    ya = c + np.clip(en(W[:, 0]) - c, -PERALTE * W[:, 0], PERALTE * W[:, 0]); yb = c + np.clip(en(-W[:, 1]) - c, -PERALTE * W[:, 1], PERALTE * W[:, 1])
    alza = np.zeros(len(P))
    for f in (-1, -.5, 0, .5, 1):
        off = f * W[:, 0] if f >= 0 else f * W[:, 1]
        alza = np.maximum(alza, en(off) + EPS - (yb + (ya - yb) * (off + W[:, 1]) / (W[:, 0] + W[:, 1])))
    ya, yb = ya + alza, yb + alza
    yaa = ya + BORDILLO + np.clip(en(W[:, 2]) + EPS - ya - BORDILLO, 0, SUBIDA_ACERA); yab = yb + BORDILLO + np.clip(en(-W[:, 3]) + EPS - yb - BORDILLO, 0, SUBIDA_ACERA)
    return np.c_[ya, yb, yaa, yab]


def suavizar(s, piso):
    m = np.arange(0, s[-1] + 4, 4.0); g = np.exp(-0.5 * (np.arange(-10, 11) / 3) ** 2); g /= g.sum(); H = piso.copy()
    for _ in range(10):
        q = np.convolve(np.pad(np.interp(m, s, H), 10, mode='edge'), g, mode='valid')
        H = np.minimum(np.maximum(piso, np.interp(s, m, q)), piso + RELLENO)
    return H


def cuerda(s, piso):
    """Cuerda tensa del primer al último punto, por encima de `piso`: la bajada más pareja que no se mete en el terreno."""
    h = [0]
    for k in range(1, len(s)):
        while len(h) > 1 and (piso[h[-1]] - piso[h[-2]]) * (s[k] - s[h[-2]]) <= (piso[k] - piso[h[-2]]) * (s[h[-1]] - s[h[-2]]): h.pop()
        h.append(k)
    return np.interp(s, s[h], piso[h])


# ── vías a nivel: vuelven a su terreno y comparten cota en cada nudo ─────────────────────────────────────────
de_obra, nivel, abre, pisa = {}, {}, set(), set()     # abre: la que se separa en ángulo agudo de otra vía ancha; pisa: igual, pero conserva su perfil suavizado
for o, ob in enumerate(cfg['obras']):
    for a, b in zip(ob['nudos'], ob['nudos'][1:]): de_obra[fila(a, b)[0]] = o
for v in cfg['a_nivel']:
    i, inv = fila(*v['nudos']); W = anchos(i); Y = a_nivel(filas[i], W); c = Y[:, :2].mean(1); s = largos(filas[i])
    fijo = {}
    if 'cotas_fin' in v: fijo[0 if inv else -1] = v['cotas_fin'] - MIN
    nivel[i] = [s, Y, c if v.get('se_abre') else suavizar(s, c), fijo]
    if v.get('se_abre'): abre.add(i)
    if v.get('se_abre') or v.get('pisa'): pisa.add(i)
clave = lambda q: (round(q[0]), round(q[1]))
nudo = {}
for i, (s, Y, H, fijo) in nivel.items():
    for e in (0, -1):
        q = nudo.setdefault(clave(filas[i][e]), {'h': -1e9, 'fijo': None})
        q['h'] = max(q['h'], H[e])
        if e in fijo: q['fijo'] = fijo[e]
for i, P in enumerate(filas):          # la vía de afuera que ya llega ahí manda: no se toca
    if i in nivel or i in de_obra: continue
    for k, q in enumerate(P):
        if clave(q) not in nudo: continue
        Y = altos(i)
        if 1 < k < len(P) - 2:         # el asentado sube el nudo a la cota de la vía más alta que llega y deja abajo los puntos de al lado
            t = largos(P)[k - 2:k + 3] - largos(P)[k]; v = [0, 1, 3, 4]; alza = Y[k, :2].mean() - np.interp(0, t[v], Y[k - 2:k + 3, :2].mean(1)[v])
            if alza > PICO:            # vuelve a la curva que pasa por sus cuatro vecinos
                bien = sum(Y[k - 2 + a] * math.prod(t[b] / (t[b] - t[a]) for b in v if b != a) for a in v)
                Y[k] = bien; ras['y'][i] = diferencias(np.round(Y * 100).astype(int))
                print(f'  pico quitado en #{i}, x{q[0]:.0f} z{q[1]:.0f}: {alza * EXAG:.2f} m del mapa')
        n = nudo[clave(q)]; n['fijo'] = Y[k][:2].mean(); n.setdefault('via', []).append(i)
for i, (s, Y, H, fijo) in nivel.items():
    delta = H - Y[:, :2].mean(1)
    for e in (0, -1):
        q = nudo[clave(filas[i][e])]; dif = (q['h'] if q['fijo'] is None else q['fijo']) - H[e]
        if i in abre and 'via' in q: continue
        delta = delta + dif * np.clip(1 - np.abs(s - s[e]) / 45, 0, 1)
    nivel[i][1] = Y = Y + delta[:, None]
    if i in pisa:                      # mientras se pisan, cada borde va a la altura de la otra vía; el de afuera sigue en su terreno
        L = LineString(filas[i]); llegan = [v for e in (0, -1) for v in nudo[clave(filas[i][e])].get('via', [])]
        v = max(llegan, key=lambda v: L.intersection(LineString(filas[v]).buffer(ABRE[1])).length); Q, sq, Yv, Wv, Nv = LineString(filas[v]), largos(filas[v]), altos(v), anchos(v), rumbos(filas[v]) @ [[0, 1], [-1, 0]]
        T, W = rumbos(filas[i]), anchos(i); NA = np.c_[-T[:, 1], T[:, 0]]; Y0 = Y.copy()
        lejos = []
        for c, lado in enumerate((1, -1)):
            borde = filas[i] + NA * (lado * W[:, c])[:, None]; pts = [Point(p) for p in borde]; d = np.array([Q.distance(p) for p in pts])
            en = lambda m: np.interp([Q.project(p) for p in pts], sq, m)
            de_lado = ((borde - np.c_[en(filas[v][:, 0]), en(filas[v][:, 1])]) * np.c_[en(Nv[:, 0]), en(Nv[:, 1])]).sum(1)        # con el peralte de la otra vía
            y = en(Yv[:, 1]) + (en(Yv[:, 0]) - en(Yv[:, 1])) * (de_lado + en(Wv[:, 1])) / (en(Wv[:, 0]) + en(Wv[:, 1]))
            Y[:, c] += (y - Y[:, c]) * (1 - suave(np.clip((d - ABRE[0]) / (ABRE[1] - ABRE[0]), 0, 1)))
            lejos.append(d > ABRE[0])
        if i in abre:                  # ya fuera de la calzada ajena, sube parejo hasta su otro nudo, que no se mueve
            sale = np.flatnonzero(~(lejos[0] & lejos[1])); q = slice(sale[-1], None) if sale[0] == 0 else slice(None, sale[0] + 1)
            for c, lado in enumerate((1, -1)):
                piso = np.where(lejos[c], np.minimum(Y[:, c], suelo(*(filas[i] + NA * (lado * W[:, c])[:, None]).T) + EPS), Y[:, c])
                e = -1 if sale[0] == 0 else 0; piso[e] = Y[e, c]; Y[:, c] = piso; Y[q, c] = cuerda(s[q], piso[q])
            for f in (-.5, 0, .5): Y[:, :2] += np.maximum(0, suelo(*(filas[i] + NA * (f * W[:, 0])[:, None]).T) + EPS / 2 - Y[:, 1] - (Y[:, 0] - Y[:, 1]) * (f + 1) / 2)[:, None]
        Y[:, 2:] += Y[:, :2] - Y0[:, :2]
    g = np.diff(nivel[i][1][:, :2].mean(1)) / np.maximum(np.diff(s), 1e-6)
    tapa = max(float((suelo(*(filas[i] + np.c_[-rumbos(filas[i])[:, 1], rumbos(filas[i])[:, 0]] * (f * anchos(i)[:, 0])[:, None]).T) - (Y[:, 1] + (Y[:, 0] - Y[:, 1]) * (f + 1) / 2)).max()) for f in (-1, -.5, 0, .5, 1))
    print(f'  a nivel #{i}: {len(s)} puntos, cotas {nivel[i][1][0, :2].mean():.2f} a {nivel[i][1][-1, :2].mean():.2f}, pendiente máx {abs(g).max() * 100:.1f} %, terreno por encima {max(0, tapa):.2f} m')

# ── obras: eje suavizado, perfil y empalmes ──────────────────────────────────────────────────────────────────
obras = []
for ob in cfg['obras']:
    trozos, cortes = [], [0.0]
    for a, b in zip(ob['nudos'], ob['nudos'][1:]): trozos.append(trazado(a, b))
    if 'remate' in ob:           # OSM deja un hueco de unos metros con la vía que sigue: el último punto se lleva a su nudo
        trozos[-1] = trozos[-1][:-1] + [xz(ob['remate'][1], ob['remate'][0])]
    partes = [densificar(redondear(t, ob['radio'])) for t in trozos]
    P = np.vstack([partes[0]] + [q[1:] for q in partes[1:]]); s = largos(P)
    for q in partes: cortes.append(cortes[-1] + len(q) - 1)
    cotas = [[x, y - MIN] for x, y in ob['cotas']]
    y = curva(cotas, s)
    n0 = nudo.get(clave(P[0]))
    if n0:                       # arranca de una vía a nivel: a su cota, y la diferencia se reparte en 40 m
        y = y + ((n0['h'] if n0['fijo'] is None else n0['fijo']) - y[0]) * np.clip(1 - s / 40, 0, 1)
    def empalmar(y, Q, yq, desde, hasta):
        L = LineString(Q); sq = largos(Q)
        for k, p in enumerate(P):
            if not desde <= s[k] <= hasta: continue
            d = L.distance(Point(p)); w = 1 - suave(min(1, max(0, (d - JUNTO) / (LEJOS - JUNTO))))
            y[k] += w * (np.interp(L.project(Point(p)), sq, yq) - y[k])
        return y
    if ob.get('cede_a') is not None:
        q = obras[ob['cede_a']]
        y = empalmar(y, q['P'], q['y'], 0 if ob.get('sale') else s[-1] / 2, s[-1] / 2 if ob.get('sale') else s[-1])
    if ob.get('llega_a_nivel'):
        for i in nivel:
            if min(np.hypot(*(filas[i][e] - P[-1])) for e in (0, -1)) < 3: y = empalmar(y, filas[i], nivel[i][1][:, :2].mean(1), s[-1] / 2, s[-1])
    if 'remate' in ob:
        cerca = min(((np.hypot(*(q - P[-1])), i, k) for i, F in enumerate(filas) if i not in de_obra for k, q in enumerate(F)), key=lambda t: t[0])
        y = y + (altos(cerca[1])[cerca[2]][:2].mean() + 0.02 - y[-1]) * np.clip(1 - (s[-1] - s) / 30, 0, 1)
    obras.append({'P': P, 's': s, 'y': y, 'cortes': [int(c) for c in cortes], 'cfg': ob})
    T = rumbos(P); g = np.diff(y) / np.diff(s)
    bajo = max((suelo(*(P + np.c_[-T[:, 1], T[:, 0]] * f * ob['calzada']).T) - y).max() for f in (-1, -.5, 0, .5, 1))
    print(f"{ob['nombre']}: {s[-1]:.0f} m, cotas {y[0] + MIN:.1f} a {y[-1] + MIN:.1f}, pendiente máx {abs(g).max() * 100:.1f} % real, terreno por encima del tablero {max(0, bajo):.2f} m")
    for k in range(0, len(s), 5): print(f'    s{s[k]:5.0f} x{P[k][0]:7.0f} z{P[k][1]:6.0f}  cota {y[k] + MIN:.1f}  sobre el terreno {(y[k] - float(suelo(*P[k]))) * EXAG:.1f} m del mapa')
    eje = LineString(P)
    for i, Q in enumerate(filas):
        if i in de_obra or len(Q) < 2: continue
        c = eje.intersection(LineString(Q))
        for q in getattr(c, 'geoms', [c]):
            if q.is_empty or q.geom_type != 'Point': continue
            sp = eje.project(q)
            if sp < 6 or sp > s[-1] - 12: continue
            yi = np.interp(LineString(Q).project(q), largos(Q), (nivel[i][1] if i in nivel else altos(i))[:, :2].mean(1))
            print(f'    pasa sobre #{i} en s={sp:.0f}: {(np.interp(sp, s, y) - yi) * EXAG:.1f} m del mapa de calzada a calzada')

if VER: sys.exit()

# ── salidas ──────────────────────────────────────────────────────────────────────────────────────────────────
def codificar(P, k):
    q = np.c_[np.round((P[:, 0] / MLON + LON0) * k), np.round((-P[:, 1] / MLAT + LAT0) * k)].astype(int); return diferencias(q)
for i, (s, Y, H, _f) in nivel.items():
    ras['y'][i] = diferencias(np.round(Y * 100).astype(int)); ras['l'][i] = 0
for o in obras:
    ob = o['cfg']; w = ob['calzada']; borde = [w + MURO + (a + 0.15 if a else 0) for a in ob['andenes']]
    for t, (a, b) in enumerate(zip(ob['nudos'], ob['nudos'][1:])):
        i, inv = fila(a, b); q = slice(o['cortes'][t], o['cortes'][t + 1] + 1); P, y = o['P'][q], o['y'][q]; ba, bb = borde
        if inv: P, y, ba, bb = P[::-1], y[::-1], bb, ba
        ras['v'][i] = [0] + codificar(P, ras['k'])
        ras['w'][i] = diferencias(np.round(np.tile([w, w, ba, bb], (len(P), 1)) * 10).astype(int))
        ras['y'][i] = diferencias(np.round(np.c_[y, y, y + BORDILLO, y + BORDILLO] * 100).astype(int))
        ras['l'][i] = max(1, round(float((y - suelo(*P.T)).max()) * 100))
        ras['m'][i][:2] = [1, 1]          # puente, capa 1: OSM no marca así todas las rampas, y con eso el tráfico sabe por dónde va
(DATOS / f'rasante-{ID}.json').write_text(json.dumps(ras, separators=(',', ':')), encoding='utf-8')
K = 10_000_000
(DATOS / f'desniveles-{ID}.json').write_text(json.dumps({'k': K, 'filas': sorted(de_obra), 'obras': [
    {'n': o['cfg']['nombre'], 'p': codificar(o['P'], K), 'y': diferencias(np.round(o['y'] * 100).astype(int)[:, None]), 'w': o['cfg']['calzada'], 'andenes': o['cfg']['andenes'],
     'raya': o['cfg']['raya'], 'postes': o['cfg']['postes'], 'cede': o['cfg'].get('cede_a'), 'llega': bool(o['cfg'].get('llega')), 'sale': bool(o['cfg'].get('sale'))}
    for o in obras]}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f"listo: {len(obras)} obras ({len(de_obra)} filas) y {len(nivel)} vías a nivel")
