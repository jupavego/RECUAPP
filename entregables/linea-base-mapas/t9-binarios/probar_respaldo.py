"""T9 · Respaldo: si los .bin no llegan (404) el mapa usa los JSON, avisa en la consola y termina de cargar.

Sirve la compilación con el servidor de T8 y abre /mapa3d?perf dos veces: normal y con *.bin bloqueados (404). Por la cola:
    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t9-binarios/probar_respaldo.py --dist dist/t9-despues/browser
"""
import argparse, json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 't8-etapas'))
from medir_etapas import servir, ARGS_CHROMIUM, RESUMEN  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--dist', required=True)
ap.add_argument('--salida', default=str(Path(__file__).with_name('respaldo.json')))
a = ap.parse_args()
srv = servir(Path(a.dist).resolve(), 4295)
res = {}
try:
    with sync_playwright() as p:
        for caso in ('normal', 'sin_bin'):
            nav = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
            ctx = nav.new_context(viewport={'width': 1600, 'height': 900})
            ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
            pg = ctx.new_page()
            if caso == 'sin_bin':
                pg.route('**/*.bin*', lambda r: r.fulfill(status=404, body='no'))
            avisos, pedidos = [], []
            pg.on('console', lambda m: avisos.append(m.text) if m.type in ('error', 'warning') and 'GoTrueClient' not in m.text else None)
            pg.on('request', lambda r: pedidos.append(r.url.split('/')[-1]) if ('rasante' in r.url or 'calzada' in r.url) else None)
            pg.goto('http://127.0.0.1:4295/mapa3d?perf', wait_until='domcontentloaded')
            pg.wait_for_function(RESUMEN, timeout=240_000, polling=250)
            pg.wait_for_timeout(1500)
            r = pg.evaluate(RESUMEN)
            res[caso] = {'listo_s': round(r['listo'] / 1000, 1), 'hilo_calzada': r['hiloCalzada'] is not None,
                         'avisos': avisos, 'pedidos': pedidos,
                         'capas_calzada': pg.evaluate("() => performance.getEntriesByName('mapa3d:calzada hilo: respuesta').length")}
            print(caso, json.dumps(res[caso], ensure_ascii=False), flush=True)
            nav.close()
finally:
    srv.shutdown()
Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
