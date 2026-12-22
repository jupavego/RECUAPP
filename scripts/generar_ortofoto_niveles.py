"""T43 · Ortofoto del mapa 3D por niveles, a partir de public/data/mapa3d/ortofoto-<id>.jpg (no baja nada).

Escribe en public/data/mapa3d/ortofoto/<id>/:
  base.avif       (base.webp con FORMATO_BASE=webp) la foto entera a la mitad de ancho: es lo que se baja al abrir el mapa
  n-<x>-<y>.avif  (.jpg con FORMATO_TESELA=jpg) la foto a resolución completa en teselas, con unos píxeles de margen para que no se noten las juntas;
                  el mapa pide las que la cámara ve de cerca (capas/terreno-niveles.ts)
  indice.json     medidas, huella de cada archivo y huella de la ortofoto de la que salen

Hay que volver a correrlo cuando cambie ortofoto-<id>.jpg (el «prebuild» lo comprueba con scripts/niveles_relieve.mjs).

Uso:  python -I scripts/generar_ortofoto_niveles.py [id_municipio=49]     (~15 s, un proceso, <300 MB; pillow)
"""
import hashlib, io, json, sys
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
ID = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
TESELA, MARGEN = 512, 16       # el margen es múltiplo del bloque de 16 px del JPEG: así recomprimir casi no pierde
CALIDAD_BASE = 80        # WebP: es lo que se baja al abrir
CALIDAD_TESELA = 90      # JPEG (con FORMATO_TESELA=jpg): ~48 dB frente a la ortofoto de hoy, no se distingue
# T45: las teselas van en AVIF (calidad 60, ~38 dB frente a su JPEG q90; ~0,4 de su peso). FORMATO_TESELA=jpg vuelve a T43.
import os
FORMATO_TESELA = os.environ.get('FORMATO_TESELA', 'avif')
CALIDAD_TESELA_AVIF = 60
# T45: la base también en AVIF q60 (35,0 dB frente a la ortofoto, igual que el WebP q80 de T43 con 35,1 dB; -100 KB). FORMATO_BASE=webp vuelve a T43.
FORMATO_BASE = os.environ.get('FORMATO_BASE', 'avif')
CALIDAD_BASE_AVIF = 60

huella = lambda b: hashlib.sha256(b).hexdigest()[:10]

origen = (DATOS / f'ortofoto-{ID}.jpg').read_bytes()
foto = Image.open(io.BytesIO(origen)).convert('RGB')
ancho, alto = foto.size
salida = DATOS / 'ortofoto' / str(ID)
salida.mkdir(parents=True, exist_ok=True)
for viejo in salida.iterdir():
    viejo.unlink()


def guardar(imagen, nombre, **opciones):
    buf = io.BytesIO()
    imagen.save(buf, **opciones)
    (salida / nombre).write_bytes(buf.getvalue())
    return {'archivo': nombre, 'huella': huella(buf.getvalue())}


base = foto.resize((ancho // 2, alto // 2), Image.LANCZOS)
indice = {
    'ancho': ancho, 'alto': alto, 'tesela': TESELA, 'margen': MARGEN, 'origen': huella(origen),
    'base': {**(guardar(base, 'base.avif', format='AVIF', quality=CALIDAD_BASE_AVIF, speed=4) if FORMATO_BASE == 'avif'
                else guardar(base, 'base.webp', format='WEBP', quality=CALIDAD_BASE, method=6)), 'ancho': base.width, 'alto': base.height},
    'teselas': [],
}
for ty, y in enumerate(range(0, alto, TESELA)):
    for tx, x in enumerate(range(0, ancho, TESELA)):
        x1, y1 = min(x + TESELA, ancho), min(y + TESELA, alto)
        con = (max(x - MARGEN, 0), max(y - MARGEN, 0), min(x1 + MARGEN, ancho), min(y1 + MARGEN, alto))
        if FORMATO_TESELA == 'avif':
            t = guardar(foto.crop(con), f'n-{tx}-{ty}.avif', format='AVIF', quality=CALIDAD_TESELA_AVIF, speed=4)
        else:
            t = guardar(foto.crop(con), f'n-{tx}-{ty}.jpg', format='JPEG', quality=CALIDAD_TESELA, optimize=True, progressive=True)
        # zona: la parte de la foto que pone esta tesela; recorte: dónde empieza esa parte dentro del archivo
        indice['teselas'].append({**t, 'zona': [x, y, x1 - x, y1 - y], 'recorte': [x - con[0], y - con[1]]})
(salida / 'indice.json').write_text(json.dumps(indice, separators=(',', ':')), encoding='utf-8')

tam = lambda n: (salida / n).stat().st_size
print(f"base {base.width}×{base.height}: {tam(indice['base']['archivo']) / 1024:.0f} KB; {len(indice['teselas'])} teselas: "
      f"{sum(tam(t['archivo']) for t in indice['teselas']) / 1024:.0f} KB; índice {tam('indice.json') / 1024:.1f} KB "
      f"(ortofoto de hoy: {len(origen) / 1024:.0f} KB)")
