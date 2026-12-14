"""Compara antes/ y despues/ píxel a píxel: % de píxeles que cambian más de 8 y de 16 niveles, y una imagen
antes | después | diferencia (en rojo lo que cambia más de 8 niveles) por vista, en comparacion-<vista>.png."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
for a in sorted((AQUI / 'antes').glob('*.png')):
    x = np.asarray(Image.open(a).convert('RGB')).astype(int)
    y = np.asarray(Image.open(AQUI / 'despues' / a.name).convert('RGB')).astype(int)
    d = np.abs(x - y).max(axis=2)
    marca = (y * 0.35).astype(np.uint8)
    marca[d > 8] = [255, 0, 0]
    Image.fromarray(np.hstack([x, y, marca]).astype(np.uint8)).resize((2400, 450)).save(AQUI / f'comparacion-{a.stem}.png')
    print(f'{a.stem}: >8 niveles {100 * (d > 8).mean():.3f} %, >16 niveles {100 * (d > 16).mean():.3f} %, máx {d.max()}')
