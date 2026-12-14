"""T13: triángulos y llamadas de las cintas teseladas (aceras, calzada, franjas, ríos, parcelas) por vista.

Sirve una compilación de desarrollo (usa `ng.getComponent`) en un puerto propio, abre /mapa3d?capas en Chromium sin
interfaz (mismas opciones que scripts/linea_base/capturar.py), fija la cámara de cada vista y guarda `resumenCapas(false)`
Prueba además que la
capa «Ríos y quebradas» (sistema hídrico) se enciende y se apaga igual y que la consola no tiene errores.

Por la cola de TRADINGBOT (--min-ram-mb 3500), con el venv de scripts/linea_base:

    python -I entregables/linea-base-mapas/t13-teselas/medir_t13.py --dist dist/t13-dev/browser --salida <archivo>.json
"""
import argparse, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
sys.path.insert(0, str(RAIZ / 'entregables' / 'linea-base-mapas' / 't8-etapas'))
from capturar import FIJAR_3D, LISTO_3D, OCULTAR, Guardian, navegador, pagina_nueva  # noqa: E402
from medir_etapas import servir  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-05-cantera', '3d-08-calle-parque']
CINTAS = ['aceras', 'calzada', 'franjas', 'ríos', 'parcelas']
MEDIR = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); const capas = c.resumenCapas(false);
  return { capas, llamadas: capas.reduce((s, x) => s + x.llamadasAhora, 0), triangulos: capas.reduce((s, x) => s + x.trisAhora, 0) }; }"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--puerto', type=int, default=4291)
    ap.add_argument('--salida', required=True)
    a = ap.parse_args()
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    vistas = {v['id']: v for v in cfg['vistas_3d']}
    srv = servir(Path(a.dist).resolve(), a.puerto)
    url = f'http://127.0.0.1:{a.puerto}'
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist, 'vistas': {}}
    errores = []
    with Guardian(1024) as g, sync_playwright() as p:
        b = navegador(p)
        pg = pagina_nueva(b, {'ancho': 1600, 'alto': 900}, 1)
        pg.on('console', lambda m: errores.append(m.text[:300]) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errores.append(str(e)[:300]))
        t0 = time.time()
        pg.goto(url + '/mapa3d?capas', wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function(LISTO_3D, timeout=900_000, polling=500)
        res['carga_s'] = round(time.time() - t0, 1)
        pg.wait_for_timeout(8000)
        for vid in VISTAS:
            v = vistas[vid]
            pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
            pg.wait_for_timeout(6000)
            info = pg.evaluate(MEDIR)
            cint = [f for f in info['capas'] if f['capa'] in CINTAS]
            info['cintas'] = {'triangulos': sum(f['trisAhora'] for f in cint), 'llamadas': sum(f['llamadasAhora'] for f in cint)}
            res['vistas'][vid] = info
            print(f"[t13] {vid}: cintas {info['cintas']['triangulos'] / 1e6:.2f} M · {info['cintas']['llamadas']} llamadas; total "
                  f"{info['triangulos'] / 1e6:.2f} M · {info['llamadas']} llamadas", flush=True)
        # sistema hídrico: se enciende y vuelve igual
        v = vistas['3d-01-general']
        pg.evaluate(FIJAR_3D, {'foto': False, 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
        pg.wait_for_timeout(4000)
        foto = lambda: {f['capa']: [round(f['trisAhora']), f['llamadasAhora']] for f in pg.evaluate(
            "() => ng.getComponent(document.querySelector('app-mapa3d')).resumenCapas(false)")}
        alt = "() => ng.getComponent(document.querySelector('app-mapa3d')).alternarSistemaHidrico()"
        base = foto(); pg.evaluate(alt); pg.wait_for_timeout(4000); enc = foto(); pg.evaluate(alt); pg.wait_for_timeout(3000); apag = foto()
        res['sistema_hidrico'] = {
            'al_encender': {k: [base.get(k), enc.get(k)] for k in set(base) | set(enc) if base.get(k) != enc.get(k)},
            'tras_apagar_difiere': {k: [base.get(k), apag.get(k)] for k in set(base) | set(apag) if base.get(k) != apag.get(k)}}
        print(f"[t13] sistema hídrico: enciende {sorted(res['sistema_hidrico']['al_encender'])}; al apagar difiere "
              f"{sorted(res['sistema_hidrico']['tras_apagar_difiere']) or 'nada'}", flush=True)
        b.close()
    srv.shutdown()
    res['errores_consola'] = errores
    res['pico_chromium_mb'] = round(g.pico_mb)
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"[t13] {len(errores)} errores de consola; pico Chromium {g.pico_mb:.0f} MB -> {a.salida}", flush=True)


if __name__ == '__main__':
    main()
