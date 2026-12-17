"""T46 · Perfil de CPU (CDP Profiler) de la apertura del mapa 3D en teléfono emulado, con una compilación de desarrollo
(nombres legibles). Escribe el perfil y un resumen: tiempo propio e inclusivo por función, y las tareas más largas.

  python -I perfil_t46.py --dist dist-dev/browser --salida perfil-antes [--plataforma movil|escritorio] [--variante teselas|antes]
"""
import argparse, importlib.util, json, sys, time
from collections import defaultdict
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t46 = _cargar('medir_t46', AQUI / 'medir_t46.py')
t40, t41 = t46.t40, t46.t41
from capturar import OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def resumir(perfil, n=40):
    nodos = {x['id']: x for x in perfil['nodes']}
    dt = perfil['timeDeltas']
    propio = defaultdict(float)
    for nid, d in zip(perfil['samples'], dt):
        propio[nid] += d / 1000
    padre = {}
    for x in perfil['nodes']:
        for h in x.get('children', []):
            padre[h] = x['id']

    def clave(x):
        c = x['callFrame']
        return f"{c['functionName'] or '(anónima)'} · {c['url'].rsplit('/', 1)[-1]}:{c['lineNumber'] + 1}"

    por_fn, incl = defaultdict(float), defaultdict(float)
    for nid, ms in propio.items():
        por_fn[clave(nodos[nid])] += ms
        vistos, cur = set(), nid
        while cur is not None:
            k = clave(nodos[cur])
            if k not in vistos:
                incl[k] += ms
                vistos.add(k)
            cur = padre.get(cur)
    total = sum(propio.values())
    top = lambda d: [[k, round(v)] for k, v in sorted(d.items(), key=lambda kv: -kv[1])[:n]]
    return {'total_ms': round(total), 'propio': top(por_fn), 'inclusivo': top(incl)}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--plataforma', choices=['escritorio', 'movil'], default='movil')
    ap.add_argument('--variante', choices=['antes', 'teselas'], default='teselas')
    ap.add_argument('--puerto', type=int, default=4277)
    a = ap.parse_args()
    movil = a.plataforma == 'movil'
    consulta = '/mapa3d?perf' + ('&tiles=0' if a.variante == 'antes' else '')
    srv = t40.servir(Path(a.dist), a.puerto)
    with sync_playwright() as p:
        esperar_memoria(1800, 1800)
        with Guardian(1024):
            b, pg = t40.nuevo(p, movil, 4 if movil else 1)
            cdp = pg.context.new_cdp_session(pg)
            cdp.send('Profiler.enable')
            cdp.send('Profiler.setSamplingInterval', {'interval': 1000})
            cdp.send('Profiler.start')
            t0 = time.time()
            pg.goto(f'http://127.0.0.1:{a.puerto}{consulta}', wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            while time.time() - t0 < 600 and not pg.evaluate(t40.ESPERAR):
                pg.wait_for_timeout(500)
            t41.esperar_quietas(pg, 120)
            perfil = cdp.send('Profiler.stop')['profile']
            b.close()
    srv.shutdown()
    Path(AQUI / f'{a.salida}.cpuprofile').write_text(json.dumps(perfil), encoding='utf-8')
    r = resumir(perfil)
    (AQUI / f'{a.salida}.json').write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding='utf-8')
    print('[perfil] total', r['total_ms'], 'ms')
    print('— propio'); [print(f'{v:7} {k}') for k, v in r['propio'][:25]]
    print('— inclusivo'); [print(f'{v:7} {k}') for k, v in r['inclusivo'][:45]]


if __name__ == '__main__':
    main()
