"""Ubicación de los equipamientos precalculada (T46): public/data/mapa3d/equipamientos-ubicados-49.json.

Con teselas, la malla de los edificios públicos viene horneada (scripts/hornear_teselas.mjs, grupo «equipamientos») y la app ya no busca
el hueco de cada sitio ni arma sus piezas al abrir (~4 s en el teléfono): lee de aquí dónde quedó cada uno y lo medido del terreno
(base, alto, vereda), y solo levanta cajas, neón e iconos. El resultado sale del MISMO código del mapa: `?tiles=0&precalcular=equipamientos`
lo deja en `window.__equipamientos`. Lleva una firma de los datos de los que depende; si no casa, la app avisa en la consola, oculta la
malla horneada y ubica todo como antes.

Volver a correrlo (con la compilación hecha después de generar_versiones_datos.mjs) cuando cambien los puntos de interés, sitios-49.json,
equipamientos-catastro, las vías, el relieve, la calzada, las industrias, o utils/equipamientos.ts / espacio-publico (subir VERSION_EQUIPAMIENTOS
en capas/equipamientos.ts). Orden con el horneado: precalcular (esto) y hornear salen de la MISMA compilación de datos; después
    node scripts/generar_versiones_datos.mjs && ng build
    python -I scripts/precalcular_equipamientos.py [--dist dist/recuapp/browser]
    node scripts/generar_versiones_datos.mjs && ng build   (la huella del archivo entra en la compilación)

Pesado (Chromium ~2,5 GB): en este equipo va por la cola de TRADINGBOT (C:/Users/jo/.claude/CLAUDE.md). Requiere playwright y psutil.
"""
import argparse, functools, http.server, json, sys, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))   # con -I, la carpeta del script no entra sola
import precalcular_sin_industrias as sin_ind

RAIZ = sin_ind.RAIZ
SALIDA = RAIZ / "public" / "data" / "mapa3d" / "equipamientos-ubicados-49.json"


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
            pg.goto(f'http://127.0.0.1:{a.puerto}/mapa3d?tiles=0&precalcular=equipamientos', wait_until='domcontentloaded')
            pg.wait_for_function('() => window.__equipamientos', timeout=300_000, polling=250)
            d = pg.evaluate('() => window.__equipamientos')
            print(f'cálculo en el navegador: {time.time() - t0:.0f} s', flush=True)
            nav.close()
    finally:
        alto.set()
        srv.shutdown()
    if any(s['pi'] < 0 for s in d.get('sitios', [])): raise SystemExit('hay equipamientos que no salen de la lista de puntos')
    if not d.get('sitios') or '|-|' in d['firma'] or d['firma'].count('-,') > 15:  # 14 .bin no existen en el municipio
        raise SystemExit('el precálculo no trae sitios o la compilación no trae las huellas de los datos (correr generar_versiones_datos.mjs y compilar)')
    previo = SALIDA.read_text(encoding='utf-8') if SALIDA.exists() else None
    texto = json.dumps(d, separators=(',', ':'), ensure_ascii=False)
    SALIDA.write_text(texto, encoding='utf-8', newline='')
    estado = 'igual que antes' if previo == texto else ('nuevo' if previo is None else 'actualizado')
    print(f"{SALIDA.name}: {len(d['sitios'])} equipamientos; firma {d['firma'][:60]}...; {len(texto) // 1024} kB; {estado}")


if __name__ == '__main__':
    main()
