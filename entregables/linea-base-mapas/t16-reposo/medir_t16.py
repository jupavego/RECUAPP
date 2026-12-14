"""T16: ritmo de dibujo del mapa 3D en reposo. Cuadros por segundo y CPU del navegador, antes y después.

Sirve una compilación de desarrollo (`--dist`, usa `ng.getComponent`) con el servidor estático de T8, abre /mapa3d en
Chromium sin interfaz (opciones de scripts/linea_base/capturar.py) y, ya construida la escena, cuenta cada llamada a
`renderizar()` (un cuadro dibujado) y mide:

1. reposo: sin tocar nada, cuadros por segundo y CPU (proceso de la pestaña y proceso de la GPU, por psutil) en dos
   ventanas: 3–13 s tras el último gesto (ritmo de siempre) y 25–45 s (pasados los 20 s de reposo).
2. despertar: 5 veces, tras el reposo, mueve el ratón sobre el lienzo y mide cuánto tarda el primer cuadro (desde el
   evento) y el ritmo del segundo siguiente.
3. animación a 10 fps: cuánto avanza el agua del río (`texturaRio.offset.y`) y el reloj de los pájaros por segundo de
   reloj, en reposo y con el mapa en uso (deben coincidir: las animaciones van por tiempo, no por cuadro).
4. pestaña oculta: `document.hidden` forzado a true + `visibilitychange` (sin interfaz Chromium no oculta pestañas);
   cuadros en 5 s.
5. casos de ritmo pleno: modo fotografía, `ritmoPleno = true` (lo mismo que `?ritmo=pleno`) y la carga con `?perf`;
   cuadros por segundo pasados 25 s de reposo.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t16-reposo/medir_t16.py \
      --dist dist/t16-despues/browser --salida entregables/linea-base-mapas/t16-reposo/despues.json
"""
import argparse, importlib.util, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import LISTO_3D, Guardian, navegador, pagina_nueva  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

_t8 = AQUI.parent / 't8-etapas' / 'medir_etapas.py'
_spec = importlib.util.spec_from_file_location('medir_etapas', _t8)
t8 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(t8)

# cuenta cada cuadro dibujado y anota los gestos (en captura: llegan antes que los del mapa)
CONTAR = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  window.__cuadros = []; window.__gestos = [];
  const o = c.renderizar; c.renderizar = function () { window.__cuadros.push(performance.now()); return o.apply(this, arguments); };
  addEventListener('pointermove', () => window.__gestos.push(performance.now()), { capture: true });
  return true; }"""

CUADROS = """([a, b]) => window.__cuadros.filter(t => t >= a && t < b).length"""
AHORA = """() => performance.now()"""

# estado de las animaciones: agua del río y reloj de los pájaros
ANIM = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  return { t: performance.now(), agua: c.texturaRio ? c.texturaRio.offset.y : null, pajaros: c.tiempoPajaros ?? null }; }"""

OCULTAR_PESTANA = """(v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v ? 'hidden' : 'visible' });
  document.dispatchEvent(new Event('visibilitychange')); return document.hidden; }"""


def cpu_s(g):
    """Segundos de CPU acumulados por tipo de proceso de Chromium (renderer = pestaña, gpu-process, resto)."""
    out = {'pestana': 0.0, 'gpu': 0.0, 'resto': 0.0}
    for pr in g.hijos():
        try:
            ct = pr.cpu_times()
            cmd = ' '.join(pr.cmdline())
        except Exception:
            continue
        k = 'pestana' if '--type=renderer' in cmd else 'gpu' if '--type=gpu-process' in cmd else 'resto'
        out[k] += ct.user + ct.system
    return out


def ventana(pg, g, desde_s, hasta_s, t_gesto):
    """Espera a que pase la ventana [desde, hasta) s tras el gesto y devuelve fps y CPU (% de un núcleo) en ella."""
    ahora = pg.evaluate(AHORA)
    espera = t_gesto + desde_s * 1000 - ahora
    if espera > 0:
        pg.wait_for_timeout(espera)
    c0, w0 = cpu_s(g), time.perf_counter()
    pg.wait_for_timeout((hasta_s - desde_s) * 1000)
    c1, w1 = cpu_s(g), time.perf_counter()
    n = pg.evaluate(CUADROS, [t_gesto + desde_s * 1000, t_gesto + hasta_s * 1000])
    dur = w1 - w0
    cpu = {k: round((c1[k] - c0[k]) / dur * 100, 1) for k in c0}
    cpu['total'] = round(sum(cpu.values()), 1)
    return {'ventana_s': [desde_s, hasta_s], 'fps': round(n / (hasta_s - desde_s), 1), 'cpu_pct_nucleo': cpu}


def gesto(pg, x=800, y=450):
    pg.mouse.move(x, y)
    pg.mouse.move(x + 3, y + 2)
    pg.wait_for_timeout(50)
    return pg.evaluate("() => window.__gestos[window.__gestos.length - 1]")


def abrir(p, g, url, errores):
    b = navegador(p)
    pg = pagina_nueva(b, {'ancho': 1600, 'alto': 900}, 1)
    pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
    pg.goto(url, wait_until='domcontentloaded')
    pg.wait_for_function(LISTO_3D, timeout=900_000, polling=500)
    pg.wait_for_timeout(8000)     # la sombra de arranque y los primeros segundos (4 s de «cargando» en el bucle)
    pg.evaluate(CONTAR)
    return b, pg


def tasa_anim(pg, seg):
    a = pg.evaluate(ANIM)
    pg.wait_for_timeout(seg * 1000)
    b = pg.evaluate(ANIM)
    dt = (b['t'] - a['t']) / 1000
    r = {'agua_por_s': None, 'pajaros_por_s': None}
    if a['agua'] is not None:
        r['agua_por_s'] = round((a['agua'] - b['agua']) / dt, 4)
    if a['pajaros'] is not None:
        r['pajaros_por_s'] = round((b['pajaros'] - a['pajaros']) / dt, 3)
    return r


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--puerto', type=int, default=4292)
    a = ap.parse_args()
    base = f'http://127.0.0.1:{a.puerto}/mapa3d'
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist}
    errores = []
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    log = lambda *x: print('[t16]', *x, flush=True)
    try:
        with Guardian(1024) as g, sync_playwright() as p:
            # ── 1–4: carga normal
            b, pg = abrir(p, g, base, errores)
            t = gesto(pg)
            res['uso_3_13s'] = ventana(pg, g, 3, 13, t)
            log('tras el gesto, 3–13 s:', res['uso_3_13s'])
            res['reposo_25_45s'] = ventana(pg, g, 25, 45, t)
            log('reposo, 25–45 s:', res['reposo_25_45s'])
            res['anim_reposo'] = tasa_anim(pg, 6)
            log('animación en reposo:', res['anim_reposo'])
            # despertar: 5 veces (cada una tras 22 s de reposo)
            desp = []
            for i in range(5):
                if i:
                    pg.wait_for_timeout(22_000)
                t = gesto(pg, 700 + i * 20, 400)
                pg.wait_for_timeout(1200)
                prim = pg.evaluate("(t) => (window.__cuadros.find(x => x >= t) ?? NaN) - t", t)
                n = pg.evaluate(CUADROS, [t + 100, t + 1100])
                desp.append({'primer_cuadro_ms': round(prim, 1), 'fps_1s': n})
            res['despertar'] = desp
            log('despertar:', desp)
            # animación con el mapa en uso: el ratón se mueve sin parar mientras se mide
            pg.evaluate("() => { window.__mov = setInterval(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 600 + Math.random() * 10, clientY: 400 })), 50); }")
            res['anim_uso'] = tasa_anim(pg, 6)
            pg.evaluate("() => clearInterval(window.__mov)")
            log('animación en uso:', res['anim_uso'])
            # pestaña oculta
            pg.evaluate(OCULTAR_PESTANA, True)
            t0 = pg.evaluate(AHORA)
            pg.wait_for_timeout(5000)
            res['oculta_5s_cuadros'] = pg.evaluate(CUADROS, [t0 + 200, t0 + 5200])
            pg.evaluate(OCULTAR_PESTANA, False)
            t0 = pg.evaluate(AHORA)
            pg.wait_for_timeout(1500)
            res['al_volver_1s_cuadros'] = pg.evaluate(CUADROS, [t0 + 200, t0 + 1200])
            log('oculta 5 s:', res['oculta_5s_cuadros'], 'cuadros; al volver (1 s):', res['al_volver_1s_cuadros'])
            # modo fotografía en reposo
            pg.evaluate("() => ng.getComponent(document.querySelector('app-mapa3d')).alternarFoto()")
            t = gesto(pg)
            res['foto_reposo_25_35s'] = ventana(pg, g, 25, 35, t)
            pg.evaluate("() => ng.getComponent(document.querySelector('app-mapa3d')).alternarFoto()")
            log('modo foto, reposo:', res['foto_reposo_25_35s'])
            # bandera explícita (lo mismo que ?ritmo=pleno)
            pg.evaluate("() => { ng.getComponent(document.querySelector('app-mapa3d')).ritmoPleno = true; }")
            t = gesto(pg)
            res['pleno_reposo_25_35s'] = ventana(pg, g, 25, 35, t)
            log('ritmoPleno, reposo:', res['pleno_reposo_25_35s'])
            b.close()
            # ── 5: ?perf
            b, pg = abrir(p, g, base + '?perf', errores)
            t = gesto(pg)
            res['perf_reposo_25_35s'] = ventana(pg, g, 25, 35, t)
            log('?perf, reposo:', res['perf_reposo_25_35s'])
            b.close()
        res['pico_chromium_mb'] = round(g.pico_mb)
    finally:
        srv.shutdown()
    res['errores'] = errores
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    log(f"errores de consola: {len(errores)}; pico Chromium {res.get('pico_chromium_mb')} MB -> {a.salida}")


if __name__ == '__main__':
    main()
