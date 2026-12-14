"""T11 «Caché permanente para los datos del mapa»: cuántas peticiones a /data/ llegan al servidor en la segunda visita.

Sirve la compilación de producción (`dist/recuapp/browser`) emulando las cabeceras de producción y cuenta, en el propio
servidor, cada petición a /data/ con su respuesta (200 = descarga, 304 = revalidación):

- `--cabeceras vercel` (lo de T11): /data/…?v=<huella> → `public, max-age=31536000, immutable` (regla de vercel.json);
  lo demás → `public, max-age=0, must-revalidate` (lo que Vercel pone por defecto a un estático).
- `--cabeceras antes`: todo con `max-age=0, must-revalidate`, como estaba antes de T11.

En un Chromium sin interfaz (perfil nuevo, caché HTTP vacía) abre /mapa3d?perf y espera el resumen de carga
(`window.__cargaMapa3d`, T8): es la **primera visita**. Luego vuelve a la misma dirección en la misma pestaña
(**segunda visita**: navegación normal, como quien vuelve al sitio) y por último la recarga (**recarga**).
`revalida` = peticiones de /data/ que el navegador volvió a preguntar (304). Guarda una captura de la segunda visita.

Va por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez:

    python -m eim.operation.jobs ... submit --name recuapp-t11-cache --min-ram-mb 3000 -- \
      <venv con playwright y psutil>/python.exe -I entregables/linea-base-mapas/t11-cache/medir_cache.py \
      --dist dist/recuapp/browser --cabeceras vercel --salida entregables/linea-base-mapas/t11-cache/despues.json
"""
import argparse, functools, http.server, json, os, sys, threading, time
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

import psutil
from playwright.sync_api import sync_playwright

ARGS_CHROMIUM = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']
RESUMEN = "() => window.__cargaMapa3d || null"
INMUTABLE = 'public, max-age=31536000, immutable'
REVALIDAR = 'public, max-age=0, must-revalidate'


class Estatico(http.server.SimpleHTTPRequestHandler):
    modo = 'vercel'
    registro = []          # (visita, ruta, estado)
    visita = ['-']
    candado = threading.Lock()

    def log_message(self, *a):
        pass

    def log_request(self, code='-', size='-'):
        ruta = self.path
        if urlsplit(ruta).path.startswith('/data/'):
            with self.candado:
                self.registro.append((self.visita[0], ruta, int(code) if str(code).isdigit() else code))

    def end_headers(self):
        p = urlsplit(self.path)
        versionado = p.path.startswith('/data/') and 'v' in parse_qs(p.query)
        self.send_header('Cache-Control', INMUTABLE if (self.modo == 'vercel' and versionado) else REVALIDAR)
        super().end_headers()

    def send_head(self):
        ruta = self.translate_path(self.path)
        if not os.path.exists(ruta):          # ruta de Angular: index.html
            self.path = '/index.html'
        return super().send_head()


def servir(carpeta, puerto, modo):
    Estatico.modo = modo
    h = functools.partial(Estatico, directory=str(carpeta))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', puerto), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def esperar_memoria(min_mb):
    while psutil.virtual_memory().available < min_mb * 2**20:
        print(f'[memoria] esperando {min_mb} MB libres', flush=True)
        time.sleep(5)


def vigilar(piso_mb, alto):
    """Mata Chromium si la memoria disponible baja del piso (protege la captura de TRADINGBOT)."""
    yo = psutil.Process()
    while not alto.wait(0.5):
        if psutil.virtual_memory().available < piso_mb * 2**20:
            print('[guardian] memoria baja: cierro Chromium', flush=True)
            for h in yo.children(recursive=True):
                try:
                    h.kill()
                except psutil.Error:
                    pass


def resumir(registro, visita):
    filas = [(r, e) for v, r, e in registro if v == visita]
    return {
        'peticiones_data': len(filas),
        'descarga': sum(1 for _, e in filas if e == 200 or e == 206),
        'revalida': sum(1 for _, e in filas if e == 304),
        'otras': sorted({str(e) for _, e in filas if e not in (200, 206, 304)}),
        'sin_version': sorted({r for r, _ in filas if 'v=' not in r}),
        'rutas': sorted(f'{e} {r}' for r, e in filas),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', default='dist/recuapp/browser')
    ap.add_argument('--puerto', type=int, default=4282)
    ap.add_argument('--ruta', default='/mapa3d?perf')
    ap.add_argument('--cabeceras', choices=['vercel', 'antes'], default='vercel')
    ap.add_argument('--salida', required=True)
    ap.add_argument('--captura', default='')
    ap.add_argument('--min-mb', type=int, default=3000)
    ap.add_argument('--piso-mb', type=int, default=1024)
    a = ap.parse_args()

    srv = servir(Path(a.dist).resolve(), a.puerto, a.cabeceras)
    url = f'http://127.0.0.1:{a.puerto}{a.ruta}'
    consola, visitas = [], {}
    alto = threading.Event()
    threading.Thread(target=vigilar, args=(a.piso_mb, alto), daemon=True).start()
    try:
        esperar_memoria(a.min_mb)
        with sync_playwright() as p:
            nav = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
            ctx = nav.new_context(viewport={'width': 1600, 'height': 900})
            ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
            pg = ctx.new_page()
            pg.on('console', lambda m: consola.append(m.text) if m.type in ('error', 'warning') else None)
            for nombre in ('primera', 'segunda', 'recarga'):
                Estatico.visita[0] = nombre
                t0 = time.time()
                if nombre == 'recarga':
                    pg.reload(wait_until='domcontentloaded')
                else:
                    pg.goto(url, wait_until='domcontentloaded')
                pg.wait_for_function(RESUMEN, timeout=240_000, polling=250)
                r = pg.evaluate(RESUMEN)
                time.sleep(6)          # lo que se pide después de «listo» (avión a los 5 s, capas diferidas)
                if nombre == 'segunda' and a.captura:
                    pg.screenshot(path=a.captura)
                Estatico.visita[0] = '-'
                visitas[nombre] = {'listo_s': round(r['listo'] / 1000, 1), 'reloj_s': round(time.time() - t0, 1),
                                   **resumir(Estatico.registro, nombre)}
                v = visitas[nombre]
                print(f"[{nombre}] /data/: {v['peticiones_data']} peticiones · {v['descarga']} descargas · "
                      f"{v['revalida']} revalidaciones · listo {v['listo_s']} s", flush=True)
            nav.close()
    finally:
        alto.set()
        srv.shutdown()
    Path(a.salida).write_text(json.dumps({'fecha': time.strftime('%Y-%m-%d %H:%M'), 'cabeceras': a.cabeceras,
                                          'ruta': a.ruta, 'visitas': visitas, 'consola': consola[:50]},
                                         ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'guardado {a.salida}', flush=True)


if __name__ == '__main__':
    sys.exit(main())
