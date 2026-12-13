"""Lámina comparativa de la cabecera de Girardota (T26): actual (EOX) vs candidatas, mismo recuadro y escala.
Uso: python -I scripts/lamina_ortofoto.py <ortofoto_s2.jpg> <igac2010.jpg> <salida_dir>"""
import math, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
RAIZ = Path(__file__).resolve().parent.parent
B = (-75.504, 6.3034, -75.3883, 6.4493)          # recuadro de relieve-49.json
R = (-75.452, 6.372, -75.440, 6.384)              # cabecera
s2, igac, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
my = lambda la: math.asinh(math.tan(math.radians(la)))
def caja(im, merc):
    W, H = im.size
    X = lambda lo: (lo - B[0]) / (B[2] - B[0]) * W
    Y = (lambda la: (my(B[3]) - my(la)) / (my(B[3]) - my(B[1])) * H) if merc else (lambda la: (B[3] - la) / (B[3] - B[1]) * H)
    return im.crop((round(X(R[0])), round(Y(R[3])), round(X(R[2])), round(Y(R[1]))))
L = 640
paneles = [
    ('Actual: EOX S2 cloudless 2020 (CC BY-NC-SA, no comercial)', caja(Image.open(RAIZ / 'public/data/mapa3d/ortofoto-49.jpg'), True), 'actual'),
    ('A: mosaico propio Sentinel-2 L2A 2025-2026 (Copernicus, comercial OK)', caja(Image.open(s2), False), 'a-sentinel2'),
    ('B: ortofoto IGAC/CartoAntioquia 2010, 15 cm (contrato: sin uso comercial)', Image.open(igac), 'b-igac-2010'),
]
f = ImageFont.load_default(size=15) if hasattr(ImageFont, 'load_default') else None
for t, im, n in paneles:
    im.convert('RGB').save(out / f'recorte-{n}.png')
lam = Image.new('RGB', (L * 3 + 40, L + 50), 'white'); d = ImageDraw.Draw(lam)
for i, (t, im, n) in enumerate(paneles):
    lam.paste(im.convert('RGB').resize((L, L), Image.LANCZOS), (10 + i * (L + 10), 40)); d.text((10 + i * (L + 10), 12), t, fill='black', font=f)
lam.save(out / 'lamina-cabecera.png')
# a la escala real de la textura (~4,2 m/px), sin ampliar la B
for i, (t, im, n) in enumerate(paneles[:2]):
    pass
print('ok')
