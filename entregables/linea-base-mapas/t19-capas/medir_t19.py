"""T19: separar el componente del mapa 3D por capas. Vuelca la geometría de TODAS las capas y repite las capturas de T25.

Es un cambio interno: antes y después deben dar lo mismo bit a bit. Reutiliza el volcado de T19a
(`../t19a-modulos/medir_t19a.py`: espacio público, sitios, cajas, iconos) y le suma el de cada capa de `gruposCapa` (T12)
y de lo que cuelga de la escena fuera de ellas. Para separar lo animado (gente, tráfico, pájaros, nubes, estela…) vuelca
dos veces con 3 s de diferencia: el campo de una malla que cambia entre las dos tomas se marca como animado y el
comparador no lo exige igual.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t19-capas/medir_t19.py \
      --dist dist/t19-despues/browser --salida entregables/linea-base-mapas/t19-capas/despues.json \
      --capturas entregables/linea-base-mapas/t19-capas/capturas-despues --puerto 4297
"""
import argparse, importlib.util, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, FIJAR_3D, OCULTAR, Guardian  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t8 = _cargar('medir_etapas', AQUI.parent / 't8-etapas' / 'medir_etapas.py')
t15 = _cargar('medir_t15', AQUI.parent / 't15-movil' / 'medir_t15.py')
t19a = _cargar('medir_t19a', AQUI.parent / 't19a-modulos' / 'medir_t19a.py')

# Todas las capas de T12 y, aparte, lo que cuelga de la escena fuera de ellas (`_fuera`).
TODAS = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  return [...c.gruposCapa.keys()].sort(); }"""

FUERA = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const fnv = (a) => { if (!a) return null;
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5;
    for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); }
    return (h >>>0).toString(16).padStart(8, '0') + ':' + a.length; };
  const arr = (x) => !x ? null : x.isInterleavedBufferAttribute ? x.data.array : x.array;
  const grupos = new Set(c.gruposCapa.values()); const lista = [];
  const visitar = (o, ruta) => { if (grupos.has(o)) return;
    const geo = o.geometry, pos = geo?.getAttribute?.('position');
    lista.push({ ruta, tipo: o.type, nombre: o.name, visible: o.visible, vertices: pos?.count ?? 0,
      posicion: pos && !o.isSprite ? fnv(arr(pos)) : null, indice: geo?.index ? fnv(arr(geo.index)) : null,
      luz: o.isLight ? [o.color?.getHexString(), +o.intensity.toFixed(6)] : null });
    o.children.forEach((h, i) => visitar(h, ruta + '/' + i)); };
  c.escena.children.forEach((h, i) => visitar(h, String(i)));
  return lista; }"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--capturas', required=True)
    ap.add_argument('--puerto', type=int, default=4297)
    a = ap.parse_args()
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    vistas = sorted(cfg['vistas_3d'], key=lambda v: v.get('hora', 'dia') != 'dia')    # la de noche al final
    carpeta = Path(a.capturas)
    carpeta.mkdir(parents=True, exist_ok=True)
    url = f'http://127.0.0.1:{a.puerto}/mapa3d?perf&capas'
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist, 'url': url, 'vistas': {}}
    errores = []
    log = lambda *x: print('[t19]', *x, flush=True)
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    try:
        with Guardian(1024) as g, sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM + ['--enable-precise-memory-info'])
            ctx = t15.contexto(b, False)
            pg = ctx.new_page()
            pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
            t0 = time.time()
            pg.goto(url, wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            pg.wait_for_function("() => window.__cargaMapa3d && window.__cargaMapa3d.completo", timeout=1_200_000, polling=500)
            r = pg.evaluate("() => window.__cargaMapa3d")
            res['carga_s'] = {k: round(r[k] / 1000, 2) for k in ('primerCuadro', 'listo', 'completo') if r.get(k)}
            res['carga_s']['reloj'] = round(time.time() - t0, 1)
            log('carga:', res['carga_s'])
            pg.wait_for_timeout(15000)     # fachadas y cercas se arman en lotes después de «listo»
            capas = pg.evaluate(TODAS)
            res['volcado'] = pg.evaluate(t19a.VOLCADO, capas)
            res['volcado']['fuera'] = pg.evaluate(FUERA)
            pg.wait_for_timeout(3000)
            res['volcado2'] = pg.evaluate(t19a.VOLCADO, capas)
            res['volcado2']['fuera'] = pg.evaluate(FUERA)
            log('volcado:', len(capas), 'capas,', sum(v['mallas'] for v in res['volcado']['capas'].values() if v), 'mallas,',
                sum(v['triangulos'] for v in res['volcado']['capas'].values() if v), 'triángulos,', len(res['volcado']['fuera']), 'fuera')
            for v in vistas:
                vid = v['id']
                if v.get('hora', 'dia') != 'dia':
                    log('momento:', pg.evaluate(t19a.NOCHE))
                    pg.wait_for_function(t19a.TRANSICION, timeout=120_000, polling=250)
                pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
                pg.wait_for_timeout(6000)
                info = pg.evaluate(t15.VISTA)
                res['vistas'][vid] = info
                log(f"{vid}: {info['trisAhora'] / 1e6:.2f} M triángulos, {info['llamadasAhora']} llamadas")
                pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = 'hidden')")
                pg.screenshot(path=str(carpeta / f'{vid}.png'))
                pg.evaluate("() => document.querySelectorAll('pre').forEach(e => e.style.visibility = '')")
            b.close()
        res['pico_chromium_mb'] = round(g.pico_mb)
        res['guardian'] = g.resumen()
    finally:
        srv.shutdown()
    res['errores'] = errores
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False), encoding='utf-8')
    log(f"errores de consola: {len(errores)}; pico Chromium {res.get('pico_chromium_mb')} MB -> {a.salida}")


if __name__ == '__main__':
    main()
