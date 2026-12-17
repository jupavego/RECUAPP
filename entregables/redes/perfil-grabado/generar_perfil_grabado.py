"""Foto de perfil «Verde redonda» con un grabado tenue del mapa 3D de Girardota de fondo.

El grabado sale de los mismos datos del mapa 3D (public/data/mapa3d): curvas de nivel del relieve, quebradas y río,
bordes de calzada, ejes de vía y huellas del catastro. Cada variante es un encuadre distinto alrededor del casco urbano.

Salidas, en esta carpeta:
  grabado-<variante>.svg    solo el grabado, vectorial, transparente (para reutilizar en portadas u otras piezas)
  perfil-<variante>.html    la foto de perfil completa (fondo + grabado + logo), lista para abrir en el navegador
  perfil-<variante>.png     1080 × 1080, renderizada con Chrome sin ventana
  comparacion.png           las variantes recortadas en círculo junto a la foto actual

Uso:  python -I generar_perfil_grabado.py
"""
import base64
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon
from shapely.ops import unary_union
from skimage import measure

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
DATOS = RAIZ / 'public' / 'data' / 'mapa3d'
FOTO_ACTUAL = RAIZ / 'entregables' / 'redes' / 'fotos perfil y portada' / 'recuapp-perfil-11.png'
CHROME = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')

L = 1080                       # lado del PNG

# Estilo por defecto: el de la Verde redonda, con el grabado tenue. Cada variante puede cambiar cualquiera de estas claves.
#   fondo     degradado vertical (arriba, abajo)
#   tinta     color de todas las líneas del grabado
#   grosor    multiplica el ancho de todas las líneas
#   mascara   opacidad del grabado en el centro y a un 24 % del radio (afuera del 46 % va entero): aclara detrás del logo
#   halo      en unidades del logo (los anillos miden 74): el grabado se borra alrededor de anillos y nombre, como el halo
#             de los rótulos de un mapa; 0 = sin halo
#   brillo    px de resplandor de las líneas (0 = trazo limpio)
#   anillos   degradado de los anillos (de abajo a la izquierda a arriba a la derecha)
ESTILO = dict(fondo=('#2F5A3A', '#1B3324'), tinta='#C9E89A', grosor=1, mascara=(.35, .55), halo=0, brillo=0,
              anillos=('#66AA33', '#99CC33', '#D2EC72'))
NEON = dict(fondo=('#0B5E1F', '#02300E'), tinta='#7EE07E', grosor=1.35, mascara=(.55, .8), halo=2.6, brillo=0,
            anillos=('#9BE35A', '#C6F06A', '#EEFFA8'))

PARQUE = (4, -128)             # parque principal (-75.446118, 6.377512) en metros del mapa 3D
CASCO = (170, -60)             # centro del casco urbano, como en el mapa 3D

# Encuadres: centro (cx, cz) en metros desde el centro del relieve y medio ancho W del cuadrado. Opacidades de 0 a 1 por capa.
VARIANTES = {
    # tenues (primera ronda, 2026-12-06)
    'casco': dict(nombre='Casco urbano', cx=CASCO[0], cz=CASCO[1], W=650,
                  curvas=5, op=dict(curvas=.09, cauces=.22, calzada=.20, ejes=0, huellas=.13)),
    'mixto': dict(nombre='Casco y laderas', cx=CASCO[0], cz=CASCO[1], W=1250,
                  curvas=10, op=dict(curvas=.11, cauces=.22, calzada=0, ejes=.20, huellas=.10)),
    'valle': dict(nombre='Valle', cx=CASCO[0], cz=CASCO[1], W=2600,
                  curvas=10, op=dict(curvas=.13, cauces=.24, calzada=0, ejes=.16, huellas=.07)),
    # marcadas: el verde intenso y las líneas brillantes del recorte ampliado que le gustó al usuario
    'neon-cerca': dict(nombre='Neón · cerca', cx=PARQUE[0], cz=PARQUE[1] + 40, W=340, curvas=5, **NEON,
                       op=dict(curvas=.22, cauces=.6, calzada=.8, ejes=0, huellas=.55)),
    'neon-casco': dict(nombre='Neón · casco', cx=CASCO[0], cz=CASCO[1], W=650, curvas=5, **NEON,
                       op=dict(curvas=.2, cauces=.55, calzada=.7, ejes=0, huellas=.45)),
    'neon-brillo': dict(nombre='Neón con brillo', cx=PARQUE[0] + 60, cz=PARQUE[1] + 20, W=480, curvas=5,
                        **{**NEON, 'brillo': 5, 'fondo': ('#08481A', '#01200A')},
                        op=dict(curvas=.2, cauces=.6, calzada=.85, ejes=0, huellas=.5)),
    'marca-cerca': dict(nombre='Verde de marca, marcado', cx=PARQUE[0], cz=PARQUE[1] + 40, W=400, curvas=5,
                        **{**ESTILO, 'tinta': '#B9DB4A', 'grosor': 1.3, 'mascara': (.5, .75), 'halo': 2.6},
                        op=dict(curvas=.2, cauces=.5, calzada=.55, ejes=0, huellas=.38)),
}


def cargar(nombre):
    return json.loads((DATOS / nombre).read_text(encoding='utf-8'))


def desde_deltas(a, k, desde):
    """[x0, y0, dx, dy, ...] → arreglo (n, 2) de [lon, lat] (igual que desdeDeltas del mapa 3D)."""
    v = np.asarray(a[desde:], dtype=np.float64).reshape(-1, 2)
    return np.cumsum(v, axis=0) / k


relieve = cargar('relieve-49.json')
O, S, E, N = relieve['bbox']
NX, NY = relieve['nx'], relieve['ny']
LON0, LAT0 = (O + E) / 2, (S + N) / 2
M_LON = 111320 * math.cos(math.radians(LAT0))
M_LAT = 110574
ALTURAS = np.frombuffer(base64.b64decode(relieve['dm']), dtype='<i2').reshape(NY, NX).astype(np.float64) / 10


def a_xz(lonlat):
    """lon/lat → metros del mapa 3D (x al este, z al sur)."""
    return np.column_stack(((lonlat[:, 0] - LON0) * M_LON, -(lonlat[:, 1] - LAT0) * M_LAT))


# ── capas en metros del mapa 3D, una sola vez para todas las variantes ──

def capa_curvas(paso):
    """Curvas de nivel cada `paso` m; cada 50 m va una maestra. Devuelve [(xz, maestra)]."""
    z = ALTURAS.copy()
    # un suavizado leve (3×3) para que las curvas del DEM de 25 m no salgan dentadas
    p = np.pad(z, 1, mode='edge')
    z = sum(p[1 + i:1 + i + NY, 1 + j:1 + j + NX] for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9
    out = []
    for nivel in np.arange(math.ceil(z.min() / paso) * paso, z.max(), paso):
        for c in measure.find_contours(z, nivel):
            if len(c) < 6:
                continue
            fila, col = c[:, 0], c[:, 1]
            lon = O + col / (NX - 1) * (E - O)
            lat = N - fila / (NY - 1) * (N - S)
            out.append((a_xz(np.column_stack((lon, lat))), nivel % 50 == 0))
    return out


def capa_cauces():
    d = cargar('cauces-49.json')
    return [(a_xz(desde_deltas(c, d['k'], 2)), c[0]) for c in d['c']]


def capa_ejes():
    d = cargar('vias-49.json')
    return [(a_xz(desde_deltas(v, d['k'], 1)), v[0]) for v in d['v']]


def capa_calzada():
    """Bordes de la calzada (principal y local): el trazo doble de las calles, como en un plano grabado.

    La calzada viene partida en teselas; se une antes de sacar el borde, si no las costuras de las teselas
    quedan como rayas rectas atravesando las calles."""
    d = cargar('calzada-49.json')
    pols = []
    for clase in ('principal', 'local'):
        for pol in d[clase]:
            anillos = [a_xz(desde_deltas(a, d['k'], 0)) for a in pol]
            p = Polygon(anillos[0], anillos[1:]).buffer(0)
            if not p.is_empty:
                pols.append(p)
    union = unary_union(pols).buffer(.05).buffer(-.05)   # cierra rendijas de milímetros entre teselas vecinas
    out = []
    for p in getattr(union, 'geoms', [union]):
        for anillo in [p.exterior, *p.interiors]:
            out.append((np.asarray(anillo.coords), 'calzada'))
    return out


def capa_huellas():
    d = cargar('catastro-49.json')
    return [a_xz(desde_deltas(e, d['k'], 1)) for e in d['e'] if len(e) >= 7]


# ── SVG ──

def a_px(xz, v):
    """metros → píxeles del cuadrado de 1080."""
    esc = L / (2 * v['W'])
    return np.column_stack(((xz[:, 0] - (v['cx'] - v['W'])) * esc, (xz[:, 1] - (v['cz'] - v['W'])) * esc))


def dentro(px, margen=20):
    return (px[:, 0].max() > -margen and px[:, 0].min() < L + margen and
            px[:, 1].max() > -margen and px[:, 1].min() < L + margen)


def simplificar(px, tol=.6):
    """Quita vértices a menos de `tol` px del anterior: menos peso sin cambiar el dibujo."""
    if len(px) < 3:
        return px
    keep = [0]
    for i in range(1, len(px) - 1):
        if np.hypot(*(px[i] - px[keep[-1]])) >= tol:
            keep.append(i)
    keep.append(len(px) - 1)
    return px[keep]


def ruta(px, cerrar=False):
    px = simplificar(px)
    s = 'M' + ' '.join(f'{x:.1f} {y:.1f}' for x, y in px)
    return s + ('Z' if cerrar else '')


def estilo(v):
    return {**ESTILO, **{k: v[k] for k in ESTILO if k in v}}


def grabado_svg(v, capas):
    op = v['op']
    esc = L / (2 * v['W'])
    est = estilo(v)
    TINTA, k = est['tinta'], est['grosor']
    g = []

    def grupo(opacidad, ancho, rutas, extra=''):
        if opacidad > 0 and rutas:
            g.append(f'<g stroke="{TINTA}" stroke-opacity="{min(opacidad, 1)}" stroke-width="{ancho * k:.2f}" {extra}>'
                     f'<path d="{" ".join(rutas)}"/></g>')

    if op['curvas']:
        finas = [ruta(p) for xz, m in capas['curvas'][v['curvas']] if not m and dentro(p := a_px(xz, v))]
        maestras = [ruta(p) for xz, m in capas['curvas'][v['curvas']] if m and dentro(p := a_px(xz, v))]
        grupo(op['curvas'], .9, finas)
        grupo(op['curvas'] * 1.7, 1.3, maestras)
    if op['huellas']:
        hs = [ruta(p, True) for xz in capas['huellas'] if dentro(p := a_px(xz, v), 2)]
        # en el valle las huellas son granos de 1–3 px: mejor rellenas, como un punteado de grabado
        if v['W'] > 2000:
            g.append(f'<g fill="{TINTA}" fill-opacity="{op["huellas"] * 1.6}" stroke="none"><path d="{" ".join(hs)}"/></g>')
        else:
            grupo(op['huellas'], .8 if v['W'] < 900 else .6, hs)
    if op['calzada']:
        grupo(op['calzada'], 1.0, [ruta(p, True) for xz, _ in capas['calzada'] if dentro(p := a_px(xz, v))])
    if op['ejes']:
        for clase, ancho in ((0, 2.2), (1, 1.1), (2, .7)):
            extra = 'stroke-dasharray="3 4"' if clase == 2 else ''
            grupo(op['ejes'] * (1.25 if clase == 0 else 1), ancho * min(1.3, max(.7, esc * 2)),
                  [ruta(p) for xz, c in capas['ejes'] if c == clase and dentro(p := a_px(xz, v))], extra)
    if op['cauces']:
        # cada cauce con su ancho (con tope, para que el río no se coma el fondo). La opacidad va en el grupo y no en cada
        # trazo: así los tramos que se tocan no se suman y no salen puntos claros en las uniones.
        trazos = []
        for xz, ancho_m in capas['cauces']:
            p = a_px(xz, v)
            if dentro(p):
                trazos.append(f'<path d="{ruta(p)}" stroke-width="{max(.8 * k, min(ancho_m * esc, 9)):.2f}"/>')
        if trazos:
            g.append(f'<g stroke="{TINTA}" opacity="{op["cauces"]}">' + ''.join(trazos) + '</g>')

    cuerpo = '\n'.join(g)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {L} {L}" width="{L}" height="{L}" fill="none" '
            f'stroke-linecap="round" stroke-linejoin="round">\n{cuerpo}\n</svg>\n')


# ── HTML de la foto de perfil: el mismo dibujo de public/propuestas/logo-perfil-recuapp.html (variante «Verde redonda») ──

LOMA = json.loads((AQUI / 'loma.json').read_text(encoding='utf-8'))

HTML = """<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<title>RECUAPP · perfil con grabado · __NOMBRE__</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@800&display=block" rel="stylesheet">
<style>
  html, body { margin: 0; background: #000; }
  canvas { display: block; }
</style></head>
<body><canvas id="foto" width="1080" height="1080"></canvas>
<script>
const LOMA = __LOMA__;
const EST = __ESTILO__;
const SVG = __SVG__;
const L = 1080, lado = L * .36, cy = L * .41, s = L * .1;
const lienzo = (w = L) => { const c = document.createElement('canvas'); c.width = c.height = w; return c; };

/** Pone el contexto en las unidades de los anillos (los anillos miden 74 de lado). */
function enAnillos(x) { x.translate(L / 2 - lado / 2, cy - lado / 2); x.scale(lado / 74, lado / 74); x.translate(-13, -13); }
function nombre(x) {
  x.font = `800 ${s}px Nunito`; x.letterSpacing = (.06 * s) + 'px'; x.textBaseline = 'alphabetic';
  const w = x.measureText('RECUAPP').width - .06 * s;
  return [L / 2 - w / 2, cy + lado / 2 + s * 1.45];
}

(async () => {
  await document.fonts.load('800 108px Nunito');
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([SVG], { type: 'image/svg+xml' }));
  await img.decode();

  // 1. grabado en su propia capa, con brillo opcional
  const capa = lienzo(), c = capa.getContext('2d');
  if (EST.brillo) { c.filter = `blur(${EST.brillo}px)`; c.globalAlpha = .9; c.drawImage(img, 0, 0); c.filter = 'none'; c.globalAlpha = 1; }
  c.drawImage(img, 0, 0);
  // 2. se aclara hacia el centro, donde va el logo
  c.globalCompositeOperation = 'destination-out';
  const r = c.createRadialGradient(L / 2, L / 2, 0, L / 2, L / 2, L * Math.SQRT1_2);   // radio = hasta la esquina
  r.addColorStop(0, `rgba(0,0,0,${1 - EST.mascara[0]})`); r.addColorStop(.24, `rgba(0,0,0,${1 - EST.mascara[1]})`); r.addColorStop(.46, 'rgba(0,0,0,0)');
  c.fillStyle = r; c.fillRect(0, 0, L, L);
  // 3. halo: el grabado se borra alrededor de los anillos y del nombre, con borde suave
  if (EST.halo) {
    c.filter = 'blur(4px)'; c.strokeStyle = '#000'; c.lineCap = c.lineJoin = 'round';
    c.save(); enAnillos(c); c.lineWidth = 2.1 + EST.halo * 2; LOMA.forEach(d => c.stroke(new Path2D(d))); c.restore();
    const [nx, ny] = nombre(c); c.lineWidth = s * .26; c.fillStyle = '#000';
    c.strokeText('RECUAPP', nx, ny); c.fillText('RECUAPP', nx, ny);
    c.filter = 'none';
  }
  c.globalCompositeOperation = 'source-over';

  // 4. foto: fondo, grabado y logo
  const x = document.getElementById('foto').getContext('2d');
  const f = x.createLinearGradient(0, 0, 0, L); f.addColorStop(0, EST.fondo[0]); f.addColorStop(1, EST.fondo[1]);
  x.fillStyle = f; x.fillRect(0, 0, L, L);
  x.drawImage(capa, 0, 0);
  x.save(); enAnillos(x);
  const g = x.createLinearGradient(14, 86, 86, 14);
  EST.anillos.forEach((col, i) => g.addColorStop(i / (EST.anillos.length - 1), col));
  x.strokeStyle = g; x.lineWidth = 2.1; x.lineCap = 'round'; x.lineJoin = 'round';
  LOMA.forEach(d => x.stroke(new Path2D(d)));
  x.restore();
  const [nx, ny] = nombre(x); x.fillStyle = '#FFFFFF'; x.fillText('RECUAPP', nx, ny);
  document.body.dataset.listo = '1';
})();
</script></body></html>
"""


def renderizar(html: Path, png: Path):
    subprocess.run([str(CHROME), '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                    '--window-size=1080,1080', '--virtual-time-budget=15000', f'--screenshot={png}', html.as_uri()],
                   check=True, capture_output=True, timeout=120)


def circulo(img: Image.Image, d: int) -> Image.Image:
    img = img.convert('RGB').resize((d, d), Image.LANCZOS)
    m = Image.new('L', (d * 4, d * 4), 0)
    ImageDraw.Draw(m).ellipse((0, 0, d * 4 - 1, d * 4 - 1), fill=255)
    out = Image.new('RGBA', (d, d))
    out.paste(img, (0, 0), m.resize((d, d), Image.LANCZOS))
    return out


def comparacion(pngs):
    """Hoja con la foto actual y las variantes, en círculo grande (perfil abierto) y pequeño (como se ve en el feed)."""
    items = [('Actual', Image.open(FOTO_ACTUAL))] + [(n, Image.open(p)) for n, p in pngs]
    D, d, pad = 360, 64, 40
    ancho = pad + len(items) * (D + pad)
    hoja = Image.new('RGB', (ancho, D + d + 150), '#F5F0EA')
    dib = ImageDraw.Draw(hoja)
    try:
        fuente = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 22)
    except OSError:
        fuente = ImageFont.load_default()
    for i, (n, img) in enumerate(items):
        x0 = pad + i * (D + pad)
        hoja.paste(c := circulo(img, D), (x0, pad), c)
        hoja.paste(c2 := circulo(img, d), (x0 + D // 2 - d // 2, pad + D + 20), c2)
        tw = dib.textlength(n, font=fuente)
        dib.text((x0 + D / 2 - tw / 2, pad + D + d + 36), n, fill='#29422F', font=fuente)
    hoja.save(AQUI / 'comparacion.png')


def main():
    elegidas = sys.argv[1:] or list(VARIANTES)
    capas = {
        'curvas': {p: capa_curvas(p) for p in sorted({VARIANTES[k]['curvas'] for k in elegidas})},
        'cauces': capa_cauces(), 'ejes': capa_ejes(), 'calzada': capa_calzada(), 'huellas': capa_huellas(),
    }
    hechos = []
    for clave in elegidas:
        v = VARIANTES[clave]
        svg = grabado_svg(v, capas)
        (AQUI / f'grabado-{clave}.svg').write_text(svg, encoding='utf-8')
        html = AQUI / f'perfil-{clave}.html'
        html.write_text(HTML.replace('__NOMBRE__', v['nombre']).replace('__LOMA__', json.dumps(LOMA))
                        .replace('__ESTILO__', json.dumps(estilo(v))).replace('__SVG__', json.dumps(svg)), encoding='utf-8')
        png = AQUI / f'perfil-{clave}.png'
        renderizar(html, png)
        hechos.append((v['nombre'], png))
        print(f'{clave}: {len(svg) / 1024:.0f} KB de SVG -> {png.name}')
    comparacion(hechos)
    print('comparacion.png')


if __name__ == '__main__':
    main()
