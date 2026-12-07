"""Icono del tablero de la campaña: la Loma serena de RECUAPP sobre verde bosque,
con la barra del embudo del tablero (enviados, avance, rebotes, sin propuesta).

Uso: python -I generar_icono.py
Escribe icono-tablero.ico (16 a 256 px) y icono-tablero.png (vista previa) junto a este script.
"""
import re
from pathlib import Path

from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
FAVICON = AQUI.parents[2] / 'public' / 'favicon.svg'
SS = 4  # sobremuestreo


def hexa(c):
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def anillos():
    """Puntos de las tres curvas del favicon (viewBox 10 10 80 80)."""
    svg = FAVICON.read_text(encoding='utf-8')
    curvas = []
    for d in re.findall(r'<path d="([^"]+)"', svg):
        nums = [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', d)]
        pares = list(zip(nums[0::2], nums[1::2]))
        # M x y, luego tramos C (c1, c2, punto): se recorre cada Bézier cúbica
        pts = [pares[0]]
        p0 = pares[0]
        for i in range(1, len(pares) - 2, 3):
            c1, c2, p3 = pares[i], pares[i + 1], pares[i + 2]
            for j in range(1, 9):
                t = j / 8
                m = 1 - t
                pts.append(tuple(m ** 3 * p0[a] + 3 * m * m * t * c1[a] + 3 * m * t * t * c2[a] + t ** 3 * p3[a]
                                 for a in (0, 1)))
            p0 = p3
        curvas.append(pts)
    return curvas


def degradado(w, h, c0, c1, diagonal=True):
    a, b = hexa(c0), hexa(c1)
    g = Image.new('RGB', (w, h))
    px = g.load()
    for y in range(h):
        for x in range(w):
            t = ((x / w) + (1 - y / h)) / 2 if diagonal else y / h
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
    return g


def render(size):
    S = size * SS
    u = S / 100  # unidades de diseño
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))

    # Baldosa: verde bosque (la «Verde redonda» de redes), esquinas redondeadas
    fondo = degradado(S, S, '#2F5A3A', '#1B3324', diagonal=False)
    mascara = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mascara).rounded_rectangle([0, 0, S - 1, S - 1], radius=round(22 * u), fill=255)
    img.paste(fondo, (0, 0), mascara)

    # Anillos de la Loma serena en degradado claro
    curvas = anillos()
    if size <= 24:
        curvas = curvas[:1]  # en tamaños mínimos, solo el anillo exterior
    x0, y0, x1, y1 = 13, 15, 87, 84.5          # caja de los anillos en el favicon
    bx0, by0, bx1, by1 = 20, 11, 80, 67         # donde van en el icono
    k = min((bx1 - bx0) / (x1 - x0), (by1 - by0) / (y1 - y0))
    ox = bx0 + ((bx1 - bx0) - (x1 - x0) * k) / 2
    oy = by0 + ((by1 - by0) - (y1 - y0) * k) / 2
    grosor = {16: 7.0, 24: 6.0, 32: 4.6, 48: 3.8}.get(size, 2.9)
    trazo = Image.new('L', (S, S), 0)
    dt = ImageDraw.Draw(trazo)
    r = max(SS / 2, grosor * u / 2)
    for pts in curvas:
        q = [((ox + (x - x0) * k) * u, (oy + (y - y0) * k) * u) for x, y in pts]
        q.append(q[0])
        # Pincel redondo a lo largo de la curva, con paso menor que un cuarto del radio: grosor parejo
        for (xa, ya), (xb, yb) in zip(q, q[1:]):
            n = max(1, int(((xb - xa) ** 2 + (yb - ya) ** 2) ** 0.5 / (r / 4)))
            for s in range(n):
                x, y = xa + (xb - xa) * s / n, ya + (yb - ya) * s / n
                dt.ellipse([x - r, y - r, x + r, y + r], fill=255)
    claro = degradado(S, S, '#66AA33', '#D2EC72')
    img.paste(claro, (0, 0), trazo)

    # Barra del embudo del tablero (colores del modo oscuro del tablero)
    tramos = [('#81C779', 58), ('#B9E07A', 6), ('#E8C35A', 12), ('#E58A6C', 18)]
    hueco = 2.2 if size >= 48 else (3.0 if size >= 32 else 0)
    bx, by, bw, bh = 18, 74, 64, (11 if size >= 32 else 14)
    if size <= 24:
        by = 70
    total = sum(p for _, p in tramos)
    util = bw - hueco * (len(tramos) - 1)
    d = ImageDraw.Draw(img)
    x = bx
    for i, (color, peso) in enumerate(tramos):
        w = util * peso / total
        rad = round(min(bh / 2, 3) * u) if size >= 32 else 0
        d.rounded_rectangle([x * u, by * u, (x + w) * u, (by + bh) * u], radius=rad, fill=hexa(color) + (255,))
        x += w + hueco
    return img.resize((size, size), Image.LANCZOS)


def main():
    tamanos = [16, 24, 32, 48, 64, 128, 256]
    imgs = [render(s) for s in tamanos]
    imgs[-1].save(AQUI / 'icono-tablero.ico', format='ICO', sizes=[(s, s) for s in tamanos],
                  append_images=imgs[:-1])
    imgs[-1].save(AQUI / 'icono-tablero.png')
    # Vista previa de todos los tamaños sobre fondo claro y oscuro
    ancho = sum(tamanos) + 20 * len(tamanos) + 20
    prev = Image.new('RGBA', (ancho, 2 * 276), (245, 240, 234, 255))
    ImageDraw.Draw(prev).rectangle([0, 276, ancho, 552], fill=(32, 32, 32, 255))
    x = 20
    for s, im in zip(tamanos, imgs):
        prev.alpha_composite(im, (x, 10))
        prev.alpha_composite(im, (x, 286))
        x += s + 20
    prev.save(AQUI / 'vista-previa.png')
    print('icono-tablero.ico', [im.size for im in imgs])


if __name__ == '__main__':
    main()
