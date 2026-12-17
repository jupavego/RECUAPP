"""Lleva la franja CBERS a la rejilla de la ortofoto (2,08 m), mide el desfase, la alinea, fusiona y saca recortes."""
import math, sys
from pathlib import Path
import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from PIL import Image, ImageDraw, ImageFont, ImageFilter

pan_tif, raiz, salida = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
O, S, E, N = -75.504, 6.3034, -75.3883, 6.4493
orto = Image.open(raiz / 'public/data/mapa3d/ortofoto-49.jpg').convert('RGB')
W, H = orto.size[0] * 2, orto.size[1] * 2
f0 = math.ceil((N - 6.4018) / (N - S) * H)
f1 = math.floor((N - 6.3737) / (N - S) * H)
top, bot = N - f0 / H * (N - S), N - f1 / H * (N - S)
alto = f1 - f0
base = orto.resize((W, alto), Image.BICUBIC, box=(0, f0 / 2, orto.size[0], f1 / 2))
with rasterio.open(pan_tif) as src:
    dn = np.zeros((alto, W), np.float32)
    reproject(rasterio.band(src, 1), dn, dst_transform=from_bounds(O, bot, E, top, W, alto), dst_crs='EPSG:4326',
              resampling=Resampling.bilinear)
px_m = (E - O) * 111320 * math.cos(math.radians(6.388)) / W
lo, hi = np.percentile(dn[dn > 0], [0.5, 99])
pan = Image.fromarray((np.clip((dn - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8))
print(f'franja {W} × {alto} px a {px_m:.2f} m | DN p0.5 {lo:.0f}, p99 {hi:.0f}')


def alta(a, s=12):
    """pasa altos para comparar bordes sin que pesen el brillo ni las nubes grandes"""
    return a.astype(np.float32) - np.asarray(Image.fromarray(a).filter(ImageFilter.GaussianBlur(s)), np.float32)


g = np.asarray(base.convert('L'))
p10 = np.asarray(pan.filter(ImageFilter.GaussianBlur(2)))   # a la nitidez de Sentinel
a, b = alta(g), alta(p10)


def desfase(a, b):
    """desplazamiento (filas, columnas) que hay que aplicar a b para que coincida con a, y correlación normalizada ahí"""
    ven = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    x, y = a * ven, b * ven
    c = np.fft.irfft2(np.fft.rfft2(x) * np.conj(np.fft.rfft2(y)), s=x.shape)
    r = 220  # hasta ~450 m
    c = np.roll(c, (r, r), (0, 1))[:2 * r + 1, :2 * r + 1]
    k = np.unravel_index(np.argmax(c), c.shape)
    pico = c[k] / (math.sqrt((x * x).sum() * (y * y).sum()) + 1e-9)
    return k[0] - r, k[1] - r, float(pico)


T = 512
res = []
for i in range(0, W - T + 1, T):
    j = (alto - T) // 2
    for j in range(0, alto - T + 1, max(1, (alto - T) // 2)):
        dy, dx, q = desfase(a[j:j + T, i:i + T], b[j:j + T, i:i + T])
        res.append((i, j, dy, dx, q))
buenos = [r for r in res if r[4] > 0.15]
m0 = np.median([(r[2], r[3]) for r in buenos], 0)
buenos = [r for r in buenos if math.hypot(r[2] - m0[0], r[3] - m0[1]) * px_m < 100]   # fuera los disparates
print(f'{len(buenos)}/{len(res)} mosaicos de {T * px_m:.0f} m con coincidencia fiable (correlación > 0,15)')
for i, j, dy, dx, q in res:
    print(f'  col {i:4d} fila {j:4d}: sur {dy * px_m:+6.1f} m, este {dx * px_m:+6.1f} m, corr {q:.2f}')
mdy, mdx = (int(np.median([r[k] for r in buenos])) for k in (2, 3))
resid = [math.hypot(r[2] - mdy, r[3] - mdx) * px_m for r in buenos]
print(f'desfase mediano: sur {mdy * px_m:+.1f} m, este {mdx * px_m:+.1f} m | tras quitarlo, mediana {np.median(resid):.1f} m, máx {max(resid):.1f} m')

# alinear: campo de desfase suave a partir de los mosaicos fiables (ponderado por distancia)
cx = np.array([r[0] + T / 2 for r in buenos]); cy = np.array([r[1] + T / 2 for r in buenos])
vy = np.array([r[2] for r in buenos], np.float32); vx = np.array([r[3] for r in buenos], np.float32)
gx, gy = np.meshgrid(np.linspace(0, W, 49), np.linspace(0, alto, 13))
peso = 1 / (((gx[..., None] - cx) ** 2 + (gy[..., None] - cy) ** 2) + (T / 2) ** 2) ** 2
peso /= peso.sum(-1, keepdims=True)


def campo(v):
    m = Image.fromarray((peso @ v).astype(np.float32), 'F')
    return np.asarray(m.resize((W, alto), Image.BILINEAR))


yy, xx = np.mgrid[0:alto, 0:W]
yo = np.clip(np.rint(yy - campo(vy)).astype(np.int32), 0, alto - 1)
xo = np.clip(np.rint(xx - campo(vx)).astype(np.int32), 0, W - 1)
pan_a = Image.fromarray(np.asarray(pan)[yo, xo])
# donde el corrimiento deja el píxel sin dato de origen no se fusiona
fuera = (yy - campo(vy) < 0) | (yy - campo(vy) > alto - 1) | (xx - campo(vx) < 0) | (xx - campo(vx) > W - 1) | (dn[yo, xo] <= 0)

# error que queda, medido con mosaicos de 512 px desplazados media pieza respecto a los del ajuste
c_al = alta(np.asarray(pan_a.filter(ImageFilter.GaussianBlur(2))))
queda = []
for i in range(T // 2, W - T + 1, T):
    for j in (T // 4, alto - T - T // 4):
        dy, dx, q = desfase(a[j:j + T, i:i + T], c_al[j:j + T, i:i + T])
        if q > 0.2:
            queda.append(math.hypot(dy, dx) * px_m)
print(f'tras alinear: {len(queda)} mosaicos fiables, error mediano {np.median(queda):.1f} m, p90 {np.percentile(queda, 90):.1f} m, máx {max(queda):.1f} m')

# cuánto aporta detalle: energía fina de CBERS frente a la de la ortofoto, por columnas de ~500 m
fino = lambda im: np.abs(np.asarray(im, np.float32) - np.asarray(im.filter(ImageFilter.GaussianBlur(2)), np.float32))
ganan = []
fp, fb = fino(pan_a), fino(base.convert('L'))
for j in range(0, alto - 240, 240):
    for i in range(0, W - 240, 240):
        if fuera[j:j + 240, i:i + 240].mean() < 0.1:
            _, _, q = desfase(a[j:j + 240, i:i + 240], c_al[j:j + 240, i:i + 240]) if False else (0, 0, 0)
            x, y = a[j:j + 240, i:i + 240], c_al[j:j + 240, i:i + 240]
            ganan.append(float((x * y).sum() / (math.sqrt((x * x).sum() * (y * y).sum()) + 1e-9)))
ganan = np.array(ganan)
print(f'celdas de 500 m donde CBERS ve lo mismo que Sentinel (correlación > 0,35): {(ganan > 0.35).mean():.0%} de {len(ganan)}')

# fusión: el color de Sentinel multiplicado por el detalle fino de la pancromática
pa = np.asarray(pan_a, np.float32) + 12
baja = np.asarray(pan_a.filter(ImageFilter.GaussianBlur(4)), np.float32) + 12
razon = np.clip(pa / baja, 0.65, 1.5)
razon[fuera] = 1
pan_a = Image.fromarray(np.where(fuera, 0, np.asarray(pan_a)).astype(np.uint8))
fus = Image.fromarray(np.clip(np.asarray(base, np.float32) * razon[..., None], 0, 255).astype(np.uint8))

fuente = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 22)
vistas = [('Cabecera (parque)', -75.446176, 6.37768), ('Peaje El Trapiche', -75.43296, 6.399593),
          ('Ladera rural al oriente', -75.415, 6.385), ('Ladera rural al occidente', -75.482, 6.390)]
ancho_m, alto_m = 600, 400
lam = Image.new('RGB', (3 * 610 - 10, len(vistas) * 434), 'white')
d = ImageDraw.Draw(lam)
for k, (nombre, lon, lat) in enumerate(vistas):
    x, y = (lon - O) / (E - O) * W, (N - lat) / (N - S) * H - f0
    rw, rh = ancho_m / px_m, alto_m / px_m
    x0 = int(min(max(x - rw / 2, 0), W - rw)); y0 = int(min(max(y - rh / 2, 0), alto - rh))
    caja = (x0, y0, int(x0 + rw), int(y0 + rh))
    for c, (titulo, im) in enumerate([('hoy', base), ('CBERS 2 m (blanco y negro)', pan_a), ('fusión', fus)]):
        r = im.crop(caja).resize((600, 400), Image.BICUBIC).convert('RGB')
        if im is not pan_a:   # mismo aclarado que hace la app
            r = Image.fromarray(np.clip(np.asarray(r, np.float32) * 1.4, 0, 255).astype(np.uint8))
        lam.paste(r, (c * 610, k * 434 + 32))
        d.text((c * 610 + 4, k * 434 + 2), f'{nombre}: {titulo}', fill='black', font=fuente)
lam.save(salida / 'cbers-2m-comparacion.jpg', quality=90)
pan_a.resize((1600, round(alto * 1600 / W)), Image.LANCZOS).save(salida / 'cbers-2m-franja.jpg', quality=88)
