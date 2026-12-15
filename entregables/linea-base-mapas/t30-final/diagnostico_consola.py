"""T30: qué petición falla con «TypeError: Failed to fetch» en /mapa3d (compilación de producción, sin ?perf).

Abre / → /mapa → /mapa3d (o solo /mapa3d con --directo) y anota consola, peticiones fallidas y las que siguen pendientes
al cerrar. Un navegador, `--min-ram-mb 3500` por la cola de TRADINGBOT.
"""
import argparse, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import medir_t30 as m  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', default='dist/recuapp/browser')
    ap.add_argument('--salida', required=True)
    ap.add_argument('--puerto', type=int, default=4304)
    a = ap.parse_args()
    srv = m.t8.servir(Path(a.dist).resolve(), a.puerto)
    base = f'http://127.0.0.1:{a.puerto}'
    res = {}
    try:
        with sync_playwright() as p:
            for nombre, rutas in (('directo', ['/mapa3d']), ('recorrido', ['/', '/mapa', '/mapa3d'])):
                m.esperar_memoria(3300, 1800)
                b, pg = m.nuevo(p, False, 1)
                ev, pend = [], {}
                ruta = ['']
                pg.on('console', lambda x: ev.append({'ruta': ruta[0], 'tipo': x.type, 'texto': x.text[:300],
                                                      'donde': x.location}) if x.type in ('error', 'warning') else None)
                pg.on('pageerror', lambda e: ev.append({'ruta': ruta[0], 'tipo': 'pageerror', 'texto': str(e)[:600]}))
                pg.on('request', lambda r: pend.__setitem__(id(r), r.url))
                pg.on('requestfinished', lambda r: pend.pop(id(r), None))
                pg.on('requestfailed', lambda r: (pend.pop(id(r), None),
                                                  ev.append({'ruta': ruta[0], 'tipo': 'requestfailed', 'texto': r.url,
                                                             'falla': r.failure})))
                for r in rutas:
                    ruta[0] = r
                    pg.goto(base + r, wait_until='domcontentloaded')
                    if r == '/mapa3d':
                        pg.wait_for_function("() => performance.getEntriesByName('mapa3d:listo').length > 0",
                                             timeout=600_000, polling=500)
                    pg.wait_for_timeout(8000)
                ruta[0] = 'cierre'
                res[nombre] = {'eventos': ev, 'pendientes_al_cerrar': sorted(set(pend.values()))}
                print(nombre, json.dumps(res[nombre], ensure_ascii=False, indent=1)[:3000], flush=True)
                b.close()
    finally:
        srv.shutdown()
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
