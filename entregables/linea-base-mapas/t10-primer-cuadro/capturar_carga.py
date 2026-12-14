"""T10 «Dibujar terreno y vías antes de terminar»: cómo se ve la carga del mapa 3D y si salir a mitad deja errores.

Sirve una compilación (`--dist`) con el mismo servidor estático de T8 y, en Chromium sin interfaz (Playwright):

- `carga`: abre /mapa3d?perf y guarda una captura cada `--cada-ms` hasta unos segundos después de `listo`
  (`<salida>/carga-<s>s.jpg`), con los errores de la consola. Las capturas cuestan: no usar estas cargas para medir.
- `salir`: abre /mapa3d y, a los segundos de `--salir-a` (repetible), sale a /interactuemos con el menú (navegación de
  Angular, como un usuario), espera 8 s y anota los errores de la página o de la consola.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t10-primer-cuadro/capturar_carga.py \
      --dist dist/t10-prod/browser --modo carga --salida entregables/linea-base-mapas/t10-primer-cuadro/carga-despues
"""
import argparse, importlib.util, json, sys, threading, time
from pathlib import Path

from playwright.sync_api import sync_playwright

_t8 = Path(__file__).resolve().parent.parent / 't8-etapas' / 'medir_etapas.py'
_spec = importlib.util.spec_from_file_location('medir_etapas', _t8)
t8 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(t8)

ESTADO = """() => { const r = window.__cargaMapa3d; const e = document.querySelector('app-mapa3d');
  return { listo: !!r, cargador: !!document.querySelector('app-mapa3d .estado app-cargador'),
           indicador: document.querySelector('app-mapa3d .carga-capas')?.textContent?.trim() ?? null,
           primer: performance.getEntriesByName('mapa3d:primer cuadro').at(-1)?.startTime ?? null }; }"""


def abrir(p):
    nav = p.chromium.launch(headless=True, args=t8.ARGS_CHROMIUM)
    ctx = nav.new_context(viewport={'width': 1600, 'height': 900})
    ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
    pg = ctx.new_page()
    errores = []
    pg.on('console', lambda m: errores.append(f'[{m.type}] {m.text}') if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errores.append(f'[pageerror] {e}'))
    return nav, pg, errores


def carga(p, base, salida, cada_ms, tras_listo_s, arrastrar_a=None):
    salida.mkdir(parents=True, exist_ok=True)
    nav, pg, errores = abrir(p)
    t0 = time.time()
    pg.goto(base + '?perf', wait_until='domcontentloaded')
    fotos, listo_en, arrastre = [], None, None
    while True:
        s = time.time() - t0
        e = pg.evaluate(ESTADO)
        nombre = f'carga-{s:05.1f}s.jpg'
        pg.screenshot(path=str(salida / nombre), type='jpeg', quality=72)
        fotos.append({'archivo': nombre, 's': round(s, 1), **e})
        print(f"[{s:5.1f} s] cargador={e['cargador']} indicador={e['indicador']!r} listo={e['listo']}", flush=True)
        if arrastrar_a is not None and arrastre is None and s >= arrastrar_a and not e['listo']:
            # a mitad de carga se arrastra el mapa (desplazar) como lo haría alguien: la cámara debe moverse sin errores
            pg.mouse.move(1000, 500); pg.mouse.down()
            for k in range(12):
                pg.mouse.move(1000 - k * 25, 500 - k * 8); pg.wait_for_timeout(30)
            pg.mouse.up()
            pg.wait_for_timeout(600)
            arrastre = {'s': round(s, 1), 'foto': f'arrastre-{s:05.1f}s.jpg'}
            pg.screenshot(path=str(salida / arrastre['foto']), type='jpeg', quality=72)
            print(f'[{s:5.1f} s] arrastre hecho', flush=True)
        if e['listo'] and listo_en is None:
            listo_en = s
        if listo_en is not None and s - listo_en > tras_listo_s:
            break
        if s > 240:
            break
        time.sleep(max(0.0, cada_ms / 1000 - (time.time() - t0 - s)))
    resumen = pg.evaluate('() => window.__cargaMapa3d')
    nav.close()
    return {'fotos': fotos, 'arrastre': arrastre, 'errores': errores, 'resumen': {k: resumen.get(k) for k in ('inicio', 'datos', 'listo', 'primerCuadro')} if resumen else None}


def salir(p, base, segundos):
    out = []
    for s in segundos:
        t8.esperar_memoria(3000)
        nav, pg, errores = abrir(p)
        pg.goto(base, wait_until='domcontentloaded')
        pg.wait_for_selector('app-mapa3d', timeout=60_000)
        pg.wait_for_timeout(int(s * 1000))
        e = pg.evaluate(ESTADO)
        pg.click('a[href="/interactuemos"]')
        pg.wait_for_function("() => !document.querySelector('app-mapa3d') && location.pathname === '/interactuemos'", timeout=60_000)
        pg.wait_for_timeout(8000)
        out.append({'salir_a_s': s, 'estado_al_salir': e, 'errores': errores})
        print(f'[salir a {s} s] indicador={e["indicador"]!r} cargador={e["cargador"]} errores={len(errores)}', flush=True)
        for x in errores[:5]:
            print('   ', x[:300], flush=True)
        nav.close()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--puerto', type=int, default=4282)
    ap.add_argument('--modo', choices=['carga', 'salir'], required=True)
    ap.add_argument('--salida', required=True, help='carpeta (carga) o archivo .json (salir)')
    ap.add_argument('--cada-ms', type=int, default=1000)
    ap.add_argument('--tras-listo-s', type=float, default=4)
    ap.add_argument('--salir-a', type=float, action='append', default=[])
    ap.add_argument('--arrastrar-a', type=float, default=None, help='(carga) segundo en que se arrastra el mapa')
    ap.add_argument('--piso-mb', type=int, default=1024)
    a = ap.parse_args()
    srv = t8.servir(Path(a.dist).resolve(), a.puerto)
    base = f'http://127.0.0.1:{a.puerto}/mapa3d'
    alto = threading.Event()
    threading.Thread(target=t8.vigilar, args=(a.piso_mb, alto), daemon=True).start()
    try:
        with sync_playwright() as p:
            t8.esperar_memoria(3000)
            if a.modo == 'carga':
                r = carga(p, base, Path(a.salida), a.cada_ms, a.tras_listo_s, a.arrastrar_a)
                (Path(a.salida) / 'carga.json').write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding='utf-8')
                print(f"errores: {len(r['errores'])}", flush=True)
                for x in r['errores'][:10]:
                    print('   ', x[:300], flush=True)
            else:
                r = salir(p, base, a.salir_a or [3, 6, 10, 15])
                Path(a.salida).write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding='utf-8')
    finally:
        alto.set()
        srv.shutdown()


if __name__ == '__main__':
    sys.exit(main())
