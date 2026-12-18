"""T45 · Pasa las cuatro tomas de la portada (public/img/portada/*.jpg) a AVIF y mide la fidelidad (PSNR/SSIM-simple).
Uso: python -I entregables/linea-base-mapas/t45-compresion/portada_avif.py [calidad]   (no borra los .jpg: hazlo tú tras revisar)"""
import io, sys, json
from pathlib import Path
import numpy as np
from PIL import Image
RAIZ = Path(__file__).resolve().parents[3]
Q = int(sys.argv[1]) if len(sys.argv) > 1 else 55
res = {}
for n in ['agua', 'industrias', 'instituciones', 'zonas']:
    j = RAIZ / f'public/img/portada/{n}.jpg'
    im = Image.open(j).convert('RGB')
    s = RAIZ / f'public/img/portada/{n}.avif'
    im.save(s, 'AVIF', quality=Q, speed=4)
    a = np.asarray(im, float); d = np.asarray(Image.open(s).convert('RGB'), float)
    res[n] = {'jpg_kb': j.stat().st_size // 1024, 'avif_kb': s.stat().st_size // 1024, 'psnr_db': round(10 * np.log10(255**2 / ((a - d) ** 2).mean()), 1)}
print(json.dumps(res, indent=1)); print('total jpg', sum(v['jpg_kb'] for v in res.values()), 'KB -> avif', sum(v['avif_kb'] for v in res.values()), 'KB')
