"""F2 «Memoria estable» (T5–T7): mide cuánta memoria deja cada ida y vuelta al mapa 3D.

Abre /mapa3d en Chromium sin interfaz (Playwright), espera a que la escena esté construida y 20 s de reposo, sale a
/interactuemos con el enrutador de la app (sin recargar la página: es lo que hace quien navega por el menú), vuelve, y
repite. En cada estado fuerza la recolección de basura (HeapProfiler.collectGarbage, dos veces) y anota:

- `heap_mb`: memoria JS usada (Runtime.getHeapUsage; equivale a performance.memory.usedJSHeapSize, pero sin redondeo);
- `chromium_mb`: memoria privada de todo el árbol de procesos de Chromium (incluye GPU y búferes fuera del heap);
- `vivos`: cuántos objetos de cada clase siguen vivos (Runtime.queryObjects sobre el prototipo: componente del mapa,
  escena, renderizador, geometrías, texturas, lienzos…). Si tras salir queda un componente vivo, algo lo retiene.

`fuga` = heap en reposo con el mapa abierto en la vuelta n menos el de la vuelta n−1. `reposo` = heap 20 s después de la
primera carga.

Con --instantanea <estado> guarda además una instantánea del heap (.heapsnapshot, se abre en DevTools › Memory) en ese
estado: p. ej. `fuera-1` (tras la primera salida) o `mapa-2` (con el mapa abierto en la segunda vuelta).

Va por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), contra una compilación de desarrollo servida aparte
(`ng.getComponent` solo existe en desarrollo):

    python -m eim.operation.jobs ... submit --name recuapp-f2-memoria --min-ram-mb 3500 -- \
      <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/f2-memoria/medir_memoria.py \
      --url http://localhost:4260 --salida entregables/linea-base-mapas/f2-memoria/antes.json
"""
import argparse, json, sys, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

ARGS_CHROMIUM = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']

LISTO = """() => { const e = document.querySelector('app-mapa3d'); if (!e || !window.ng) return false;
  const c = ng.getComponent(e); return !!c && c.construido && !c.cargando(); }"""

# prototipos de las clases a contar; guardar el prototipo no retiene a las instancias
PROTOS = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  // el empaquetador puede renombrar las clases de three (BufferGeometry → _BufferGeometry, BufferGeometry2)
  const base = (o, nombre) => { const re = new RegExp('^_*' + nombre + '\\\\d*$');
    let p = Object.getPrototypeOf(o); while (p && !re.test(p.constructor.name)) p = Object.getPrototypeOf(p); return p; };
  window.__protos = {
    componente: Object.getPrototypeOf(c),
    escena: Object.getPrototypeOf(c.escena),
    renderizador: Object.getPrototypeOf(c.renderer),
    geometria: base(c.terreno.geometry, 'BufferGeometry'),
    material: base(c.terreno.material, 'Material'),
    textura: [c.terreno.material.map, c.texturaRio].find(t => t) ? base([c.terreno.material.map, c.texturaRio].find(t => t), 'Texture') : null,
    malla: base(c.terreno, 'Mesh'),
    lienzo: HTMLCanvasElement.prototype,
    contexto_webgl: (window.WebGL2RenderingContext || WebGLRenderingContext).prototype,
  };
  return Object.keys(window.__protos).filter(k => window.__protos[k]); }"""

IR = """(ruta) => { history.pushState({}, '', ruta); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }"""


class Guardian:
    """Anota el pico de memoria de Chromium y lo mata si la memoria disponible del equipo baja de `piso_mb`."""

    def __init__(self, piso_mb=1024):
        self.piso = piso_mb * 2**20
        self.yo = psutil.Process()
        self.pico_mb = 0.0
        self.abortado = None
        self._fin = threading.Event()
        self._hilo = threading.Thread(target=self._vigilar, daemon=True)

    def hijos(self):
        try:
            return [h for h in self.yo.children(recursive=True) if 'chrom' in h.name().lower() or 'headless' in h.name().lower()]
        except psutil.Error:
            return []

    def privada_mb(self):
        total = 0
        for h in self.hijos():
            try:
                mi = h.memory_info()
                total += getattr(mi, 'private', mi.rss)
            except psutil.Error:
                pass
        return total / 2**20

    def _vigilar(self):
        while not self._fin.wait(0.5):
            self.pico_mb = max(self.pico_mb, self.privada_mb())
            disp = psutil.virtual_memory().available
            if disp < self.piso and not self.abortado:
                self.abortado = f'memoria disponible {disp / 2**20:.0f} MB < {self.piso / 2**20:.0f} MB'
                print(f'[guardian] ABORTA: {self.abortado}', flush=True)
                for h in self.hijos():
                    try:
                        h.kill()
                    except psutil.Error:
                        pass

    def __enter__(self):
        self._hilo.start()
        return self

    def __exit__(self, *_):
        self._fin.set()
        self._hilo.join(2)


def contar(cdp, nombres):
    vivos = {}
    for n in nombres:
        r = cdp.send('Runtime.evaluate', {'expression': f'window.__protos && window.__protos.{n}', 'objectGroup': 'f2'})
        oid = r['result'].get('objectId')
        if not oid:
            continue
        q = cdp.send('Runtime.queryObjects', {'prototypeObjectId': oid, 'objectGroup': 'f2'})
        largo = cdp.send('Runtime.callFunctionOn', {'objectId': q['objects']['objectId'],
                                                    'functionDeclaration': 'function () { return this.length; }',
                                                    'returnByValue': True})
        vivos[n] = largo['result']['value']
    cdp.send('Runtime.releaseObjectGroup', {'objectGroup': 'f2'})
    return vivos


def medir(cdp, g, nombres, estado):
    # lo que reporta la página sin recolección forzada (como lo midió la auditoría con usedJSHeapSize)
    sin_gc = cdp.send('Runtime.getHeapUsage')['usedSize'] / 2**20
    chromium_sin_gc = g.privada_mb()
    for _ in range(2):
        cdp.send('HeapProfiler.collectGarbage')
    time.sleep(1)
    cdp.send('HeapProfiler.collectGarbage')
    uso = cdp.send('Runtime.getHeapUsage')
    m = {'estado': estado, 'heap_sin_gc_mb': round(sin_gc, 1), 'chromium_sin_gc_mb': round(chromium_sin_gc),
         'heap_mb': round(uso['usedSize'] / 2**20, 1), 'heap_total_mb': round(uso['totalSize'] / 2**20, 1),
         'chromium_mb': round(g.privada_mb()), 'vivos': contar(cdp, nombres)}
    for k in ('embedderHeapUsedSize', 'backingStorageSize'):
        if k in uso:
            m[k] = round(uso[k] / 2**20, 1)
    print(f"[medida] {estado}: heap {m['heap_mb']} MB, Chromium {m['chromium_mb']} MB, vivos {m['vivos']}", flush=True)
    return m


def instantanea(cdp, destino):
    print(f'[instantánea] {destino}', flush=True)
    with open(destino, 'w', encoding='utf-8') as f:
        trozo = lambda e: f.write(e['chunk'])
        cdp.on('HeapProfiler.addHeapSnapshotChunk', trozo)
        cdp.send('HeapProfiler.takeHeapSnapshot', {'reportProgress': False, 'captureNumericValue': False})
        cdp.remove_listener('HeapProfiler.addHeapSnapshotChunk', trozo)


def main():
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding='utf-8', errors='replace')
        except AttributeError:
            pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--url', default='http://localhost:4260')
    ap.add_argument('--vueltas', type=int, default=3)
    ap.add_argument('--reposo-s', type=float, default=20)
    ap.add_argument('--fuera-s', type=float, default=8)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--instantanea', action='append', default=[], help='estado en el que guardar el heap (repetible)')
    ap.add_argument('--carpeta-instantaneas', default=None)
    ap.add_argument('--min-mb', type=int, default=3500)
    ap.add_argument('--piso-mb', type=int, default=1024)
    ap.add_argument('--ancho', type=int, default=1600)
    ap.add_argument('--alto', type=int, default=900)
    a = ap.parse_args()

    t0 = time.time()
    while psutil.virtual_memory().available / 2**20 < a.min_mb:
        if time.time() - t0 > 1800:
            sys.exit('no hay memoria disponible suficiente')
        time.sleep(5)

    salida = Path(a.salida)
    carpeta_inst = Path(a.carpeta_instantaneas) if a.carpeta_instantaneas else salida.parent
    medidas = []
    resultado = {'url': a.url, 'ventana': [a.ancho, a.alto], 'reposo_s': a.reposo_s, 'fuera_s': a.fuera_s,
                 'fecha': time.strftime('%Y-%m-%d %H:%M'), 'medidas': medidas}

    with sync_playwright() as p, Guardian(a.piso_mb) as g:
        b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
        ctx = b.new_context(viewport={'width': a.ancho, 'height': a.alto}, device_scale_factor=1,
                            locale='es-CO', timezone_id='America/Bogota')
        ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
        pg = ctx.new_page()
        cdp = ctx.new_cdp_session(pg)
        cdp.send('HeapProfiler.enable')
        cdp.send('Runtime.enable')
        errores = []
        pg.on('pageerror', lambda e: errores.append(str(e)[:300]))

        def guardar():
            resultado['pico_chromium_mb'] = round(g.pico_mb)
            resultado['abortado'] = g.abortado
            resultado['errores_pagina'] = errores[:20]
            salida.write_text(json.dumps(resultado, ensure_ascii=False, indent=1), encoding='utf-8')

        def tomar(estado):
            m = medir(cdp, g, nombres, estado)
            medidas.append(m)
            if estado in a.instantanea:
                instantanea(cdp, carpeta_inst / f'{estado}.heapsnapshot')
            guardar()

        t = time.time()
        pg.goto(a.url + '/mapa3d', wait_until='domcontentloaded')
        pg.wait_for_function(LISTO, timeout=900_000, polling=500)
        resultado['segundos_primera_carga'] = round(time.time() - t, 1)
        nombres = pg.evaluate(PROTOS)
        pg.wait_for_timeout(int(a.reposo_s * 1000))
        tomar('mapa-1')
        for n in range(1, a.vueltas + 1):
            pg.evaluate(IR, '/interactuemos')
            pg.wait_for_function("() => !document.querySelector('app-mapa3d') && location.pathname === '/interactuemos'",
                                 timeout=60_000, polling=200)
            pg.wait_for_timeout(int(a.fuera_s * 1000))
            tomar(f'fuera-{n}')
            pg.evaluate(IR, '/mapa3d')
            t = time.time()
            pg.wait_for_function(LISTO, timeout=900_000, polling=500)
            print(f'[vuelta {n}] mapa listo en {time.time() - t:.1f} s', flush=True)
            pg.wait_for_timeout(int(a.reposo_s * 1000))
            tomar(f'mapa-{n + 1}')

        mapas = [m for m in medidas if m['estado'].startswith('mapa-')]
        resultado['reposo_mb'] = mapas[0]['heap_mb']
        resultado['reposo_sin_gc_mb'] = mapas[0]['heap_sin_gc_mb']
        resultado['reposo_chromium_mb'] = mapas[0]['chromium_mb']
        resultado['fuga_por_vuelta_mb'] = [round(b2['heap_mb'] - b1['heap_mb'], 1) for b1, b2 in zip(mapas, mapas[1:])]
        resultado['fuga_chromium_por_vuelta_mb'] = [b2['chromium_mb'] - b1['chromium_mb'] for b1, b2 in zip(mapas, mapas[1:])]
        guardar()
        print(f"[resumen] reposo {resultado['reposo_mb']} MB; fuga por vuelta {resultado['fuga_por_vuelta_mb']} MB "
              f"(Chromium {resultado['fuga_chromium_por_vuelta_mb']} MB); pico Chromium {g.pico_mb:.0f} MB", flush=True)
        b.close()


if __name__ == '__main__':
    main()
