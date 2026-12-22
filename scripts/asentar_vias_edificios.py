"""Asienta las vías y las construcciones del mapa 3D sobre el relieve y entre sí, como en la calle real.

Problema que resuelve: las huellas del catastro se dibujan a su tamaño real, pero las calles se dibujaban a un ancho fijo
(13 m de calzada y 17,5 m con acera en una calle local) mientras que la fachada de enfrente está, en la mediana, a 11 m. La
calzada y la acera tapaban la planta baja y la puerta de las casas. Además, la calzada era una cinta plana a 3 m sobre el
terreno del eje: en una ladera flotaba de un lado y enterraba el otro, y cada casa tomaba como piso el punto más bajo de su
huella, así que la puerta quedaba por debajo de la acera.

Pasos (todo en metros locales, con el mismo relieve que dibuja el mapa):

  1. Casas: las que dan a una vía y quedaron giradas unos grados respecto a ella se alinean con la vía (girando sobre su
     centro), y las que pisan la calzada mínima se empujan hacia afuera (hasta EMPUJE_MAX m), sin montarse sobre otra casa.
     El catastro urbano es real: se gira muy poco. Las huellas del complemento (Overture/OSM) y las rurales, más.
  2. Ancho de la calle: en cada punto del eje se mide la distancia a la primera fachada a cada lado. La calzada y la acera
     se angostan para caber en ese hueco (nunca por debajo de MEDIA_MINIMA ni por encima del ancho dibujado de siempre) y
     el cambio de ancho se suaviza para que no haga dientes en los huecos entre casas.
  3. Rasante: la calzada sigue el terreno del eje, con un peralte limitado (PERALTE), y se levanta lo justo para que el
     terreno dibujado (la malla de triángulos del mapa, no solo la interpolación) no la atraviese. La acera va un bordillo
     por encima de la calzada y sube con el terreno hacia la fachada (hasta SUBIDA_ACERA).
  4. Piso de cada casa: el nivel de la acera frente a ella (la puerta queda al ras de la acera, no tapada). La que no da a
     ninguna vía conserva el piso que el mapa calcula del terreno.

Entradas:  public/data/mapa3d/relieve-<id>.json, vias-<id>.json, catastro-<id>.json
Salidas:   public/data/mapa3d/rasante-<id>.json
               {"k": 1e6, "v": [[clase, x0, y0, dx, dy, ...]], "w": [[wa, wb, aa, ab, ...]], "y": [[ya, yb, yaa, yab, ...]]}
               vías principales y locales densificadas (las mismas que vias-<id>.json, con sus vértices originales).
               Por punto: media calzada y borde exterior de la acera a cada lado (dm) y altura de cada borde (cm sobre el
               mínimo del relieve, sin exagerar); el primer punto absoluto y los demás como diferencias con el anterior. Lado a = (ty, -tx) en este/norte, el primer vértice de la cinta del mapa.
           public/data/mapa3d/catastro-asentado-<id>.json
               el mismo formato de catastro-<id>.json con las huellas giradas o empujadas y "n": piso de cada una (cm sobre el
               mínimo del relieve, sin exagerar) o null.
           insumos/asentamiento/conflictos-<id>.geojson
               construcciones que el eje de una vía atraviesa (el trazado de la vía y el catastro no coinciden): para revisar.

Uso:      python -I scripts/asentar_vias_edificios.py [id_municipio]   (por defecto 49 = Girardota)
          El mapa lee la rasante de rasante-<id>.bin: al terminar la cadena de la malla vial, corre
          node scripts/binarizar_rasante_calzada.mjs (orden completo en scripts/precalcular_sin_industrias.py, T9).
Requiere: pip install shapely numpy     (un solo proceso, ~1 min y < 1 GB)
"""
import base64, json, math, os, sys, time
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from shapely.affinity import rotate, translate
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
K = 1_000_000

ANCHO_VIA = [9, 7]            # m, calzada cuando OSM no dice carriles (tamaño real: principal 2 carriles de 3,5 m y bermas,
                              # local ~7 m); antes 34 y 13, de cuando el mapa iba a escala 1,8: es el tope
ANDEN = [3.0, 2.0]            # m, acera máxima a cada lado (también es tope)
ALCANCE_FACHADA = [23.0, 10.0]  # m del eje en que se buscan fachadas (el de siempre, para no perder casas que ya se medían)
MEDIA_MINIMA = [4.5, 3.0]     # m, media calzada mínima: dos carros a escala caben (ESCALA_ACTIVOS = 1,8)
MEDIA_ANGOSTA = 1.2           # m, media calzada a que se reduce un lado cuya fachada está más cerca que MEDIA_MINIMA (callejón)
PUENTE_MIN = 10.0             # m: un puente más corto no se levanta
ALTO_PASO = 6.2               # m reales de la calzada de un paso a desnivel sobre la vía que cruza (gálibo 5,0 + tablero)
RAMPA = 90.0                  # m en que sube el acceso al paso (≈ 7 %)
MEDIA_POR_CARRIL = 1.75       # m: la mitad de un carril de 3,5 m (ESCALA_ACTIVOS = 1: el mapa va a tamaño real); el tope es de media calzada
BERMA = 0.6                   # m a cada lado de los carriles (bordillo, cuneta)
TOPE_CARRILES = [9.0, 6.0]   # m de media calzada, por clase, aunque OSM diga más carriles
MEDIA_DOBLE = 4.5           # m, media calzada de cada sentido en una doble calzada (dos carriles de 3,5 m y bermas)
SEPARADOR = 0.6               # m que cada calzada deja libre a su lado del separador central
DOBLE_ALCANCE = 40.0          # m: otra principal paralela a menos de esto es la otra calzada de la misma vía
ANDEN_MINIMO = 0.9            # m que se dejan para acera entre la calzada y la fachada cuando hay sitio
HOLGURA_FACHADA = 0.25        # la acera termina a esto de la fachada
TALUD_ANCHO = 0.2             # m de ancho que puede cambiar por cada m de vía (1:5), para que no haga dientes
PASO_URBANO, PASO_RURAL = 6.0, 20.0   # m entre puntos del eje: donde hay construcciones a menos de CERCA m, y donde no
CERCA = 25.0
T_ALCANCE = 3.0              # m: el extremo de una vía a menos de esto de otra la remata en T (se parte la otra y se cierra el nudo)
T_VERTICE = 1.5              # m: con un vértice de la otra vía a esto, el extremo se pega a él en vez de partirla
T_CORTE_MIN = 4.0            # m: no se parte una vía a menos de esto de sus extremos (se pega al extremo)
RADIO_CURVA = [25.0, 10.0]   # m, radio con que se redondea una esquina del trazado, por clase (principal, local)
CURVA_MIN = 6.0              # grados de giro bajo los cuales el vértice no se toca
PUNTO_MIN = 2.5              # m: separación mínima entre puntos del trazado después de redondear
CURVA_DMAX = 14.0            # m: lo más que una curva se adentra en cada tramo recto
RELLENO_MAX = float(os.environ.get('RELLENO_MAX', 1.0))            # m: lo más que la rasante sube sobre el terreno para suavizar una hondonada (no se puede excavar)
PERFIL_ALCANCE = float(os.environ.get('PERFIL_ALCANCE', 24.0))        # m: escala de suavizado de la rasante (los valles se rellenan, las lomas se respetan)
PERALTE = 0.06                # pendiente transversal máxima de la calzada (real, el mapa la exagera)
EPS = 0.35                    # m reales sobre el terreno dibujado (0,56 m en el mapa, con EXAGERACION 1,6)
BORDILLO = 0.15               # m que la acera queda por encima de la calzada
SUBIDA_ACERA = 0.8            # m que la acera puede subir hacia la fachada en un corte de ladera
FRENTE = [14.0, 10.0]         # m del eje a la casa para que se considere que da a la vía (principal, local)
GIRO_MIN = 2.0                # grados: menos que esto no se toca
GIRO_MAX = {0: 12.0, 1: 25.0, 2: 30.0}   # grados por origen: catastro urbano, rural, complemento
AREA_MAX_GIRO = 1500          # m²: los galpones y bloques grandes no se giran
RECTANGULAR = 0.75            # área / área del rectángulo mínimo: solo se giran huellas casi rectangulares
EMPUJE_MAX = 3.0              # m
TRASLAPE_TOLERADO = 1.0       # m² de traslape nuevo con otra casa que se acepta al girar o empujar
AREA_MAX_PISO = 2500          # m²: a las huellas más grandes no se les fija el piso por la acera

relieve = json.loads((DATOS / f'relieve-{MUNICIPIO}.json').read_text(encoding='utf-8'))
OESTE, SUR, ESTE, NORTE = relieve['bbox']
NX, NY, MINIMO = relieve['nx'], relieve['ny'], relieve['min']
M_LON, M_LAT = 111320 * math.cos(math.radians((SUR + NORTE) / 2)), 110574
ALT = np.frombuffer(base64.b64decode(relieve['dm']), dtype='<i2').astype(np.float64).reshape(NY, NX) / 10 - MINIMO


def leer(nombre):
    return json.loads((DATOS / nombre).read_text(encoding='utf-8'))


def anillo(a, k, desde):
    x, y, out = a[desde], a[desde + 1], []
    out.append(((x / k - OESTE) * M_LON, (y / k - SUR) * M_LAT))
    for i in range(desde + 2, len(a), 2):
        x += a[i]; y += a[i + 1]
        out.append(((x / k - OESTE) * M_LON, (y / k - SUR) * M_LAT))
    return out


def codificar(cabeza, pts):
    ent = [(round((x / M_LON + OESTE) * K), round((y / M_LAT + SUR) * K)) for x, y in pts]
    out = list(cabeza) + [ent[0][0], ent[0][1]]
    for (ax, ay), (bx, by) in zip(ent, ent[1:]):
        out += [bx - ax, by - ay]
    return out


def suelo(x, y):
    """Altura (m sobre el mínimo, sin exagerar) del terreno dibujado: la mayor entre la interpolación bilineal (alturaEn del
    mapa, que siguen las cintas) y la malla de triángulos (diagonal de b a c, como en construirTerreno)."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    fx = np.clip((x / M_LON) / (ESTE - OESTE), 0, 1) * (NX - 1)
    fy = np.clip((NORTE - SUR - y / M_LAT) / (NORTE - SUR), 0, 1) * (NY - 1)
    x0 = np.minimum(np.floor(fx).astype(int), NX - 2); y0 = np.minimum(np.floor(fy).astype(int), NY - 2)
    tx, ty = fx - x0, fy - y0
    a, b, c, d = ALT[y0, x0], ALT[y0, x0 + 1], ALT[y0 + 1, x0], ALT[y0 + 1, x0 + 1]
    bil = a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
    tri = np.where(tx + ty <= 1, a + (b - a) * tx + (c - a) * ty, d + (c - d) * (1 - tx) + (b - d) * (1 - ty))
    return np.maximum(bil, tri)


def poligono(pts):
    p = Polygon(pts)
    return p if p.is_valid else p.buffer(0)


def angulo_casa(p):
    q = list(p.minimum_rotated_rectangle.exterior.coords)
    l1, l2 = math.dist(q[0], q[1]), math.dist(q[1], q[2])
    a, b = (q[0], q[1]) if l1 >= l2 else (q[1], q[2])
    return math.atan2(b[1] - a[1], b[0] - a[0])


def rumbo(L, t):
    a, b = L.interpolate(max(0.0, t - 6)), L.interpolate(min(L.length, t + 6))
    return math.atan2(b.y - a.y, b.x - a.x)


def cerrar_t(filas):
    """Remata en T los extremos de vía que tocan otra vía sin compartir vértice (vias-<id>.json se simplificó a 2 m y el vértice
    del cruce se perdió): parte la otra vía en el punto de contacto y pega el extremo a ese punto. filas: [clase, [pts], meta]."""
    lns = [LineString(f[1]) for f in filas]
    arbol = STRtree(lns)
    cortes = defaultdict(list)       # fila → [(s, i, e)]
    pegados = 0
    for i, f in enumerate(filas):
        for e in (0, -1):
            pt = Point(f[1][e])
            mejor = None
            for j in arbol.query(pt.buffer(T_ALCANCE)):
                if j == i or filas[j][2][4] != f[2][4] or filas[j][2][3] in (1, 2) or f[2][3] in (1, 2):
                    continue
                d = lns[j].distance(pt)
                if d <= T_ALCANCE and (mejor is None or d < mejor[0]):
                    mejor = (d, j)
            if not mejor:
                continue
            _, j = mejor
            L = lns[j]
            vs = [(math.dist(v, f[1][e]), v) for v in L.coords]
            dv, v = min(vs)
            if dv <= T_VERTICE:
                if dv > 1e-9:
                    f[1][e] = v; pegados += 1
                continue
            s = L.project(pt)
            if s < T_CORTE_MIN or L.length - s < T_CORTE_MIN:
                v = L.coords[0] if s < T_CORTE_MIN else L.coords[-1]
                if math.dist(v, f[1][e]) <= T_ALCANCE + T_CORTE_MIN:
                    f[1][e] = v; pegados += 1
                continue
            cortes[j].append((s, i, e))
    salida, n_t = [], 0
    mover = []                       # (fila nueva del extremo, e, punto)
    for j, f in enumerate(filas):
        if j not in cortes:
            salida.append(f); continue
        L = lns[j]
        ev = sorted(cortes[j])
        grupos = []
        for s, i, e in ev:
            if grupos and s - grupos[-1][0] < T_CORTE_MIN:
                grupos[-1][1].append((i, e))
            else:
                grupos.append((s, [(i, e)]))
        cum = [0.0]
        for a, b in zip(f[1], f[1][1:]):
            cum.append(cum[-1] + math.dist(a, b))
        ss = [0.0] + [g[0] for g in grupos] + [cum[-1]]
        pts_corte = [None] + [L.interpolate(g[0]).coords[0] for g in grupos] + [None]
        for q in range(len(ss) - 1):
            pts = [pts_corte[q]] if pts_corte[q] else []
            pts += [v for v, c in zip(f[1], cum) if ss[q] + 0.01 < c < ss[q + 1] - 0.01]
            if pts_corte[q + 1]:
                pts.append(pts_corte[q + 1])
            if q == 0:
                pts = [f[1][0]] + pts
            if q == len(ss) - 2:
                pts = pts + [f[1][-1]]
            salida.append([f[0], pts, f[2], f[3]])
        for g, pc in zip(grupos, pts_corte[1:-1]):
            for i, e in g[1]:
                mover.append((i, e, pc))
        n_t += len(grupos)
    # los extremos que se pegan al punto de corte (las filas de origen pueden haberse partido: se busca la pieza con ese extremo)
    por_origen = defaultdict(list)
    for k, f in enumerate(salida):
        por_origen[f[3]].append(k)
    for i, e, pc in mover:
        piezas = por_origen[filas[i][3]]
        k = piezas[0] if e == 0 else piezas[-1]
        salida[k][1][0 if e == 0 else -1] = pc
    return salida, n_t, pegados


def redondear(pts, fijo, radio):
    """Redondea cada vértice libre con una curva (Bézier cuadrática tangente a sus dos tramos) de radio ~`radio`; el largo que
    la curva toma de cada tramo se limita a la mitad del tramo, así dos curvas vecinas no se pisan. Los fijos no se tocan."""
    out = [pts[0]]
    for k in range(1, len(pts) - 1):
        p = np.array(pts[k]); a = np.array(pts[k - 1]); b = np.array(pts[k + 1])
        u, v = a - p, b - p
        lu, lv = float(np.hypot(*u)), float(np.hypot(*v))
        if fijo[k] or lu < 1e-6 or lv < 1e-6:
            out.append(tuple(p)); continue
        cosang = float(np.clip(np.dot(u, v) / (lu * lv), -1, 1))
        giro = math.pi - math.acos(cosang)
        if giro < math.radians(CURVA_MIN):
            out.append(tuple(p)); continue
        d = min(radio * math.tan(giro / 2), 0.5 * lu, 0.5 * lv, CURVA_DMAX)
        p0, p2 = p + u / lu * d, p + v / lv * d
        m = max(2, math.ceil(giro / math.radians(8)))
        for t in np.linspace(0, 1, m + 1):
            q = (1 - t) ** 2 * p0 + 2 * t * (1 - t) * p + t ** 2 * p2
            if math.dist(q, out[-1]) > 0.05:
                out.append((float(q[0]), float(q[1])))
    out.append(pts[-1])
    return out


def acondicionar(vias, meta_vias):
    filas = [[c, [tuple(q) for q in L.coords], m, k] for k, ((c, L), m) in enumerate(zip(vias, meta_vias))]
    n0 = len(filas)
    filas, n_t, pegados = cerrar_t(filas)
    cuenta = defaultdict(int)
    for f in filas:
        for q in set((round(x * 2), round(y * 2)) for x, y in f[1]):
            cuenta[q] += 1
    desvio = 0.0
    for f in filas:
        if (f[2][3] in (1, 2) and f[2][4] >= 1) or f[2][4] < 0 or len(f[1]) < 3:
            continue
        fijo = [k in (0, len(f[1]) - 1) or cuenta[(round(f[1][k][0] * 2), round(f[1][k][1] * 2))] > 1 for k in range(len(f[1]))]
        ant = LineString(f[1])
        p1 = redondear(f[1], fijo, RADIO_CURVA[f[0]])
        # segunda pasada: lo que quedó con giro > CURVA_MIN (curvas muy seguidas); los vértices de la primera ya no son fijos salvo los de los extremos
        fijo2 = [k in (0, len(p1) - 1) or cuenta[(round(p1[k][0] * 2), round(p1[k][1] * 2))] > 1 for k in range(len(p1))]
        p2 = redondear(p1, fijo2, RADIO_CURVA[f[0]])
        # las curvas dejan puntos a decímetros uno de otro: con tramos tan cortos la normal de la cinta tiembla y la calzada se
        # cruza consigo misma; se aclaran a un punto cada PUNTO_MIN m salvo extremos y nudos
        fj = [k in (0, len(p2) - 1) or cuenta[(round(p2[k][0] * 2), round(p2[k][1] * 2))] > 1 for k in range(len(p2))]
        sig = [0] * len(p2)
        nxt = len(p2) - 1
        for k in range(len(p2) - 1, -1, -1):
            if fj[k]:
                nxt = k
            sig[k] = nxt
        ralo = [p2[0]]
        for k in range(1, len(p2)):
            if fj[k] or (math.dist(p2[k], ralo[-1]) >= PUNTO_MIN and math.dist(p2[k], p2[sig[k]]) >= PUNTO_MIN):
                ralo.append(p2[k])
        p2 = ralo
        desvio = max(desvio, max(Point(q).distance(ant) for q in p2))
        f[1] = p2
    print(f'trazado: {n0} a {len(filas)} filas ({n_t} cortes en T, {pegados} extremos pegados a un vértice); curvas redondeadas, desvío máximo {desvio:.1f} m')
    return [(f[0], LineString(f[1])) for f in filas], [f[2] for f in filas]


def envolvente(s, piso, tope, it=10):
    """Rasante suave que nunca baja del piso (el terreno no se puede excavar): se relaja contra una media gaussiana y se
    vuelve a subir al piso donde la media lo atravesaría. Respeta las lomas y rellena las hondonadas hasta `tope` m (más no:
    un relleno mayor flotaría la vía sobre el valle). Con piso fijado en un nudo, ahí la cota no baja de él."""
    malla = np.arange(0, s[-1] + 4.0, 4.0)
    sigma = PERFIL_ALCANCE / 2 / 4.0
    ker = np.exp(-0.5 * (np.arange(-int(3 * sigma) - 1, int(3 * sigma) + 2) / sigma) ** 2)
    ker /= ker.sum()
    mitad = len(ker) // 2

    def media(H):
        m = np.interp(malla, s, H)
        m = np.convolve(np.pad(m, mitad, mode='edge'), ker, mode='valid')
        return np.interp(s, malla, m)

    H = piso.copy()
    for _ in range(it):
        H = np.minimum(np.maximum(piso, media(H)), piso + tope)
    return H


t0 = time.time()
# ── entradas ─────────────────────────────────────────────────────────────
vias_d = leer(f'vias-{MUNICIPIO}.json')
cat = leer(f'catastro-{MUNICIPIO}.json')
try:     # etiquetas de OSM de cada vía (scripts/generar_vias_meta.py); sin ellas, los topes de siempre
    meta_d = leer(f'vias-meta-{MUNICIPIO}.json')['v']
except FileNotFoundError:
    meta_d = [[0] * 9] * len(vias_d['v'])
sel = [i for i, v in enumerate(vias_d['v']) if v[0] <= 1 and len(v) >= 5]
vias = [(vias_d['v'][i][0], LineString(anillo(vias_d['v'][i], vias_d['k'], 1))) for i in sel]
meta_vias = [meta_d[i] for i in sel]       # [carriles, sentido, superficie, puente, capa, vmax, nombre, anden, tipo]
vias, meta_vias = acondicionar(vias, meta_vias)      # T cerradas y esquinas redondeadas; a partir de aquí las filas ya no son las de vias-<id>.json
lineas = [L for _, L in vias]
arbol_vias = STRtree(lineas)
casas = [poligono(anillo(e, cat['k'], 1)) if len(e) >= 7 else Polygon() for e in cat['e']]
origen = cat['r']
arbol_casas = STRtree([c.buffer(EMPUJE_MAX + 1) if not c.is_empty else c for c in casas])
print(f'{len(vias)} vías principales y locales, {len(casas)} construcciones ({time.time() - t0:.0f} s)')


# ── 1. alinear y despejar las casas que dan a una vía ────────────────────
def traslape(p, i):
    return sum(p.intersection(casas[j]).area for j in arbol_casas.query(p) if j != i and not casas[j].is_empty)


def via_mas_cercana(p):
    mejor = None
    for j in arbol_vias.query(p.buffer(FRENTE[0])):
        c, L = vias[j]
        d = L.distance(p)
        if d <= FRENTE[c] and (mejor is None or d < mejor[0]):
            mejor = (d, j)
    return mejor


from collections import Counter
girados = empujados = 0
por_origen = Counter()
conflictos = []
for i, p in enumerate(casas):
    if p.is_empty or p.area < 8:
        continue
    cerca = via_mas_cercana(p)
    if not cerca:
        continue
    d, j = cerca
    clase, L = vias[j]
    if d == 0:
        conflictos.append(i)
        continue
    nuevo = p
    # giro
    if p.area <= AREA_MAX_GIRO and p.area / max(p.minimum_rotated_rectangle.area, 1e-6) >= RECTANGULAR:
        dv = math.degrees(angulo_casa(p) - rumbo(L, L.project(p.centroid)))
        dv = (dv + 45) % 90 - 45
        if GIRO_MIN <= abs(dv) <= GIRO_MAX.get(origen[i], 12):
            g = rotate(p, -dv, origin=p.centroid)
            if traslape(g, i) <= traslape(p, i) + TRASLAPE_TOLERADO:
                nuevo = g
                girados += 1
                por_origen[origen[i]] += 1
    # empuje fuera de la calzada mínima
    req = MEDIA_MINIMA[clase] + ANDEN_MINIMO
    d = L.distance(nuevo)
    if 0 < d < req and req - d <= EMPUJE_MAX:
        a, b = nearest_points(L, nuevo)
        ux, uy = b.x - a.x, b.y - a.y
        n = math.hypot(ux, uy) or 1
        e = translate(nuevo, ux / n * (req - d + 0.05), uy / n * (req - d + 0.05))
        otras = [k for k in arbol_vias.query(e.buffer(FRENTE[0])) if k != j]
        choca = any(vias[k][1].distance(e) < min(MEDIA_MINIMA[vias[k][0]] + ANDEN_MINIMO, vias[k][1].distance(nuevo)) for k in otras)
        if not choca and traslape(e, i) <= traslape(nuevo, i) + TRASLAPE_TOLERADO:
            nuevo = e
            empujados += 1
    casas[i] = nuevo
print(f'casas: {girados} alineadas con su vía, {empujados} despejadas de la calzada, {len(conflictos)} atravesadas por el eje ({time.time() - t0:.0f} s)')
print(f'  alineadas por origen (0 catastro urbano, 1 rural, 2 complemento): {dict(sorted(por_origen.items()))}')

# ── 2 y 3. ancho y rasante de cada vía ────────────────────────────────────
validas = [i for i, c in enumerate(casas) if not c.is_empty]
arbol_fachadas = STRtree([casas[i] for i in validas])


def densificar(L, paso):
    q = list(L.coords)
    out = [q[0]]
    for a, b in zip(q, q[1:]):
        n = max(1, math.ceil(math.dist(a, b) / paso))
        out += [(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) for t in range(1, n + 1)]
    return np.array(out)


def diferencias(m):
    """Columnas de enteros (un renglón por punto) → lista plana: el primer renglón absoluto y el resto como diferencias."""
    return np.r_[m[:1], np.diff(m, axis=0)].ravel().tolist()


principales = [k for k, (c, _) in enumerate(vias) if c == 0]
arbol_principales = STRtree([vias[k][1] for k in principales])


def otra_calzada(P, N, propia):
    """Distancia, desde cada punto del eje y hacia el lado N, a otra vía principal paralela (la otra calzada); inf si no hay."""
    d = np.full(len(P), np.inf)
    rayos = shapely.linestrings(np.stack([P, P + N * DOBLE_ALCANCE], axis=1))
    ri, li = arbol_principales.query(rayos, predicate='intersects')
    for r, l in zip(ri, li):
        k = principales[l]
        if k == propia:
            continue
        L = vias[k][1]
        corte = rayos[r].intersection(L)
        if corte.is_empty:
            continue
        q = corte if corte.geom_type == 'Point' else min(getattr(corte, 'geoms', [corte]), key=lambda g: g.distance(shapely.points(P[r])))
        dist = shapely.points(P[r]).distance(q)
        if dist < 3:                       # la misma vía partida en otro trazo, no la otra calzada
            continue
        t = L.project(q)
        a, b = L.interpolate(max(0, t - 3)), L.interpolate(min(L.length, t + 3))
        tx, ty = b.x - a.x, b.y - a.y
        # paralela si su rumbo es casi perpendicular al rayo (|cos| < 0,35, unos 20°)
        if abs(tx * N[r, 0] + ty * N[r, 1]) / (math.hypot(tx, ty) or 1) < 0.35:
            d[r] = min(d[r], dist)
    return d


def suavizar_ancho(w, s):
    """Mínimo en una ventana de ±1 punto (tapa los huecos cortos entre casas) y cambio de ancho limitado a TALUD_ANCHO por m."""
    w = np.minimum(w, np.minimum(np.r_[w[1:], w[-1]], np.r_[w[0], w[:-1]]))
    for i in range(1, len(w)):
        w[i] = min(w[i], w[i - 1] + TALUD_ANCHO * (s[i] - s[i - 1]))
    for i in range(len(w) - 2, -1, -1):
        w[i] = min(w[i], w[i + 1] + TALUD_ANCHO * (s[i + 1] - s[i]))
    return w


salida_v, salida_w, alturas = [], [], []
fijas = []                    # filas cuya rasante no se suaviza (puentes y túneles)
rasantes = []                 # (clase, puntos, normal a, medias calzadas, aceras, altura acera a, altura acera b)
angostas = total = 0.0
sobre_antes, sobre_ahora = [0.0], [0.0]
for clase, L in vias:
    paso = PASO_URBANO if len(arbol_fachadas.query(L.buffer(CERCA))) else PASO_RURAL
    P = densificar(L, paso)
    n = len(P)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.hypot(T[:, 0], T[:, 1]), 1e-9)[:, None]
    NA = np.c_[T[:, 1], -T[:, 0]]           # lado a (derecha del sentido del trazado)
    alcance = ALCANCE_FACHADA[clase]
    # distancia a la primera fachada a cada lado
    libre, separador = {}, {}
    propia = len(rasantes)
    for lado, N in (('a', NA), ('b', -NA)):
        rayos = shapely.linestrings(np.stack([P, P + N * alcance], axis=1))
        ri, pi = arbol_fachadas.query(rayos, predicate='intersects')
        d = np.full(n, np.inf)
        if len(ri):
            cortes = shapely.intersection(rayos[ri], np.array([casas[validas[k]] for k in pi], dtype=object))
            dist = shapely.distance(shapely.points(P[ri]), cortes)
            np.minimum.at(d, ri, dist)
        libre[lado] = d
        separador[lado] = otra_calzada(P, N, propia) if clase == 0 else np.full(n, np.inf)
    # doble calzada: con la otra calzada al lado, esta toma la mitad del ancho de una principal y no invade el separador
    doble = np.isfinite(separador['a']) | np.isfinite(separador['b'])
    tope = np.where(doble, MEDIA_DOBLE, ANCHO_VIA[clase] / 2)
    carriles = meta_vias[len(rasantes)][0]
    if carriles:     # OSM dice cuántos carriles tiene: la calzada mide eso, no el ancho fijo de la clase
        tope = np.full(n, min(max(MEDIA_MINIMA[clase], carriles * MEDIA_POR_CARRIL + BERMA), TOPE_CARRILES[clase]))
    # un punto del eje dentro de una construcción (casa atravesada por el eje) no mide fachadas: la casa es la que sobra
    dentro = np.zeros(n, bool)
    di, _ = arbol_fachadas.query(shapely.points(P), predicate='within')
    dentro[di] = True
    W, A, pref, cap = {}, {}, {}, {}
    for lado in ('a', 'b'):
        d = np.where(dentro, np.inf, libre[lado])
        libre[lado] = d
        w = np.clip(d - ANDEN_MINIMO - HOLGURA_FACHADA, MEDIA_MINIMA[clase], tope)
        w = np.minimum(w, np.maximum(MEDIA_MINIMA[clase], separador[lado] / 2 - SEPARADOR))
        cap[lado] = np.maximum(d - HOLGURA_FACHADA, MEDIA_ANGOSTA)       # la calzada no pasa de la fachada
        pref[lado] = w
        # cómo quedaba antes (sin tope en la fachada), solo para la estadística
        sobre_antes[0] += float(np.sum((suavizar_ancho(w.copy(), s) > d - 0.05)[:-1] * np.diff(s)))
    # la calzada no se mete en las casas: cada lado se queda antes de su fachada y, si el eje va corrido hacia uno, el otro toma
    # lo que a este le falta (hasta su propia fachada), para que la vía siga midiendo 2 × MEDIA_MINIMA cuando el hueco lo permite
    wa, wb = np.minimum(pref['a'], cap['a']), np.minimum(pref['b'], cap['b'])
    falta = np.maximum(0, 2 * MEDIA_MINIMA[clase] - wa - wb)
    da = np.minimum(falta, np.maximum(0, np.minimum(tope, cap['a']) - wa)); wa = wa + da; falta = falta - da
    wb = wb + np.minimum(falta, np.maximum(0, np.minimum(tope, cap['b']) - wb))
    for lado, w in (('a', wa), ('b', wb)):
        d = libre[lado]
        w = suavizar_ancho(w, s)
        sobre_ahora[0] += float(np.sum((w > d - 0.05)[:-1] * np.diff(s)))
        a = np.clip(d - HOLGURA_FACHADA, w, w + ANDEN[clase])
        a = np.where(np.isfinite(separador[lado]), w, a)            # hacia el separador no hay acera
        a = np.maximum(suavizar_ancho(a, s), w)
        W[lado], A[lado] = w, a
    total += s[-1]
    angostas += float(np.sum((np.minimum(W['a'], W['b']) < ANCHO_VIA[clase] / 2 - 0.5)[:-1] * np.diff(s)))
    # rasante: centro sobre el terreno del eje, bordes con peralte limitado
    c = suelo(P[:, 0], P[:, 1])
    es_puente = meta_vias[propia][3] in (1, 2) and meta_vias[propia][4] >= 1 and s[-1] >= PUENTE_MIN
    if es_puente:      # el tablero va recto entre los estribos y plano de lado a lado: no sigue el terreno que salva
        c = c[0] + (c[-1] - c[0]) * s / max(s[-1], 1e-6)
        ya, yb = c.copy(), c.copy()
    else:
        ya = c + np.clip(suelo(*(P + NA * W['a'][:, None]).T) - c, -PERALTE * W['a'], PERALTE * W['a'])
        yb = c + np.clip(suelo(*(P - NA * W['b'][:, None]).T) - c, -PERALTE * W['b'], PERALTE * W['b'])
    # se levanta lo justo para que el terreno no atraviese la calzada: cinco puntos del corte y el centro entre puntos
    alza = np.zeros(n)
    for f in (-1, -0.5, 0, 0.5, 1):
        off = np.where(f >= 0, f * W['a'], f * W['b'])
        plano = yb + (ya - yb) * (off + W['b']) / (W['a'] + W['b'])
        alza = np.maximum(alza, suelo(*(P + NA * off[:, None]).T) + EPS - plano)
    if n > 1:
        medio = suelo(*((P[1:] + P[:-1]) / 2).T) + EPS - (ya[1:] + yb[1:] + ya[:-1] + yb[:-1]) / 4
        alza[1:] = np.maximum(alza[1:], medio); alza[:-1] = np.maximum(alza[:-1], medio)
    ya += alza; yb += alza
    # acera: un bordillo sobre la calzada; hacia la fachada sube con el terreno (corte), sin pasar de SUBIDA_ACERA
    yaa = ya + BORDILLO + np.clip(suelo(*(P + NA * A['a'][:, None]).T) + EPS - ya - BORDILLO, 0, SUBIDA_ACERA)
    yab = yb + BORDILLO + np.clip(suelo(*(P - NA * A['b'][:, None]).T) + EPS - yb - BORDILLO, 0, SUBIDA_ACERA)
    salida_v.append(codificar([clase], P.tolist()))
    salida_w.append(diferencias(np.round(np.c_[W['a'], W['b'], A['a'], A['b']] * 10).astype(int)))
    alturas.append(np.c_[ya, yb, yaa, yab])
    fijas.append(bool(es_puente or meta_vias[propia][4] < 0 or n < 3))
    rasantes.append((clase, P, NA, W, A, yaa, yab))
print(f'vías: {total / 1000:.0f} km, {angostas / 1000:.1f} km angostados para caber entre fachadas ({time.time() - t0:.0f} s)')
print(f'  borde de calzada sobre una construcción: {sobre_antes[0] / 1000:.2f} km antes del tope en la fachada, {sobre_ahora[0] / 1000:.2f} km ahora')

# ── 3a. perfil longitudinal: suave, sin bajar nunca del terreno, y una sola cota en cada nudo ──────────────
def estadistica_perfil(Hs):
    g, cambios, tot = [], 0, 0
    for r, H in enumerate(Hs):
        s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(rasantes[r][1], axis=0).T))]
        if len(s_) < 3 or fijas[r]:
            continue
        gr = np.diff(H) / np.maximum(np.diff(s_), 1e-6)
        g += np.abs(gr).tolist()
        cambios += int(np.sum(np.abs(np.diff(gr)) > 0.08)); tot += len(gr) - 1
    g = np.array(g)
    return f'pendiente |g| p50 {np.percentile(g, 50) * 100:.1f} % p95 {np.percentile(g, 95) * 100:.1f} %, quiebres >8 pts {cambios / max(tot, 1) * 100:.1f} %'


centro = [(a[:, 0] + a[:, 1]) / 2 for a in alturas]
print('perfil antes:', estadistica_perfil(centro))
S_perfil = [np.r_[0, np.cumsum(np.hypot(*np.diff(r[1], axis=0).T))] for r in rasantes]
nodos_p = defaultdict(list)
for r, (_c, P_, *_x) in enumerate(rasantes):
    for k, q in enumerate(P_):
        nodos_p[(round(q[0] * 2), round(q[1] * 2))].append((r, k))
nodos_p = {c: l for c, l in nodos_p.items() if len({r for r, _ in l}) > 1}
nodo_h = {c: max(centro[r][k] for r, k in l) for c, l in nodos_p.items()}
fijos_fila = defaultdict(list)
for c, l in nodos_p.items():
    for r, k in l:
        fijos_fila[r].append((k, c))
H_perfil = [h.copy() for h in centro]
for ronda in range(4):
    for r in range(len(rasantes)):
        if fijas[r]:
            continue
        piso = centro[r].copy()
        for k, c in fijos_fila[r]:
            piso[k] = max(piso[k], nodo_h[c])
        H_perfil[r] = envolvente(S_perfil[r], piso, RELLENO_MAX)
    for c, l in nodos_p.items():
        nodo_h[c] = max(H_perfil[r][k] for r, k in l)
for r in range(len(rasantes)):      # cota única en cada nudo: se sube la fila al máximo del nudo y la subida se desvanece en 30 m
    if fijas[r]:
        continue
    for k, c in fijos_fila[r]:
        dif = nodo_h[c] - H_perfil[r][k]
        if dif > 1e-3:
            H_perfil[r] = H_perfil[r] + dif * np.clip(1 - np.abs(S_perfil[r] - S_perfil[r][k]) / 30.0, 0, 1)
desajustes = sorted((max(H_perfil[r][k] for r, k in l) - min(H_perfil[r][k] for r, k in l)) for l in nodos_p.values() if not any(fijas[r] for r, _ in l))
desajuste = desajustes[int(len(desajustes) * 0.99)] if desajustes else 0      # p99: los extremos son puentes, que van rectos entre estribos
relleno = np.concatenate([H_perfil[r] - centro[r] for r in range(len(rasantes)) if not fijas[r]])
print('perfil después:', estadistica_perfil(H_perfil))
print(f'  {len(nodos_p)} nudos con una sola cota (desajuste p99 {desajuste * 100:.0f} cm, máximo {desajustes[-1] * 100:.0f} cm); relleno sobre el terreno: p50 {np.percentile(relleno, 50):.2f} m, p95 {np.percentile(relleno, 95):.2f} m, máx {relleno.max():.1f} m, >2 m en {np.mean(relleno > 2) * 100:.1f} % de los puntos')
for r in range(len(rasantes)):
    if fijas[r]:
        continue
    delta = H_perfil[r] - centro[r]
    alturas[r] = alturas[r] + delta[:, None]
    c_, P_, NA_, W_, A_, yaa_, yab_ = rasantes[r]
    rasantes[r] = (c_, P_, NA_, W_, A_, yaa_ + delta, yab_ + delta)
print(f'({time.time() - t0:.0f} s)')

# ── 3b. pasos a desnivel: los puentes que cruzan otra vía se levantan y sus accesos suben en rampa ───────────
ejes = [LineString(r[1]) for r in rasantes]
arbol_ejes = STRtree(ejes)
levante = [np.zeros(len(r[1])) for r in rasantes]
extremos_pts = [(i, e) for i in range(len(rasantes)) for e in (0, -1)]
arbol_extremos = STRtree([Point(rasantes[i][1][e]) for i, e in extremos_pts])
n_paso = n_rampa = 0
for j, (cj, Pj, *_resto) in enumerate(rasantes):
    mj = meta_vias[j]
    if mj[3] not in (1, 2) or mj[4] < 1 or ejes[j].length < PUENTE_MIN:
        continue
    pasa_sobre = False
    for i in arbol_ejes.query(ejes[j]):
        if i == j or meta_vias[i][4] >= mj[4]:
            continue
        corte = ejes[i].intersection(ejes[j])
        if corte.is_empty:
            continue
        for q in getattr(corte, 'geoms', [corte]):
            if q.geom_type == 'Point' and min(q.distance(Point(Pj[0])), q.distance(Point(Pj[-1]))) > 4:
                pasa_sobre = True
    if not pasa_sobre:
        continue
    n_paso += 1
    levante[j][:] = np.maximum(levante[j], ALTO_PASO)
    for e in (0, -1):
        pt = Pj[e]
        dire = Pj[e] - Pj[e + 1 if e == 0 else e - 1]          # hacia afuera del puente
        dire /= max(np.hypot(*dire), 1e-9)
        actual, dist = j, 0.0
        for _ in range(10):
            mejor = None
            for q in arbol_extremos.query(Point(pt).buffer(3)):
                i, ee = extremos_pts[q]
                if i == actual or i == j:
                    continue
                Pi = rasantes[i][1]
                if len(Pi) < 2:
                    continue
                d = Pi[1] - Pi[0] if ee == 0 else Pi[-2] - Pi[-1]
                cos = float(np.dot(d, dire) / max(np.hypot(*d), 1e-9))
                if cos > 0.5 and (mejor is None or cos > mejor[0]):
                    mejor = (cos, i, ee)
            if not mejor:
                break
            _, i, ee = mejor
            Pi = rasantes[i][1]
            orden = range(len(Pi)) if ee == 0 else range(len(Pi) - 1, -1, -1)
            previo = pt
            for k in orden:
                dist += float(np.hypot(*(Pi[k] - previo))); previo = Pi[k]
                if dist >= RAMPA:
                    break
                levante[i][k] = max(levante[i][k], ALTO_PASO * (1 - dist / RAMPA))
            n_rampa += 1
            if dist >= RAMPA:
                break
            pt, actual = previo, i
            dire = Pi[-1] - Pi[-2] if ee == 0 else Pi[0] - Pi[1]
            dire = dire / max(np.hypot(*dire), 1e-9)
salida_y = []
for r, a in enumerate(alturas):
    a2 = a + levante[r][:, None]
    salida_y.append(diferencias(np.round(a2 * 100).astype(int)))
print(f'pasos a desnivel: {n_paso} puentes sobre otra vía, {n_rampa} tramos de rampa ({time.time() - t0:.0f} s)')

# ── 4. piso de cada casa: el nivel de la acera frente a ella ──────────────
pisos = [None] * len(casas)
con_piso = 0
for i in validas:
    p = casas[i]
    if p.area > AREA_MAX_PISO:
        continue
    mejor = None
    for j in arbol_ejes.query(p.buffer(FRENTE[0])):
        d = ejes[j].distance(p)
        clase = rasantes[j][0]
        if d <= FRENTE[clase] and (mejor is None or d < mejor[0]):
            mejor = (d, j)
    if not mejor:
        continue
    clase, P, NA, W, A, yaa, yab = rasantes[mejor[1]]
    a, _ = nearest_points(ejes[mejor[1]], p)
    k = int(np.argmin(np.hypot(P[:, 0] - a.x, P[:, 1] - a.y)))
    lado_a = (p.centroid.x - P[k, 0]) * NA[k, 0] + (p.centroid.y - P[k, 1]) * NA[k, 1] >= 0
    acera, alto = (A['a'][k], yaa[k]) if lado_a else (A['b'][k], yab[k])
    if mejor[0] > acera + 4:     # entre la acera y la casa hay más que un antejardín: no da a la vía
        continue
    pisos[i] = int(round((alto + 0.05) * 100))
    con_piso += 1
print(f'pisos: {con_piso} casas con la puerta al nivel de su acera ({time.time() - t0:.0f} s)')

# ── salidas ──────────────────────────────────────────────────────────────
rasante = {'k': K, 'v': salida_v, 'w': salida_w, 'y': salida_y,
           'm': [[m[3], m[4], m[0], m[1], m[2], m[5], m[7], m[8]] for m in meta_vias],     # puente, capa, carriles, sentido, superficie, vmax, andén, tipo
           'l': [round(float(l.max()) * 100) for l in levante]}                           # cm que sube cada vía sobre su terreno por paso a desnivel
(DATOS / f'rasante-{MUNICIPIO}.json').write_text(json.dumps(rasante, separators=(',', ':')), encoding='utf-8')
e_nuevo = []
for i, e in enumerate(cat['e']):
    p = casas[i]
    if p.is_empty or p.geom_type != 'Polygon':
        e_nuevo.append(e)
        continue
    pts = list(p.exterior.coords)[:-1]
    e_nuevo.append(codificar([e[0]], pts))
asentado = {**cat, 'k': K, 'e': e_nuevo, 'n': pisos}
(DATOS / f'catastro-asentado-{MUNICIPIO}.json').write_text(json.dumps(asentado, separators=(',', ':')), encoding='utf-8')
dir_conf = RAIZ / 'insumos/asentamiento'
dir_conf.mkdir(parents=True, exist_ok=True)
feats = [{'type': 'Feature', 'properties': {'indice': i, 'origen': origen[i], 'pisos': cat['p'][i]},
          'geometry': {'type': 'Polygon', 'coordinates': [[[x / M_LON + OESTE, y / M_LAT + SUR] for x, y in casas[i].exterior.coords]]}}
         for i in conflictos if casas[i].geom_type == 'Polygon']
(dir_conf / f'conflictos-{MUNICIPIO}.geojson').write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, ensure_ascii=False), encoding='utf-8')
for nombre in (f'rasante-{MUNICIPIO}.json', f'catastro-asentado-{MUNICIPIO}.json'):
    print(f'  {nombre}: {(DATOS / nombre).stat().st_size / 1e6:.1f} MB')
print(f'listo en {time.time() - t0:.0f} s')
