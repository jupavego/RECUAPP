"""Bosque completo de lejos: antes (teselas publicadas) y después, en el mismo navegador y por turnos.

Por vista: triángulos, llamadas, tiempo hasta que la GPU termina (leyendo un píxel; mediana de 6 rondas) y captura. Al abrir: MB de teselas.
Uso (por la cola de TRADINGBOT, 3 GB):  <venv de T25>/python.exe -I medir.py --antes dist/a/browser --despues dist/b/browser [--movil]
"""
import json, statistics as st, sys
from pathlib import Path
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / 'arboles-compartidos'))
import comparar as c  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

p3 = lambda lon, lat, h: {'lon': lon, 'lat': lat, 'sobre_suelo_m': h}
VISTAS = {
    'general': {'posicion': p3(-75.518, 6.377, 5200), 'objetivo': p3(-75.446, 6.377, 0)},
    'ladera-oriental': {'posicion': p3(-75.462, 6.374, 900), 'objetivo': p3(-75.41, 6.358, 0)},
    'ladera-occidental': {'posicion': p3(-75.446, 6.377, 700), 'objetivo': p3(-75.485, 6.415, 0)},
}
MEDIR = """(n) => { const m = window.__mapa3d, r = m.renderer, gl = r.getContext(), px = new Uint8Array(4), v = [];
  const uno = () => { r.setRenderTarget(null); r.render(m.escena, m.camara); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < 3; i++) uno();
  for (let i = 0; i < n; i++) { const t = performance.now(); uno(); v.push(performance.now() - t); }
  return { v, tri: r.info.render.triangles, llamadas: r.info.render.calls }; }"""
a = lambda k: sys.argv[sys.argv.index(k) + 1]
movil = '--movil' in sys.argv
suf = '-movil' if movil else ''
srvs, res, errores = [], {}, []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=c.t49.ARGS_CHROMIUM)
        op = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=c.t49.AGENTE_MOVIL) if movil else dict(viewport={'width': 1600, 'height': 900})
        ctx = b.new_context(**op)
        if movil:
            ctx.add_init_script(c.t49.MEMORIA_4)
        ctx.add_init_script('performance.setResourceTimingBufferSize(5000)')
        pags = {}
        for i, n in enumerate(('antes', 'despues')):
            srvs.append(c.t49.servir(Path(a('--' + n)).resolve(), 4365 + i))
            pg = pags[n] = ctx.new_page()
            pg.on('pageerror', lambda e, n=n: errores.append(f'{n}: {e}'[:200]))
            pg.on('console', lambda m, n=n: errores.append(f'{n}: {m.text}'[:200]) if m.type == 'error' or 'teselas3d' in m.text else None)
            pg.goto(f'http://127.0.0.1:{4365 + i}/mapa3d?perf&ajuste=0', wait_until='domcontentloaded')
            assert c.esperar(pg, c.t49.ESPERAR, 120), n
            c.quietas(pg)
            m = pg.evaluate(c.MEDIR)
            res.setdefault('al_abrir', {})[n] = {k: m[k] for k in ('bajadoMB', 'geometriaMB', 'instancias', 'huecos')}
        res['gpu'] = pags['antes'].evaluate(c.t49.GL)
        for v, cam in VISTAS.items():
            m, ult = {n: [] for n in pags}, {}
            for n, pg in pags.items():
                pg.bring_to_front()
                pg.evaluate(c.t49.FOTO, True)
                pg.evaluate(c.t49.FIJAR, cam)
                pg.wait_for_timeout(1000)
                assert c.quietas(pg)
                pg.wait_for_timeout(800)
                pg.screenshot(path=str(AQUI / f'{v}{suf}.{n}.jpg'), type='jpeg', quality=85)
            for ronda in range(6):
                for n in (list(pags) if ronda % 2 == 0 else list(pags)[::-1]):
                    pags[n].bring_to_front()
                    pags[n].wait_for_timeout(150)
                    ult[n] = pags[n].evaluate(MEDIR, 20)
                    m[n].append(round(st.median(ult[n]['v']), 2))
            res[v] = {n: {'gpu_ms': st.median(m[n]), 'rondas': m[n], 'triangulos': ult[n]['tri'], 'llamadas': ult[n]['llamadas'], 'bajadoMB': pags[n].evaluate(c.MEDIR)['bajadoMB']} for n in pags}
        b.close()
finally:
    for s in srvs:
        s.shutdown()
res['errores'] = errores[:10]
(AQUI / f'medidas{suf}.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
print(json.dumps(res, ensure_ascii=False))
