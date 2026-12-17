"""T46 · Con teselas: los ríos siguen seleccionables (rios, eje del agua, halos tras la carga, selección de uno) y las teselas traen el agua."""
import functools, http.server, json, sys, threading
from pathlib import Path
RAIZ = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def send_head(self):
        r = self.translate_path(self.path.split('?')[0])
        import os
        if not os.path.isfile(r): self.path = '/index.html'
        return super().send_head()

web = http.server.ThreadingHTTPServer(('127.0.0.1', 4283), functools.partial(H, directory=str(RAIZ / 'dist-hornear/browser')))
threading.Thread(target=web.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM)
    pg = b.new_context(viewport={'width': 1280, 'height': 800}).new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto('http://127.0.0.1:4283/mapa3d?perf', wait_until='domcontentloaded')
    pg.wait_for_function('() => window.__mapa3d && window.__mapa3d.construido && window.__cargaMapa3d && window.__cargaMapa3d.completo', timeout=600000, polling=1000)
    pg.wait_for_timeout(6000)
    r = pg.evaluate('''() => { const m = window.__mapa3d, a = m.capaAgua;
      const claves = [...m.rios.keys()];
      const antes = { pendientes: !!a.halosPendientes, halo: !!m.haloHover, aguaPos: a.aguaPos ? a.aguaPos.count : 0 };
      a.seleccionarRio(claves[0], false);
      const idx = m.haloElegido ? m.haloElegido.geometry.index.count : -1;
      return { rios: claves.length, antes, indiceHaloElegido: idx, nombre: m.rios.get(claves[0]).nombre,
        mallasAgua: (() => { let n = 0; m.escena.traverse(o => { if (o.isMesh && o.material && o.material.onBeforeCompile && o.geometry.getAttribute('tinte')) n++; }); return n; })() }; }''')
    print(json.dumps(r, ensure_ascii=False), 'errores:', errs[:5])
    b.close()
