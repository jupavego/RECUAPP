"""Construcciones de cada año sin el catastro (T42): public/data/mapa3d/teselas/anios.json.

Con teselas (lo normal desde T42) el mapa ya no baja el catastro al abrir (0,93 MB): las construcciones vienen horneadas
y el deslizador de año solo decide cuáles se dibujan. Esa decisión (capas/edificios.ts › indicesParaAnio) necesitaba los
contornos del catastro: por vereda, cuáles son demasiado chicas para ser vivienda y en qué orden entran las candidatas
según el cupo de viviendas del año. Nada de eso depende del año, así que se calcula una vez aquí, con el MISMO código del
mapa (`?tiles=0&precalcular=anios` deja el resultado en `window.__anios`), y el mapa solo aplica el cupo del año (que sale
de la población por vereda, que sí se baja).

El archivo lleva la huella del catastro con que se calculó (la de versiones-datos.generado.ts en la compilación) y el
nombre de cada vereda. Si al cargar no casan, el mapa avisa en la consola y baja el catastro para calcular el año como
antes: se ve igual, baja 0,93 MB más.

Volver a correrlo cuando cambie el catastro (después de scripts/precalcular_sin_industrias.py, que es el último paso de
los datos del catastro), los límites de las veredas o la regla de `clasificar` (subir VERSION_ANIOS). Orden:
    node scripts/generar_versiones_datos.mjs && ng build   (la compilación debe llevar la huella actual del catastro)
    python -I scripts/precalcular_anios.py [--dist dist/recuapp/browser]
    node scripts/generar_versiones_datos.mjs && node scripts/comprobar_licencias.mjs

Pesado (Chromium ~2,5 GB): en este equipo va por la cola de TRADINGBOT (C:/Users/jo/.claude/CLAUDE.md). Requiere
playwright y psutil.
"""
import argparse, functools, http.server, json, sys, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))   # con -I, la carpeta del script no entra sola
import precalcular_sin_industrias as sin_ind

RAIZ = sin_ind.RAIZ
SALIDA = RAIZ / 'public' / 'data' / 'mapa3d' / 'teselas' / 'anios.json'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', default='dist/recuapp/browser')
    ap.add_argument('--puerto', type=int, default=4285)
    ap.add_argument('--piso-mb', type=int, default=1024)
    a = ap.parse_args()

    dist = (RAIZ / a.dist).resolve()
    if not (dist / 'index.html').exists():
        raise SystemExit(f'falta la compilación en {dist} (npm run build)')
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', a.puerto), functools.partial(sin_ind.Estatico, directory=str(dist)))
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
            nav = p.chromium.launch(headless=True, args=sin_ind.ARGS_CHROMIUM)
            ctx = nav.new_context(viewport={'width': 1280, 'height': 720})
            ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
            pg = ctx.new_page()
            pg.on('console', lambda m: print('[consola]', m.text, flush=True) if m.type in ('error', 'warning') else None)
            t0 = time.time()
            pg.goto(f'http://127.0.0.1:{a.puerto}/mapa3d?tiles=0&precalcular=anios', wait_until='domcontentloaded')
            pg.wait_for_function('() => window.__anios', timeout=300_000, polling=250)
            d = pg.evaluate('() => window.__anios')
            print(f'cálculo en el navegador: {time.time() - t0:.0f} s', flush=True)
            nav.close()
    finally:
        alto.set()
        srv.shutdown()
    if not d.get('catastro'):
        raise SystemExit('la compilación no trae la huella del catastro (correr generar_versiones_datos.mjs y compilar)')
    d = {'version': d['version'], 'catastro': d['catastro'], 'base': d['base'], 'veredas': d['veredas']}
    previo = SALIDA.read_text(encoding='utf-8') if SALIDA.exists() else None
    texto = json.dumps(d, separators=(',', ':'), ensure_ascii=False)
    SALIDA.write_text(texto, encoding='utf-8', newline='')
    chicas = sum(len(v['chicas']) for v in d['veredas'])
    cand = sum(len(v['candidatas']) for v in d['veredas'])
    estado = 'igual que antes' if previo == texto else ('nuevo' if previo is None else 'actualizado')
    print(f"{SALIDA.name}: {d['base']} construcciones, {len(d['veredas'])} veredas, {chicas} chicas, {cand} candidatas; "
          f"catastro {d['catastro']}; {len(texto) // 1024} kB; {estado}")


if __name__ == '__main__':
    main()
