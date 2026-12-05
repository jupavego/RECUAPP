"""Miniatura del video «Lo que no se ve desde la autopista»: vertical 1080x1920 y horizontal 1280x720."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

AQUI = Path(__file__).parent
NEGRA, BOLD = "C:/Windows/Fonts/seguibl.ttf", "C:/Windows/Fonts/segoeuib.ttf"
BLANCO, DORADO, VERDE = (255, 255, 255), (224, 179, 58), (153, 204, 51)


def f(ruta, n):
    return ImageFont.truetype(ruta, n)


def degradado(im, alto, desde_arriba=True, alfa=200):
    w, h = im.size
    capa = Image.new("L", (1, alto))
    for y in range(alto):
        t = 1 - y / alto if desde_arriba else y / alto
        capa.putpixel((0, y), int(alfa * t ** 1.4))
    capa = capa.resize((w, alto))
    negro = Image.new("RGB", (w, alto), (8, 14, 10))
    pos = (0, 0) if desde_arriba else (0, h - alto)
    im.paste(negro, pos, capa)


def texto(d, xy, s, fuente, color, sombra=8, ancla="la"):
    x, y = xy
    d.text((x + sombra * 0.6, y + sombra), s, font=fuente, fill=(0, 0, 0), anchor=ancla)
    d.text((x, y), s, font=fuente, fill=color, anchor=ancla)


def ajustar(d, s, ruta, ancho_max, n):
    while d.textlength(s, font=f(ruta, n)) > ancho_max:
        n -= 2
    return f(ruta, n)


fondo = Image.open(AQUI / "fondo.png").convert("RGB")

# Vertical (portada de Reels / Shorts / TikTok)
v = fondo.resize((1080, 1920))
degradado(v, 900, True, 215)
degradado(v, 420, False, 170)
d = ImageDraw.Draw(v)
texto(d, (80, 150), "GIRARDOTA EN 3D", f(BOLD, 52), VERDE, 4)
for i, (s, c) in enumerate([("LO QUE", BLANCO), ("NO SE VE", BLANCO), ("DESDE LA", DORADO), ("AUTOPISTA", DORADO)]):
    texto(d, (72, 230 + i * 165), s, ajustar(d, s, NEGRA, 940, 170), c)
texto(d, (540, 1800), "recuaapp.com/girardota", f(BOLD, 46), BLANCO, 4, "mm")
v.save(AQUI / "miniatura-vertical.jpg", quality=92)

# Horizontal (YouTube 16:9): franja del valle, con el casco a la derecha
h = fondo.resize((1080, 1920)).crop((0, 760, 1080, 1368)).resize((1280, 720), Image.LANCZOS)
lado = Image.new("L", (1280, 1))
for x in range(1280):
    lado.putpixel((x, 0), int(225 * max(0, 1 - x / 820) ** 1.2))
h.paste(Image.new("RGB", (1280, 720), (8, 14, 10)), (0, 0), lado.resize((1280, 720)))
d = ImageDraw.Draw(h)
texto(d, (60, 70), "GIRARDOTA EN 3D", f(BOLD, 40), VERDE, 3)
for i, (s, c) in enumerate([("LO QUE NO", BLANCO), ("SE VE DESDE LA", BLANCO), ("AUTOPISTA", DORADO)]):
    texto(d, (54, 135 + i * 165), s, ajustar(d, s, NEGRA, 700 if i < 2 else 760, 150), c, 6)
h.save(AQUI / "miniatura-horizontal.jpg", quality=92)
print("listo")
