"""Graba el reel «recuaapp.com» cuadro a cuadro y lo monta con la música.

Pasos (python -I grabar_reel.py <paso> [...]):
  audio    corta la pista (dos compases antes del drop hasta el final del reel), fundido y −14 LUFS → audio-reel.m4a
  servir   solo sirve la carpeta en http://127.0.0.1:9981 (vista previa: /reel.html; un cuadro: /reel.html?t=12.5)
  cuadro   PNG de revisión de los instantes dados: python -I grabar_reel.py cuadro 3.9 12.5 18
  grabar   abre reel.html?grabar=1 en Chrome sin ventana; la página manda cada cuadro y este script lo guarda en cuadros/
  portada  el cuadro de portada (reel.html?teaser=portada) → portada.png / portada.jpg
  teasers  los tres teasers en historia (9:16) y feed (4:5) → teasers/
  video    portada (0,5 s) + cuadros + audio → RECUAPP-reel-dominio.mp4 (H.264, 30 fps, carátula incrustada) y versión WhatsApp
Sin pasos: audio, grabar, portada, video.
"""
import json
import shutil
import subprocess
import sys
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

AQUI = Path(__file__).resolve().parent
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
PUERTO = 9981
MUSICA = AQUI / 'musica' / 'berrydeep-funky-summer-house-565437.mp3'
CUADROS = AQUI / 'cuadros'
SALIDA = AQUI / 'RECUAPP-reel-dominio.mp4'
LIVIANO = AQUI / 'RECUAPP-reel-dominio-whatsapp.mp4'
FPS = 30
# Portada: el video abre con medio segundo del cuadro final (logo y dominio sobre el mapa completo) y luego vuelve al
# principio. Así el primer cuadro, el que las redes usan de miniatura, es la portada; la música arranca medio segundo antes
# para que el drop siga cayendo en el mismo golpe.
PORTADA_S = 0.5
PORTADA = AQUI / 'portada.png'


def guion():
    return json.loads((AQUI / 'reel-datos.json').read_text(encoding='utf-8'))['guion']


class Receptor(SimpleHTTPRequestHandler):
    fin = threading.Event()

    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0))
        cuerpo = self.rfile.read(n)
        if self.path.startswith('/cuadro/'):
            i = int(self.path.rsplit('/', 1)[1])
            (CUADROS / f'{i:04d}.png').write_bytes(cuerpo)
            if i % 60 == 0:
                print(f'  cuadro {i}', flush=True)
        elif self.path == '/fin':
            Receptor.fin.set()
        self.send_response(204)
        self.end_headers()


def servidor():
    s = ThreadingHTTPServer(('127.0.0.1', PUERTO), partial(Receptor, directory=str(AQUI)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


def chrome(url, extra=()):
    perfil = tempfile.mkdtemp(prefix='reel-chrome-')
    args = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
            '--renderer-process-limit=1', '--disable-extensions', '--no-first-run', f'--user-data-dir={perfil}',
            *extra, url]
    return args, perfil


def paso_audio():
    g = guion()
    fin = g['fin'] + PORTADA_S
    inicio = g['inicio_musica'] - PORTADA_S
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{inicio:.3f}', '-t', f'{fin:.3f}', '-i', str(MUSICA),
                    '-af', f'afade=t=in:d=0.03,afade=t=out:st={fin - 1.45:.3f}:d=1.45,loudnorm=I=-14:TP=-1.5:LRA=11',
                    '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', str(AQUI / 'audio-reel.m4a')], check=True)
    print('audio-reel.m4a')


def paso_cuadro(tiempos):
    s = servidor()
    try:
        for t in tiempos:
            png = AQUI / 'revision' / f'cuadro-{float(t):05.2f}.png'
            png.parent.mkdir(exist_ok=True)
            args, perfil = chrome(f'http://127.0.0.1:{PUERTO}/reel.html?grabar&t={t}',
                                  ['--window-size=1080,1920', '--virtual-time-budget=60000', f'--screenshot={png}'])
            # «grabar» oculta el botón y quita márgenes; con t= se dibuja solo ese instante y no manda cuadros
            subprocess.run(args, check=True, capture_output=True, timeout=300)
            shutil.rmtree(perfil, ignore_errors=True)
            print(png.relative_to(AQUI))
    finally:
        s.shutdown()


def foto(teaser, png):
    """Un cuadro fijo de reel.html en modo teaser (1, 2, 3 o portada) → png de 1080 × 1920."""
    args, perfil = chrome(f'http://127.0.0.1:{PUERTO}/reel.html?grabar&teaser={teaser}',
                          ['--window-size=1080,1920', '--virtual-time-budget=60000', f'--screenshot={png}'])
    subprocess.run(args, check=True, capture_output=True, timeout=300)
    shutil.rmtree(perfil, ignore_errors=True)


def paso_portada():
    from PIL import Image
    s = servidor()
    try:
        foto('portada', PORTADA)
    finally:
        s.shutdown()
    Image.open(PORTADA).convert('RGB').save(PORTADA.with_suffix('.jpg'), quality=95)
    print('portada.png y portada.jpg')


def paso_teasers():
    """Los tres teasers en 9:16 (historias) y recortados a 4:5 (feed, 1080 × 1350: de y=150 a y=1500)."""
    from PIL import Image
    carpeta = AQUI / 'teasers'
    carpeta.mkdir(exist_ok=True)
    s = servidor()
    try:
        for n in (1, 2, 3):
            historia = carpeta / f'teaser-{n}-historia.png'
            foto(n, historia)
            im = Image.open(historia).convert('RGB')
            im.save(historia.with_suffix('.jpg'), quality=94)
            im.crop((0, 150, 1080, 1500)).save(carpeta / f'teaser-{n}-feed.jpg', quality=94)
            historia.unlink()
            print(f'teaser {n}: historia y feed')
    finally:
        s.shutdown()


def paso_grabar():
    if CUADROS.exists():
        shutil.rmtree(CUADROS)
    CUADROS.mkdir()
    s = servidor()
    args, perfil = chrome(f'http://127.0.0.1:{PUERTO}/reel.html?grabar=1', ['--window-size=1080,1920'])
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not Receptor.fin.wait(timeout=1800):
            raise SystemExit('la página no terminó de mandar los cuadros en 30 min')
    finally:
        proc.kill()
        s.shutdown()
        shutil.rmtree(perfil, ignore_errors=True)
    print(f'{len(list(CUADROS.glob("*.png")))} cuadros en cuadros/')


def paso_video():
    """Portada (PORTADA_S) + cuadros, con la música; la portada va además incrustada como carátula del MP4."""
    jpg = PORTADA.with_suffix('.jpg')
    for salida, crf, lado in ((SALIDA, 17, None), (LIVIANO, 24, '720:1280')):
        escala = f',scale={lado}:flags=lanczos' if lado else ''
        filtro = (f'[0:v]fps={FPS},setsar=1,format=rgb24[p];[1:v]setsar=1,format=rgb24[c];'
                  f'[p][c]concat=n=2:v=1:a=0{escala},format=yuv420p[v]')
        subprocess.run(['ffmpeg', '-v', 'error', '-y',
                        '-loop', '1', '-framerate', str(FPS), '-t', str(PORTADA_S), '-i', str(PORTADA),
                        '-framerate', str(FPS), '-i', str(CUADROS / '%04d.png'),
                        '-i', str(AQUI / 'audio-reel.m4a'), '-i', str(jpg),
                        '-filter_complex', filtro, '-map', '[v]', '-map', '2:a', '-map', '3:v',
                        '-c:v:0', 'libx264', '-preset', 'slow', '-crf', str(crf), '-tune', 'animation', '-threads', '2',
                        '-c:v:1', 'mjpeg', '-disposition:v:1', 'attached_pic', '-c:a', 'copy',  # sin -shortest: la carátula es 1 cuadro
                        '-t', f"{guion()['fin'] + PORTADA_S:.3f}", '-movflags', '+faststart', str(salida)], check=True)
        print(f'{salida.name}: {salida.stat().st_size / 1e6:.1f} MB')


def main():
    pasos = sys.argv[1:] or ['audio', 'grabar', 'portada', 'video']
    if pasos[0] == 'cuadro':
        return paso_cuadro(pasos[1:])
    if pasos[0] == 'servir':
        servidor()
        print(f'http://127.0.0.1:{PUERTO}/reel.html')
        threading.Event().wait()
    for p in pasos:
        {'audio': paso_audio, 'grabar': paso_grabar, 'video': paso_video, 'teasers': paso_teasers,
         'portada': paso_portada}[p]()


if __name__ == '__main__':
    main()
