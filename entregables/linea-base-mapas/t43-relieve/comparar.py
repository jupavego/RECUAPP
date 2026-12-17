"""T43 · Capturas lado a lado (antes | ahora | diferencia ×4) y cifras de la diferencia, desde corridas/ (no va al
repositorio). Uso: python -I comparar.py   → capturas/*.jpg y comparacion.json"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
SALIDA = AQUI / 'capturas'
SALIDA.mkdir(exist_ok=True)
resumen = {}

for plataforma in ('escritorio', 'movil'):
    antes = AQUI / f'corridas/antes-{plataforma}/capturas/png'
    ahora = AQUI / f'corridas/ahora-{plataforma}/capturas/png'
    for a in sorted(antes.glob('*.png')):
        b = ahora / a.name
        if not b.exists():
            continue
        vista = a.stem.replace(f'teselas-{plataforma}-', '')
        x, y = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
        dif = np.abs(np.asarray(x, np.int16) - np.asarray(y, np.int16))
        nombre = vista if plataforma == 'escritorio' else f'movil-{vista}'
        resumen[nombre] = {'diferencia_media': round(float(dif.mean()), 1), 'pixeles_cambian_pct': round(float((dif.max(axis=2) > 24).mean() * 100), 1)}
        ancho = 600 if plataforma == 'escritorio' else 390
        alto = round(x.height * ancho / x.width)
        lamina = Image.new('RGB', (ancho * 3 + 8, alto), 'white')
        piezas = [('antes', x), ('ahora', y), ('diferencia ×4', Image.fromarray(np.clip(dif * 4, 0, 255).astype(np.uint8)))]
        for i, (rotulo, img) in enumerate(piezas):
            lamina.paste(img.resize((ancho, alto), Image.LANCZOS), (i * (ancho + 4), 0))
            d = ImageDraw.Draw(lamina)
            d.rectangle([i * (ancho + 4), 0, i * (ancho + 4) + 90, 16], fill='black')
            d.text((i * (ancho + 4) + 4, 3), rotulo.replace('×', 'x'), fill='white')
        lamina.save(SALIDA / f'{nombre}.jpg', quality=82)

(AQUI / 'comparacion.json').write_text(json.dumps(resumen, ensure_ascii=False, indent=1), encoding='utf-8')
for k, v in resumen.items():
    print(f"{k}: media {v['diferencia_media']}, cambian {v['pixeles_cambian_pct']} %")
