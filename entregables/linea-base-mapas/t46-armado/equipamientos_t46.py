"""T46 · Equipamientos horneados frente a los armados en el navegador (?tiles=0): mismas cajas, mismos sitios bajo el cursor y misma imagen.

Por cada variante abre el mapa, pone la cámara cerca de varios sitios (mismos en las dos), pasa el cursor por el centro de cada uno y
anota qué sitio responde (`equipHover`); compara la malla horneada contra la armada en el navegador sobre las MISMAS teselas (`sinpre`: se bloquea el precálculo), el nombre de la ficha, y guarda una captura. Luego compara las capturas píxel a píxel (diferencia
media por canal), prueba la leyenda (ocultar y mostrar) y la noche. Cifras en equipamientos.json, capturas en capturas/png/eq-*.png.
"""
import importlib.util, json, sys, time
from pathlib import Path
AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
spec = importlib.util.spec_from_file_location('medir_t46', AQUI / 'medir_t46.py')
t46 = importlib.util.module_from_spec(spec); spec.loader.exec_module(t46)
t40, t41 = t46.t40, t46.t41
from capturar import OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
import base64

A_SITIO = """(i) => { const c = window.__mapa3d, q = c.equipamientos[i]; c.vuelo = null; const y = c.alturaEn(q.lon, q.lat);
  c.camara.position.set(q.x + 70, y + 55, q.z + 70); c.controles.target.set(q.x, y + 6, q.z); c.controles.update(); c.camara.updateMatrixWorld();
  const v = c.camara.position.clone().set(q.x, y + 6, q.z).project(c.camara); const r = c.renderer.domElement.getBoundingClientRect();
  return { n: q.n, x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }"""
CAJAS = """() => { const c = window.__mapa3d; let tri = 0, mallas = 0, vis = 0;
  c.escena.traverse(o => { if (!o.isMesh || !o.geometry) return; const n = (o.name || '') + ' ' + (o.parent?.name || '');
    if (!/equipamientos|edificios públicos/.test(n)) return; mallas++; if (o.visible) { vis++; tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
  return { mallas, visibles: vis, triangulos: Math.round(tri), hover: c.equipHover, elegida: c.elegida ?? null }; }"""

def correr(p, variante, sitios, noche=False):
    url = '/mapa3d?perf' + ('&tiles=0' if variante == 'tiles0' else '') + ('&hora=noche' if noche else '')
    out, consola = {'variante': variante, 'url': url, 'sitios': []}, []
    carpeta = AQUI / 'capturas' / 'png'; carpeta.mkdir(parents=True, exist_ok=True)
    with Guardian(1024) as g:
        if not esperar_memoria(2000, 1800): sys.exit(2)
        b, pg = t40.nuevo(p, False, 1, gc=True)
        if variante == 'sinpre': pg.route('**/equipamientos-ubicados-49.json*', lambda r: r.abort())   # mismas teselas, equipamientos armados en el navegador
        pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:200]}') if m.type in ('error', 'warning') or 'equipamientos' in m.text else None)
        pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:200]}'))
        pg.goto('http://127.0.0.1:4287' + url, wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function(t40.ESPERAR, timeout=900000, polling=1000)
        t41.esperar_quietas(pg, 300)
        pg.evaluate(t41.FOTO, False)
        out['n_equipamientos'] = pg.evaluate("() => window.__mapa3d.equipamientos.length")
        for i in sitios:
            pos = pg.evaluate(A_SITIO, i); pg.wait_for_timeout(1500); t41.esperar_quietas(pg, 120); pg.wait_for_timeout(3000)
            pg.mouse.move(pos['x'] - 30, pos['y'] - 30); pg.mouse.move(pos['x'], pos['y'], steps=4); pg.wait_for_timeout(700)
            f = pg.evaluate(CAJAS); f.update(i=i, n=pos['n'], cursor=[round(pos['x']), round(pos['y'])])
            nombre = f"eq-{'noche-' if noche else ''}{variante}-{i}"; f['captura'] = t41.captura(pg, carpeta, nombre)
            out['sitios'].append(f)
        if not noche:
            out['leyenda'] = {}
            pg.evaluate("() => window.__mapa3d.capaEquipamientos.c.edificiosPublicos.mostrarHorneado?.(false)")
            out['leyenda']['oculto'] = pg.evaluate(CAJAS)
            pg.evaluate("() => window.__mapa3d.capaEquipamientos.c.edificiosPublicos.mostrarHorneado?.(true)")
            out['leyenda']['mostrado'] = pg.evaluate(CAJAS)
        out['consola'] = consola
        b.close()
    return out

DIF = """async ([a, b]) => { const cargar = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s; });
  const [A, B] = await Promise.all([cargar(a), cargar(b)]); if (A.width !== B.width || A.height !== B.height) return null;
  const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
  const x = px(A), y = px(B); let suma = 0, mal = 0; for (let k = 0; k < x.length; k += 4) { let m = 0; for (let j = 0; j < 3; j++) { const d = Math.abs(x[k + j] - y[k + j]); suma += d; if (d > m) m = d; } if (m > 40) mal++; }
  return { media_por_canal: +(suma / (x.length / 4 * 3)).toFixed(2), fraccion_pixeles_distintos: +(mal / (x.length / 4)).toFixed(4) }; }"""

def diferencia(pg, a, b):
    f = lambda r: base64.b64encode(Path(r).read_bytes()).decode()
    return pg.evaluate(DIF, [f(a), f(b)])

def main():
    sys.stdout.reconfigure(encoding='utf-8')
    dist = sys.argv[1] if len(sys.argv) > 1 else 'dist-hornear/browser'
    srv = t40.servir(Path(dist), 4287)
    res = {}
    with sync_playwright() as p:
        # sitios repartidos por la lista (el mismo orden en las dos variantes)
        ids = [0, 12, 30, 55, 80, 98, 110]
        for v in ('teselas', 'sinpre'):
            res[v] = correr(p, v, ids)
        res['noche_teselas'] = correr(p, 'teselas', [30, 98], noche=True)
        res['noche_sinpre'] = correr(p, 'sinpre', [30, 98], noche=True)
    car = AQUI / 'capturas' / 'png'
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True); pg = b.new_page(); pg.goto('about:blank')
        res['comparacion'] = [dict(i=i, **(diferencia(pg, car / f'eq-teselas-{i}.png', car / f'eq-sinpre-{i}.png') or {})) for i in ids]
        res['comparacion_noche'] = [dict(i=i, **(diferencia(pg, car / f'eq-noche-teselas-{i}.png', car / f'eq-noche-sinpre-{i}.png') or {})) for i in (30, 98)]
        b.close()
    (AQUI / 'equipamientos.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    for v in ('teselas', 'sinpre'):
        print(v, [(s['i'], s['hover'], s['visibles'], s['triangulos']) for s in res[v]['sitios']], res[v]['consola'][:3])
    print('leyenda', res['teselas']['leyenda'])
    print('dif', res['comparacion'], res['comparacion_noche'])
    srv.shutdown()

if __name__ == '__main__': main()
