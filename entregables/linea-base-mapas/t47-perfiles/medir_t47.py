"""T47 · Qué gasta cada perfil y a cuántos cuadros por segundo va el mapa al mover la cámara, con y sin el ajuste en marcha.

Usa el servidor, las sondas y el guardián de memoria de T49. Por la cola de TRADINGBOT (min 2500 MB):
  python -I medir_t47.py --dist <raíz>/dist/t47/browser
Teléfono emulado (390 × 844 ×3, táctil, deviceMemory 4, CPU ×4 o ×8) y escritorio; NO es un teléfono real.
"""
import argparse, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / 't49-rendimiento'))
import medir_rendimiento as t49  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-08-calle-parque']
# (nombre, plataforma, parámetros, freno de CPU, capturas)
CONFIGS = [
    ('escritorio-alto', 'escritorio', 'perfil=alto&ajuste=1', 1, False),
    ('movil-medio', 'movil', 'ajuste=1', 4, True),
    ('movil-medio-sin-ajuste', 'movil', 'ajuste=0', 4, False),
    ('movil-bajo', 'movil', 'perfil=bajo&ajuste=1', 4, True),
    ('movil-bajo-sin-ajuste', 'movil', 'perfil=bajo&ajuste=0', 4, False),
    ('movil-medio-cpu8', 'movil', 'ajuste=1', 8, False),
    ('movil-medio-cpu8-sin-ajuste', 'movil', 'ajuste=0', 8, False),
    ('movil-bajo-cpu8', 'movil', 'perfil=bajo&ajuste=1', 8, False),
]

# mueve la cámara en círculo alrededor de su objetivo durante `ms` y anota cuándo dibuja el mapa
MOVER = """async ({ ms }) => { const c = window.__mapa3d, t = [], orig = c.renderizar;
  c.renderizar = function () { t.push(performance.now()); return orig.apply(this, arguments); };
  const obj = c.controles.target, p = c.camara.position.clone().sub(obj), r = Math.hypot(p.x, p.z), a0 = Math.atan2(p.z, p.x);
  const ini = performance.now();
  await new Promise(fin => { const paso = () => { const s = (performance.now() - ini) / 1000, a = a0 + 0.25 * s;
      c.camara.position.set(obj.x + r * Math.cos(a), obj.y + p.y, obj.z + r * Math.sin(a));
      performance.now() - ini < ms ? requestAnimationFrame(paso) : fin(); }; requestAnimationFrame(paso); });
  c.renderizar = orig;
  const d = t.slice(1).map((x, i) => [x - ini, x - t[i]]);
  return { d, escalon: c.capaRendimiento.escalon, ratio: c.renderer.getPixelRatio() }; }"""

ESTADO = """() => { const c = window.__mapa3d, img = c.texturaColor.image, m = c.capaTeselas3d.memoria();
  return { perfil: c.perfil.nombre, ratioMax: c.ratioMax, sombra: c.sol.shadow.mapSize.x, textura: [img.width, img.height],
           textura_terreno_MB: +(img.width * img.height * 4 * 4 / 3 / 2 ** 20).toFixed(1), cache: m }; }"""


def resumen(d):
    v = [x for _, x in d]
    if not v:
        return None
    return {'cuadros': len(v), 'p50_ms': round(t49.pct(v, .5), 1), 'p90_ms': round(t49.pct(v, .9), 1),
            'fps_mediana': round(1000 / t49.pct(v, .5), 1), 'pct_cuadros_mas_de_36ms': round(100 * sum(x > 36 for x in v) / len(v), 1)}


def correr(p, base, nombre, plataforma, parametros, freno, capturas, vistas, cfg):
    movil = plataforma == 'movil'
    fila, errores = {'config': nombre, 'freno_cpu': freno}, []
    with t49.Guardian(1024) as g, t49.Entorno() as ent:
        b = p.chromium.launch(headless=True, args=t49.ARGS_CHROMIUM + ['--enable-precise-memory-info', '--js-flags=--expose-gc'])
        try:
            if movil:
                ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True,
                                    user_agent=t49.AGENTE_MOVIL, locale='es-CO', timezone_id='America/Bogota')
                ctx.add_init_script(t49.MEMORIA_4)
            else:
                ctx = b.new_context(viewport={'width': 1600, 'height': 900}, device_scale_factor=1, locale='es-CO', timezone_id='America/Bogota')
            ctx.add_init_script(t49.SONDAS)
            pg = ctx.new_page()
            cdp = ctx.new_cdp_session(pg)
            cdp.send('Emulation.setCPUThrottlingRate', {'rate': freno})
            pg.on('console', lambda m: errores.append(m.text[:200]) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errores.append(str(e)[:200]))
            pg.goto(f'{base}/mapa3d?perf&{parametros}', wait_until='domcontentloaded')
            pg.add_style_tag(content=t49.OCULTAR)
            ini = time.time()      # sin wait_for_function: usa eval y la CSP lo bloquea
            while not pg.evaluate(t49.ESPERAR):
                if time.time() - ini > 900:
                    raise RuntimeError('no llegó a «completo» en 900 s')
                pg.wait_for_timeout(500)
            t49.esperar_quietas(pg, 300)
            fila['gl'] = pg.evaluate(t49.GL)
            fila['completo_s'] = pg.evaluate('() => +((window.__cargaMapa3d.completo - window.__cargaMapa3d.inicio) / 1000).toFixed(1)')
            fila['vistas'] = {}
            for v in vistas:
                pg.evaluate(t49.FIJAR, v['camara'] if 'camara' in v else v)
                pg.wait_for_timeout(1500)
                t49.esperar_quietas(pg, 120)
                pg.wait_for_timeout(cfg.get('espera_tras_camara_ms', 6000))
                cu = pg.evaluate(t49.CUADROS, 20)
                vid = v['id'].split('-', 1)[1]
                fila['vistas'][vid] = {'triangulos': cu['triangulos'], 'llamadas': cu['llamadas']}
                if capturas:
                    (AQUI / 'capturas').mkdir(exist_ok=True)
                    pg.screenshot(path=str(AQUI / 'capturas' / f'{nombre}-{vid}.jpg'), type='jpeg', quality=70, scale='css')
                # moverse: 14 s; se resume todo y aparte la segunda mitad (el ajuste ya actuó)
                m = pg.evaluate(MOVER, {'ms': 14000})
                fila['vistas'][vid].update(mover=resumen(m['d']), mover_segunda_mitad=resumen([x for x in m['d'] if x[0] > 7000]),
                                           escalon=m['escalon'])
                pg.wait_for_timeout(1000)
            fila['estado'] = pg.evaluate(ESTADO)
            fila['heap_tras_gc_mb'] = pg.evaluate(t49.HEAP_GC)
            fila['pico_chromium_mb'] = round(g.pico_mb)
        finally:
            b.close()
    fila['entorno'] = ent.resumen()
    fila['errores'] = errores[:5]
    return fila


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--solo', nargs='*', help='nombres de configuración')
    ap.add_argument('--puerto', type=int, default=4247)
    a = ap.parse_args()
    cfg = json.loads((t49.RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    vistas = t49.cadena_vistas(cfg, VISTAS)
    srv = t49.servir(Path(a.dist).resolve(), a.puerto)
    salida = AQUI / 'resultados.json'
    res = json.loads(salida.read_text(encoding='utf-8')) if salida.exists() else {}
    with sync_playwright() as p:
        for c in CONFIGS:
            if a.solo and c[0] not in a.solo:
                continue
            t0 = time.time()
            try:
                res[c[0]] = correr(p, f'http://127.0.0.1:{a.puerto}', *c, vistas, cfg)
            except Exception as e:      # el guardián de memoria o un fallo: se anota y sigue con la siguiente
                res[c[0]] = {'config': c[0], 'error': str(e)[:300]}
            salida.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
            print('[t47]', c[0], f'{time.time() - t0:.0f} s', json.dumps(res[c[0]], ensure_ascii=False)[:600], flush=True)
    srv.shutdown()


if __name__ == '__main__':
    main()
