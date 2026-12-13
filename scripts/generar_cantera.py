"""Excava la cantera de Girardota (junto a la Planta Corona, Autopista Norte km 25) en el mapa 3D: bancos escalonados.

El relieve del mapa es una malla de 25 m (AWS Terrain, ~30 m reales): ahi la cantera es una mancha casi plana (1337-1345 m, con
algunos nodos hundidos). Un banco de cantera mide ~7 m de alto y 2-3 m de talud, asi que no cabe en esa malla. Este script
genera un PARCHE fino (celdas de 2,5 m) que reemplaza al terreno dentro de un rectangulo alineado con la malla; el mapa lo lee
de public/data/mapa3d/cantera-49.json y lo dibuja en lugar de esas celdas (ver utils/cantera.ts).

Lo que se guarda no es la altura sino el DESNIVEL (dm) respecto a la malla base interpolada: asi el parche empalma exacto con
el terreno en el borde del rectangulo (desnivel 0) y sigue cualquier nivelacion posterior de la malla.

Fuente de la forma: trazado propio del equipo (2026-12-02) sobre una plantilla de pixeles de 2,14 m cuyo pixel (719, 407) es el
punto 6.3858144, -75.4449105. Contrastado en T3 (2026-12-13) con Copernicus Sentinel-2: los contornos coinciden con la cantera de
2019-2020 (recorte y lamina en entregables/linea-base-mapas/t3-referencias/); en el mosaico 2025-2026 la cantera ya cambio (lago
mas pequeno al sureste, acopio gris al centro-este). La forma se conserva por decision del usuario. La PROFUNDIDAD NO SE VE en una foto cenital: 3 bancos de 7 m (21 m) y un lago 7 m mas hondo son supuestos de
cantera de agregados en llanura aluvial (la malla base ya marca el hundimiento en el lago y el borde oeste del foso).

Orden de la cadena: generar_relieve.py -> nivelar_plataformas.py -> ESTE -> asentar_vias_edificios.py (la rasante no cambia: las
vias y las casas quedan fuera del foso, que se aparta de ellas). Es idempotente.
"""
import base64, json, math
from pathlib import Path
import numpy as np
from matplotlib.path import Path as Poli
from scipy import ndimage

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / 'public/data/mapa3d'
MUNICIPIO = 49

# --- calibracion de la plantilla ----------------------------------------------------------------------------------------
CX, CY = -75.4449105, 6.3858144
PX0, PY0, M_PX = 719.0, 407.0, 2.14
ML, MA = 110640.0, 110700.0           # m por grado de lon / lat (mismos que el mapa de la skill fijar-sitio-mapa3d)


def a_lonlat(px, py):
    return CX + (px - PX0) * M_PX / ML, CY - (py - PY0) * M_PX / MA


# --- contornos (pixeles de la plantilla) --------------------------------------------------------------------------------
# Foso principal: el domo gris y el lago turquesa al suroeste.
FOSO = [(645, 425), (672, 408), (705, 405), (735, 418), (752, 445), (756, 480), (745, 505), (715, 520), (700, 545), (695, 575),
        (675, 597), (645, 598), (622, 585), (620, 550), (632, 520), (642, 495), (640, 455)]
LAGO = [(632, 527), (655, 521), (678, 523), (690, 537), (692, 560), (680, 585), (660, 592), (640, 588), (628, 570), (625, 545)]
# Corte somero del noreste (zona gris claro con acopios) y plataforma beige del oeste.
CORTE_NE = [(748, 398), (790, 388), (832, 394), (838, 430), (834, 468), (800, 478), (768, 470), (748, 440)]
PLATAFORMA_O = [(592, 448), (630, 446), (640, 472), (640, 520), (631, 562), (626, 600), (601, 604), (589, 580), (591, 520), (593, 482)]
# Rampa de acarreo: baja pegada a la pared este del foso hasta el fondo.
RAMPA = [(754, 452), (756, 484), (746, 508), (722, 522), (700, 514), (690, 498)]

BANCO_ALTO = 7.0        # m reales por banco
BANCO_ANCHO = 14.0      # m de berma (horizontal) entre taludes
TALUD = 2.6             # m horizontales de cada talud (pendiente ~70 grados)
CELDA = 2.5             # m del parche
F = 10                  # celdas del parche por celda de la malla base (25 m)
MARGEN_M = 45.0         # m de terreno natural que rodean los contornos
HUELLA_LIBRE = 6.0      # m: lo excavado se aparta al menos esto de una casa o una via...
HUELLA_SUAVE = 16.0     # ... y llega a su profundidad plena a esta distancia
EXAGERACION = 1.6

# --- relieve base -------------------------------------------------------------------------------------------------------
rel = json.loads((DATOS / f'relieve-{MUNICIPIO}.json').read_text(encoding='utf-8'))
O, S, E, N = rel['bbox']
NX, NY = rel['nx'], rel['ny']
H0 = np.frombuffer(base64.b64decode(rel['dm']), dtype='<i2').astype(np.float64).reshape(NY, NX) / 10
DX = (E - O) / (NX - 1)          # grados por celda
DY = (N - S) / (NY - 1)


def base_en(lon, lat):
    """Misma interpolacion bilineal que alturaEn() del mapa (m absolutos)."""
    fx = np.clip((lon - O) / (E - O), 0, 1) * (NX - 1)
    fy = np.clip((N - lat) / (N - S), 0, 1) * (NY - 1)
    x0 = np.minimum(np.floor(fx).astype(int), NX - 2)
    y0 = np.minimum(np.floor(fy).astype(int), NY - 2)
    tx, ty = fx - x0, fy - y0
    return (H0[y0, x0] * (1 - tx) * (1 - ty) + H0[y0, x0 + 1] * tx * (1 - ty)
            + H0[y0 + 1, x0] * (1 - tx) * ty + H0[y0 + 1, x0 + 1] * tx * ty)


# --- rectangulo del parche, alineado con la malla y con indices pares -----------------------------------------------------
todos = FOSO + LAGO + CORTE_NE + PLATAFORMA_O + RAMPA
ll = [a_lonlat(*p) for p in todos]
lon_min, lon_max = min(p[0] for p in ll) - MARGEN_M / ML, max(p[0] for p in ll) + MARGEN_M / ML
lat_min, lat_max = min(p[1] for p in ll) - MARGEN_M / MA, max(p[1] for p in ll) + MARGEN_M / MA
i0 = int(math.floor((lon_min - O) / DX) // 2 * 2)
i1 = int(math.ceil((lon_max - O) / DX) // 2 * 2 + (2 if math.ceil((lon_max - O) / DX) % 2 else 0))
j0 = int(math.floor((N - lat_max) / DY) // 2 * 2)
j1 = int(math.ceil((N - lat_min) / DY) // 2 * 2 + (2 if math.ceil((N - lat_min) / DY) % 2 else 0))
NXP, NYP = (i1 - i0) * F + 1, (j1 - j0) * F + 1
lon_n = O + (i0 + np.arange(NXP) / F) * DX
lat_n = N - (j0 + np.arange(NYP) / F) * DY
LON, LAT = np.meshgrid(lon_n, lat_n)
X = (LON - CX) * ML                    # m al este del centro de la plantilla
Z = (CY - LAT) * MA                    # m al sur
nat = base_en(LON, LAT)
print(f'parche {NXP}x{NYP} nodos (celdas base {i0}-{i1} x {j0}-{j1}); {(i1 - i0) * 25} x {(j1 - j0) * 25} m')


def en_metros(poli):
    return [((a_lonlat(*p)[0] - CX) * ML, (CY - a_lonlat(*p)[1]) * MA) for p in poli]


def mascara(poli):
    pts = np.column_stack([X.ravel(), Z.ravel()])
    return Poli(en_metros(poli)).contains_points(pts).reshape(X.shape)


def hacia_dentro(mask):
    """Distancia (m) de cada nodo del contorno hacia adentro; 0 afuera."""
    return ndimage.distance_transform_edt(mask) * CELDA


# --- ruido liso, determinista --------------------------------------------------------------------------------------------
rng = np.random.default_rng(49308)


def ruido(escala_m, n=5):
    r = np.zeros_like(X)
    for _ in range(n):
        ang = rng.uniform(0, 2 * math.pi)
        k = 2 * math.pi / escala_m * rng.uniform(0.7, 1.4)
        r += np.sin(k * (X * math.cos(ang) + Z * math.sin(ang)) + rng.uniform(0, 2 * math.pi))
    return r / n * 1.6


RUIDO_BORDE = ruido(70) * 5.0 + ruido(22) * 1.6        # +-m que corre el borde de cada banco
RUIDO_ANCHO = 0.7 + 0.3 * (ruido(90) + 1)              # 0.4..1.0 -> el ancho de la berma varia
RUIDO_ANCHO = np.clip(RUIDO_ANCHO, 0.55, 1.15)


def escalera(d, n_max):
    """Version simple y exacta: nivel = suma de rampas suaves, cada una de TALUD m, separadas por bermas de ancho variable."""
    d = d + RUIDO_BORDE * (d > 0)
    nivel = np.zeros_like(d)
    inicio = np.zeros_like(d)         # distancia a la que arranca el talud k
    for k in range(int(n_max)):
        t = np.clip((d - inicio) / TALUD, 0, 1)
        nivel += t * t * (3 - 2 * t)
        inicio = inicio + TALUD + BANCO_ANCHO * RUIDO_ANCHO
    return nivel


# --- fosos ---------------------------------------------------------------------------------------------------------------
def cota_corona(mask):
    borde = mask & ~ndimage.binary_erosion(mask, iterations=2)
    return float(np.median(nat[borde]))


def foso(poli, n_max, extra_lago=None):
    m = mascara(poli)
    d = hacia_dentro(m)
    nivel = escalera(d, n_max)
    zc = cota_corona(m)
    # sobre el borde la malla base puede estar +-4 m: se mezcla hacia el plano de la corona en los primeros 15 m
    mezcla = np.clip(d / 15.0, 0, 1)
    mezcla = mezcla * mezcla * (3 - 2 * mezcla)
    plano = nat + (zc - nat) * mezcla
    z = plano - nivel * BANCO_ALTO
    z = np.where(m, z, nat)
    return z, m, zc


fosos = []
z_a, m_a, zc_a = foso(FOSO, 3)
# lago: un nivel mas hondo que el fondo del foso, con orilla en talud
m_l = mascara(LAGO)
d_l = hacia_dentro(m_l)
t_l = np.clip(d_l / 7.0, 0, 1)
z_a = z_a - BANCO_ALTO * (t_l * t_l * (3 - 2 * t_l)) * m_l
fosos.append(z_a)
z_ne, m_ne, _ = foso(CORTE_NE, 2)
fosos.append(z_ne)
z_o, m_o, _ = foso(PLATAFORMA_O, 1)
fosos.append(z_o)
z = nat.copy()
for f in fosos:
    z = np.minimum(z, f)

# --- rampa de acarreo: baja ~10 % pegada a la pared, de la corona al fondo --------------------------------------------------
r_m = en_metros(RAMPA)
largo = [0.0]
for (x1, z1), (x2, z2) in zip(r_m, r_m[1:]):
    largo.append(largo[-1] + math.hypot(x2 - x1, z2 - z1))
largo = np.array(largo)
paso = np.linspace(0, largo[-1], int(largo[-1] / 1.5))
rx = np.interp(paso, largo, [p[0] for p in r_m])
rz = np.interp(paso, largo, [p[1] for p in r_m])
fondo_foso = zc_a - 3 * BANCO_ALTO
cota_rampa = zc_a + (fondo_foso - zc_a) * (paso / paso[-1])       # de la corona al fondo, lineal
pend = (zc_a - fondo_foso) / largo[-1]
print(f'rampa: {largo[-1]:.0f} m, pendiente {pend * 100:.1f} %')
ANCHO_RAMPA = 4.5
# distancia de cada nodo a la polilinea de la rampa y cota de su punto mas cercano
from scipy.spatial import cKDTree
arbol = cKDTree(np.column_stack([rx, rz]))
dist, idx = arbol.query(np.column_stack([X.ravel(), Z.ravel()]))
dist = dist.reshape(X.shape)
cota_cerca = cota_rampa[idx].reshape(X.shape)
w = np.clip((ANCHO_RAMPA + 5.0 - dist) / 5.0, 0, 1)
w = w * w * (3 - 2 * w)
z = z * (1 - w) + cota_cerca * w

# --- lo que se queda: casas y vias (la rasante y el catastro no se tocan) -------------------------------------------------
# distancia (m) de cada nodo a la huella de una casa o al eje de una via
obst = np.full(X.shape, 1e9)
vias = json.loads((DATOS / f'vias-{MUNICIPIO}.json').read_text(encoding='utf-8'))
k = vias['k']
x_lo, x_hi, z_lo, z_hi = X.min() - 40, X.max() + 40, Z.min() - 40, Z.max() + 40
pts_nodos = np.column_stack([X.ravel(), Z.ravel()])
semillas = []
for it in vias['v']:
    x, y = it[1], it[2]
    linea = [(x / k, y / k)]
    for i in range(3, len(it) - 1, 2):
        x += it[i]; y += it[i + 1]
        linea.append((x / k, y / k))
    mm = [((a - CX) * ML, (CY - b) * MA) for a, b in linea]
    for (xa, za), (xb, zb) in zip(mm, mm[1:]):
        if max(xa, xb) < x_lo or min(xa, xb) > x_hi or max(za, zb) < z_lo or min(za, zb) > z_hi:
            continue
        n = max(2, int(math.hypot(xb - xa, zb - za) / 2))
        for t in np.linspace(0, 1, n):
            semillas.append((xa + (xb - xa) * t, za + (zb - za) * t))
n_vias = len(semillas)
cat = json.loads((DATOS / f'catastro-asentado-{MUNICIPIO}.json').read_text(encoding='utf-8'))
kc = cat['k']
n_casas = 0
for b in cat['e']:
    x, y = b[1], b[2]
    anillo = [(x / kc, y / kc)]
    for i in range(3, len(b) - 1, 2):
        x += b[i]; y += b[i + 1]
        anillo.append((x / kc, y / kc))
    mm = [((a - CX) * ML, (CY - bb) * MA) for a, bb in anillo]
    xs_, zs_ = [p[0] for p in mm], [p[1] for p in mm]
    if max(xs_) < x_lo or min(xs_) > x_hi or max(zs_) < z_lo or min(zs_) > z_hi:
        continue
    n_casas += 1
    mm.append(mm[0])
    for (xa, za), (xb, zb) in zip(mm, mm[1:]):
        n = max(2, int(math.hypot(xb - xa, zb - za) / 2))
        for t in np.linspace(0, 1, n):
            semillas.append((xa + (xb - xa) * t, za + (zb - za) * t))
    # el interior tambien cuenta (distancia 0)
    dentro = Poli(mm).contains_points(pts_nodos).reshape(X.shape)
    obst = np.where(dentro, 0.0, obst)
print(f'obstaculos en el rectangulo: {n_casas} huellas, {n_vias} puntos de via')
if semillas:
    d_obst, _ = cKDTree(np.array(semillas)).query(pts_nodos)
    obst = np.minimum(obst, d_obst.reshape(X.shape))
libre = np.clip((obst - HUELLA_LIBRE) / (HUELLA_SUAVE - HUELLA_LIBRE), 0, 1)
libre = libre * libre * (3 - 2 * libre)

desnivel = (z - nat) * libre               # <= 0 salvo la rampa (que rellena a veces)
# el borde del rectangulo es natural: desnivel 0 en la franja de margen
borde = np.minimum.reduce([np.arange(NXP)[None, :] * np.ones_like(X), (NXP - 1 - np.arange(NXP))[None, :] * np.ones_like(X),
                           np.arange(NYP)[:, None] * np.ones_like(X), (NYP - 1 - np.arange(NYP))[:, None] * np.ones_like(X)])
desnivel = np.where(borde < 2, 0, desnivel)

# --- salida --------------------------------------------------------------------------------------------------------------
ZN = np.round(desnivel * 10).astype('<i2')
print(f'desnivel: min {desnivel.min():.1f} m, max {desnivel.max():.1f} m; nodos excavados {int((desnivel < -0.3).sum())}')
# lago: nivel del agua 5 m sobre el fondo del lago y 2 m bajo el fondo del foso (no moja el resto del foso)
nivel_agua = zc_a - 3 * BANCO_ALTO - 2.0


def poli_lonlat(p):
    return [[round(a_lonlat(*q)[0], 7), round(a_lonlat(*q)[1], 7)] for q in p]


# zona alterada (para no sembrar arboles): fosos, plataforma y corte
salida = {
    'bbox': [round(lon_n[0], 7), round(lat_n[-1], 7), round(lon_n[-1], 7), round(lat_n[0], 7)],
    'i0': i0, 'j0': j0, 'i1': i1, 'j1': j1, 'f': F, 'nx': NXP, 'ny': NYP,
    'dm': base64.b64encode(ZN.tobytes()).decode('ascii'),
    'agua': {'nivel': round(nivel_agua, 2), 'poligono': poli_lonlat(LAGO)},
    'alterada': [poli_lonlat(FOSO), poli_lonlat(CORTE_NE), poli_lonlat(PLATAFORMA_O)],
    'nota': 'desnivel en dm respecto a la malla base interpolada (alturaEn); generado por scripts/generar_cantera.py',
}
destino = DATOS / f'cantera-{MUNICIPIO}.json'
destino.write_text(json.dumps(salida, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('escrito', destino, destino.stat().st_size // 1024, 'kB')
