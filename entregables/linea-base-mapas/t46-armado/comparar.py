"""T46 · antes | después | diferencia ×4 de las capturas en modo foto, y el % de píxeles que cambian más de 24 niveles."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
AQUI = Path(__file__).resolve().parent
png = AQUI / 'capturas' / 'png'
salida = AQUI / 'capturas'
res = {}
for a in sorted(png.glob('antes-*.png')):
    b = png / a.name.replace('antes-', 'despues2-', 1)
    if not b.exists() or 'inicial' in a.name or 't0' in a.name:
        continue
    x, y = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    d = np.abs(np.asarray(x, dtype=np.int16) - np.asarray(y, dtype=np.int16)).max(axis=2)
    res[a.name[6:-4]] = round(float((d > 24).mean() * 100), 2)
    dif = Image.fromarray(np.clip(d * 4, 0, 255).astype(np.uint8)).convert('RGB')
    w = 520 if x.width < 700 else 800
    h = round(x.height * w / x.width)
    lienzo = Image.new('RGB', (w * 3 + 20, h), 'white')
    for i, im in enumerate((x, y, dif)):
        lienzo.paste(im.resize((w, h)), (i * (w + 10), 0))
    lienzo.save(salida / (a.name[6:-4] + '.jpg'), quality=82)
(AQUI / 'comparacion-capturas.json').write_text(json.dumps(res, indent=1), encoding='utf-8')
print(res)
