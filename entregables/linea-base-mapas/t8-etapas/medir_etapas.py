"""T8 «Medir cuánto tarda cada etapa de la carga» del mapa 3D.

Sirve la compilación de producción (`dist/recuapp/browser`) con un servidor estático propio (devuelve index.html en las
rutas de Angular y responde 304 a las revalidaciones, como Vercel con max-age=0), abre /mapa3d?perf en Chromium sin
interfaz (Playwright) y lee el resumen que la app deja en `window.__cargaMapa3d` (src/app/features/mapa3d/utils/medir-carga.ts).

Cada vuelta abre un navegador nuevo:
- `frio`: perfil vacío (sin caché HTTP); en la primera vuelta además el servidor recién arrancado;
- `caliente`: la misma pestaña recargada (caché HTTP llena: los datos se revalidan con 304, el JS sale de la caché).
Con --mbps limita la red (CDP Network.emulateNetworkConditions) para ver el peso de la descarga en una conexión real.
Al final, una carga sin ?perf comprueba que no aparece nada (ni panel ni resumen) y lee la marca mapa3d:listo.

Va por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez:

    python -m eim.operation.jobs ... submit --name recuapp-t8-medir --min-ram-mb 3500 -- \
      <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t8-etapas/medir_etapas.py \
      --dist dist/recuapp/browser --vueltas 3 --salida entregables/linea-base-mapas/t8-etapas/medidas.json
"""
import argparse, functools, http.server, json, os, sys, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

ARGS_CHROMIUM = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']
RESUMEN = "() => window.__cargaMapa3d || null"
SIN_PERF = """() => { const m = performance.getEntriesByName('mapa3d:listo').at(-1);
  return m ? { listo: m.startTime, resumen: !!window.__cargaMapa3d,
    panel: [...document.querySelectorAll('body > pre')].some(p => p.textContent.includes('carga del mapa 3D')) } : null; }"""


class Estatico(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=0, must-revalidate')
        super().end_headers()

    def send_head(self):
        ruta = self.translate_path(self.path)
        if not os.path.exists(ruta):          # ruta de Angular: index.html
            self.path = '/index.html'
        return super().send_head()


def servir(carpeta, puerto):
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


def cargar(pg, url, timeout_s, sin_perf=False):
    t0 = time.time()
    pg.goto(url, wait_until='domcontentloaded')
    pg.wait_for_function(SIN_PERF if sin_perf else RESUMEN, timeout=timeout_s * 1000, polling=250)
    pg.wait_for_timeout(1500)   # T10: la marca «completo» (primer cuadro con todo construido) llega justo después de listo
    r = pg.evaluate(SIN_PERF if sin_perf else RESUMEN)
    r['reloj_s'] = round(time.time() - t0, 1)
    return r


def breve(r):
    completo = f", completo {r['completo'] / 1000:.1f} s" if r.get('completo') else ''
    return (f"listo {r['listo'] / 1000:.1f} s, primer cuadro {r['primerCuadro'] / 1000:.1f} s{completo}, "
            f"descargas {(r['datos'] - r['inicio']) / 1000:.1f} s")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', default='dist/recuapp/browser')
    ap.add_argument('--puerto', type=int, default=4281)
    ap.add_argument('--ruta', default='/mapa3d')
    ap.add_argument('--vueltas', type=int, default=3)
    ap.add_argument('--mbps', type=float, default=0, help='limitar la red (0: sin límite)')
    ap.add_argument('--salida', required=True)
    ap.add_argument('--min-mb', type=int, default=3000)
    ap.add_argument('--piso-mb', type=int, default=1024)
    a = ap.parse_args()

    srv = servir(Path(a.dist).resolve(), a.puerto)
    base = f'http://127.0.0.1:{a.puerto}{a.ruta}'
    corridas, consola = [], []
    alto = threading.Event()
    threading.Thread(target=vigilar, args=(a.piso_mb, alto), daemon=True).start()
    try:
        with sync_playwright() as p:
            for v in range(a.vueltas):
                esperar_memoria(a.min_mb)
                nav = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
                ctx = nav.new_context(viewport={'width': 1600, 'height': 900})
                ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
                pg = ctx.new_page()
                pg.on('console', lambda m: consola.append(m.text) if m.type in ('error', 'warning') else None)
                if a.mbps:
                    cdp = ctx.new_cdp_session(pg)
                    bps = a.mbps * 1e6 / 8
                    cdp.send('Network.enable')
                    cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 20,
                                                                  'downloadThroughput': bps, 'uploadThroughput': bps / 4})
                for estado in ('frio', 'caliente'):
                    # la recarga ('caliente') vuelve a la misma dirección con la caché HTTP llena
                    r = cargar(pg, base + '?perf', 240)
                    r.update(vuelta=v + 1, estado=estado, mbps=a.mbps)
                    corridas.append(r)
                    print(f'[{v + 1} {estado}] {breve(r)}', flush=True)
                nav.close()
            # sin ?perf: no debe aparecer nada; la marca «listo» sigue disponible para medir
            esperar_memoria(a.min_mb)
            nav = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
            ctx = nav.new_context(viewport={'width': 1600, 'height': 900})
            ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
            pg = ctx.new_page()
            sin = cargar(pg, base, 240, sin_perf=True)
            time.sleep(2)
            sin.update(pg.evaluate(SIN_PERF))
            print(f"[sin ?perf] listo {sin['listo'] / 1000:.1f} s; resumen={sin['resumen']} panel={sin['panel']}", flush=True)
            nav.close()
    finally:
        alto.set()
        srv.shutdown()
    Path(a.salida).write_text(json.dumps({'fecha': time.strftime('%Y-%m-%d %H:%M'), 'mbps': a.mbps, 'corridas': corridas,
                                          'sin_perf': sin, 'consola': consola[:50]}, ensure_ascii=False, indent=1),
                              encoding='utf-8')
    print(f'guardado {a.salida}', flush=True)


if __name__ == '__main__':
    sys.exit(main())
