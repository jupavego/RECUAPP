"""F2 (T7): fuerza la pérdida del contexto WebGL del mapa 3D (extensión WEBGL_lose_context) y comprueba el aviso.

Comprueba que aparece «El mapa se cerró por falta de memoria» con su botón «Volver a cargar», que el foco queda en el
botón, que el bucle de dibujo se detiene y que el botón recarga la página. Guarda una captura del aviso.
Por la cola de TRADINGBOT, contra una compilación de desarrollo (usa ng.getComponent):

    ... submit --name recuapp-f2-t7 --min-ram-mb 3500 -- <venv>/python.exe -I probar_contexto_perdido.py --url http://localhost:4261
"""
import argparse, json, sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']
LISTO = """() => { const e = document.querySelector('app-mapa3d'); if (!e || !window.ng) return false;
  const c = ng.getComponent(e); return !!c && c.construido && !c.cargando(); }"""


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://localhost:4261')
    ap.add_argument('--captura', default=str(Path(__file__).with_name('t7-contexto-perdido.png')))
    a = ap.parse_args()
    r = {}
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=ARGS)
        ctx = b.new_context(viewport={'width': 1600, 'height': 900}, locale='es-CO')
        ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
        pg = ctx.new_page()
        pg.goto(a.url + '/mapa3d', wait_until='domcontentloaded')
        pg.wait_for_function(LISTO, timeout=900_000, polling=500)
        r['aviso_antes'] = pg.locator('.contexto-perdido').count()
        pg.evaluate("""() => { window.__cuadros = 0; const c = ng.getComponent(document.querySelector('app-mapa3d'));
          const r0 = c.renderer.render.bind(c.renderer); c.renderer.render = (...x) => { window.__cuadros++; return r0(...x); };
          c.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); }""")
        pg.wait_for_selector('.contexto-perdido', timeout=10_000)
        # el evento webglcontextlost llega asíncrono: cuentan los cuadros desde que el aviso está a la vista
        r['cuadros_antes_del_evento'] = pg.evaluate('window.__cuadros')
        pg.evaluate('window.__cuadros = 0')
        pg.wait_for_timeout(1500)
        r['cuadros_tras_perder'] = pg.evaluate('window.__cuadros')
        aviso = pg.locator('.contexto-perdido')
        r['rol'] = aviso.get_attribute('role')
        r['texto'] = ' '.join(aviso.inner_text().split())
        r['foco'] = pg.evaluate('document.activeElement && document.activeElement.textContent.trim()')
        pg.locator('app-mapa3d').screenshot(path=a.captura, style='app-consent-banner { display: none !important; }')
        with pg.expect_navigation(timeout=30_000):
            pg.get_by_role('button', name='Volver a cargar').click()
        r['recargo'] = True
        b.close()
    r['ok'] = (r['aviso_antes'] == 0 and r['rol'] == 'alertdialog' and 'falta de memoria' in r['texto']
               and r['foco'] == 'Volver a cargar' and r['cuadros_tras_perder'] == 0 and r['recargo'])
    print(json.dumps(r, ensure_ascii=False, indent=1))
    sys.exit(0 if r['ok'] else 1)


if __name__ == '__main__':
    main()
