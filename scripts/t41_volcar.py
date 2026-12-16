"""T41 · Vuelca las mallas del mapa 3D de todo el municipio, tal como las arma el navegador, para hornear teselas.

Sirve la compilación (`ng build`) en 127.0.0.1, abre `/mapa3d?tiles=volcar` en Chromium sin interfaz (Playwright, el
venv de T25), espera a que la escena termine de construirse (y los lotes de fachadas), y pide al mapa
`capaTeselas3d.enviarVolcado()`: el navegador manda cada arreglo a este mismo proceso (POST /parte, se apilan en
volcado.bin) y al final el manifiesto (POST /volcado.json). Después: `node scripts/hornear_teselas.mjs`.

El volcado (~0,5 GB) no se sube al repositorio. Abre un navegador con el mapa completo (~2,3 GB): en este equipo va por
la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), por ejemplo:

    <python de TRADINGBOT> -m eim.operation.jobs --data-dir <...> submit --name recuapp-t41-volcar --cwd <worktree>
      --min-ram-mb 3000 -- <venv de T25>/python.exe -I scripts/t41_volcar.py --dist dist/recuapp/browser

Opciones: --salida <carpeta> (por defecto entregables/linea-base-mapas/t41-generador/volcado), --puerto-web 4261,
--puerto 4239.
"""
import argparse, functools, http.server, importlib.util, json, os, sys, threading, time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

spec = importlib.util.spec_from_file_location('medir_t15', RAIZ / 'entregables/linea-base-mapas/t15-movil/medir_t15.py')
t15 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t15)
log = lambda *x: print('[t41]', *x, flush=True)


class Estatico(http.server.SimpleHTTPRequestHandler):
    """La compilación tal cual, con las rutas de Angular a index.html."""
    def log_message(self, *a):
        pass

    def send_head(self):
        ruta = self.translate_path(self.path.split('?')[0])
        if not os.path.isfile(ruta):
            self.path = '/index.html'
        return super().send_head()


def receptor(carpeta: Path, puerto: int, listo: threading.Event):
    binario = open(carpeta / 'volcado.bin', 'wb')
    largo = [0]
    cerrojo = threading.Lock()

    class Manejador(http.server.BaseHTTPRequestHandler):
        def _cors(self):
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_POST(self):
            n = int(self.headers.get('Content-Length', 0))
            datos = self.rfile.read(n)
            cuerpo = b'{}'
            if self.path == '/parte':
                with cerrojo:
                    desde = largo[0]
                    binario.write(datos)
                    largo[0] += len(datos)
                cuerpo = json.dumps({'desde': desde}).encode()
            elif self.path == '/volcado.json':
                binario.flush()
                (carpeta / 'volcado.json').write_bytes(datos)
                log(f'manifiesto: {len(datos):,} bytes; binario: {largo[0]:,} bytes')
                listo.set()
            else:
                self.send_response(404)
                self._cors()
                self.end_headers()
                return
            self.send_response(200)
            self._cors()
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(cuerpo)))
            self.end_headers()
            self.wfile.write(cuerpo)

        def log_message(self, *a):
            pass

    srv = http.server.ThreadingHTTPServer(('127.0.0.1', puerto), Manejador)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, binario


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', default=str(RAIZ / 'dist/recuapp/browser'))
    ap.add_argument('--salida', default=str(RAIZ / 'entregables/linea-base-mapas/t41-generador/volcado'))
    ap.add_argument('--puerto-web', type=int, default=4261)
    ap.add_argument('--puerto', type=int, default=4239)
    ap.add_argument('--min-mb', type=int, default=2800)
    a = ap.parse_args()
    carpeta = Path(a.salida)
    carpeta.mkdir(parents=True, exist_ok=True)
    web = http.server.ThreadingHTTPServer(('127.0.0.1', a.puerto_web), functools.partial(Estatico, directory=a.dist))
    web.daemon_threads = True
    threading.Thread(target=web.serve_forever, daemon=True).start()
    listo = threading.Event()
    srv, binario = receptor(carpeta, a.puerto, listo)
    if not esperar_memoria(a.min_mb, 1800):
        sys.exit(2)
    consola = []
    with sync_playwright() as p, Guardian(1024) as g:
        b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM + ['--enable-precise-memory-info'])
        ctx = t15.contexto(b, False)
        pg = ctx.new_page()
        pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:300]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:300]}'))
        t0 = time.time()
        pg.goto(f'http://127.0.0.1:{a.puerto_web}/mapa3d?tiles=volcar&perf', wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function('() => window.__mapa3d && window.__mapa3d.construido && !window.__mapa3d.cargando()', timeout=1_500_000, polling=1000)
        log(f'escena construida en {time.time() - t0:.0f} s')
        # las fachadas siguen por lotes después de «construido»: se espera a que su número no cambie
        quieto, ultimo = 0, None
        for _ in range(300):
            pg.wait_for_timeout(1000)
            n = pg.evaluate('() => window.__mapa3d.mallasFachadas.length')
            quieto = quieto + 1 if n == ultimo and n > 0 else 0
            ultimo = n
            if quieto >= 5:
                break
        log(f'fachadas: {ultimo} mallas')
        t1 = time.time()
        r = pg.evaluate('async () => await window.__mapa3d.capaTeselas3d.enviarVolcado()')
        listo.wait(600)
        log(f'volcado: {r} en {time.time() - t1:.0f} s; pico de Chromium {g.pico_mb:.0f} MB')
        b.close()
    binario.close()
    srv.shutdown()
    web.shutdown()
    for c in consola[:30]:
        log(c)
    if g.abortado:
        log('ABORTADO:', g.abortado)
        sys.exit(1)


if __name__ == '__main__':
    main()
