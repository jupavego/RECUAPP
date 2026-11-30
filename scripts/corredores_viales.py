"""Calzada de cada vía del mapa 3D como polígonos, en metros locales (este, norte) desde la esquina suroeste del relieve.

Las vías principales y locales salen de rasante-<id>.json (scripts/asentar_vias_edificios.py): por cada punto del eje traen la
media calzada a cada lado, ya angostada para caber entre las fachadas reales. Los senderos (clase 2 de vias-<id>.json) no tienen
rasante y van con la mitad de su ancho dibujado (ANCHO_VIA del mapa: 3 m).

Lo usan scripts/ordenar_viviendas.py (casas sobre la calzada, puertas hacia la vía) y scripts/generar_cercas.py (cercas que
cruzan una vía).
"""
import json, math
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString

MEDIA_SENDERO = 1.5           # m: mitad del ancho dibujado de un sendero (ANCHO_VIA[2] = 3 m del mapa)


def marco(datos: Path, municipio: int):
    """(oeste, sur, m por grado de lon, m por grado de lat) del relieve, el mismo marco que usa el mapa."""
    r = json.loads((datos / f'relieve-{municipio}.json').read_text(encoding='utf-8'))
    oeste, sur, este, norte = r['bbox']
    return oeste, sur, 111320 * math.cos(math.radians((sur + norte) / 2)), 110574


def _puntos(a, k, desde, m):
    oeste, sur, m_lon, m_lat = m
    v = np.asarray(a[desde:], dtype=np.int64).reshape(-1, 2).cumsum(axis=0) / k
    return np.c_[(v[:, 0] - oeste) * m_lon, (v[:, 1] - sur) * m_lat]


def ejes(datos: Path, municipio: int, m):
    """Ejes de todas las vías: [(clase, LineString)]."""
    d = json.loads((datos / f'vias-{municipio}.json').read_text(encoding='utf-8'))
    out = []
    for v in d['v']:
        if len(v) >= 5:
            out.append((v[0], LineString(_puntos(v, d['k'], 1, m))))
    return out


def calzadas(datos: Path, municipio: int, m, holgura: float = 0.0):
    """Polígonos de calzada (uno por tramo entre dos puntos del eje), ensanchados `holgura` m a cada lado, y su clase."""
    polis, clases = [], []
    ras = datos / f'rasante-{municipio}.json'
    if ras.exists():
        d = json.loads(ras.read_text(encoding='utf-8'))
        for v, w in zip(d['v'], d['w']):
            P = _puntos(v, d['k'], 1, m)
            W = np.asarray(w, dtype=np.int64).reshape(-1, 4).cumsum(axis=0) / 10
            if len(P) < 2:
                continue
            # tramo a tramo, como mide el mapa (Rasante.consultar): el lado de un punto lo da el rumbo del tramo, el ancho se
            # interpola a lo largo y las puntas son redondas (medio disco de radio wa hacia el lado a y wb hacia el b)
            for i in range(len(P) - 1):
                p0, p1 = P[i], P[i + 1]
                t = p1 - p0
                largo = math.hypot(*t)
                if largo < 1e-6:
                    continue
                t = t / largo
                n = np.array([t[1], -t[0]])                       # lado a, como en asentar_vias_edificios.py
                wa0, wb0, wa1, wb1 = W[i, 0] + holgura, W[i, 1] + holgura, W[i + 1, 0] + holgura, W[i + 1, 1] + holgura
                cuerpo = [p0 + n * wa0, p1 + n * wa1, p1 - n * wb1, p0 - n * wb0]
                cap1 = [p1 + (n * np.cos(g) + t * np.sin(g)) * wa1 for g in np.linspace(0, np.pi / 2, 5)] + \
                       [p1 + (-n * np.cos(g) + t * np.sin(g)) * wb1 for g in np.linspace(np.pi / 2, 0, 5)]
                cap0 = [p0 + (-n * np.cos(g) - t * np.sin(g)) * wb0 for g in np.linspace(0, np.pi / 2, 5)] + \
                       [p0 + (n * np.cos(g) - t * np.sin(g)) * wa0 for g in np.linspace(np.pi / 2, 0, 5)]
                for anillo in (cuerpo, cap1, cap0):
                    g = shapely.polygons(np.array(anillo))
                    polis.append(g if g.is_valid else g.buffer(0))
                    clases.append(v[0])
    for clase, L in ejes(datos, municipio, m):
        if clase == 2 or not ras.exists():
            polis.append(L.buffer(MEDIA_SENDERO + holgura if clase == 2 else (17, 6.5)[clase] + holgura, cap_style='flat'))
            clases.append(clase)
    return polis, clases
