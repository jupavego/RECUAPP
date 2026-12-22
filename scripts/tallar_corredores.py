"""Talla el relieve del mapa 3D a lo largo de las vías (corte y relleno) para que el terreno acompañe una rasante suave.

El relieve viene en celdas de ~25 m y las calles miden 7 a 18 m: no se puede excavar una calle sin tocar la celda entera. Por eso
no se aplana una franja, sino que se resuelve, por mínimos cuadrados, la altura de los nodos de la malla que rodean cada vía
para que el relieve (interpolado como lo hace el mapa) pase por la rasante libre de la vía, con el menor cambio posible.

Pasos:
  1. Cada vía de rasante-<id>.json (el trazado ya cerrado en T y redondeado por asentar_vias_edificios.py) se muestrea cada 4 m
     sobre el relieve base y se le calcula una rasante libre: el perfil del terreno suavizado (gaussiana de SIGMA m). A diferencia
     de la rasante de asentar_vias_edificios.py, esta SÍ puede bajar del terreno: lo que sobra se corta del relieve.
  2. En cada nudo (extremos de vía y vértices compartidos) las vías que llegan toman una sola cota (el promedio) y el ajuste se
     desvanece en TAPER m.
  3. Mínimos cuadrados sobre los nodos del relieve a menos de dos celdas de una vía: ecuaciones de paso por la rasante (peso 1),
     de poco cambio (LAMBDA) y de cambio suave entre vecinos (MU, el talud).
  Se saltan los puentes, viaductos, túneles y las vías que suben a un paso a desnivel: no se apoyan en el terreno.

Entradas:  public/data/mapa3d/relieve-<id>.json y rasante-<id>.json
Salida:    public/data/mapa3d/relieve-<id>.json (con "corredores": true)
           insumos/asentamiento/relieve-<id>-sin-corredores.json (el relieve de antes, para volver a correr sin acumular cortes)

Idempotente: si el relieve ya trae "corredores", parte de la copia sin tallar. Si se vuelve a correr nivelar_plataformas.py (que
reescribe el relieve sin la marca), la copia se renueva sola.

Orden:   nivelar_plataformas.py -> asentar_vias_edificios.py (genera el trazado) -> ESTE -> asentar_vias_edificios.py otra vez
Uso:     python -I scripts/tallar_corredores.py [id_municipio]      (un solo proceso, < 1 GB)
Requiere: numpy, scipy
"""
import base64, json, math, shutil, sys, time
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix, vstack, identity, csr_matrix
from scipy.sparse.linalg import lsqr

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
ASENT = RAIZ / 'insumos/asentamiento'
PASO = 4.0            # m entre muestras del eje
SIGMA = 30.0          # m, suavizado de la rasante libre
CAMBIO_MAX = 7.0      # m: lo más que la rasante libre se aparta del terreno
TAPER = 30.0          # m en que se reparte el ajuste de un nudo
ANILLOS = 2           # celdas alrededor de una vía en que el relieve puede cambiar
LAMBDA = 0.03         # peso de «no cambiar»
MU = 0.5              # peso de la suavidad entre nodos vecinos (talud)

t0 = time.time()
destino = DATOS / f'relieve-{MUNICIPIO}.json'
base_copia = ASENT / f'relieve-{MUNICIPIO}-sin-corredores.json'
actual = json.loads(destino.read_text(encoding='utf-8'))
if actual.get('corredores'):
    if not base_copia.exists():
        sys.exit('El relieve ya está tallado y falta la copia sin tallar: no se puede volver a correr sin acumular cortes')
    rel = json.loads(base_copia.read_text(encoding='utf-8'))
else:
    ASENT.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(destino, base_copia)
    rel = actual
OESTE, SUR, ESTE, NORTE = rel['bbox']
NX, NY, MINIMO = rel['nx'], rel['ny'], rel['min']
M_LON, M_LAT = 111320 * math.cos(math.radians((SUR + NORTE) / 2)), 110574
H0 = np.frombuffer(base64.b64decode(rel['dm']), dtype='<i2').astype(np.float64).reshape(NY, NX) / 10   # m absolutos


def a_malla(x, y):
    fx = np.clip((x / M_LON) / (ESTE - OESTE), 0, 1) * (NX - 1)
    fy = np.clip((NORTE - SUR - y / M_LAT) / (NORTE - SUR), 0, 1) * (NY - 1)
    x0 = np.minimum(np.floor(fx).astype(int), NX - 2); y0 = np.minimum(np.floor(fy).astype(int), NY - 2)
    return x0, y0, fx - x0, fy - y0


def bilineal(h, x, y):
    x0, y0, tx, ty = a_malla(x, y)
    return h[y0, x0] * (1 - tx) * (1 - ty) + h[y0, x0 + 1] * tx * (1 - ty) + h[y0 + 1, x0] * (1 - tx) * ty + h[y0 + 1, x0 + 1] * tx * ty


# ── 1. muestras de cada vía ───────────────────────────────────────────────
ras = json.loads((DATOS / f'rasante-{MUNICIPIO}.json').read_text(encoding='utf-8'))
filas = []
for v, m, lev in zip(ras['v'], ras['m'], ras['l']):
    x, y, P = v[1], v[2], []
    P.append((x, y))
    for i in range(3, len(v) - 1, 2):
        x += v[i]; y += v[i + 1]
        P.append((x, y))
    P = np.array([((a / ras['k'] - OESTE) * M_LON, (b / ras['k'] - SUR) * M_LAT) for a, b in P])
    elevada = (m[0] in (1, 2) and m[1] >= 1) or m[1] < 0 or lev > 30
    filas.append((P, elevada))
cuenta = defaultdict(int)
for P, _ in filas:
    for q in set((round(a * 2), round(b * 2)) for a, b in P):
        cuenta[q] += 1

S, MUESTRAS, NAT, FIJO, NODOS = [], [], [], [], defaultdict(list)
for r, (P, elevada) in enumerate(filas):
    if elevada or len(P) < 2:
        S.append(None); MUESTRAS.append(None); NAT.append(None); continue
    s_v = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    if s_v[-1] < 2:
        S.append(None); MUESTRAS.append(None); NAT.append(None); continue
    s = np.unique(np.r_[np.arange(0, s_v[-1], PASO), s_v[-1]])
    Q = np.c_[np.interp(s, s_v, P[:, 0]), np.interp(s, s_v, P[:, 1])]
    S.append(s); MUESTRAS.append(Q); NAT.append(bilineal(H0, Q[:, 0], Q[:, 1]))
    for k, p in enumerate(P):
        if k in (0, len(P) - 1) or cuenta[(round(p[0] * 2), round(p[1] * 2))] > 1:
            j = int(np.argmin(np.abs(s - s_v[k])))
            NODOS[(round(p[0] * 2), round(p[1] * 2))].append((r, j))
print(f'{sum(m is not None for m in MUESTRAS)} vías a tallar de {len(filas)}, {sum(len(m) for m in MUESTRAS if m is not None)} muestras ({time.time() - t0:.0f} s)')

# ── rasante libre: terreno suavizado, una cota por nudo ───────────────────
malla_s = lambda s: np.arange(0, s[-1] + 2.0, 2.0)


def suavizar(s, h):
    g = malla_s(s)
    m = np.interp(g, s, h)
    sg = SIGMA / 2.0
    ker = np.exp(-0.5 * (np.arange(-int(3 * sg) - 1, int(3 * sg) + 2) / sg) ** 2)
    ker /= ker.sum()
    mitad = len(ker) // 2
    m = np.convolve(np.pad(m, mitad, mode='edge'), ker, mode='valid')
    return np.interp(s, g, m)


LIBRE = [None if n is None else np.clip(suavizar(S[r], n), n - CAMBIO_MAX, n + CAMBIO_MAX) for r, n in enumerate(NAT)]
nodos_ok = {c: l for c, l in NODOS.items() if len({r for r, _ in l if LIBRE[r] is not None}) > 1}
for c, l in nodos_ok.items():
    l = [(r, j) for r, j in l if LIBRE[r] is not None]
    meta = float(np.mean([LIBRE[r][j] for r, j in l]))
    for r, j in l:
        dif = meta - LIBRE[r][j]
        LIBRE[r] = LIBRE[r] + dif * np.clip(1 - np.abs(S[r] - S[r][j]) / TAPER, 0, 1)
print(f'{len(nodos_ok)} nudos con una sola cota ({time.time() - t0:.0f} s)')

# ── 3. mínimos cuadrados sobre los nodos de la malla ──────────────────────
X = np.concatenate([m[:, 0] for m in MUESTRAS if m is not None])
Y = np.concatenate([m[:, 1] for m in MUESTRAS if m is not None])
META = np.concatenate([l for l in LIBRE if l is not None])
x0, y0, tx, ty = a_malla(X, Y)
tocados = np.zeros((NY, NX), bool)
for dy in (0, 1):
    for dx in (0, 1):
        tocados[y0 + dy, x0 + dx] = True
for _ in range(ANILLOS):
    t2 = tocados.copy()
    t2[1:, :] |= tocados[:-1, :]; t2[:-1, :] |= tocados[1:, :]; t2[:, 1:] |= tocados[:, :-1]; t2[:, :-1] |= tocados[:, 1:]
    tocados = t2
idx = -np.ones((NY, NX), dtype=np.int64)
ys, xs = np.nonzero(tocados)
idx[ys, xs] = np.arange(len(ys))
N = len(ys)
filas_m, cols_m, vals_m = [], [], []
n_m = len(X)
for dy, dx, w in ((0, 0, (1 - tx) * (1 - ty)), (0, 1, tx * (1 - ty)), (1, 0, (1 - tx) * ty), (1, 1, tx * ty)):
    filas_m.append(np.arange(n_m)); cols_m.append(idx[y0 + dy, x0 + dx]); vals_m.append(w)
B = coo_matrix((np.concatenate(vals_m), (np.concatenate(filas_m), np.concatenate(cols_m))), shape=(n_m, N)).tocsr()
rhs_datos = META - B @ H0[ys, xs]
# suavidad: d_i - promedio de sus 4 vecinos (los de fuera del conjunto cambian 0)
vec = []
for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
    yy, xx = np.clip(ys + dy, 0, NY - 1), np.clip(xs + dx, 0, NX - 1)
    j = idx[yy, xx]
    vec.append(coo_matrix((np.full(N, 0.25)[j >= 0], (np.arange(N)[j >= 0], j[j >= 0])), shape=(N, N)))
L = identity(N, format='csr') - sum(vec).tocsr()
A = vstack([B, LAMBDA * identity(N, format='csr'), MU * L]).tocsr()
b = np.r_[rhs_datos, np.zeros(N), np.zeros(N)]
print(f'{N} nodos libres, {n_m} ecuaciones de paso ({time.time() - t0:.0f} s)')
d = lsqr(A, b, atol=1e-7, btol=1e-7, iter_lim=600)[0]
H1 = H0.copy()
H1[ys, xs] = np.maximum(H0[ys, xs] + d, MINIMO)
res = META - bilineal(H1, X, Y)
res0 = META - bilineal(H0, X, Y)
cambio = np.abs(H1 - H0)
print(f'ajuste a la rasante libre: error mediano {np.median(np.abs(res0)):.2f} m a {np.median(np.abs(res)):.2f} m; p95 {np.percentile(np.abs(res0), 95):.2f} a {np.percentile(np.abs(res), 95):.2f} m')
print(f'nodos cambiados: {int((cambio > 0.3).sum())}; |cambio| p50 {np.percentile(cambio[tocados], 50):.2f} m, p95 {np.percentile(cambio[tocados], 95):.2f} m, máx {cambio.max():.1f} m ({time.time() - t0:.0f} s)')

dm = np.round(H1 * 10).astype('<i2')
rel['max'] = float(max(rel['max'], H1.max()))
rel['dm'] = base64.b64encode(dm.tobytes()).decode()
rel['corredores'] = True
destino.write_text(json.dumps(rel), encoding='utf-8')
print(f'listo en {time.time() - t0:.0f} s')
