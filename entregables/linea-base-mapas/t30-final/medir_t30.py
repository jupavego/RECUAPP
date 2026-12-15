"""T30: verificación final del mapa 3D frente a la línea base (T25). Reúne en un script los métodos de T8, T14, T15 y T16.

Dos modos, en Chromium sin interfaz (1600 × 900 en escritorio; en teléfono emulado el de T15: 390 × 844, densidad 3,
táctil, agente de Android, `navigator.deviceMemory = 4` y CPU frenada 4×, así que el modo ligero se activa solo):

`--modo carga` (compilación de **producción**, servidor estático de T8): `--vueltas` cargas en frío de /mapa3d?perf, cada
una con un navegador nuevo y perfil vacío. Por carga anota:
  - `primerCuadro`, `listo` y `completo` de `?perf` (s desde que se abre la página);
  - montón JS (`performance.memory`, `--enable-precise-memory-info`): pico durante la carga (muestreado cada 250 ms) y
    20 s después de `completo` (métrica «reposo» del plan);
  - pico del árbol de procesos de Chromium (`Guardian` de T25);
  - cada respuesta de red (dirección, bytes recibidos, tipo): el servidor local no comprime; el resumen estima lo que
    viajaría comprimido en `resumir_t30.py`;
  - mensajes de consola (errores y avisos).
  `--consola` además abre /, /mapa y /mapa3d sin ?perf y guarda todo lo que escribe la consola.

`--modo vistas` (compilación de **desarrollo**, usa `ng.getComponent`): una carga, y en cada vista de día de camaras.json
(modo foto, como T12–T15) triángulos cargados y dibujados y llamadas (`resumenCapas`), el **cuadro** de T14 (mediana de 15
`renderizar()` con `readPixels`), niveles de detalle y una captura de la página. Luego cuadros por segundo de T15/T16 en
la vista general y en la del parque: moviendo la cámara (órbita de 6 s) y en reposo (25–35 s tras el último gesto).

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t30-final/medir_t30.py --modo carga \
      --dist dist/recuapp/browser --plataforma escritorio --vueltas 5 --salida entregables/linea-base-mapas/t30-final/carga-escritorio.json
"""
import argparse, importlib.util, json, statistics, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, FIJAR_3D, OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t8 = _cargar('medir_etapas', AQUI.parent / 't8-etapas' / 'medir_etapas.py')
t15 = _cargar('medir_t15', AQUI.parent / 't15-movil' / 'medir_t15.py')
t14 = _cargar('medir_t14', AQUI.parent / 't14-lod' / 'medir_t14.py')

VISTAS_DIA = ['3d-01-general', '3d-02-parque-catedral', '3d-03-la-holanda', '3d-04-peaje-trapiche', '3d-05-cantera',
              '3d-06-vereda-alta-el-yarumo', '3d-08-calle-parque']
HEAP = "() => ({ ahora: performance.memory.usedJSHeapSize / 2 ** 20, pico: (window.__heapPico || 0) / 2 ** 20 })"
log = lambda *x: print('[t30]', *x, flush=True)


def nuevo(p, movil, freno):
    b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM + ['--enable-precise-memory-info', '--js-flags=--expose-gc'])
    ctx = t15.contexto(b, movil)
    pg = ctx.new_page()
    if movil and freno > 1:
        ctx.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', {'rate': freno})
    return b, pg


def red(pg):
    """Respuestas de red por CDP: bytes recibidos (encodedDataLength) y tipo."""
    cdp = pg.context.new_cdp_session(pg)
    cdp.send('Network.enable')
    urls, tipos, bytes_ = {}, {}, {}
    cdp.on('Network.responseReceived', lambda e: (urls.__setitem__(e['requestId'], e['response']['url']),
                                                  tipos.__setitem__(e['requestId'], e['response'].get('mimeType'))))
    cdp.on('Network.loadingFinished', lambda e: bytes_.__setitem__(e['requestId'], e.get('encodedDataLength', 0)))
    return lambda: [{'url': urls[i], 'tipo': tipos.get(i), 'bytes': bytes_.get(i, 0)} for i in urls]


def carga(a, p, movil, base):
    corridas = []
    for v in range(a.vueltas):
        esperar_memoria(a.min_mb, 1800)
        consola = []
        with Guardian(1024) as g:
            try:
                b, pg = nuevo(p, movil, a.freno)
                pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
                pg.on('pageerror', lambda e: consola.append(f'[pageerror] {e}'))
                respuestas = red(pg)
                t0 = time.time()
                pg.goto(base + '/mapa3d?perf', wait_until='domcontentloaded')
                pg.wait_for_function("() => window.__cargaMapa3d && window.__cargaMapa3d.completo", timeout=1_200_000,
                                     polling=250)
                r = pg.evaluate("() => window.__cargaMapa3d")
                fila = {k: round(r[k] / 1000, 2) for k in ('primerCuadro', 'listo', 'completo') if r.get(k)}
                fila['reloj_s'] = round(time.time() - t0, 1)
                fila['heap_pico_carga_mb'] = round(pg.evaluate(HEAP)['pico'], 1)
                pg.wait_for_timeout(20000)
                h = pg.evaluate(HEAP)
                fila['heap_reposo_20s_mb'] = round(h['ahora'], 1)
                fila['heap_pico_mb'] = round(h['pico'], 1)
                fila['respuestas'] = respuestas()
                b.close()
            except Exception as e:  # el guardián mató el navegador, o falló la carga
                fila = {'error': str(e).splitlines()[0][:300]}
        fila.update(vuelta=v + 1, pico_chromium_mb=round(g.pico_mb), guardian=g.resumen(), consola=consola)
        corridas.append(fila)
        log(f"[{v + 1}] primer {fila.get('primerCuadro')} · listo {fila.get('listo')} · completo {fila.get('completo')} s;"
            f" heap pico {fila.get('heap_pico_mb')} MB, reposo {fila.get('heap_reposo_20s_mb')} MB;"
            f" Chromium {fila['pico_chromium_mb']} MB; {len(fila.get('respuestas', []))} respuestas; consola {len(consola)}")
    res = {'corridas': corridas}
    buenas = [c for c in corridas if 'error' not in c]
    if buenas:
        res['medianas'] = {k: statistics.median([c[k] for c in buenas if k in c])
                           for k in ('primerCuadro', 'listo', 'completo', 'heap_pico_mb', 'heap_reposo_20s_mb',
                                     'pico_chromium_mb')}
    if a.consola:
        esperar_memoria(a.min_mb, 1800)
        todo = []
        with Guardian(1024):
            b, pg = nuevo(p, movil, 1)
            pg.on('console', lambda m: todo.append({'ruta': ruta, 'tipo': m.type, 'texto': m.text[:400]}))
            pg.on('pageerror', lambda e: todo.append({'ruta': ruta, 'tipo': 'pageerror', 'texto': str(e)[:400]}))
            for ruta in ('/', '/mapa', '/mapa3d'):
                pg.goto(base + ruta, wait_until='domcontentloaded')
                if ruta == '/mapa3d':
                    pg.wait_for_function("() => performance.getEntriesByName('mapa3d:listo').length > 0", timeout=600_000,
                                         polling=500)
                pg.wait_for_timeout(8000)
            b.close()
        res['consola_sin_perf'] = todo
        log('consola sin ?perf:', len(todo), 'mensajes;', sum(m['tipo'] in ('error', 'pageerror') for m in todo), 'errores')
    return res


def vistas(a, p, movil, base, cfg):
    vs = {v['id']: v for v in cfg['vistas_3d']}
    carpeta = Path(a.capturas) if a.capturas else None
    if carpeta:
        carpeta.mkdir(parents=True, exist_ok=True)
    res, errores = {'vistas': {}}, []
    esperar_memoria(a.min_mb, 1800)
    with Guardian(1024) as g:
        b, pg = nuevo(p, movil, a.freno)
        pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
        t0 = time.time()
        pg.goto(base + '/mapa3d?perf&capas', wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function("() => window.__cargaMapa3d && window.__cargaMapa3d.completo", timeout=1_200_000, polling=500)
        r = pg.evaluate("() => window.__cargaMapa3d")
        res['carga_s'] = {k: round(r[k] / 1000, 2) for k in ('primerCuadro', 'listo', 'completo') if r.get(k)}
        res['carga_s']['reloj'] = round(time.time() - t0, 1)
        log('carga:', res['carga_s'])
        pg.wait_for_timeout(15000)     # fachadas y cercas se arman en lotes después de «listo»
        res['estado'] = pg.evaluate(t15.ESTADO)
        res['heap_tras_gc_mb'] = pg.evaluate("async () => { for (let i = 0; i < 3; i++) { window.gc && gc(); "
                                             "await new Promise(r => setTimeout(r, 500)); } "
                                             "return +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1); }")
        log('estado:', res['estado'], 'heap tras gc', res['heap_tras_gc_mb'])
        for vid in VISTAS_DIA:
            v = vs[vid]
            pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
            pg.wait_for_timeout(6000)
            info = pg.evaluate(t15.VISTA)
            info['cuadro'] = pg.evaluate(t14.CUADRO)
            info['niveles'] = pg.evaluate(t14.NIVELES)
            res['vistas'][vid] = info
            log(f"{vid}: {info['trisAhora'] / 1e6:.2f} M triángulos, {info['llamadasAhora']} llamadas; cuadro {info['cuadro']}")
            if carpeta:
                pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = 'hidden')")
                pg.screenshot(path=str(carpeta / f'{vid}.png'))
                pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = '')")
        res['estado_tras_vistas'] = pg.evaluate(t15.ESTADO)
        c = "ng.getComponent(document.querySelector('app-mapa3d'))"
        pg.evaluate(f"() => {{ const c = {c}; if (c.modoFoto()) c.alternarFoto(); c.ritmoPleno = false; }}")
        pg.evaluate(t15.CONTAR)
        res['fps'] = {}
        for vid in ['3d-01-general', '3d-02-parque-catedral']:
            v = vs[vid]
            pg.evaluate(FIJAR_3D, {'foto': False, 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
            pg.wait_for_timeout(2000)
            t = pg.evaluate(t15.ORBITA, 6)
            mov = pg.evaluate(t15.ESTADISTICA, [t + 1000, t + 6000])
            t = pg.evaluate(t15.GESTO)
            pg.wait_for_timeout(35000)
            rep = pg.evaluate(t15.ESTADISTICA, [t + 25000, t + 35000])
            res['fps'][vid] = {'moviendo': mov, 'reposo_25_35s': rep}
            log(f'fps {vid}: moviendo {mov}, reposo {rep}')
        res['estado_final'] = pg.evaluate(t15.ESTADO)
        b.close()
    res['pico_chromium_mb'] = round(g.pico_mb)
    res['guardian'] = g.resumen()
    res['errores'] = errores
    return res


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--modo', choices=['carga', 'vistas'], required=True)
    ap.add_argument('--dist', required=True)
    ap.add_argument('--plataforma', choices=['escritorio', 'movil'], required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--vueltas', type=int, default=5)
    ap.add_argument('--consola', action='store_true')
    ap.add_argument('--capturas', default='')
    ap.add_argument('--freno', type=float, default=4)
    ap.add_argument('--puerto', type=int, default=4301)
    ap.add_argument('--min-mb', type=int, default=3300)
    a = ap.parse_args()
    movil = a.plataforma == 'movil'
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    base = f'http://127.0.0.1:{a.puerto}'
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    try:
        with sync_playwright() as p:
            datos = carga(a, p, movil, base) if a.modo == 'carga' else vistas(a, p, movil, base, cfg)
    finally:
        srv.shutdown()
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'modo': a.modo, 'dist': a.dist, 'plataforma': a.plataforma,
           'freno_cpu': a.freno if movil else 1, **datos}
    Path(a.salida).parent.mkdir(parents=True, exist_ok=True)
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    log('->', a.salida)


if __name__ == '__main__':
    main()
