"""T39: pájaros y niebla en una sola llamada de dibujo. Capturas con la animación congelada y `resumenCapas()`.

Sirve una compilación de desarrollo (`--dist`, usa `ng.getComponent`) con el servidor estático de T8, abre /mapa3d?capas
en Chromium sin interfaz (las opciones de scripts/linea_base/capturar.py) y, ya construida la escena:

1. Congela la animación: `performance.now()` queda fijo y pájaros, niebla, nubes, avión, tráfico, gente y humo se
   animan con dt = 0. La bandada se pone a mitad de su pasada y cada pájaro en su altura de equilibrio; cada banda de
   niebla 600 m al este de su origen, a su altura sobre el suelo. Así las dos compilaciones quedan en el mismo estado.
2. Captura de día y de noche: la vista general 3d-01 (modo foto), la bandada de cerca y una cañada con niebla.
3. En cada vista guarda `resumenCapas(false)` (llamadas y triángulos por capa) en `medidas.json`.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t39-pajaros-niebla/medir_t39.py \
      --dist dist/t39-dev/browser --salida entregables/linea-base-mapas/t39-pajaros-niebla/despues
"""
import argparse, importlib.util, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import FIJAR_3D, LISTO_3D, OCULTAR, Guardian, navegador, pagina_nueva  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

_t8 = AQUI.parent / 't8-etapas' / 'medir_etapas.py'
_spec = importlib.util.spec_from_file_location('medir_etapas', _t8)
t8 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(t8)

T_FIJO = 1000.0     # segundos que devuelve performance.now() mientras se captura

CONGELAR = """(T) => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  performance.now = () => T * 1000;
  for (const f of ['animarPajaros', 'animarNiebla', 'animarNubes', 'animarAvion', 'animarEstela', 'animarTrafico', 'animarGente', 'animarHumo']) {
    const orig = c[f]; if (typeof orig === 'function') c[f] = function () { return orig.call(this, 0); };
  }
  // bandada a mitad de su pasada, cada pájaro en su altura de equilibrio
  const duracion = 6800 / 130; c.tiempoPajaros = duracion * 0.5;
  const ruta = c.rutaPajaros;
  for (const p of c.pajaros) { const x = ruta.x + p.ox + Math.sin(T * 0.6 + p.fase) * 14, z = ruta.z + p.oz;
    p.y = c.alturaXZ(x, z) + 330 + p.oy + Math.sin(T * 1.1 + p.fase) * 8; }
  // cada banda de niebla 600 m al este de su origen (ya formada), a su altura sobre el suelo
  for (const n of c.nieblas) { n.x = n.x0 + 600; n.z = n.z0; n.y = c.alturaEn(c.lon0 + n.x / c.mLon, c.lat0 - n.z / c.mLat) + n.dy; }
  c.animarPajaros(0); c.animarNiebla(0);
  return { ruta, guia: c.alturaXZ(ruta.x, ruta.z) + 330, niebla: c.nieblas.length }; }"""

# cámara en coordenadas de la escena
CAMARA = """(v) => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  if (c.modoFoto() !== v.foto) c.alternarFoto();
  c.vuelo = null;
  c.camara.position.set(...v.p); c.controles.target.set(...v.o); c.controles.update();
  c.cielo?.orientar(c.controles.target.clone().sub(c.camara.position));
  c.ultimoMovimiento = 0; return true; }"""

RESUMEN = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const capas = c.resumenCapas(false);
  return { capas, llamadas: capas.reduce((s, x) => s + x.llamadasAhora, 0), triangulos: capas.reduce((s, x) => s + x.trisAhora, 0) }; }"""

NOCHE = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); c.irAMomento('noche'); c.transicionAmbiente = 0.999; return c.momento(); }"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--puerto', type=int, default=4291)
    a = ap.parse_args()
    salida = Path(a.salida)
    salida.mkdir(parents=True, exist_ok=True)
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    general = next(v for v in cfg['vistas_3d'] if v['id'] == '3d-01-general')
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist, 'vistas': {}}
    errores = []
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    try:
        with Guardian(1024) as g, sync_playwright() as p:
            b = navegador(p)
            pg = pagina_nueva(b, {'ancho': 1600, 'alto': 900}, 1)
            pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
            pg.goto(f'http://127.0.0.1:{a.puerto}/mapa3d?capas', wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            pg.wait_for_function(LISTO_3D, timeout=900_000, polling=500)
            pg.wait_for_timeout(8000)
            estado = pg.evaluate(CONGELAR, T_FIJO)
            res['estado'] = estado
            r, y = estado['ruta'], estado['guia']
            # la bandada vista desde el noreste y algo más alto; una cañada con niebla desde ~6,5 km (opacidad plena)
            n0 = pg.evaluate("() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); const n = c.nieblas[0]; return [n.x, n.y, n.z]; }")
            vistas = [
                ('general', None),
                ('pajaros', {'foto': True, 'p': [r['x'] + 420, y + 160, r['z'] - 230], 'o': [r['x'], y, r['z'] + 150]}),
                ('niebla', {'foto': True, 'p': [n0[0] - 1500, n0[1] + 2600, n0[2] + 5800], 'o': n0}),
            ]
            for momento in ['dia', 'noche']:
                if momento == 'noche':
                    res['noche'] = pg.evaluate(NOCHE)
                    pg.wait_for_timeout(6000)
                for nombre, v in vistas:
                    if v is None:
                        pg.evaluate(FIJAR_3D, {'foto': True, 'posicion': general['camara']['posicion'], 'objetivo': general['camara']['objetivo']})
                    else:
                        pg.evaluate(CAMARA, v)
                    pg.wait_for_timeout(3000)
                    clave = f'{momento}-{nombre}'
                    pg.screenshot(path=str(salida / f'{clave}.png'))
                    info = pg.evaluate(RESUMEN)
                    res['vistas'][clave] = info
                    fila = {f['capa']: (f['llamadasAhora'], round(f['trisAhora'])) for f in info['capas'] if f['capa'] in ('pájaros', 'cielo')}
                    print(f"[t39] {clave}: {info['llamadas']} llamadas, {info['triangulos'] / 1e6:.2f} M tri; {fila}", flush=True)
            b.close()
        res['pico_chromium_mb'] = round(g.pico_mb)
    finally:
        srv.shutdown()
    res['errores'] = errores
    (salida / 'medidas.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"[t39] errores de consola: {len(errores)}; pico Chromium {res.get('pico_chromium_mb')} MB -> {salida}", flush=True)


if __name__ == '__main__':
    main()
