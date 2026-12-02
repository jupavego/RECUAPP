"""Nivela el relieve del mapa 3D bajo las losas de los equipamientos (corte y relleno con talud suave).

Antes cada losa se apoyaba en el punto MÁS ALTO de su huella y dejaba un podio de pared vertical (hasta 12 m en el parqueadero de
camperos del centro) con las calles al pie. Ahora la huella aplana su terreno, como el "stamp / flatten" de Unity Terrain Tools o
Unreal Landscape: se lleva el relieve a la mediana de la huella y se mezcla de vuelta al natural con un talud de pendiente ~1:2,5.

Entradas:  insumos/asentamiento/plataformas-49.json  (huellas volcadas del mapa en vivo; ver "nota" en el archivo)
           insumos/asentamiento/relieve-49-natural.json  (copia del relieve sin nivelar; se crea sola la primera vez)
Salida:    public/data/mapa3d/relieve-49.json  (mismo formato; el mapa y asentar_vias_edificios.py lo leen tal cual)

Orden de la cadena: generar_relieve.py (si se regenera, borrar la copia natural) -> ESTE -> asentar_vias_edificios.py -> ordenar_viviendas.py
-> generar_cercas.py -> pisos. Es idempotente: parte siempre del relieve natural.

Opcional: CORREDORES=1 aplana además el terreno a lo largo de las vías principales (ver tallar_corredores.py, que es el camino normal).

Perillas: MARGEN (m de terreno plano alrededor de la huella; con celdas de ~25 m hace falta ~1 celda para que la losa quede sobre
nodos ya nivelados), PENDIENTE_TALUD (m de talud por cada m de corte o relleno), TALUD_MIN, DESNIVEL_MIN (no se toca lo casi plano).
"""
import base64, json, math, os, shutil
from pathlib import Path
import numpy as np

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / 'public/data/mapa3d'
ASENT = RAIZ / 'insumos/asentamiento'
MUNICIPIO = 49
MARGEN = 15.0
PENDIENTE_TALUD = 2.5
TALUD_MIN = 20.0
HUECO_GRUPO = 10.0         # losas a menos de esto una de otra (borde circunscrito) comparten cota si sus cotas son parecidas
DIF_GRUPO = 12.0            # m reales de diferencia de cota máxima para compartir plataforma
DESNIVEL_MIN = 0.8          # m reales entre el punto más alto y el más bajo de la huella
# Corredores de vías: opcional (CORREDORES=1). Lo normal es tallarlos con scripts/tallar_corredores.py, que parte de la rasante y puede bajar del
# terreno; este es el aplanado simple de la primera versión (anula la pendiente transversal en CORREDOR_PLANO m a cada lado del eje).
CORREDORES = os.environ.get('CORREDORES') == '1'
CORREDOR_PLANO = 25.0       # m a cada lado del eje de una vía principal donde se anula la pendiente transversal (≈ una celda de la malla)
CORREDOR_TALUD = 25.0       # m de mezcla de vuelta al terreno natural
CORREDOR_MAX = 10.0         # m máximos de corte o relleno por nodo
CORREDOR_SUAVE = 5          # muestras (de 8 m) a cada lado para promediar la cota longitudinal del eje
EXAGERACION = 1.6           # solo para informar en las mismas unidades que ve el mapa

natural = ASENT / f'relieve-{MUNICIPIO}-natural.json'
destino = DATOS / f'relieve-{MUNICIPIO}.json'
if not natural.exists():
    shutil.copyfile(destino, natural)
rel = json.loads(natural.read_text(encoding='utf-8'))
O, S, E, N = rel['bbox']
NX, NY = rel['nx'], rel['ny']
H0 = np.frombuffer(base64.b64decode(rel['dm']), dtype='<i2').astype(np.float64).reshape(NY, NX) / 10   # m absolutos

# mismo origen y escala que el mapa (mapa3d.component: lon0, lat0, mLon, mLat)
LON0, LAT0 = (O + E) / 2, (S + N) / 2
M_LON, M_LAT = 111320 * math.cos(math.radians(LAT0)), 110574
cols = (O + np.arange(NX) * (E - O) / (NX - 1) - LON0) * M_LON                # x (este)
filas = (LAT0 - (N - np.arange(NY) * (N - S) / (NY - 1))) * M_LAT              # z (sur)
GX, GZ = np.meshgrid(cols, filas)


def muestrear(h, x, z):
    """Altura bilineal en metros locales."""
    fx = np.clip((x - cols[0]) / (cols[1] - cols[0]), 0, NX - 1.001)
    fz = np.clip((z - filas[0]) / (filas[1] - filas[0]), 0, NY - 1.001)
    x0, z0 = int(fx), int(fz)
    tx, tz = fx - x0, fz - z0
    return (h[z0, x0] * (1 - tx) * (1 - tz) + h[z0, x0 + 1] * tx * (1 - tz)
            + h[z0 + 1, x0] * (1 - tx) * tz + h[z0 + 1, x0 + 1] * tx * tz)


class Sitio:
    def __init__(self, lon, lat, yaw, lw, ld, nombre):
        self.nombre, self.lw, self.ld = nombre, lw, ld
        self.x, self.z = (lon - LON0) * M_LON, (LAT0 - lat) * M_LAT
        self.circulo = yaw is None
        self.yaw = yaw or 0.0
        self.R = math.hypot(lw, ld) / 2
        self.cos, self.sin = math.cos(self.yaw), math.sin(self.yaw)

    def puntos(self):
        """Cuadrícula de 5 × 5 como en construirEquipamientos (en un círculo, la del cuadrado circunscrito)."""
        a, b = (self.R, self.R) if self.circulo else (self.lw / 2, self.ld / 2)
        for i in range(-2, 3):
            for j in range(-2, 3):
                u, v = i / 2 * a, j / 2 * b
                yield self.x + u * self.cos + v * self.sin, self.z - u * self.sin + v * self.cos

    def distancia(self, X, Z):
        """Distancia (m) de cada punto a la huella; 0 dentro."""
        dx, dz = X - self.x, Z - self.z
        u, v = dx * self.cos - dz * self.sin, dx * self.sin + dz * self.cos
        if self.circulo:
            return np.maximum(np.hypot(u, v) - self.R, 0)
        return np.hypot(np.maximum(np.abs(u) - self.lw / 2, 0), np.maximum(np.abs(v) - self.ld / 2, 0))


def suave(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# ── 1. corredores de las vías principales (como las "splines" de paisaje de Unreal): la calzada se asentaba en el borde más alto de su sección
# (se levanta para que el terreno no la atraviese) y en una ladera quedaba sobre un terraplén de hasta 14 m. Ahora el terreno del corredor
# pierde su pendiente transversal y la calzada baja a su nivel. Se saltan puentes, viaductos, túneles y vías a otra capa.
if CORREDORES:
    via_d = json.loads((DATOS / f'vias-{MUNICIPIO}.json').read_text(encoding='utf-8'))
    via_m = json.loads((DATOS / f'vias-meta-{MUNICIPIO}.json').read_text(encoding='utf-8'))['v']
    KV = via_d['k']
    PASO_G, PASO_E = cols[1] - cols[0], 8.0
    dmin = np.full(H0.shape, np.inf)
    lev = np.zeros(H0.shape)
    n_corr, km_corr = 0, 0.0
    R_NODOS = int((CORREDOR_PLANO + CORREDOR_TALUD) / PASO_G) + 1
    for v, m in zip(via_d['v'], via_m):
        if v[0] != 0 or m[3] >= 1 or m[4] != 0:
            continue
        a = np.array(v[1:], dtype=float)
        px = (np.cumsum(a[0::2]) / KV - LON0) * M_LON
        pz = (LAT0 - np.cumsum(a[1::2]) / KV) * M_LAT
        if len(px) < 2:
            continue
        seg = np.hypot(np.diff(px), np.diff(pz))
        s_acum = np.r_[0, np.cumsum(seg)]
        if s_acum[-1] < 30:
            continue
        ss = np.arange(0, s_acum[-1], PASO_E)
        qx, qz = np.interp(ss, s_acum, px), np.interp(ss, s_acum, pz)
        tq = np.array([muestrear(H0, x, z) for x, z in zip(qx, qz)])
        k_ = CORREDOR_SUAVE
        pad = np.r_[np.full(k_, tq[0]), tq, np.full(k_, tq[-1])]
        nivel = np.convolve(pad, np.ones(2 * k_ + 1) / (2 * k_ + 1), mode='valid')
        n_corr += 1
        km_corr += s_acum[-1] / 1000
        for x, z, nv in zip(qx, qz, nivel):
            c0, r0 = int(round((x - cols[0]) / PASO_G)), int(round((z - filas[0]) / (filas[1] - filas[0])))
            ca, cb, ra, rb = max(c0 - R_NODOS, 0), min(c0 + R_NODOS + 1, NX), max(r0 - R_NODOS, 0), min(r0 + R_NODOS + 1, NY)
            dd = np.hypot(GX[ra:rb, ca:cb] - x, GZ[ra:rb, ca:cb] - z)
            mejor = dd < dmin[ra:rb, ca:cb]
            dmin[ra:rb, ca:cb] = np.where(mejor, dd, dmin[ra:rb, ca:cb])
            lev[ra:rb, ca:cb] = np.where(mejor, nv, lev[ra:rb, ca:cb])
    w_c = np.where(dmin <= CORREDOR_PLANO, 1.0, 1.0 - suave((dmin - CORREDOR_PLANO) / CORREDOR_TALUD))
    w_c = np.where(np.isfinite(dmin), w_c, 0.0)
    delta = np.clip((lev - H0) * w_c, -CORREDOR_MAX, CORREDOR_MAX)
    H_via = np.maximum(H0 + delta, rel['min'])
    print(f'corredores: {n_corr} vías principales, {km_corr:.0f} km; nodos cambiados {int((np.abs(H_via - H0) > 0.05).sum())}; corte máx {float((H0 - H_via).max()):.1f} m, relleno máx {float((H_via - H0).max()):.1f} m')
    H0 = H_via


sitios = [Sitio(*r) for r in json.loads((ASENT / f'plataformas-{MUNICIPIO}.json').read_text(encoding='utf-8'))['p']]
activos = []
for s in sitios:
    hs = np.array([muestrear(H0, x, z) for x, z in s.puntos()])
    s.antes = hs.max() - hs.min()
    if s.antes < DESNIVEL_MIN:
        continue
    s.cota = float(np.median(hs))
    s.dev = float(np.abs(hs - s.cota).max())
    s.talud = max(TALUD_MIN, PENDIENTE_TALUD * s.dev)
    activos.append(s)

# las losas vecinas de una misma manzana (plaza, parque, central, parqueaderos) comparten plataforma: si no, cada una promedia con la de al
# lado y el sitio queda a medias entre dos niveles
padre = list(range(len(activos)))
def raiz(i):
    while padre[i] != i:
        padre[i] = padre[padre[i]]
        i = padre[i]
    return i
for i, a in enumerate(activos):
    for j in range(i + 1, len(activos)):
        b = activos[j]
        if math.hypot(a.x - b.x, a.z - b.z) < a.R + b.R + HUECO_GRUPO and abs(a.cota - b.cota) < DIF_GRUPO:
            padre[raiz(j)] = raiz(i)
grupos = {}
for i, s in enumerate(activos):
    grupos.setdefault(raiz(i), []).append(s)
for g in grupos.values():
    cota_g = float(np.median([c for s in g for c in [s.cota] * max(1, int(s.lw * s.ld / 400))]))
    for s in g:
        s.cota = cota_g
        s.talud = max(s.talud, TALUD_MIN)
print(f'{len(grupos)} plataformas para {len(activos)} huellas; compartidas: ' + '; '.join(' + '.join(s.nombre[:18] for s in g) for g in grupos.values() if len(g) > 1))

# W = máximo de los pesos de cada sitio; cota = promedio ponderado de las cotas de los sitios que tocan el nodo
W = np.zeros_like(H0)
num = np.zeros_like(H0)
den = np.zeros_like(H0)
for s in activos:
    d = s.distancia(GX, GZ)
    w = np.where(d <= MARGEN, 1.0, 1.0 - suave((d - MARGEN) / s.talud))
    w = np.where(d >= MARGEN + s.talud, 0.0, w)
    W = np.maximum(W, w)
    wc = w ** 3 + np.where(d <= 0, 100.0, 0.0)      # dentro de su huella manda su propia cota; entre vecinas se promedia
    wc = np.where(w > 0, wc, 0.0)
    num += wc * s.cota
    den += wc
cota = np.divide(num, den, out=H0.copy(), where=den > 0)
H1 = H0 * (1 - W) + cota * W
H1 = np.maximum(H1, rel['min'])

print(f'{len(activos)} de {len(sitios)} huellas con desnivel >= {DESNIVEL_MIN} m; nodos cambiados: {int((np.abs(H1 - H0) > 0.05).sum())}; '
      f'corte máx {float((H0 - H1).max()):.1f} m, relleno máx {float((H1 - H0).max()):.1f} m')
print(f'{"sitio":44s} {"antes":>6s} {"después":>8s}   (desnivel en la huella, m en pantalla = reales × {EXAGERACION})')
filas_inf = []
for s in activos:
    hs = np.array([muestrear(H1, x, z) for x, z in s.puntos()])
    filas_inf.append((s.antes * EXAGERACION, (hs.max() - hs.min()) * EXAGERACION, s.nombre))
for a, d, n in sorted(filas_inf, reverse=True):
    print(f'{n[:44]:44s} {a:6.1f} {d:8.1f}')
peores = sorted(filas_inf, key=lambda f: -f[1])[:5]
print('quedan con más desnivel:', ', '.join(f'{n[:28]} {d:.1f}' for _, d, n in peores))

dm = np.round(H1 * 10).astype('<i2')
rel['max'] = float(max(rel['max'], H1.max()))
rel['dm'] = base64.b64encode(dm.tobytes()).decode()
destino.write_text(json.dumps(rel), encoding='utf-8')
print(f'escrito {destino.name}: {destino.stat().st_size / 1024:.0f} KB')
