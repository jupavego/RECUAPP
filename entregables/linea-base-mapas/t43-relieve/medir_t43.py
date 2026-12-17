"""T43 · Relieve y ortofoto por niveles: la misma medición de T42 (primera visita, tiempos, memoria, capturas fijas,
año, noche, salir) sobre dos compilaciones, la de antes (main) y la de ahora, servidas con las cabeceras (CSP) de
vercel.json. Además anota qué pidió la capa de niveles en cada vista y cuántos triángulos dibuja el terreno.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), con un Python que tenga playwright, psutil, numpy y pillow:
  python -I medir_t43.py --dist <carpeta compilada> --etiqueta antes|ahora [--plataforma movil] [--noche] [--salir]
  python -I medir_t43.py --dist <carpeta compilada> --etiqueta ahora --variante antes --salida-nombre tiles0   # ?tiles=0
"""
import argparse, importlib.util, json, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t42 = _cargar('medir_t42', AQUI.parent / 't42-cargador' / 'medir_t42.py')
t40, t41 = t42.t40, t42.t41

# las cabeceras con que Vercel sirve el sitio (ng serve no las manda: sin ellas la CSP no se prueba)
CABECERAS = [(h['key'], h['value']) for h in json.loads((RAIZ / 'vercel.json').read_text(encoding='utf-8'))['headers'][0]['headers']
             if h['key'] != 'Strict-Transport-Security']
_fin = t40.Estatico.end_headers


def _con_cabeceras(self):
    for k, v in CABECERAS:
        self.send_header(k, v)
    _fin(self)


t40.Estatico.end_headers = _con_cabeceras

# la CSP no deja hacer eval, y wait_for_function de Playwright lo usa: se sondea con evaluate (va por CDP, no por la
# página). No se desactiva la CSP (bypass_csp): es justo lo que se prueba
def _esperar(pg, expresion, *, timeout=30_000, polling=250, **_):
    import time
    t0 = time.time()
    while not pg.evaluate(expresion):
        if (time.time() - t0) * 1000 > timeout:
            raise TimeoutError(f'no se cumplió a tiempo: {expresion[:80]}')
        pg.wait_for_timeout(polling if isinstance(polling, int) else 250)


from playwright.sync_api import Page  # noqa: E402
Page.wait_for_function = _esperar

t42.MEMORIA = t42.MEMORIA.replace('deCerca:', '''terreno: c.capaTerrenoNiveles
      ? { ...c.capaTerrenoNiveles.cifras, pendientes: c.capaTerrenoNiveles.pendientes(), porNivel: [...c.capaTerrenoNiveles.cifras.porNivel] }
      : null, deCerca:''')

# «quieto» incluye las teselas de la ortofoto
_quietas = t41.esperar_quietas


def esperar_quietas(pg, maximo=240):
    s = _quietas(pg, maximo)
    pg.wait_for_function('() => !(window.__mapa3d.capaTerrenoNiveles?.pendientes() > 0)', timeout=60_000)
    pg.wait_for_timeout(1000)
    return s


t41.esperar_quietas = esperar_quietas

# además de las capturas en modo foto, dos con las veredas puestas (su velo y sus límites van pintados sobre la foto:
# hay que ver que sigan ahí, y en su sitio, sobre las teselas de la ortofoto)
_captura = t41.captura


def captura(pg, carpeta, nombre):
    salida = _captura(pg, carpeta, nombre)
    if nombre.endswith(('3d-02-parque-catedral', '3d-05-cantera')):
        pg.evaluate(t41.FOTO, False)
        pg.wait_for_timeout(2500)
        _captura(pg, carpeta, nombre + '-veredas')
        pg.evaluate(t41.FOTO, True)
        pg.wait_for_timeout(1500)
    return salida


t41.captura = captura


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--etiqueta', required=True)
    ap.add_argument('--variante', choices=['antes', 'teselas'], default='teselas', help='«antes» = ?tiles=0')
    ap.add_argument('--plataforma', choices=['escritorio', 'movil'], default='escritorio')
    ap.add_argument('--salida-nombre')
    ap.add_argument('--salir', action='store_true')
    ap.add_argument('--noche', action='store_true')
    ap.add_argument('--puerto', type=int, default=4273)
    ap.add_argument('--min-mb', type=int, default=2000)
    a = ap.parse_args()
    a.base, a.recorrido = f'http://127.0.0.1:{a.puerto}', False
    nombre = a.salida_nombre or f'{a.etiqueta}-{a.plataforma}'
    t42.AQUI = AQUI / 'corridas' / nombre          # capturas de cada corrida aparte (no van al repositorio)
    cfg = json.loads((RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    srv = t40.servir(Path(a.dist), a.puerto)
    with t42.sync_playwright() as p:
        if not t42.esperar_memoria(a.min_mb, 1800):
            sys.exit(2)
        f = t42.correr(a, p, cfg)
    srv.shutdown()
    (AQUI / f'{nombre}.json').write_text(json.dumps(f, ensure_ascii=False, indent=1), encoding='utf-8')
    r = f['red_primera_visita']
    t = (f.get('memoria_inicial') or {}).get('terreno')
    print(f"[t43] {nombre}: completo {f['reloj_completo_s']} s, /data/+teselas {r['datos_y_teselas_MB']} MB, total {r['total']['MB']} MB, "
          f"montón {f['heap_tras_gc_mb']} MB, pico {f['pico_chromium_mb']} MB, triángulos {f['render_inicial']}, terreno {t}", flush=True)
    for linea in f['consola']:
        print('[consola]', linea, flush=True)


if __name__ == '__main__':
    main()
