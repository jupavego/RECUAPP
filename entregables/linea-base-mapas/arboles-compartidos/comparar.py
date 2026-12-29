"""Compara dos compilaciones del mapa 3D (antes y después de compartir los modelos de árbol).

Por cada vista fija de scripts/linea_base/camaras.json: MB de teselas bajados, memoria de geometría de TODAS las teselas cargadas
(cada búfer una vez), triángulos, llamadas y tiempo por cuadro. Imagen: se dibujan solo los árboles de las teselas (sin nubes, autos ni
gente, que se mueven) y se compara píxel por píxel; «control» es una segunda corrida de «antes», para saber cuánto varía sola.

Uso (dos pasos: el venv de T25 tiene playwright y el Python del sistema tiene numpy y pillow):
  <venv>/python.exe -I comparar.py --corrida antes|control|despues --dist dist/x/browser [--movil]   (una por trabajo de la cola, 2,5 GB)
  python -I comparar.py --informe [--movil]
"""
import argparse, base64, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / 't49-rendimiento'))
if '--informe' not in sys.argv:
    import medir_rendimiento as t49  # noqa: E402
    from playwright.sync_api import sync_playwright  # noqa: E402

VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-05-cantera', '3d-08-calle-parque']
VISTAS_PEDIDAS = False      # con --vistas se guarda la pantalla completa de todas
ESCENAS = ('3d-02-parque-catedral', '3d-08-calle-parque')      # además, la pantalla completa, para verla
MEDIR = """() => { const c = window.__mapa3d, k = c.capaTeselas3d, t = k.tiles;
  const vistos = new Set(); let bytes = 0, arboles = 0, instancias = 0, huecos = 0;
  t.forEachLoadedModel(e => e.traverse(m => { if (!m.isMesh) return;
    const g = m.geometry, arbol = m.isInstancedMesh;
    if (arbol) { instancias += m.count; if (m.userData.modelo && g.attributes.position.count === 3) huecos++; }
    for (const a of [...Object.values(g.attributes), g.index, m.instanceMatrix, m.instanceColor]) { if (!a) continue;
      const d = a.isInterleavedBufferAttribute ? a.data : a; if (vistos.has(d)) continue; vistos.add(d);
      bytes += d.array.byteLength; if (arbol && a !== m.instanceMatrix && a !== m.instanceColor) arboles += d.array.byteLength; } }));
  const red = performance.getEntriesByType('resource').filter(r => r.name.includes('/data/mapa3d/teselas/'));
  return { bajadoMB: +(red.reduce((s, r) => s + r.encodedBodySize, 0) / 2 ** 20).toFixed(2), peticiones: red.length,
    geometriaMB: +(bytes / 2 ** 20).toFixed(1), modelosArbolMB: +(arboles / 2 ** 20).toFixed(2), instancias, huecos, ...k.memoria() }; }"""
# Solo los árboles, con una luz y una sombra propias y fijas: el agua, los autos y el sol de la escena se mueven entre corridas
IMAGEN = """() => { const c = window.__mapa3d, r = c.renderer, g = c.capaTeselas3d.tiles.group, vistos = [], S = c.escena;
  let sol, amb; S.traverse(o => { if (o.isDirectionalLight) sol ??= o; if (o.isAmbientLight || o.isHemisphereLight) amb ??= o; });
  const ocultar = o => { if (o.visible) { o.visible = false; vistos.push(o); } };
  let raiz = g; while (raiz.parent && raiz.parent !== S) raiz = raiz.parent;
  for (const o of S.children) if (o !== raiz) ocultar(o);
  let n = 0; g.traverse(m => { if (!m.isMesh) return; if (m.isInstancedMesh) n++; else ocultar(m); });
  const D = new sol.constructor(0xffffff, 3), T = c.controles.target; D.position.set(T.x + 500, T.y + 900, T.z + 300); D.target.position.copy(T);
  D.castShadow = true; D.shadow.mapSize.set(2048, 2048);
  Object.assign(D.shadow.camera, { left: -500, right: 500, top: 500, bottom: -500, near: 10, far: 3000 }); D.shadow.camera.updateProjectionMatrix();
  const A = amb.clone(); A.visible = true; A.intensity = 1; A.color.set(0xffffff); if (A.groundColor) A.groundColor.set(0x808080);
  const niebla = S.fog, auto = r.shadowMap.autoUpdate; S.fog = null; S.add(D, D.target, A); r.shadowMap.needsUpdate = true;
  r.render(S, c.camara); const s = r.domElement.toDataURL('image/png');
  S.remove(D, D.target, A); D.dispose(); S.fog = niebla; r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = true;
  for (const o of vistos) o.visible = true; return s; }"""


def esperar(pg, condicion, maximo_s):
    """wait_for_function usa eval y la CSP de producción lo bloquea: se consulta cada medio segundo. Cuenta
    consultas y no reloj: la cola puede congelar el trabajo 15 min y el límite vencería sin que la página fallara."""
    for _ in range(maximo_s * 2):
        if pg.evaluate(condicion):
            return True
        pg.wait_for_timeout(500)
    return False


def quietas(pg, maximo_s=120):
    """t49.esperar_quietas, también por consultas: 3 s seguidos sin teselas pendientes."""
    seguidas = 0
    for _ in range(maximo_s * 2):
        pg.wait_for_timeout(500)
        seguidas = seguidas + 1 if pg.evaluate(t49.QUIETAS) else 0
        if seguidas >= 6:
            return True
    return False


def sin_modelos(ctx, puerto):
    """La primera descarga de arboles.glb falla: el mapa tiene que abrir igual y los árboles aparecer con el reintento."""
    pg, pedidos = ctx.new_page(), []

    def ruta(r):
        pedidos.append(1)
        r.abort() if len(pedidos) == 1 else r.continue_()
    pg.route('**/arboles.glb*', ruta)
    pg.goto(f'http://127.0.0.1:{puerto}/mapa3d?perf&ajuste=0', wait_until='domcontentloaded')
    assert esperar(pg, t49.ESPERAR, 300), 'no llegó a «completo»'
    esperar(pg, '() => { const k = window.__mapa3d.capaTeselas3d; return !!k.modelosArboles && k.sinModelo.size === 0; }', 60)
    m = pg.evaluate(MEDIR)
    return {'pedidos': len(pedidos), 'instancias': m['instancias'], 'huecos': m['huecos']}


def correr(p, dist, puerto, vistas, movil, probar_fallo=False, consulta=''):
    srv = t49.servir(Path(dist).resolve(), puerto)
    errores, filas, fotos = [], {}, {}
    try:
        with t49.Guardian(1024) as g, t49.Entorno() as ent:
            b = p.chromium.launch(headless=True, args=t49.ARGS_CHROMIUM + ['--enable-precise-memory-info', '--js-flags=--expose-gc'])
            try:
                op = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=t49.AGENTE_MOVIL) \
                    if movil else dict(viewport={'width': 1600, 'height': 900}, device_scale_factor=1)
                ctx = b.new_context(locale='es-CO', timezone_id='America/Bogota', **op)
                if movil:
                    ctx.add_init_script(t49.MEMORIA_4)
                ctx.add_init_script(t49.SONDAS)
                ctx.add_init_script('performance.setResourceTimingBufferSize(5000)')
                pg = ctx.new_page()
                pg.on('console', lambda m: errores.append(m.text[:200]) if m.type == 'error' else None)
                pg.on('pageerror', lambda e: errores.append(str(e)[:200]))
                pg.goto(f'http://127.0.0.1:{puerto}/mapa3d?perf&ajuste=0{consulta}', wait_until='domcontentloaded')
                assert esperar(pg, t49.ESPERAR, 300), 'no llegó a «completo»'
                carga = pg.evaluate('() => window.__cargaMapa3d')
                quietas(pg)
                filas['inicial'] = pg.evaluate(MEDIR)
                pg.evaluate(t49.FOTO, True)
                for v in vistas:
                    pg.evaluate(t49.FIJAR, v['camara'] if 'camara' in v else v)
                    pg.wait_for_timeout(1500)
                    quieta = quietas(pg)
                    pg.wait_for_timeout(1000)
                    cu = pg.evaluate(t49.CUADROS, 60)
                    filas[v['id']] = {**pg.evaluate(MEDIR), 'quieta': quieta, 'triangulos': cu['triangulos'], 'llamadas': cu['llamadas'],
                                      'cpu_p50_ms': t49.redondea(t49.pct(cu['cpu'], .5)), 'gl_p50_ms': t49.redondea(t49.pct(cu['tot'], .5), 1)}
                    fotos[v['id']] = base64.b64decode(pg.evaluate(IMAGEN).split(',', 1)[1])
                    if VISTAS_PEDIDAS or v['id'] in ESCENAS:
                        pg.wait_for_timeout(500)
                        fotos[f"escena-{v['id']}"] = pg.screenshot()
                filas['total'] = {'completo_s': round((carga['completo'] - carga['inicio']) / 1000, 1), 'heap_gc_MB': pg.evaluate(t49.HEAP_GC), 'pico_chromium_MB': round(g.pico_mb)}
                if probar_fallo:
                    pg.close()
                    filas['fallo_modelos'] = sin_modelos(ctx, puerto)
            finally:
                b.close()
        return {'filas': filas, 'errores': errores, 'abortado': g.abortado, 'entorno': ent.resumen()}, fotos
    finally:
        srv.shutdown()


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist')
    ap.add_argument('--corrida', choices=['antes', 'control', 'despues'])
    ap.add_argument('--carpeta', help='dónde dejar los resultados (por defecto, aquí)')
    ap.add_argument('--vistas', help='ids de camaras.json separados por comas')
    ap.add_argument('--consulta', default='', help='parámetros extra de la página, p. ej. &arbolmedio=0')
    ap.add_argument('--movil', action='store_true')
    ap.add_argument('--informe', action='store_true')
    a = ap.parse_args()
    suf = '-movil' if a.movil else ''
    global VISTAS, VISTAS_PEDIDAS
    if a.vistas:
        VISTAS, VISTAS_PEDIDAS = a.vistas.split(','), True
    base = Path(a.carpeta).resolve() if a.carpeta else AQUI
    carpeta, datos = base / f'capturas{suf}', base / f'comparacion{suf}.json'
    carpeta.mkdir(parents=True, exist_ok=True)
    if a.informe:
        return informe(carpeta, datos)
    cfg = json.loads((t49.RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    if not t49.esperar_memoria(2500, 1800):
        sys.exit(2)
    t0 = time.time()
    with sync_playwright() as p:
        r, fotos = correr(p, a.dist, 4361, t49.cadena_vistas(cfg, VISTAS), a.movil, a.corrida == 'despues' and not a.movil, a.consulta)
    if r['abortado'] or not all(f.get('quieta', True) for f in r['filas'].values()):
        sys.exit('corrida incompleta (poca memoria o teselas pendientes): no se guarda')
    for v, png in fotos.items():
        (carpeta / f'{v}.{a.corrida}.png').write_bytes(png)
    res = json.loads(datos.read_text(encoding='utf-8')) if datos.exists() else {}
    res[a.corrida] = {'fecha': time.strftime('%Y-%m-%d %H:%M'), **r}
    datos.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'{a.corrida}: {time.time() - t0:.0f} s, errores {r["errores"][:3]}', flush=True)


def informe(carpeta, datos):
    import numpy as np
    from PIL import Image
    res, imagen = json.loads(datos.read_text(encoding='utf-8')), {}
    for v in VISTAS:
        x, z, y = (np.asarray(Image.open(carpeta / f'{v}.{n}.png').convert('RGB'), dtype=np.int16) for n in ('antes', 'control', 'despues'))
        d, dc = np.abs(x - y).max(axis=2), np.abs(x - z).max(axis=2)
        imagen[v] = {'control_distintos_pct': round(float((dc > 0).mean() * 100), 4), 'control_max': int(dc.max()), 'pixeles_distintos_pct': round(float((d > 0).mean() * 100), 4), 'mayores_24_pct': round(float((d > 24).mean() * 100), 4),
                     'diferencia_max': int(d.max()), 'contenido_pct': round(float((x.max(axis=2) > 0).mean() * 100), 1)}
        lado = Image.fromarray(np.concatenate([x, y, np.repeat(np.minimum(d * 8, 255)[..., None], 3, 2)], axis=1).astype(np.uint8))
        lado.resize((lado.width // 2, lado.height // 2)).save(carpeta / f'{v}.jpg', quality=82)
    res['imagen'] = imagen
    datos.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    A, D = res['antes']['filas'], res['despues']['filas']
    for v in D:
        print(v, imagen.get(v, ''))
        for k, y in D[v].items():
            x = A.get(v, {}).get(k)
            if x != y:
                print(f'   {k}: {x} -> {y}')


if __name__ == '__main__':
    main()
