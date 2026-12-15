"""T19a: un módulo por tipo de espacio público. Vuelca la geometría del espacio público y repite las capturas de T25.

Es un cambio interno, así que antes y después deben dar lo mismo **bit a bit**. Sirve una compilación de desarrollo
(`--dist`, usa `ng.getComponent`) con el servidor estático de T8, abre /mapa3d?perf&capas en Chromium sin interfaz
(1600 × 900, densidad 1, como T12–T15) y guarda:

1. `volcado`: por capa de espacio público (equipamientos, auras, pines, piscinas, canchas, parcelas, jardines), cada malla
   con su nombre, vértices, triángulos, material y una huella FNV-1a de los bytes de posición, índice, color, uv y del
   resto de atributos; los 124 sitios (nombre, categoría, x, z, giro fijo, radio, sitio compartido), las cajas que la
   cámara no atraviesa, el inicio de cada sitio en la malla y la posición de cada icono;
2. por vista de `scripts/linea_base/camaras.json` (las 8 de T25, en modo foto; la de noche al final con `irAMomento`):
   triángulos y llamadas por capa (`resumenCapas(false)`) y una captura PNG;
3. errores de consola.

Por la cola de TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md), un navegador a la vez, `--min-ram-mb 3500`:

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t19a-modulos/medir_t19a.py \
      --dist dist/t19a-despues/browser --salida entregables/linea-base-mapas/t19a-modulos/despues.json \
      --capturas entregables/linea-base-mapas/t19a-modulos/capturas-despues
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

CAPAS = ['equipamientos', 'auras', 'pines', 'piscinas', 'canchas', 'parcelas', 'jardines']

VOLCADO = """(capas) => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const fnv = (a) => { if (!a) return null;
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5;
    for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); }
    return (h >>>0).toString(16).padStart(8, '0') + ':' + a.length; };
  const arr = (x) => !x ? null : x.isInterleavedBufferAttribute ? x.data.array : x.array;
  const r6 = (n) => n == null ? null : +n.toFixed(6);
  const salida = { capas: {} };
  for (const nombre of capas) {
    const g = c.gruposCapa.get(nombre);
    if (!g) { salida.capas[nombre] = null; continue; }
    const lista = []; let tris = 0;
    g.traverse(o => {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
      const geo = o.geometry, pos = geo.getAttribute('position');
      const t = o.isMesh ? (geo.index ? geo.index.count / 3 : pos.count / 3) * (o.isInstancedMesh ? o.count : 1) : 0;
      if (!o.isSprite) tris += t;
      const otros = {};
      for (const k of Object.keys(geo.attributes).sort()) if (!['position', 'color', 'uv'].includes(k)) otros[k] = fnv(arr(geo.attributes[k]));
      const m = Array.isArray(o.material) ? o.material : [o.material];
      lista.push({ nombre: o.name, tipo: o.type, visible: o.visible, vertices: pos?.count ?? 0, triangulos: o.isSprite ? 0 : t,
        posicion: o.isSprite ? null : fnv(arr(pos)), indice: fnv(arr(geo.index)),
        color: fnv(arr(geo.getAttribute('color'))), uv: fnv(arr(geo.getAttribute('uv'))), otros,
        instancias: o.isInstancedMesh ? [o.count, fnv(o.instanceMatrix.array), fnv(o.instanceColor?.array)] : null,
        material: m.map(x => x && [x.type, x.vertexColors, x.transparent, x.side, x.color?.getHexString?.() ?? null, x.map ? [x.map.image?.width, x.map.image?.height] : null]),
        sombra: [o.castShadow, o.receiveShadow], matriz: o.isSprite ? null : o.matrixWorld.elements.map(r6).join(',') });
    });
    salida.capas[nombre] = { mallas: lista.length, triangulos: tris, lista };
  }
  salida.sitios = c.equipamientos.map(q => ({ n: q.n, c: q.datos.p.c, x: r6(q.x), z: r6(q.z), yaw: r6(q.yaw), r: r6(q.r),
    sitio: q.sitio ?? null, radio: r6(q.datos.modelo.radio), losa: q.datos.modelo.losa ?? null, huella: q.datos.modelo.huella ?? null,
    piezas: q.datos.modelo.piezas.length, pin: q.pin ? [r6(q.pin.x), r6(q.pin.z), r6(q.pin.alto), r6(q.pin.base)] : null }));
  salida.inicioEquip = c.inicioEquip;
  salida.cajasEquip = c.cajasEquip.map(e => [r6(e.x), r6(e.z), r6(e.r), r6(e.top), e.id]);
  salida.iconos = c.iconosEquip.map(i => [i.cat, i.color, r6(i.x), r6(i.cima), r6(i.z), i.ref?.tipo ?? null, i.ref?.i ?? null, i.zona ?? null]);
  salida.arbolesUrbanos = c.arbolesUrbanos?.length ?? null;
  return salida; }"""

NOCHE = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); c.irAMomento('noche'); return c.momento(); }"""
TRANSICION = """() => ng.getComponent(document.querySelector('app-mapa3d')).transicionAmbiente >= 1"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--capturas', required=True)
    ap.add_argument('--puerto', type=int, default=4295)
    a = ap.parse_args()
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    vistas = sorted(cfg['vistas_3d'], key=lambda v: v.get('hora', 'dia') != 'dia')    # la de noche al final
    carpeta = Path(a.capturas)
    carpeta.mkdir(parents=True, exist_ok=True)
    url = f'http://127.0.0.1:{a.puerto}/mapa3d?perf&capas'
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'dist': a.dist, 'url': url, 'vistas': {}}
    errores = []
    log = lambda *x: print('[t19a]', *x, flush=True)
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
            res['volcado'] = pg.evaluate(VOLCADO, CAPAS)
            log('volcado:', {k: (v and (v['mallas'], v['triangulos'])) for k, v in res['volcado']['capas'].items()},
                len(res['volcado']['sitios']), 'sitios')
            for v in vistas:
                vid = v['id']
                if v.get('hora', 'dia') != 'dia':
                    log('momento:', pg.evaluate(NOCHE))
                    pg.wait_for_function(TRANSICION, timeout=120_000, polling=250)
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
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    log(f"errores de consola: {len(errores)}; pico Chromium {res.get('pico_chromium_mb')} MB -> {a.salida}")


if __name__ == '__main__':
    main()
