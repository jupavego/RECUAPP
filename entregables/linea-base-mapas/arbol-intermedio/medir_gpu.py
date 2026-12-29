"""Tiempo de dibujo hasta que la GPU termina, con y sin árbol intermedio.

gl.finish() no espera a la GPU en Chrome; leer un píxel sí. Las dos versiones se abren en el mismo navegador y se miden por turnos
(antes, después, antes…), para que la carga ajena del equipo les toque por igual.
Uso (por la cola de TRADINGBOT, 3 GB):  <venv de T25>/python.exe -I medir_gpu.py --dist dist/arbol-intermedio/browser
"""
import json, statistics as st, sys
from pathlib import Path
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / 'arboles-compartidos'))
import comparar as c  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

VISTAS = ['3d-05-cantera', '3d-08-calle-parque', '3d-02-parque-catedral']
MEDIR = """(n) => { const m = window.__mapa3d, r = m.renderer, gl = r.getContext(), px = new Uint8Array(4), v = [];
  const uno = () => { r.setRenderTarget(null); r.render(m.escena, m.camara); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < 3; i++) uno();
  for (let i = 0; i < n; i++) { const t = performance.now(); uno(); v.push(performance.now() - t); }
  return { v, tri: r.info.render.triangles }; }"""
dist = sys.argv[sys.argv.index('--dist') + 1]
cfg = json.loads((c.t49.RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
srv, res = c.t49.servir(Path(dist).resolve(), 4362), {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=c.t49.ARGS_CHROMIUM)
        ctx = b.new_context(viewport={'width': 1600, 'height': 900})
        pags = {}
        for n, q in (('antes', '&arbolmedio=0'), ('despues', '')):
            pags[n] = ctx.new_page()
            pags[n].goto(f'http://127.0.0.1:4362/mapa3d?perf&ajuste=0{q}', wait_until='domcontentloaded')
            assert c.esperar(pags[n], c.t49.ESPERAR, 120), n
        res['gpu'] = pags['antes'].evaluate(c.t49.GL)
        for v in c.t49.cadena_vistas(cfg, VISTAS):
            m = {n: [] for n in pags}
            tri = {}
            for pg in pags.values():
                pg.bring_to_front()
                pg.evaluate(c.t49.FIJAR, v['camara'])
                pg.wait_for_timeout(1000)
                assert c.quietas(pg)
            for ronda in range(8):
                for n in (list(pags) if ronda % 2 == 0 else list(pags)[::-1]):
                    pags[n].bring_to_front()
                    pags[n].wait_for_timeout(150)
                    r = pags[n].evaluate(MEDIR, 25)
                    m[n].append(round(st.median(r['v']), 2)); tri[n] = r['tri']
            res[v['id']] = {n: {'mediana_ms': st.median(m[n]), 'rondas': m[n], 'triangulos': tri[n]} for n in pags}
            print(v['id'], json.dumps(res[v['id']]), flush=True)
        b.close()
finally:
    srv.shutdown()
(AQUI / 'gpu.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
print(res['gpu'])
