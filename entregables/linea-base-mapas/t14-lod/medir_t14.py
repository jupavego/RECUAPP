"""T14: detalle según la distancia. Mide el mapa 3D antes y después en las vistas fijas de la línea base (T25).

Sirve una compilación de desarrollo (`--dist`, usa `ng.getComponent`) con el servidor estático de T8 y abre
/mapa3d?perf&capas en Chromium sin interfaz, con las mismas opciones que T12, T13 y T15 (1600 × 900, densidad 1).
`--modo movil` repite el teléfono emulado de T15 (390 × 844, densidad 3, táctil, deviceMemory 4, CPU frenada 4×).

Mide:
1. carga: `primerCuadro`, `listo` y `completo` de `?perf` (s desde que se abre la página);
2. memoria: montón JS ahora y pico (muestreado cada 250 ms) y pico del árbol de procesos de Chromium (`Guardian`);
3. por vista (camaras.json, en modo foto como T12): triángulos y llamadas que la cámara dibuja ahora por capa
   (`resumenCapas(false)`), y el **cuadro**: 15 `renderizar()` seguidos (tras 3 de calentamiento), cada uno con un
   `readPixels` de 1 píxel para esperar a la GPU (como la métrica «cuadro» del plan); mediana y p90 en ms, y los
   triángulos y llamadas que de verdad recibió la GPU en ese cuadro (`renderer.info`, cielo, nubes y sombras incluidos);
4. cuántas teselas de árboles van en cada nivel y cuántos vehículos en cada versión (si la compilación lo expone);
5. una captura PNG de cada vista (sin los paneles de ?perf).

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t14-lod/medir_t14.py \
      --dist dist/t14-despues/browser --salida entregables/linea-base-mapas/t14-lod/escritorio-despues.json \
      --capturas entregables/linea-base-mapas/t14-lod/capturas-despues
"""
import argparse, importlib.util, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, FIJAR_3D, OCULTAR, Guardian  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t8 = _cargar('medir_etapas', AQUI.parent / 't8-etapas' / 'medir_etapas.py')
t15 = _cargar('medir_t15', AQUI.parent / 't15-movil' / 'medir_t15.py')

VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-05-cantera', '3d-08-calle-parque']

CUADRO = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); const r = c.renderer;
  const gl = r.getContext(), px = new Uint8Array(4), ms = [];
  let tris = 0, llamadas = 0;
  for (let k = 0; k < 18; k++) {
    r.info.autoReset = false; r.info.reset();
    const t0 = performance.now();
    c.renderizar();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t = performance.now() - t0;
    if (k >= 3) { ms.push(t); tris = r.info.render.triangles; llamadas = r.info.render.calls; }
  }
  r.info.autoReset = true;
  ms.sort((a, b) => a - b);
  return { msMediana: +ms[Math.floor(ms.length / 2)].toFixed(2), msP90: +ms[Math.floor(ms.length * 0.9)].toFixed(2),
    msMin: +ms[0].toFixed(2), gpuTriangulos: tris, gpuLlamadas: llamadas }; }"""

# niveles de detalle en uso (las propiedades nuevas de T14 pueden no existir en la compilación de «antes»)
NIVELES = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const a = c.teselasArboles ?? [], b = c.bloquesArboles ?? [];
  const r = { arbolesCompletos: a.filter(t => t.cerca.visible).length, arbolesMedios: a.filter(t => t.medio?.visible).length,
    arbolesSimples: a.filter(t => t.lejos.visible).length, bloquesSimples: b.filter(x => x.lejos.visible).length,
    teselasArboles: a.length };
  if (c.flota) { r.vehiculosCompletos = 0; r.vehiculosSimples = 0;
    for (const mallas of c.flota) if (mallas[0]?.visible) r.vehiculosCompletos += mallas[0].count;
    for (const m of (c.flotaSimple ?? [])) if (m.visible) r.vehiculosSimples += m.count;
    r.vehiculosTotal = (c.autos?.length ?? 0) + (c.autosRed?.length ?? 0); }
  return r; }"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--capturas', required=True)
    ap.add_argument('--modo', choices=['movil', 'escritorio'], default='escritorio')
    ap.add_argument('--consulta', default='', help='parámetros extra, p. ej. ligero=1')
    ap.add_argument('--freno', type=float, default=4, help='freno de CPU en móvil (1 = sin freno)')
    ap.add_argument('--puerto', type=int, default=4294)
    a = ap.parse_args()
    movil = a.modo == 'movil'
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    vistas = {v['id']: v for v in cfg['vistas_3d']}
    carpeta = Path(a.capturas)
    carpeta.mkdir(parents=True, exist_ok=True)
    url = f'http://127.0.0.1:{a.puerto}/mapa3d?perf&capas' + (f'&{a.consulta}' if a.consulta else '')
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist, 'modo': a.modo, 'url': url, 'vistas': {}}
    errores = []
    log = lambda *x: print('[t14]', *x, flush=True)
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    try:
        with Guardian(1024) as g, sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM + ['--enable-precise-memory-info'])
            ctx = t15.contexto(b, movil)
            pg = ctx.new_page()
            pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
            if movil and a.freno > 1:
                ctx.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', {'rate': a.freno})
            t0 = time.time()
            pg.goto(url, wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            pg.wait_for_function("() => window.__cargaMapa3d && window.__cargaMapa3d.completo", timeout=1_200_000, polling=500)
            r = pg.evaluate("() => window.__cargaMapa3d")
            res['carga_s'] = {k: round(r[k] / 1000, 2) for k in ('primerCuadro', 'listo', 'completo') if r.get(k)}
            res['carga_s']['reloj'] = round(time.time() - t0, 1)
            log('carga:', res['carga_s'])
            pg.wait_for_timeout(15000)     # fachadas y cercas se arman en lotes después de «listo»
            res['estado'] = pg.evaluate(t15.ESTADO)
            log('estado:', res['estado'])
            for vid in VISTAS:
                v = vistas[vid]
                pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
                pg.wait_for_timeout(6000)
                info = pg.evaluate(t15.VISTA)
                info['cuadro'] = pg.evaluate(CUADRO)
                info['niveles'] = pg.evaluate(NIVELES)
                res['vistas'][vid] = info
                log(f"{vid}: {info['trisAhora'] / 1e6:.2f} M triángulos, {info['llamadasAhora']} llamadas;"
                    f" cuadro {info['cuadro']}; niveles {info['niveles']}")
                pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = 'hidden')")
                pg.screenshot(path=str(carpeta / f'{vid}.png'))
                pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = '')")
            res['estado_final'] = pg.evaluate(t15.ESTADO)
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
