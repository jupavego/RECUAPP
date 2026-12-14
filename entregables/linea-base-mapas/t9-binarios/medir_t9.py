"""T9 · Carga del mapa 3D antes/después de pasar rasante y calzada a binario, en la misma franja.

Sirve dos compilaciones de producción (antes y después) con el servidor estático de T8 y abre /mapa3d?perf en Chromium sin
interfaz, alternando antes/después en cada vuelta (perfil nuevo: frío, y la misma pestaña recargada: caliente). Por carga:
- el resumen de ?perf (window.__cargaMapa3d: primer, listo, completo, etapas, fuentes, hilo de la calzada);
- memoria pico: suma de la memoria privada de los procesos «renderer» de Chromium (incluye el hilo de la calzada), muestreada
  cada 100 ms desde fuera; y el pico del heap JS del hilo principal (performance.memory, --enable-precise-memory-info,
  muestreado en la página cada 50 ms);
- los avisos de consola (no debe haber «precálculo» ni «se usa … .json»).

Por la cola de TRADINGBOT (C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez:
    python -m eim.operation.jobs ... submit --name recuapp-t9-medir --min-ram-mb 3500 -- \
      <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t9-binarios/medir_t9.py \
      --antes <dist antes>/browser --despues dist/t9-despues/browser --vueltas 3 --salida .../medidas.json
"""
import argparse, functools, http.server, json, os, statistics, sys, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

ARGS_CHROMIUM = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader',
                 '--enable-precise-memory-info']
RESUMEN = "() => window.__cargaMapa3d || null"
HEAP = """() => { window.__heapPico = 0; const f = () => { const m = performance.memory; if (m) window.__heapPico =
  Math.max(window.__heapPico, m.usedJSHeapSize); }; f(); setInterval(f, 50); }"""
MARCAS = """() => Object.fromEntries(['rasante: abrir binario', 'rasante: binario abierto', 'calzada hilo: envío',
  'calzada hilo: enviado', 'calzada hilo: respuesta'].map(n => [n, performance.getEntriesByName('mapa3d:' + n).at(-1)?.startTime ?? null]))"""


class Estatico(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=0, must-revalidate')
        super().end_headers()

    def send_head(self):
        if not os.path.exists(self.translate_path(self.path)):
            self.path = '/index.html'
        return super().send_head()


def servir(carpeta, puerto):
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', puerto), functools.partial(Estatico, directory=str(carpeta)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def esperar_memoria(min_mb):
    while psutil.virtual_memory().available < min_mb * 2**20:
        print(f'[memoria] esperando {min_mb} MB libres', flush=True)
        time.sleep(5)


def renderers():
    out = []
    for h in psutil.Process().children(recursive=True):
        try:
            if '--type=renderer' in ' '.join(h.cmdline()):
                out.append(h)
        except psutil.Error:
            pass
    return out


class Muestreo:
    """Pico de la memoria privada de los renderers (MB) mientras dura una carga; mata Chromium si el equipo se queda sin memoria."""
    def __init__(self, piso_mb):
        self.piso_mb, self.pico, self.alto = piso_mb, 0, threading.Event()
        threading.Thread(target=self.correr, daemon=True).start()

    def correr(self):
        while not self.alto.wait(0.1):
            if psutil.virtual_memory().available < self.piso_mb * 2**20:
                print('[guardian] memoria baja: cierro Chromium', flush=True)
                for h in psutil.Process().children(recursive=True):
                    try:
                        h.kill()
                    except psutil.Error:
                        pass
            total = 0
            for h in renderers():
                try:
                    total += h.memory_info().private
                except psutil.Error:
                    pass
            self.pico = max(self.pico, total / 2**20)

    def fin(self):
        self.alto.set()
        return round(self.pico)


def cargar(pg, url, piso_mb):
    mu = Muestreo(piso_mb)
    t0 = time.time()
    pg.goto(url, wait_until='domcontentloaded')
    pg.wait_for_function(RESUMEN, timeout=240_000, polling=250)
    pg.wait_for_timeout(1500)
    r = pg.evaluate(RESUMEN)
    r['marcas'] = pg.evaluate(MARCAS)
    r['heap_pico_mb'] = round(pg.evaluate('() => window.__heapPico || 0') / 2**20, 1)
    r['renderer_pico_mb'] = mu.fin()
    r['reloj_s'] = round(time.time() - t0, 1)
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--antes', required=True)
    ap.add_argument('--despues', required=True)
    ap.add_argument('--vueltas', type=int, default=3)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--min-mb', type=int, default=3000)
    ap.add_argument('--piso-mb', type=int, default=1024)
    a = ap.parse_args()
    srvs = {'antes': (servir(Path(a.antes).resolve(), 4291), 4291), 'despues': (servir(Path(a.despues).resolve(), 4292), 4292)}
    corridas = []
    try:
        with sync_playwright() as p:
            for v in range(a.vueltas):
                orden = ['antes', 'despues'] if v % 2 == 0 else ['despues', 'antes']
                for version in orden:
                    esperar_memoria(a.min_mb)
                    nav = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
                    ctx = nav.new_context(viewport={'width': 1600, 'height': 900})
                    ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
                    ctx.add_init_script(f'({HEAP})()')
                    pg = ctx.new_page()
                    consola = []
                    pg.on('console', lambda m: consola.append(m.text) if m.type in ('error', 'warning') else None)
                    for estado in ('frio', 'caliente'):
                        consola.clear()
                        r = cargar(pg, f'http://127.0.0.1:{srvs[version][1]}/mapa3d?perf', a.piso_mb)
                        r.update(version=version, vuelta=v + 1, estado=estado, consola=list(consola))
                        corridas.append(r)
                        print(f"[{v + 1} {version} {estado}] primer {r['primerCuadro'] / 1000:.1f} s, listo {r['listo'] / 1000:.1f} s, "
                              f"completo {(r.get('completo') or 0) / 1000:.1f} s, heap pico {r['heap_pico_mb']} MB, "
                              f"renderer pico {r['renderer_pico_mb']} MB, avisos {len(consola)}", flush=True)
                    nav.close()
    finally:
        for s, _ in srvs.values():
            s.shutdown()

    def med(version, estado, f):
        xs = [f(r) for r in corridas if r['version'] == version and (estado is None or r['estado'] == estado)]
        xs = [x for x in xs if x is not None]
        return round(statistics.median(xs), 1) if xs else None
    campos = {
        'primer_s': lambda r: r['primerCuadro'] / 1000, 'listo_s': lambda r: r['listo'] / 1000,
        'completo_s': lambda r: (r.get('completo') or 0) / 1000 or None, 'descargas_s': lambda r: (r['datos'] - r['inicio']) / 1000,
        'fuente_rasante_s': lambda r: r['fuentes'].get('rasante', 0) / 1000, 'fuente_calzada_s': lambda r: r['fuentes'].get('calzada', 0) / 1000,
        'hilo_copia_ms': lambda r: r['hiloCalzada'] and r['hiloCalzada']['enviado'] - r['hiloCalzada']['envio'],
        'hilo_respuesta_s': lambda r: r['hiloCalzada'] and r['hiloCalzada']['respuesta'] / 1000,
        'heap_pico_mb': lambda r: r['heap_pico_mb'], 'renderer_pico_mb': lambda r: r['renderer_pico_mb'],
    }
    for nombre in ('rasante e industrias (ubicar)', 'calzada (espera del hilo y mallas)', 'terreno (construir) y envío al hilo de calzada'):
        campos['etapa ' + nombre] = (lambda n: lambda r: next((e['ms'] for e in r['etapas'] if e['nombre'] == n), None))(nombre)
    resumen = {e: {v: {k: med(v, e, f) for k, f in campos.items()} for v in ('antes', 'despues')} for e in ('frio', 'caliente')}
    Path(a.salida).write_text(json.dumps({'fecha': time.strftime('%Y-%m-%d %H:%M'), 'resumen_medianas': resumen, 'corridas': corridas},
                                         ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(resumen, ensure_ascii=False, indent=1))
    print(f'guardado {a.salida}', flush=True)


if __name__ == '__main__':
    sys.exit(main())
