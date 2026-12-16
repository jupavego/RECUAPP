"""T42 · Compara las capturas del modo anterior (?tiles=0) y del modo normal por teselas en cada vista: diferencia media
por píxel, fracción de píxeles que cambian más de 24/255 y un montaje antes | teselas | diferencia (x4) en
capturas/<vista>.jpg. Ligero: sin la cola.
    python -I comparar.py
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
PNG = AQUI / 'capturas' / 'png'


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    filas = {}
    for antes in sorted(PNG.glob('antes-*.png')):
        vista = antes.stem[len('antes-'):]
        tes = PNG / f'teselas-{vista}.png'
        if not tes.exists():
            continue
        a = np.asarray(Image.open(antes).convert('RGB'), dtype=np.int16)
        b = np.asarray(Image.open(tes).convert('RGB'), dtype=np.int16)
        if a.shape != b.shape:
            filas[vista] = {'error': f'tamaños distintos {a.shape} {b.shape}'}
            continue
        d = np.abs(a - b).max(axis=2)
        filas[vista] = {'diferencia_media': round(float(d.mean()), 2), 'pixeles_que_cambian': round(float((d > 24).mean()), 4)}
        dif = np.clip(d * 4, 0, 255).astype(np.uint8)
        montaje = np.concatenate([a.astype(np.uint8), b.astype(np.uint8), np.stack([dif] * 3, axis=2)], axis=1)
        im = Image.fromarray(montaje)
        im.thumbnail((2400, 2400))
        im.save(AQUI / 'capturas' / f'{vista}.jpg', quality=82)
        print(vista, filas[vista])
    (AQUI / 'capturas' / 'diferencias.json').write_text(json.dumps(filas, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
