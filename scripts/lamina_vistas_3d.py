"""Láminas antes/después por vista del mapa 3D (T26): línea base de T25 contra la misma vista con otra ortofoto.
Uso: python -I scripts/lamina_vistas_3d.py <carpeta_antes> <carpeta_despues> <salida_dir> <etiqueta_despues> [ids...]
Las carpetas son subcarpetas de entregables/linea-base-mapas (p. ej. 2026-12-12 y t26-candidata-a)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
antes, despues = (RAIZ / 'entregables/linea-base-mapas' / c for c in sys.argv[1:3])
salida, etiqueta = Path(sys.argv[3]), sys.argv[4]
ids = sys.argv[5:] or sorted(p.stem for p in despues.glob('3d-*.png'))
try:  # la fuente por defecto de Pillow no trae tildes (la «é» de «Después» salía como un cuadro)
    fuente = ImageFont.truetype('arial.ttf', 22)
except OSError:
    fuente = ImageFont.load_default(size=22)
salida.mkdir(parents=True, exist_ok=True)
for i in ids:
    a, d = Image.open(antes / f'{i}.png').convert('RGB'), Image.open(despues / f'{i}.png').convert('RGB')
    w, h = 960, round(960 * a.height / a.width)
    lam = Image.new('RGB', (w * 2 + 30, h + 56), 'white')
    dib = ImageDraw.Draw(lam)
    for k, (im, t) in enumerate([(a, 'Antes: EOX Sentinel-2 cloudless 2020 (no comercial)'), (d, etiqueta)]):
        lam.paste(im.resize((w, h), Image.LANCZOS), (10 + k * (w + 10), 46))
        dib.text((10 + k * (w + 10), 12), t, fill='black', font=fuente)
    lam.save(salida / f'antes-despues-{i}.png')
    print(salida / f'antes-despues-{i}.png')
