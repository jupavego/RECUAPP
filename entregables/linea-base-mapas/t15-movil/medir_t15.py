"""T15: el mapa 3D en un teléfono emulado (modo ligero), antes y después, y el escritorio sin cambios.

Sirve una compilación de desarrollo (`--dist`, usa `ng.getComponent`) con el servidor estático de T8 y abre
/mapa3d?perf&capas en Chromium sin interfaz (opciones de scripts/linea_base/capturar.py).

`--modo movil`: viewport 390 × 844, densidad 3, táctil y móvil (agente de Android), `navigator.deviceMemory = 4` y la
CPU frenada 4× por CDP (`Emulation.setCPUThrottlingRate`; frena el hilo principal de la pestaña, no la GPU ni los
hilos de trabajo). `--modo escritorio`: 1600 × 900, densidad 1, sin freno (como T12 y T16).

Mide:
1. carga: `primerCuadro`, `listo` y `completo` de `?perf` (s desde que se abre la página).
2. memoria: montón JS (`performance.memory`, con `--enable-precise-memory-info`) ahora y pico (muestreado cada
   250 ms desde el arranque), y pico del árbol de procesos de Chromium (psutil, `Guardian`).
3. por vista (camaras.json, en modo foto como T12): triángulos cargados y los que la cámara dibuja ahora, llamadas
   (`resumenCapas(false)`), más `renderer.info` del último cuadro (incluye sombras). Captura PNG de cada vista.
4. cuadros por segundo (solo móvil): sin modo foto ni ritmo pleno, en reposo (25–35 s tras el último gesto) y moviendo
   la cámara (órbita continua de 6 s) en la vista general y en la del parque.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t15-movil/medir_t15.py \
      --dist dist/t15-despues/browser --modo movil --salida entregables/linea-base-mapas/t15-movil/movil-despues.json \
      --capturas entregables/linea-base-mapas/t15-movil/capturas-movil-despues
"""
import argparse, importlib.util, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, FIJAR_3D, OCULTAR, Guardian  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

_t8 = AQUI.parent / 't8-etapas' / 'medir_etapas.py'
_spec = importlib.util.spec_from_file_location('medir_etapas', _t8)
t8 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(t8)

AGENTE_MOVIL = ('Mozilla/5.0 (Linux; Android 13; SM-A346M) AppleWebKit/537.36 (KHTML, like Gecko) '
                'Chrome/131.0.0.0 Mobile Safari/537.36')
VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-05-cantera', '3d-08-calle-parque']
CAPTURAS = {'3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-08-calle-parque'}

INICIO = """(() => { try { localStorage.setItem('mapa3d-tutorial-visto', '1'); } catch (e) {}
  window.__heapPico = 0;
  setInterval(() => { const m = performance.memory; if (m && m.usedJSHeapSize > window.__heapPico) window.__heapPico = m.usedJSHeapSize; }, 250); })();"""
MEMORIA_4 = "Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => 4 });"

ESTADO = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); const r = c.renderer;
  return { ligero: c.ligero ?? null, ratio: r.getPixelRatio(), lienzo: [r.domElement.width, r.domElement.height],
    deviceMemory: navigator.deviceMemory ?? null, punteroGrueso: matchMedia('(pointer: coarse)').matches,
    sombra: c.sol?.shadow?.mapSize?.x ?? null, heapMB: +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1),
    heapPicoMB: +(window.__heapPico / 2 ** 20).toFixed(1), geometrias: r.info.memory.geometries, texturas: r.info.memory.textures }; }"""

VISTA = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); const i = c.renderer.info.render;
  const capas = c.resumenCapas(false);
  const suma = k => capas.reduce((s, x) => s + x[k], 0);
  return { triangulosCargados: suma('triangulos'), trisAhora: suma('trisAhora'), llamadasAhora: suma('llamadasAhora'),
    mallas: suma('mallas'), geometriaMB: +suma('geometriaMB').toFixed(1), infoTriangulos: i.triangles, infoLlamadas: i.calls,
    capas: capas.filter(x => x.triangulos > 0 || x.llamadasAhora > 0).map(x => ({ capa: x.capa, mallas: x.mallas,
      triangulos: x.triangulos, trisAhora: x.trisAhora, llamadasAhora: x.llamadasAhora, geometriaMB: x.geometriaMB })) }; }"""

CONTAR = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  window.__cuadros = [];
  const o = c.renderizar; c.renderizar = function () { window.__cuadros.push(performance.now()); return o.apply(this, arguments); };
  return true; }"""

# toca la página (cuenta como gesto para el reposo de T16) y devuelve la hora
GESTO = """() => { document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 200, clientY: 400 }));
  return performance.now(); }"""

# órbita continua alrededor del objetivo (mueve la cámara: el mapa lo cuenta como uso)
ORBITA = """(seg) => new Promise(fin => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const t0 = performance.now(), o = c.controles.target, p = c.camara.position.clone().sub(o);
  const paso = () => { const t = performance.now() - t0;
    const a = t / 1000 * 0.35, x = p.x * Math.cos(a) - p.z * Math.sin(a), z = p.x * Math.sin(a) + p.z * Math.cos(a);
    c.camara.position.set(o.x + x, o.y + p.y, o.z + z); c.controles.update();
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 200 + (t % 50), clientY: 400 }));
    if (t < seg * 1000) requestAnimationFrame(paso); else fin(t0); };
  requestAnimationFrame(paso); })"""

ESTADISTICA = """([a, b]) => { const f = window.__cuadros.filter(t => t >= a && t < b), d = [];
  for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]); d.sort((x, y) => x - y);
  const q = p => d.length ? +d[Math.min(d.length - 1, Math.floor(p * d.length))].toFixed(1) : null;
  return { fps: +(f.length / ((b - a) / 1000)).toFixed(1), msMediana: q(0.5), msP95: q(0.95) }; }"""


def contexto(b, movil):
    if movil:
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True,
                            user_agent=AGENTE_MOVIL, locale='es-CO', timezone_id='America/Bogota')
        ctx.add_init_script(MEMORIA_4)
    else:
        ctx = b.new_context(viewport={'width': 1600, 'height': 900}, device_scale_factor=1, locale='es-CO',
                            timezone_id='America/Bogota')
    ctx.add_init_script(INICIO)
    return ctx


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--modo', choices=['movil', 'escritorio'], required=True)
    ap.add_argument('--capturas', required=True)
    ap.add_argument('--consulta', default='', help='parámetros extra, p. ej. ligero=0')
    ap.add_argument('--freno', type=float, default=4, help='freno de CPU en móvil (1 = sin freno)')
    ap.add_argument('--puerto', type=int, default=4293)
    a = ap.parse_args()
    movil = a.modo == 'movil'
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    vistas = {v['id']: v for v in cfg['vistas_3d']}
    carpeta = Path(a.capturas)
    carpeta.mkdir(parents=True, exist_ok=True)
    url = f'http://127.0.0.1:{a.puerto}/mapa3d?perf&capas' + (f'&{a.consulta}' if a.consulta else '')
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist, 'modo': a.modo, 'url': url,
           'freno_cpu': a.freno if movil else 1, 'vistas': {}}
    errores = []
    log = lambda *x: print('[t15]', *x, flush=True)
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    try:
        with Guardian(1024) as g, sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM + ['--enable-precise-memory-info'])
            ctx = contexto(b, movil)
            pg = ctx.new_page()
            pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
            if movil and a.freno > 1:
                cdp = ctx.new_cdp_session(pg)
                cdp.send('Emulation.setCPUThrottlingRate', {'rate': a.freno})
            t0 = time.time()
            pg.goto(url, wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            pg.wait_for_function("() => window.__cargaMapa3d && window.__cargaMapa3d.completo", timeout=1_200_000, polling=500)
            r = pg.evaluate("() => window.__cargaMapa3d")
            res['carga_s'] = {k: round(r[k] / 1000, 2) for k in ('primerCuadro', 'listo', 'completo') if r.get(k)}
            res['carga_s']['reloj'] = round(time.time() - t0, 1)
            log('carga:', res['carga_s'])
            pg.wait_for_timeout(15000)     # fachadas y cercas se arman en lotes después de «listo»
            res['estado'] = pg.evaluate(ESTADO)
            log('estado:', res['estado'])
            for vid in VISTAS:
                v = vistas[vid]
                pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
                pg.wait_for_timeout(6000)
                info = pg.evaluate(VISTA)
                res['vistas'][vid] = info
                log(f"{vid}: {info['trisAhora'] / 1e6:.2f} M triángulos ahora, {info['llamadasAhora']} llamadas;"
                    f" info.render {info['infoTriangulos'] / 1e6:.2f} M / {info['infoLlamadas']}")
                if vid in CAPTURAS:     # sin los paneles de ?perf, que tapan media pantalla del teléfono
                    pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = 'hidden')")
                    pg.screenshot(path=str(carpeta / f'{vid}.png'))
                    pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = '')")
            res['estado_tras_vistas'] = pg.evaluate(ESTADO)
            if movil:
                c = "ng.getComponent(document.querySelector('app-mapa3d'))"
                pg.evaluate(f"() => {{ const c = {c}; if (c.modoFoto()) c.alternarFoto(); c.ritmoPleno = false; }}")
                pg.evaluate(CONTAR)
                res['fps'] = {}
                for vid in ['3d-01-general', '3d-02-parque-catedral']:
                    v = vistas[vid]
                    pg.evaluate(FIJAR_3D, {'foto': False, 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
                    pg.wait_for_timeout(2000)
                    t = pg.evaluate(ORBITA, 6)
                    mov = pg.evaluate(ESTADISTICA, [t + 1000, t + 6000])
                    t = pg.evaluate(GESTO)
                    pg.wait_for_timeout(35000)
                    rep = pg.evaluate(ESTADISTICA, [t + 25000, t + 35000])
                    res['fps'][vid] = {'moviendo': mov, 'reposo_25_35s': rep}
                    log(f'fps {vid}: moviendo {mov}, reposo {rep}')
            res['estado_final'] = pg.evaluate(ESTADO)
            b.close()
        res['pico_chromium_mb'] = round(g.pico_mb)
        res['guardian'] = g.resumen()
    finally:
        srv.shutdown()
    res['errores'] = errores
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    log(f"errores de consola: {len(errores)}; pico Chromium {res.get('pico_chromium_mb')} MB -> {a.salida}")


if __name__ == '__main__':
    main()
