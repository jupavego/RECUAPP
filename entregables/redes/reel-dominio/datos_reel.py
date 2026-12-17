"""Datos del reel «recuaapp.com»: el grabado del mapa 3D (estilo Neón · cerca) en 9:16, partido en trazos con su momento
de aparición, y el guion (textos y tiempos) amarrado a los compases de la música.

Escribe reel-datos.json, que lee reel.html. Uso:  python -I datos_reel.py
"""
import json
import random
import sys
from pathlib import Path

import numpy as np

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / 'perfil-grabado'))
import generar_perfil_grabado as g  # noqa: E402  (mismas capas que la foto de perfil)

ANCHO, ALTO = 1080, 1920
CENTRO = (540, 760)                  # donde cae el parque principal y, después, el centro de los anillos
PARQUE = g.PARQUE                    # (x, z) del parque en metros del mapa 3D
ESC = 1080 / (2 * 340)               # px por metro: el mismo encuadre de «Neón · cerca»

# ── música: «Funky Summer House» de BerryDeep (Pixabay), 122 BPM; el primer bombo del drop cae a los 15,915 s ──
BPM = 122.0
PULSO = 60 / BPM
COMPAS = 4 * PULSO
DROP_MUSICA = 15.915
INICIO_MUSICA = DROP_MUSICA - 2 * COMPAS          # el reel arranca dos compases antes del drop
def compas(n):                                     # inicio del compás n del reel (0 = arranque, 2 = drop)
    return round(n * COMPAS, 3)
DROP = compas(2)
FIN = compas(11)                                   # 21,64 s

# ── guion: un texto arriba a la vez; el dominio y el llamado abajo del logo ──
GUION = {
    'bpm': BPM, 'pulso': PULSO, 'compas': COMPAS, 'drop': DROP, 'fin': FIN, 'inicio_musica': round(INICIO_MUSICA, 3),
    'arriba': [
        # texto, palabras resaltadas (índices), entra, sale
        dict(t='Girardota, calle por calle.', resalta=[1, 2, 3], entra=0.25, sale=compas(3) - .25),
        dict(t='Cada casa tiene su dirección.', resalta=[4], entra=compas(3), sale=compas(5) - .25),
        dict(t='¿Y la de RECUAPP?', resalta=[3], entra=compas(5), sale=compas(8) - .15),
        dict(t='Recorre Girardota en 3D', resalta=[1, 3], entra=compas(9), sale=FIN + 1),
    ],
    'anillos': compas(6),                    # los anillos se dibujan y el grabado se abre alrededor
    'nombre': round(compas(6) + 2 * PULSO, 3),
    'dominio': dict(texto='recuaapp.com', resalta=[4, 5], entra=compas(7), paso=PULSO / 4),
    'doble_a': compas(8),                    # aparece «CON DOBLE A» y las dos aes laten
    'ruta': dict(texto='/girardota', entra=compas(9), paso=PULSO / 4),
    'regreso': compas(10),                   # vuelve el drop: destello final
    'pausa_pulso': [compas(9), compas(10)],  # en el compás de respiro el mapa no late
}


def interp(d, xs, ts):
    return float(np.interp(d, xs, ts))


def a_px(xz):
    return np.column_stack(((xz[:, 0] - PARQUE[0]) * ESC + CENTRO[0], (xz[:, 1] - PARQUE[1]) * ESC + CENTRO[1]))


def en_cuadro(p, m=30):
    return p[:, 0].max() > -m and p[:, 0].min() < ANCHO + m and p[:, 1].max() > -m and p[:, 1].min() < ALTO + m


def distancia(p):
    return np.hypot(p[:, 0] - CENTRO[0], p[:, 1] - CENTRO[1])


def trozos(p, largo=42):
    """Parte una línea en trozos de ~`largo` px que comparten extremos: así cada trozo se dibuja cuando le llega la onda."""
    seg = np.hypot(*np.diff(p, axis=0).T)
    acum = np.concatenate([[0], np.cumsum(seg)])
    cortes = np.arange(0, acum[-1] + largo, largo)
    out = []
    for a, b in zip(cortes[:-1], cortes[1:]):
        i0 = max(0, np.searchsorted(acum, a, 'right') - 1)
        i1 = min(len(p) - 1, np.searchsorted(acum, b, 'left'))
        if i1 > i0:
            out.append(p[i0:i1 + 1])
    return out


def elemento(p, t0, dur, cerrar=False):
    """[t0, dur, cerrar, x0, y0, x1, y1, ...] con un decimal."""
    return [round(t0, 3), round(max(dur, .04), 3), 1 if cerrar else 0] + [round(float(v), 1) for v in p.reshape(-1)]


def lineas_que_crecen(lineas, xs, ts):
    """Cada trozo arranca por su extremo más cercano al parque y se dibuja a la velocidad de la onda (dt/dd local)."""
    out = []
    for p in lineas:
        p = g.simplificar(p, .8)
        if len(p) < 2 or not en_cuadro(p):
            continue
        for q in trozos(p):
            if not en_cuadro(q, 8):
                continue
            d = distancia(q)
            if d[0] > d[-1]:
                q, d = q[::-1], d[::-1]
            t0, t1 = interp(d[0], xs, ts), interp(d[-1], xs, ts)
            out.append(elemento(q, t0, t1 - t0))
    return out


def main():
    random.seed(7)
    k = g.NEON['grosor']
    tinta = g.NEON['tinta']
    # la onda de las calles: lenta antes del drop (solo alrededor del parque), rápida después
    # (en el primer segundo ya se ve trazo; en el drop la onda sale disparada hasta los bordes en ~2,5 s)
    calles = lineas_que_crecen([a_px(xz) for xz, _ in g.capa_calzada()], [0, 120, 360, 900, 1350],
                               [0, 1.0, DROP, DROP + 1.0, DROP + 2.6])
    curvas_finas, curvas_maestras = [], []
    for xz, maestra in g.capa_curvas(5):
        (curvas_maestras if maestra else curvas_finas).append(a_px(xz))
    ondas_curvas = ([0, 1350], [compas(3) + .6, compas(5) + 1.2])
    finas = lineas_que_crecen(curvas_finas, *ondas_curvas)
    maestras = lineas_que_crecen(curvas_maestras, *ondas_curvas)
    # quebradas y río: cada cauce con su ancho (con tope), en una capa por ancho redondeado
    cauces = {}
    for xz, ancho_m in g.capa_cauces():
        w = round(max(.8 * k, min(ancho_m * ESC, 9)) * 2) / 2
        cauces.setdefault(w, []).extend(lineas_que_crecen([a_px(xz)], [0, 1350], [compas(3) + .2, compas(5) + .6]))
    # casas: aparecen detrás de las calles, en el orden de la onda, con un poco de azar para que no sea un frente recto
    casas = []
    for xz in g.capa_huellas():
        p = a_px(xz)
        if not en_cuadro(p, 4):
            continue
        p = g.simplificar(p, .6)
        d = float(distancia(p).min())
        t0 = interp(d, [0, 1350], [DROP + .5, compas(5) + .3]) + random.uniform(0, .35)
        casas.append(elemento(p, t0, .28, cerrar=True))
    op = dict(curvas=.22, cauces=.6, calzada=.8, huellas=.55)
    capas = [
        dict(nombre='curvas', alfa=op['curvas'], ancho=.9 * k, el=finas),
        dict(nombre='curvas maestras', alfa=min(1, op['curvas'] * 1.7), ancho=1.3 * k, el=maestras),
        dict(nombre='casas', alfa=op['huellas'], ancho=.8 * k, el=casas, destello=.6),
        dict(nombre='calles', alfa=op['calzada'], ancho=1.0 * k, el=calles),
    ] + [dict(nombre=f'cauces {w}', alfa=op['cauces'], ancho=w, el=el) for w, el in sorted(cauces.items()) if el]
    for c in capas:
        c['el'].sort(key=lambda e: e[0] + e[1])
    datos = dict(ancho=ANCHO, alto=ALTO, centro=CENTRO, tinta=tinta, fondo=g.NEON['fondo'], anillos=g.NEON['anillos'],
                 loma=g.LOMA, guion=GUION, capas=capas)
    (AQUI / 'reel-datos.json').write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for c in capas:
        print(f"{c['nombre']}: {len(c['el'])} trazos")
    print(f'reel-datos.json: {(AQUI / "reel-datos.json").stat().st_size / 1e6:.1f} MB; drop en {DROP} s, fin en {FIN} s')


if __name__ == '__main__':
    main()
