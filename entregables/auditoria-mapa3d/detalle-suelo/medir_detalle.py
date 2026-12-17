"""Compila la copia del prototipo, la sirve en estático y compara el mapa 3D con y sin la textura de detalle."""
import functools, importlib.util, json, os, statistics, subprocess, sys, threading, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

W = Path(sys.argv[1]).resolve()          # copia de trabajo del prototipo
SAL = Path(sys.argv[2]).resolve()        # donde quedan capturas y medidas
DIST = Path(sys.argv[3]).resolve()
SAL.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('capturar', W / 'scripts/linea_base/capturar.py')
cap = importlib.util.module_from_spec(spec); spec.loader.exec_module(cap)
for f in (sys.stdout, sys.stderr):
    f.reconfigure(encoding='utf-8', errors='replace')

if '--sin-compilar' not in sys.argv:
    env = dict(os.environ, NG_BUILD_MAX_WORKERS='2', NG_CLI_ANALYTICS='false')
    subprocess.run(['node', str(W / 'node_modules/@angular/cli/bin/ng.js'), 'build', '--configuration', 'development',
                    '--output-path', str(DIST)], cwd=W, env=env, check=True)
raiz_web = DIST / 'browser' if (DIST / 'browser').is_dir() else DIST


class Sitio(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript',
                      '.wasm': 'application/wasm', '.json': 'application/json'}

    def log_message(self, *a):
        pass

    def send_head(self):
        if not Path(self.translate_path(self.path)).exists() and '.' not in self.path.split('?')[0].rsplit('/', 1)[-1]:
            self.path = '/index.html'
        return super().send_head()


srv = ThreadingHTTPServer(('127.0.0.1', 4317), functools.partial(Sitio, directory=str(raiz_web)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:4317'

camaras = json.loads((W / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
vistas = [v for v in camaras['vistas_3d'] if v['id'] in ('3d-01-general', '3d-02-parque-catedral', '3d-06-vereda-alta-el-yarumo',
                                                          '3d-08-calle-parque')]
vistas += [
    {'id': '3d-09-rural-a-ras', 'camara': {'posicion': {'lon': -75.4092, 'lat': 6.3572, 'sobre_suelo_m': 14},
                                          'objetivo': {'lon': -75.4076, 'lat': 6.3577, 'sobre_suelo_m': 0}}},
    {'id': '3d-10-rural-90m', 'camara': {'posicion': {'lon': -75.4115, 'lat': 6.3566, 'sobre_suelo_m': 90},
                                        'objetivo': {'lon': -75.4080, 'lat': 6.3578, 'sobre_suelo_m': 0}}},
]

FUERZA = """(v) => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  c.terreno.material.userData.detalle.value = v; c.ultimoMovimiento = performance.now(); }"""

# cuadros dibujados a pulso (sin esperar a la pantalla) y leídos al final para obligar a la GPU a terminar
MEDIR = """({soloTerreno, rondas, cuadros}) => {
  const c = ng.getComponent(document.querySelector('app-mapa3d')), r = c.renderer, gl = r.getContext();
  const u = c.terreno.material.userData.detalle, px = new Uint8Array(4), ocultos = [];
  if (soloTerreno) {
    const terreno = new Set(c.teselas.map(t => t.malla));
    c.escena.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.visible && !terreno.has(o)) { o.visible = false; ocultos.push(o); } });
  }
  const fin = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const tanda = (v, n) => { u.value = v; r.render(c.escena, c.camara); fin(); const t = performance.now();
    for (let i = 0; i < n; i++) r.render(c.escena, c.camara); fin(); return (performance.now() - t) / n; };
  tanda(1, cuadros); tanda(0, cuadros);
  const sin = [], con = [];
  for (let k = 0; k < rondas; k++) {
    if (k % 2) { con.push(tanda(1, cuadros)); sin.push(tanda(0, cuadros)); }
    else { sin.push(tanda(0, cuadros)); con.push(tanda(1, cuadros)); }
  }
  u.value = 1; ocultos.forEach(o => o.visible = true);
  return { sin, con, lienzo: [r.domElement.width, r.domElement.height], texturas: r.info.memory.textures,
           triangulos: r.info.render.triangles };
}"""


def resumen(m):
    s, c = statistics.median(m['sin']), statistics.median(m['con'])
    difs = sorted((y - x) / x * 100 for x, y in zip(m['sin'], m['con']))
    return {'ms_sin': round(s, 3), 'ms_con': round(c, 3), 'cambio_pct': round(statistics.median(difs), 1),
            'cambio_pct_rango': [round(difs[1], 1), round(difs[-2], 1)], 'lienzo': m['lienzo'], 'texturas': m['texturas'],
            'triangulos': m['triangulos']}


def abrir(p, ventana, dpr, consulta, movil):
    b = cap.navegador(p)
    ctx = b.new_context(viewport=ventana, device_scale_factor=dpr, locale='es-CO', has_touch=movil, is_mobile=movil)
    ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
    pg = ctx.new_page()
    errores = []
    pg.on('console', lambda m: m.type == 'error' and errores.append(m.text[:300]))
    pg.on('pageerror', lambda e: errores.append(str(e)[:300]))
    red = cap.Red(pg)
    pg.goto(f'{BASE}{camaras["ruta_3d"]}?{consulta}', wait_until='domcontentloaded')
    pg.wait_for_function(cap.LISTO_3D, timeout=900_000, polling=500)
    red.esperar_quieta(pg, 3.0, 180.0)
    return b, pg, red, errores


SOLO = '--solo-capturas' in sys.argv
if SOLO:
    vistas = [v for v in vistas if v['id'] in ('3d-09-rural-a-ras', '3d-10-rural-90m', '3d-06-vereda-alta-el-yarumo')]
res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'escritorio': {}, 'movil_emulado': {}}
if not cap.esperar_memoria(3000, 1800):
    sys.exit('sin memoria para abrir el navegador')
with sync_playwright() as p:
    for modo, ventana, dpr, consulta, movil, lista in (
            ('escritorio', {'width': 1600, 'height': 900}, 1, 'detalle=1', False, vistas),
            ('movil_emulado', {'width': 390, 'height': 844}, 3, 'detalle=1&ligero=1', True,
             [v for v in vistas if v['id'] in ('3d-06-vereda-alta-el-yarumo', '3d-09-rural-a-ras', '3d-02-parque-catedral')])):
        if SOLO and modo != 'escritorio':
            continue
        with cap.Guardian(900) as g:
            b, pg, red, errores = abrir(p, ventana, dpr, consulta, movil)
            res[modo]['gpu'] = pg.evaluate(cap.INFO_3D)['gpu']
            for v in lista:
                pg.evaluate(cap.FIJAR_3D, {'foto': True, **v['camara']})
                pg.wait_for_timeout(6000)
                red.esperar_quieta(pg, 1.5, 60.0)
                dato = {}
                if modo == 'escritorio':
                    for valor, nombre in ((0, 'sin'), (1, 'con')):
                        pg.evaluate(FUERZA, valor)
                        pg.wait_for_timeout(1200)
                        pg.locator('app-mapa3d canvas').first.screenshot(path=str(SAL / f'{v["id"]}-{nombre}.png'), style=cap.OCULTAR)
                if SOLO:
                    continue
                dato['escena'] = resumen(pg.evaluate(MEDIR, {'soloTerreno': False, 'rondas': 10, 'cuadros': 25}))
                dato['solo_terreno'] = resumen(pg.evaluate(MEDIR, {'soloTerreno': True, 'rondas': 10, 'cuadros': 60}))
                res[modo][v['id']] = dato
                print(modo, v['id'], json.dumps(dato), flush=True)
            res[modo]['errores_consola'] = errores[:10]
            b.close()
        res[modo].update(g.resumen())
        (SAL / 'medidas.json').write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding='utf-8')
        print(modo, g.resumen(), errores[:5], flush=True)
srv.shutdown()
