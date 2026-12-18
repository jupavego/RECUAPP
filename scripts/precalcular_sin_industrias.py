"""Catastro sin industrias precalculado del mapa 3D (T38).

Al cargar, el mapa quitaba del catastro las construcciones que quedan bajo una fábrica, una subestación, un tanque o un
equipamiento con modelo propio, o que pisan la calzada (`sinIndustrias` en mapa3d.component.ts): ~2,3 s en cada carga.
Este script abre el mapa en Chromium sin interfaz con `?precalcular=sin-industrias`, que hace ese cálculo completo con el
MISMO código del componente y deja en `window.__sinIndustrias` qué construcciones se quitan y la firma de todo lo que usó
(utils/sin-industrias.ts). Lo guarda en public/data/mapa3d/catastro-ordenado-<id>.json como clave «q»; el resto del archivo
queda byte a byte igual. Al cargar, el mapa rehace la firma (ms) y, si casa, solo filtra. Si no casa, avisa en la consola
(«cambió "<parte>" después del precálculo de industrias») y hace el cálculo completo: se ve igual, tarda ~2,3 s más.

ORDEN de los datos del catastro y la malla vial (el precálculo es el ÚLTIMO paso: depende de todos):
    (nivelar_plataformas) → asentar_vias_edificios → tallar_corredores → asentar_vias_edificios → red_vial_estado
    → ordenar_viviendas → generar_cercas → corregir_pisos_imposibles → aplicar_pisos_locales
    → generar_calzada → binarizar_rasante_calzada.mjs → precalcular_cauces.mjs → precalcular_sin_industrias.py (este)
El mapa lee la rasante y la calzada de los .bin (T9): si están viejos frente a los JSON, el precálculo saldría con la
geometría vieja; por eso binarizar va antes (y el prebuild lo comprueba con --comprobar).
Vuelve a correrlo también si cambian industrias-<id>.json, industrias-catastro-<id>.json, equipamientos-catastro-<id>.json,
tanques-<id>.json, infraestructura-<id>.json (subestaciones), los puntos de interés o los modelos de utils/equipamientos.ts
(cambian dónde quedan las piezas), y si cambia la regla de qué se quita (subir VERSION_SIN_INDUSTRIAS).

Sirve la compilación (dist/recuapp/browser) pero toma /data/ de public/data, así que usa los datos actuales aunque la
compilación sea vieja; el código del mapa sí es el de la compilación: compilar antes si cambió sinIndustrias o sus ayudantes.

Pesado (Chromium ~2,5 GB): en este equipo va por la cola de TRADINGBOT (C:/Users/jo/.claude/CLAUDE.md):

    python -m eim.operation.jobs ... submit --name recuapp-sin-industrias --cwd <repo> --min-ram-mb 3000 -- \
      <venv de scripts/linea_base>/python.exe -I scripts/precalcular_sin_industrias.py [--dist dist/recuapp/browser]

Requiere playwright y psutil (el venv de scripts/linea_base).
"""
import argparse, functools, http.server, json, os, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / 'public' / 'data'
ARGS_CHROMIUM = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']


class Estatico(http.server.SimpleHTTPRequestHandler):
    """La compilación, con /data/ servido desde public/data y las rutas de Angular a index.html."""

    def log_message(self, *a):
        pass

    def translate_path(self, path):
        limpio = path.split('?', 1)[0].split('#', 1)[0]
        if limpio.startswith('/data/'):
            return str(DATOS / limpio[len('/data/'):])
        return super().translate_path(path)

    def send_head(self):
        if not os.path.exists(self.translate_path(self.path)):
            self.path = '/index.html'
        return super().send_head()


def guardar(q, id_mun):
    ruta = DATOS / 'mapa3d' / f'catastro-ordenado-{id_mun}.json'
    texto = ruta.read_text(encoding='utf-8')
    d = json.loads(texto)
    previo = d.pop('q', None)
    sin_q = json.dumps(d, separators=(',', ':'), ensure_ascii=False)
    if previo is None and sin_q != texto:
        raise SystemExit(f'{ruta.name}: no se puede reescribir igual (formato distinto); no se toca')
    if q['n'] != len(d['e']):
        raise SystemExit(f"el mapa filtró {q['n']} construcciones y {ruta.name} tiene {len(d['e'])}: ¿compilación con otros datos?")
    d['q'] = q
    ruta.write_text(json.dumps(d, separators=(',', ':'), ensure_ascii=False), encoding='utf-8', newline='')
    quitadas = len(q['quitar'])
    cambio = 'igual que antes' if previo == q else ('nuevo' if previo is None else 'actualizado')
    print(f'{ruta.name}: {quitadas} de {q["n"]} construcciones se quitan; firma {q["firma"]}; precálculo {cambio}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('id_municipio', nargs='?', default='49')
    ap.add_argument('--dist', default='dist/recuapp/browser')
    ap.add_argument('--puerto', type=int, default=4284)
    ap.add_argument('--piso-mb', type=int, default=1024)
    a = ap.parse_args()

    dist = (RAIZ / a.dist).resolve()
    if not (dist / 'index.html').exists():
        raise SystemExit(f'falta la compilación en {dist} (npm run build)')
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', a.puerto), functools.partial(Estatico, directory=str(dist)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    alto = threading.Event()

    def vigilar():                      # protege la captura de TRADINGBOT: si la memoria baja del piso, cierra Chromium
        yo = psutil.Process()
        while not alto.wait(0.5):
            if psutil.virtual_memory().available < a.piso_mb * 2**20:
                print('[guardian] memoria baja: cierro Chromium', flush=True)
                for h in yo.children(recursive=True):
                    try:
                        h.kill()
                    except psutil.Error:
                        pass
    threading.Thread(target=vigilar, daemon=True).start()
    try:
        with sync_playwright() as p:
            nav = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
            ctx = nav.new_context(viewport={'width': 1280, 'height': 720})
            ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
            pg = ctx.new_page()
            pg.on('console', lambda m: print('[consola]', m.text, flush=True) if m.type in ('error', 'warning') or 'industrias' in m.text else None)
            t0 = time.time()
            pg.goto(f'http://127.0.0.1:{a.puerto}/mapa3d?tiles=0&precalcular=sin-industrias', wait_until='domcontentloaded')
            pg.wait_for_function('() => window.__sinIndustrias', timeout=300_000, polling=250)
            q = pg.evaluate('() => window.__sinIndustrias')
            print(f'cálculo completo en el navegador: {time.time() - t0:.0f} s', flush=True)
            nav.close()
    finally:
        alto.set()
        srv.shutdown()
    guardar(q, a.id_municipio)


if __name__ == '__main__':
    main()
