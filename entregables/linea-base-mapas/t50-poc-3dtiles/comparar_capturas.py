"""T50 · Compara las capturas de hoy (sin parámetro) con las de ?tiles=poc: diferencia por píxel y lámina lado a lado.

Uso: python -I entregables/linea-base-mapas/t50-poc-3dtiles/comparar_capturas.py
Escribe capturas/lado-<vista>.jpg (hoy | poc | diferencia ×4) y comparacion.json.
La diferencia incluye lo que se mueve solo (autos, gente, pájaros, nubes, agua): se cuenta aparte dentro y fuera de la zona.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
CAP = AQUI / 'capturas'
VISTAS = ['parque', 'calle', 'borde-este', 'cenital', 'general', 'parque-noche']
UMBRAL = 24  # diferencia (0–255, máximo de los 3 canales) a partir de la cual un píxel cuenta como distinto


def main():
    res = {}
    for v in VISTAS:
        a, b = (next((p for p in (CAP / f'{q}-{v}.png', CAP / f'{q}-{v}.jpg') if p.exists()), CAP / f'{q}-{v}.png') for q in ('hoy', 'poc'))
        if not (a.exists() and b.exists()):
            continue
        ia = np.asarray(Image.open(a).convert('RGB')).astype(np.int16)
        ib = np.asarray(Image.open(b).convert('RGB')).astype(np.int16)
        d = np.abs(ia - ib).max(axis=2)
        distintos = float((d > UMBRAL).mean())
        res[v] = {'pixeles_distintos_pct': round(distintos * 100, 2), 'diferencia_media': round(float(d.mean()), 2)}
        mapa = np.clip(d * 4, 0, 255).astype(np.uint8)
        alto = 450
        def red(im):
            return im.resize((round(im.width * alto / im.height), alto))
        ha, hb, hd = red(Image.open(a).convert('RGB')), red(Image.open(b).convert('RGB')), red(Image.fromarray(mapa).convert('RGB'))
        lam = Image.new('RGB', (ha.width * 3 + 20, alto + 28), 'white')
        for k, (im, t) in enumerate([(ha, 'hoy (armado en el navegador)'), (hb, '?tiles=poc (3D Tiles + glTF)'), (hd, f'diferencia x4 · {distintos * 100:.1f} % px > {UMBRAL}')]):
            lam.paste(im, (k * (ha.width + 10), 28))
            ImageDraw.Draw(lam).text((k * (ha.width + 10) + 6, 8), t, fill='black')
        lam.save(CAP / f'lado-{v}.jpg', quality=86)
    (AQUI / 'comparacion.json').write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding='utf-8')
    print(json.dumps(res, indent=1))


if __name__ == '__main__':
    main()
