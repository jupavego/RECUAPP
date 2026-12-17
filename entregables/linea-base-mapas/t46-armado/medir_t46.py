"""T46 · Qué hace esperar al hilo principal al abrir el mapa 3D, y si la página responde al tacto mientras carga.

Una corrida = un navegador nuevo, perfil vacío, compilación de producción servida en 127.0.0.1 CON las cabeceras (CSP) de
vercel.json (las de T44). Teléfono emulado de T40: 390 × 844 ×3, táctil, deviceMemory 4 (modo ligero de T15), CPU ×4 y red
«Fast 4G». Escritorio: 1600 × 900.

Lo nuevo frente a T42/T44:
- Tareas largas (PerformanceObserver `longtask`, > 50 ms) desde que se abre: cuántas, la más larga y el «tiempo de bloqueo
  total» (TBT: suma de lo que pasa de 50 ms en cada tarea).
- Respuesta al tacto: cada ~0,7 s, por CDP (`Input.dispatchTouchEvent`), un toque real en una esquina del lienzo. Se anota
  (a) lo que tarda el navegador en recibir el acuse del hilo principal (lo que nota quien toca) y (b) en la página, el
  retraso entre la hora del evento y la hora en que corre su primer manejador (`pointerdown`).
- El resumen `?perf` de T40 (etapas del hilo principal) y la CPU del hilo (TaskDuration) hasta «completo».

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), con un Python que tenga playwright, psutil, numpy y pillow:
  python -I medir_t46.py --dist <carpeta compilada> --etiqueta antes|despues [--plataforma movil] [--variante teselas|antes]
"""
import argparse, importlib.util, json, statistics, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t44 = _cargar('medir_t44', AQUI.parent / 't44-hlod' / 'medir_t44.py')   # trae las cabeceras (CSP) y el sondeo sin eval
t42, t40, t41 = t44.t42, t44.t40, t44.t41
from capturar import OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

log = lambda *x: print('[t46]', *x, flush=True)

SONDAS = """
(() => {
  window.__lt = []; window.__toques = []; window.__ev = [];
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([+e.startTime.toFixed(1), +e.duration.toFixed(1)]); })
    .observe({ type: 'longtask', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__ev.push([e.name, +e.startTime.toFixed(1),
    +(e.processingStart - e.startTime).toFixed(1), +e.duration.toFixed(1)]); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch (e) {}
  addEventListener('pointerdown', e => { window.__toques.push([+e.timeStamp.toFixed(1), +(performance.now() - e.timeStamp).toFixed(1)]); }, true);
})();
"""


def toque(cdp, x, y):
    """Un toque real (touchStart + touchEnd) y lo que tardó el navegador en recibir el acuse del renderizador, ms."""
    t0 = time.perf_counter()
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    return (time.perf_counter() - t0) * 1000


def resumir_tareas(lt, hasta_ms):
    """lt = [[inicio, duración]] en ms desde timeOrigin; solo las que empiezan antes de `hasta_ms`."""
    t = [d for i, d in lt if i <= hasta_ms]
    return {
        'n_mayores_50ms': len(t),
        'n_mayores_200ms': sum(d > 200 for d in t),
        'n_mayores_1s': sum(d > 1000 for d in t),
        'mas_larga_ms': round(max(t, default=0)),
        'TBT_s': round(sum(d - 50 for d in t) / 1000, 2),
        'bloqueado_s': round(sum(t) / 1000, 2),
    }


def pct(v, q):
    v = sorted(v)
    return v[min(len(v) - 1, int(q * len(v)))] if v else None


def correr(a, p, cfg):
    movil = a.plataforma == 'movil'
    consulta = '/mapa3d?perf' + ('&tiles=0' if a.variante == 'antes' else '')
    fila = {'etiqueta': a.etiqueta, 'variante': a.variante, 'plataforma': a.plataforma, 'consulta': consulta}
    carpeta = AQUI / 'capturas' / 'png'
    carpeta.mkdir(parents=True, exist_ok=True)
    with Guardian(1024) as g:
        b, pg = t40.nuevo(p, movil, 4 if movil else 1, gc=True)
        pg.context.add_init_script(SONDAS)
        consola = []
        pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:300]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:300]}'))
        respuestas = t40.red(pg, movil)
        cdp = pg.context.new_cdp_session(pg)
        cdp.send('Performance.enable', {'timeDomain': 'threadTicks'})
        t0 = time.time()
        pg.goto(a.base + consulta, wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        x, y = (20, 430) if movil else (800, 40)
        acuses, marcas = [], []
        completo = False
        while time.time() - t0 < 1500:
            if time.time() - t0 > a.desde_toques:
                acuses.append(round(toque(cdp, x, y)))
                marcas.append(round(time.time() - t0, 1))
            try:
                completo = pg.evaluate(t40.ESPERAR)
            except Exception:
                completo = False
            if completo:
                break
            pg.wait_for_timeout(500)
        fila['reloj_completo_s'] = round(time.time() - t0, 1)
        fila['cpu_completo'] = t41.metricas(cdp)
        fila['carga'] = pg.evaluate('() => window.__cargaMapa3d')
        fila['teselas_quietas_s'] = t41.esperar_quietas(pg, 300)
        fila['reloj_vista_inicial_s'] = round(time.time() - t0, 1)
        fila['cpu_vista_inicial'] = t41.metricas(cdp)
        c = fila['carga']
        # tiempos de la página (ms desde el inicio del mapa) y la referencia del origen
        fila['tiempos_s'] = {k: round((c[k] - c['inicio']) / 1000, 1) for k in ('primerCuadro', 'listo', 'completo') if c.get(k)}
        lt = pg.evaluate('() => window.__lt')
        fila['tareas_hasta_completo'] = resumir_tareas(lt, c['completo'] if c.get('completo') else 1e12)
        fila['tareas_hasta_primer_cuadro'] = resumir_tareas(lt, c['primerCuadro'])
        fila['tareas_todas'] = resumir_tareas(lt, 1e12)
        fila['tareas_largas'] = sorted(lt, key=lambda t: -t[1])[:15]
        toques = pg.evaluate('() => window.__toques')
        retraso = [d for _, d in toques]
        fila['toque'] = {
            'n': len(acuses), 'cada_s': a.cada_toque,
            'acuse_ms': {'p50': pct(acuses, .5), 'p90': pct(acuses, .9), 'max': max(acuses, default=None)},
            'retraso_pagina_ms': {'n': len(retraso), 'p50': pct(retraso, .5), 'p90': pct(retraso, .9), 'max': max(retraso, default=None)},
            'acuses_ms': acuses, 'marcas_s': marcas,
            'toques_sin_acuse_rapido_mayor_100ms': sum(v > 100 for v in acuses),
        }
        fila['eventos_lentos'] = sorted(pg.evaluate('() => window.__ev'), key=lambda e: -e[3])[:10]
        resp = respuestas()
        fila['red_primera_visita'] = t42.resumir_red(resp)
        fila['heap_tras_gc_mb'] = pg.evaluate(t40.HEAP_GC)
        fila['pico_chromium_mb'] = round(g.pico_mb)
        fila['render_inicial'] = pg.evaluate(t41.RENDER)
        fila['camara_inicial'] = pg.evaluate(t40.CAMARA)
        if movil:
            # los toques de la prueba pueden haber desplazado la cámara (se ve que el mapa los recibe): la captura se hace siempre desde la misma
            pg.evaluate("() => { const c = window.__mapa3d; c.vuelo = null; c.camara.position.set(-13542.9, 4932.8, 2104.3); c.controles.target.set(-5910.4, 163.5, 2104.3); c.controles.update(); }")
            t41.esperar_quietas(pg, 60)
        pg.evaluate(t41.FOTO, True)
        pg.wait_for_timeout(2500)
        fila['captura'] = t41.captura(pg, carpeta, f'{a.etiqueta}-{a.plataforma}-{"t0" if a.variante == "antes" else "inicial"}')
        if not movil and a.vistas:
            vistas = {v['id']: v for v in cfg['vistas_3d']}
            fila['render_vistas'] = {}
            for vid in ('3d-01-general', '3d-02-parque-catedral', '3d-08-calle-parque'):
                pg.evaluate(t40.FIJAR, vistas[vid]['camara'])
                pg.wait_for_timeout(1500)
                q = t41.esperar_quietas(pg, 120)
                pg.wait_for_timeout(cfg.get('espera_tras_camara_ms', 6000))
                fila.setdefault('capturas', {})[vid] = t41.captura(pg, carpeta, f'{a.etiqueta}-{a.plataforma}-{vid}')
                fila['render_vistas'][vid] = {**pg.evaluate(t41.RENDER), 'espera_teselas_s': q}
        fila['consola'] = consola[:40]
        b.close()
    if g.abortado:
        fila['abortado'] = g.abortado
    return fila


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--etiqueta', required=True)
    ap.add_argument('--plataforma', choices=['escritorio', 'movil'], default='movil')
    ap.add_argument('--variante', choices=['antes', 'teselas'], default='teselas', help='«antes» = ?tiles=0')
    ap.add_argument('--salida-nombre')
    ap.add_argument('--vistas', action='store_true')
    ap.add_argument('--desde-toques', type=float, default=3.0, help='s desde que se pide la página en que empiezan los toques')
    ap.add_argument('--cada-toque', type=float, default=0.7)
    ap.add_argument('--puerto', type=int, default=4276)
    ap.add_argument('--min-mb', type=int, default=2000)
    a = ap.parse_args()
    a.base = f'http://127.0.0.1:{a.puerto}'
    nombre = a.salida_nombre or f'{a.etiqueta}-{a.plataforma}'
    cfg = json.loads((RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    srv = t40.servir(Path(a.dist), a.puerto)
    with sync_playwright() as p:
        if not esperar_memoria(a.min_mb, 1800):
            sys.exit(2)
        f = correr(a, p, cfg)
    srv.shutdown()
    (AQUI / f'{nombre}.json').write_text(json.dumps(f, ensure_ascii=False, indent=1), encoding='utf-8')
    tt, tq = f['tareas_hasta_completo'], f['toque']
    log(f"{nombre}: tiempos {f['tiempos_s']} · completo(reloj) {f['reloj_completo_s']} s · CPU hilo {f['cpu_vista_inicial']['TaskDuration']:.1f} s · "
        f"tareas>50ms {tt['n_mayores_50ms']} (máx {tt['mas_larga_ms']} ms, TBT {tt['TBT_s']} s) · toques {tq['n']}: acuse {tq['acuse_ms']} · "
        f"página {tq['retraso_pagina_ms']} · montón {f['heap_tras_gc_mb']} MB · pico {f['pico_chromium_mb']} MB")
    for linea in f['consola']:
        print('[consola]', linea, flush=True)


if __name__ == '__main__':
    main()
