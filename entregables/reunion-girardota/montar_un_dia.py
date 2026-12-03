"""Monta «Un día en Girardota» (16:9, 1920×1080, 30 fps) a partir de los cuadros grabados del mapa 3D.

Cuadros: <CUADROS>/<(toma+1)*10000 + i>.jpg (grabados en localhost:4200/mapa3d con reloj virtual).
Salidas en esta carpeta:
  un-dia-en-girardota.mp4        calidad alta para proyectar (crf 18)
  un-dia-en-girardota-web.mp4    liviano para la presentación en línea (≤ 15 MB)
  timelapse-360.mp4              solo el timelapse, sin rótulos (fondo del cierre)
  un-dia-still.jpg, timelapse-still.jpg   cuadros fijos para las miniaturas

Uso: python -I montar_un_dia.py <carpeta de cuadros>
"""
import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

CUADROS = sys.argv[1]
AQUI = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(AQUI, 'build'); os.makedirs(TMP, exist_ok=True)
FUENTES = os.path.join(os.environ['LOCALAPPDATA'], 'Microsoft', 'Windows', 'Fonts')
F_TIT = os.path.join(FUENTES, 'Nunito-Black.ttf')
F_SUB = os.path.join(FUENTES, 'Nunito-ExtraBold.ttf')
FPS = 30

TOMAS = [  # (n cuadros, momento, lugar)
    (210, 'AMANECER', 'Vereda La Holanda'),
    (210, 'MAÑANA', 'Vereda San Andrés'),
    (270, 'MEDIODÍA', 'Parque principal'),
    (180, 'ATARDECER', 'Camino al peaje El Trapiche'),
    (180, 'NOCHE', 'Parque principal'),
    (720, 'UN DÍA COMPLETO', 'Casco urbano en 360°'),
]


def rotulo(momento: str, lugar: str, ruta: str) -> None:
    """Rótulo abajo a la izquierda: momento en dorado y el lugar debajo, sobre un velo suave."""
    im = Image.new('RGBA', (1920, 1080), (0, 0, 0, 0))
    velo = Image.new('RGBA', (1920, 1080), (0, 0, 0, 0))
    dv = ImageDraw.Draw(velo)
    for y in range(760, 1080):                       # degradado de abajo hacia arriba
        a = int(150 * ((y - 760) / 320) ** 1.6)
        dv.line([(0, y), (1100, y)], fill=(23, 38, 27, a))
    im = Image.alpha_composite(im, velo)
    d = ImageDraw.Draw(im)
    d.text((110, 900), momento, font=ImageFont.truetype(F_SUB, 34), fill=(224, 179, 58, 255))
    d.text((106, 942), lugar, font=ImageFont.truetype(F_TIT, 64), fill=(245, 240, 234, 255))
    im.save(ruta)


def cierre(ruta: str) -> None:
    im = Image.new('RGBA', (1920, 1080), (23, 38, 27, 140))
    d = ImageDraw.Draw(im)
    f1, f2 = ImageFont.truetype(F_TIT, 104), ImageFont.truetype(F_SUB, 40)
    for txt, f, y, col in [('Su plan, sobre su territorio', f1, 450, (245, 240, 234, 255)),
                           ('RECUAPP · Girardota', f2, 600, (143, 214, 176, 255))]:
        w = d.textlength(txt, font=f)
        d.text(((1920 - w) / 2, y), txt, font=f, fill=col)
    im.save(ruta)


def ff(*args: str) -> None:
    subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *args], check=True)


clips = []
for k, (n, momento, lugar) in enumerate(TOMAS):
    dur = n / FPS
    png = os.path.join(TMP, f'rotulo_{k}.png'); rotulo(momento, lugar, png)
    out = os.path.join(TMP, f'toma_{k}.mp4')
    if os.path.exists(out) and k < len(TOMAS) - 1:
        clips.append((out, dur)); continue
    fin = out; out = out[:-4] + '.parcial.mp4'
    ent = ['-framerate', str(FPS), '-start_number', str((k + 1) * 10000), '-i', os.path.join(CUADROS, '%05d.jpg')]
    if k < len(TOMAS) - 1:
        filtro = (f'[1]format=rgba,fade=in:st=0.5:d=0.5:alpha=1,fade=out:st={dur - 1.3:.2f}:d=0.5:alpha=1[r];'
                  f'[0][r]overlay=0:0,format=yuv420p')
        ff(*ent, '-loop', '1', '-t', f'{dur:.3f}', '-i', png, '-filter_complex', filtro,
           '-frames:v', str(n), '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-threads', '2', '-x264-params', 'rc-lookahead=8', out)
    else:   # timelapse: rótulos pintados cuadro a cuadro con Pillow (poca memoria), luego solo codificar
        cpng = os.path.join(TMP, 'cierre.png'); cierre(cpng)
        rot, cie = Image.open(png).convert('RGBA'), Image.open(cpng).convert('RGBA')
        tl = os.path.join(TMP, 'tl'); os.makedirs(tl, exist_ok=True)
        rampa = lambda t, a, b: max(0.0, min(1.0, (t - a) / (b - a)))
        for i in range(n):
            dst = os.path.join(tl, f'{i:05d}.jpg')
            if os.path.exists(dst):
                continue
            t = i / FPS
            im = Image.open(os.path.join(CUADROS, f'{(k + 1) * 10000 + i:05d}.jpg')).convert('RGBA')
            for capa, a in ((rot, rampa(t, 0.5, 1.0) * (1 - rampa(t, 6.0, 6.6))), (cie, rampa(t, dur - 3.5, dur - 2.7))):
                if a > 0:
                    c = capa.copy(); c.putalpha(capa.getchannel('A').point(lambda v, a=a: int(v * a)))
                    im = Image.alpha_composite(im, c)
            im.convert('RGB').save(dst + '.tmp.jpg', quality=92); os.replace(dst + '.tmp.jpg', dst)
        ff('-framerate', str(FPS), '-i', os.path.join(tl, '%05d.jpg'), '-frames:v', str(n), '-vf', 'format=yuv420p',
           '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-threads', '2', '-x264-params', 'rc-lookahead=8', out)
        # timelapse limpio, liviano, para el fondo del cierre de la presentación
        ff(*ent, '-frames:v', str(n), '-vf', 'scale=1600:900,format=yuv420p', '-c:v', 'libx264', '-b:v', '1500k',
           '-maxrate', '2000k', '-bufsize', '4000k', '-preset', 'fast', '-threads', '2', '-x264-params', 'rc-lookahead=8', '-an',
           os.path.join(AQUI, 'timelapse-360.mp4'))
    os.replace(out, fin); out = fin
    clips.append((out, dur))

# unir con cortes directos (sin recodificar: casi no usa memoria) y luego una sola pasada con fundido de entrada y salida
lista = os.path.join(TMP, 'lista.txt')
with open(lista, 'w', encoding='utf-8') as f:
    for p, _ in clips:
        f.write("file '" + p.replace(os.sep, '/') + "'\n")
unido = os.path.join(TMP, 'unido.mp4')
ff('-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', unido)
total = sum(d for _, d in clips)
alta = os.path.join(AQUI, 'un-dia-en-girardota.mp4')
ff('-i', unido, '-vf', f'fade=in:st=0:d=0.8,fade=out:st={total - 1.0:.2f}:d=1.0,format=yuv420p', '-c:v', 'libx264',
   '-crf', '18', '-preset', 'fast', '-threads', '2', '-x264-params', 'rc-lookahead=8', '-movflags', '+faststart', alta)
ff('-i', alta, '-vf', 'scale=1600:900', '-c:v', 'libx264', '-b:v', '1700k', '-maxrate', '2200k', '-bufsize', '4400k',
   '-preset', 'fast', '-threads', '2', '-x264-params', 'rc-lookahead=8', '-movflags', '+faststart', '-an', os.path.join(AQUI, 'un-dia-en-girardota-web.mp4'))
ff('-ss', '3', '-i', alta, '-frames:v', '1', '-q:v', '3', os.path.join(AQUI, 'un-dia-still.jpg'))
ff('-i', os.path.join(CUADROS, '60120.jpg'), '-vf', 'scale=1600:900', '-q:v', '3', os.path.join(AQUI, 'timelapse-still.jpg'))
print(f'listo: {total:.1f} s')

