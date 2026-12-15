"""T40 · Radiografía por capa del mapa 3D: qué pesa, qué tarda y qué se ve, en compilación de producción.

Una corrida = un navegador nuevo, perfil vacío (primera visita, sin caché), `/mapa3d?perf`:

- **Red** por CDP: cada respuesta con su dirección, bytes recibidos, y cuándo empezó y terminó (ms desde `mapa3d:inicio`).
- **Traza de Chrome** (`--traza`): todas las tareas del hilo principal y del hilo de calzada, para repartir cada etapa en
  armado (cálculo), lectura (respuesta de XHR: JSON.parse y conversión), dibujo (requestAnimationFrame) y libre
  (esperando red, hilo o GPU). Se analiza con `analizar_t40.py`. La traza frena un poco la carga: por eso también hay
  corridas sin traza (`--modo simple`) para los totales.
- **Etapas** de `?perf` (`window.__cargaMapa3d`, T8 + las marcas finas de T40) y lotes de fachadas y cercas
  (`window.__sumasMapa3d`).
- **Vistas**: la inicial (tal como llega quien abre el mapa) y el parque principal (cámara 3d-02 de camaras.json); en
  cada una, por capa (`resumenCapas` de T12 + texturas + tamaño en pantalla): triángulos cargados y dibujados, llamadas,
  geometría y texturas en MB, y cuántos triángulos dibujados quedan por debajo de 1 y 3 píxeles.
- `--modo memoria`: `?perf&gcetapas` con `--expose-gc`: recolecta al cerrar cada etapa y anota el montón retenido.

Teléfono (`--plataforma movil`): 390 × 844, densidad 3, táctil, deviceMemory 4 (modo ligero), CPU 4× más lenta y red
«Fast 4G» de DevTools (8,1 Mbps de bajada, 1,35 de subida, 165 ms de latencia). El servidor sirve comprimido en gzip lo
que Vercel comprimiría (JSON, JS, CSS, HTML, SVG, .bin), para que la red emulada vea bytes realistas.

Por la cola de TRADINGBOT, un navegador a la vez (ver C:/Users/jo/.claude/CLAUDE.md):
    <venv de T25>/python.exe -I medir_t40.py --dist dist/recuapp/browser --plataforma escritorio --modo traza --salida ...
"""
import argparse, functools, gzip, http.server, importlib.util, io, json, os, sys, threading, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t15 = _cargar('medir_t15', AQUI.parent / 't15-movil' / 'medir_t15.py')
log = lambda *x: print('[t40]', *x, flush=True)

COMPRIMIBLE = ('.json', '.geojson', '.js', '.mjs', '.css', '.html', '.svg', '.bin', '.txt', '.webmanifest')
RED_4G = {'offline': False, 'latency': 165, 'downloadThroughput': 8.1e6 / 8, 'uploadThroughput': 1.35e6 / 8}
CATEGORIAS = ['devtools.timeline', 'blink.user_timing', 'toplevel', 'v8.execute', 'disabled-by-default-devtools.timeline']


class Estatico(http.server.SimpleHTTPRequestHandler):
    """Estático con gzip (nivel 6, en memoria) para lo que se comprime, y rutas de Angular a index.html."""
    protocol_version = 'HTTP/1.1'
    cache = {}

    def log_message(self, *a):
        pass

    def do_GET(self):
        ruta = self.translate_path(self.path.split('?')[0])
        if not os.path.isfile(ruta):
            ruta = os.path.join(self.directory, 'index.html')
        tipo = self.guess_type(ruta)
        if ruta.endswith('.bin'):
            tipo = 'application/octet-stream'
        cuerpo = Path(ruta).read_bytes()
        gz = ruta.endswith(COMPRIMIBLE) and 'gzip' in self.headers.get('Accept-Encoding', '')
        if gz:
            if ruta not in self.cache:
                self.cache[ruta] = gzip.compress(cuerpo, 6)
            cuerpo = self.cache[ruta]
        self.send_response(200)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.send_header('Cache-Control', 'max-age=0, must-revalidate')
        if gz:
            self.send_header('Content-Encoding', 'gzip')
        self.end_headers()
        try:
            self.wfile.write(cuerpo)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass


def servir(carpeta, puerto):
    h = functools.partial(Estatico, directory=str(carpeta))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', puerto), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def red(pg, movil):
    """Respuestas por CDP: bytes recibidos (comprimidos), tamaño decodificado y tiempos (s del reloj de la red)."""
    cdp = pg.context.new_cdp_session(pg)
    cdp.send('Network.enable')
    cdp.send('Network.setCacheDisabled', {'cacheDisabled': False})
    if movil:
        cdp.send('Network.emulateNetworkConditions', RED_4G)
    r = {}
    cdp.on('Network.requestWillBeSent', lambda e: r.setdefault(e['requestId'], {}).update(url=e['request']['url'], t0=e['timestamp']))
    cdp.on('Network.responseReceived', lambda e: r.setdefault(e['requestId'], {}).update(
        tipo=e['response'].get('mimeType'), tresp=e['timestamp'], estado=e['response'].get('status'),
        cod=e['response'].get('headers', {}).get('Content-Encoding') or e['response'].get('headers', {}).get('content-encoding')))
    cdp.on('Network.dataReceived', lambda e: r.setdefault(e['requestId'], {}).__setitem__(
        'decod', r[e['requestId']].get('decod', 0) + e.get('dataLength', 0)))
    cdp.on('Network.loadingFinished', lambda e: r.setdefault(e['requestId'], {}).update(bytes=e.get('encodedDataLength', 0), t1=e['timestamp']))
    cdp.on('Network.loadingFailed', lambda e: r.setdefault(e['requestId'], {}).update(fallo=e.get('errorText'), t1=e['timestamp']))
    return lambda: [dict(v) for v in r.values() if 'url' in v]


# --- en la página -------------------------------------------------------------------------------------------------

ESPERAR = "() => window.__cargaMapa3d && window.__cargaMapa3d.completo"
HEAP = "() => +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1)"
HEAP_GC = ("async () => { for (let i = 0; i < 3; i++) { window.gc && gc(); await new Promise(r => setTimeout(r, 400)); } "
           "return +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1); }")
RELOJ_RED = """() => { const n = performance.getEntriesByType('navigation')[0];
  const i = performance.getEntriesByName('mapa3d:inicio').at(-1);
  return { inicio: i ? i.startTime : null, timeOrigin: performance.timeOrigin }; }"""

# Cámara: la de camaras.json (lon/lat y metros sobre el suelo), con el componente expuesto por ?perf (T40)
FIJAR = """(v) => { const c = window.__mapa3d;
  const punto = (q) => { const x = c.aX(q.lon), z = c.aZ(q.lat); return { x, z, y: c.alturaEn(q.lon, q.lat) + q.sobre_suelo_m }; };
  const p = punto(v.posicion), o = punto(v.objetivo);
  c.vuelo = null;
  c.camara.position.set(p.x, p.y, p.z);
  c.controles.target.set(o.x, o.y, o.z);
  c.controles.update();
  c.cielo?.orientar(c.controles.target.clone().sub(c.camara.position));
  c.ultimoMovimiento = 0;
  return { posicion: [p.x, p.y, p.z].map(n => +n.toFixed(1)), objetivo: [o.x, o.y, o.z].map(n => +n.toFixed(1)) }; }"""

CAMARA = """() => { const c = window.__mapa3d, p = c.camara.position, o = c.controles.target;
  return { posicion: [p.x, p.y, p.z].map(n => +n.toFixed(1)), objetivo: [o.x, o.y, o.z].map(n => +n.toFixed(1)),
    fov: c.camara.fov, lienzo: [c.renderer.domElement.width, c.renderer.domElement.height], ligero: c.ligero ?? null,
    foto: c.modoFoto?.() ?? null }; }"""

# Por capa: resumenCapas (T12) + texturas (MB en GPU, con mipmaps) + tamaño en pantalla de lo dibujado.
# «Tamaño en pantalla»: de cada malla dibujada se toma una muestra de hasta 4.000 triángulos (o de instancias, en las
# instanciadas) y se proyecta su lado más largo; se cuenta qué parte mide menos de 1 y de 3 píxeles. En las teselas de
# cintas (T13) se muestrea solo el tramo de índices que se dibuja ahora.
VISTA = """() => { const c = window.__mapa3d, cam = c.camara, r = c.renderer;
  const capas = c.resumenCapas(false);
  cam.updateMatrixWorld();
  const H = r.domElement.height, k = H / 2 / Math.tan(cam.fov * Math.PI / 360);
  const cpos = cam.position;
  const vistasTex = new Set();
  const texMB = (t) => { if (!t || vistasTex.has(t)) return 0; vistasTex.add(t);
    const im = t.image; if (!im) return 0;
    const w = im.width || im.videoWidth || (im.data && im.width) || 0, h = im.height || im.videoHeight || 0;
    const prof = im.depth || 1;
    return w * h * prof * 4 * (t.generateMipmaps !== false && t.minFilter !== 1006 && t.minFilter !== 1003 ? 4 / 3 : 1) / 2 ** 20; };
  const CLAVES = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'emissiveMap', 'aoMap', 'bumpMap', 'envMap', 'lightMap', 'displacementMap'];
  const proyectado = (dist, lado) => dist <= 0.5 ? 1e9 : lado * k / dist;
  const A = new (cam.position.constructor)(), B = new (cam.position.constructor)(), C = new (cam.position.constructor)();
  const M = new (cam.matrixWorld.constructor)();
  const extra = {};
  const raices = [...c.escena.children];
  for (const raiz of raices) {
    const nombre = raiz.name && c.gruposCapa.get(raiz.name) === raiz ? raiz.name : `(sin capa) ${raiz.type}`;
    const e = extra[nombre] ??= { texturasMB: 0, muestra: 0, sub1: 0, sub3: 0, trisMuestreados: 0 };
    raiz.traverse(o => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) { for (const kk of CLAVES) e.texturasMB += texMB(m[kk]); if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) e.texturasMB += texMB(u.value); }
    });
    // muestra de tamaño en pantalla sobre lo que se dibuja ahora
    raiz.traverseVisible(o => {
      if (!o.isMesh || !o.geometry || !o.layers.test(cam.layers)) return;
      const g = o.geometry, pos = g.getAttribute('position'); if (!pos) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const bs = g.boundingSphere;
      if (o.isInstancedMesh) {
        const n = o.count; if (!n) return;
        const paso = Math.max(1, Math.floor(n / 4000)), triPorInst = (g.index ? g.index.count : pos.count) / 3;
        const radio = bs.radius;
        for (let i = 0; i < n; i += paso) {
          o.getMatrixAt(i, M); M.premultiply(o.matrixWorld);
          A.setFromMatrixPosition(M); const esc = Math.cbrt(Math.abs(M.determinant())) || 1;
          const px = proyectado(A.distanceTo(cpos), 2 * radio * esc);
          e.muestra++; e.trisMuestreados += triPorInst; if (px < 1) e.sub1 += triPorInst; if (px < 3) e.sub3 += triPorInst;
        }
        return;
      }
      const idx = g.index; let ini = 0, fin = idx ? idx.count : pos.count;
      const ahora = c.teselasCintas.triangulosAhora?.(o);
      if (g.drawRange && g.drawRange.count !== Infinity) { ini = g.drawRange.start; fin = Math.min(fin, ini + g.drawRange.count); }
      const ntri = Math.floor((fin - ini) / 3); if (!ntri) return;
      const paso = Math.max(1, Math.floor(ntri / 4000));
      const peso = (ahora ?? ntri) / Math.ceil(ntri / paso);
      const mw = o.matrixWorld;
      for (let t = 0; t < ntri; t += paso) {
        const j = ini + t * 3;
        const a = idx ? idx.getX(j) : j, b = idx ? idx.getX(j + 1) : j + 1, d = idx ? idx.getX(j + 2) : j + 2;
        A.fromBufferAttribute(pos, a).applyMatrix4(mw); B.fromBufferAttribute(pos, b).applyMatrix4(mw); C.fromBufferAttribute(pos, d).applyMatrix4(mw);
        const lado = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A));
        const dist = Math.min(A.distanceTo(cpos), B.distanceTo(cpos), C.distanceTo(cpos));
        const px = proyectado(dist, lado);
        e.muestra++; e.trisMuestreados += peso; if (px < 1) e.sub1 += peso; if (px < 3) e.sub3 += peso;
      }
    });
  }
  r.render(c.escena, cam);
  const info = r.info;
  return { info: { llamadas: info.render.calls, triangulos: info.render.triangles, geometrias: info.memory.geometries, texturas: info.memory.textures },
    heapMB: +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1),
    capas: capas.map(x => { const e = extra[x.capa] || {}; return { ...x, triangulos: Math.round(x.triangulos), trisAhora: Math.round(x.trisAhora),
      texturasMB: +(e.texturasMB || 0).toFixed(1),
      sub1px: e.trisMuestreados ? +(e.sub1 / e.trisMuestreados).toFixed(3) : null,
      sub3px: e.trisMuestreados ? +(e.sub3 / e.trisMuestreados).toFixed(3) : null, muestra: e.muestra || 0 }; }) }; }"""


def nuevo(p, movil, freno, gc=False):
    args = ARGS_CHROMIUM + ['--enable-precise-memory-info'] + (['--js-flags=--expose-gc'] if gc else [])
    b = p.chromium.launch(headless=True, args=args)
    ctx = t15.contexto(b, movil)
    pg = ctx.new_page()
    if movil and freno > 1:
        ctx.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', {'rate': freno})
    return b, pg


def corrida(a, p, movil, base, cfg, n):
    esperar_memoria(a.min_mb, 1800)
    fila, consola = {'vuelta': n}, []
    traza = Path(a.salida).with_name(Path(a.salida).stem + f'-traza-{n}.json') if a.modo == 'traza' else None
    with Guardian(1024) as g:
        try:
            b, pg = nuevo(p, movil, a.freno, gc=True)
            pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:300]}') if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:300]}'))
            respuestas = red(pg, movil)
            if traza:
                b.start_tracing(page=pg, path=str(traza), categories=CATEGORIAS)
            t0 = time.time()
            consulta = '/mapa3d?perf' + ('&gcetapas' if a.modo == 'memoria' else '')
            pg.goto(base + consulta, wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            pg.wait_for_function(ESPERAR, timeout=1_500_000, polling=500)
            fila['reloj_s'] = round(time.time() - t0, 1)
            # lotes de fachadas y cercas siguen después de «completo»: se espera a que paren
            quieto, ultimo = 0, None
            for _ in range(120):
                pg.wait_for_timeout(1000)
                s = pg.evaluate("() => JSON.stringify(Object.values(window.__sumasMapa3d || {}).map(x => x.veces))")
                quieto = quieto + 1 if s == ultimo else 0
                ultimo = s
                if quieto >= 5:
                    break
            pg.wait_for_timeout(3000)
            if traza:
                b.stop_tracing()
            fila['carga'] = pg.evaluate("() => window.__cargaMapa3d")
            fila['sumas'] = pg.evaluate("() => window.__sumasMapa3d || {}")
            fila['reloj_pagina'] = pg.evaluate(RELOJ_RED)
            fila['respuestas'] = respuestas()
            fila['heap_pico_mb'] = round(pg.evaluate("() => (window.__heapPico || 0) / 2 ** 20"), 1)
            fila['heap_ahora_mb'] = pg.evaluate(HEAP)
            c = fila['carga']
            log(f"[{n}] primer {c['primerCuadro'] / 1000:.1f} · listo {c['listo'] / 1000:.1f} · completo {c['completo'] / 1000:.1f} s;"
                f" sumas {{{', '.join(f'{k}: {v['ms'] / 1000:.1f} s' for k, v in fila['sumas'].items())}}}; heap pico {fila['heap_pico_mb']}")
            if a.modo != 'memoria':
                fila['heap_tras_gc_mb'] = pg.evaluate(HEAP_GC)
                vs = {v['id']: v for v in cfg['vistas_3d']}
                fila['vistas'] = {}
                for vid in ('inicial', '3d-01-general', '3d-02-parque-catedral'):
                    if vid != 'inicial':
                        v = vs[vid]
                        pg.evaluate(FIJAR, {'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
                    pg.wait_for_timeout(6000)    # que el detalle por distancia (T14) y las teselas (T13) se acomoden
                    info = pg.evaluate(VISTA)
                    info['camara'] = pg.evaluate(CAMARA)
                    fila['vistas'][vid] = info
                    tr = sum(x['trisAhora'] for x in info['capas'])
                    log(f"  {vid}: {tr / 1e6:.2f} M triángulos dibujados (info {info['info']['triangulos'] / 1e6:.2f} M,"
                        f" {info['info']['llamadas']} llamadas)")
                    if a.capturas:
                        Path(a.capturas).mkdir(parents=True, exist_ok=True)
                        pg.evaluate("() => document.querySelectorAll('body > pre').forEach(e => e.style.visibility = 'hidden')")
                        pg.screenshot(path=str(Path(a.capturas) / f"{a.plataforma}-{vid}.png"))
                        pg.evaluate("() => document.querySelectorAll('body > pre').forEach(e => e.style.visibility = '')")
            b.close()
        except Exception as e:
            fila['error'] = str(e).splitlines()[0][:400]
            log('error:', fila['error'])
    fila.update(pico_chromium_mb=round(g.pico_mb), guardian=g.resumen(), consola=consola, traza=traza.name if traza else None)
    return fila


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--plataforma', choices=['escritorio', 'movil'], required=True)
    ap.add_argument('--modo', choices=['traza', 'simple', 'memoria'], required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--vueltas', type=int, default=1)
    ap.add_argument('--capturas', default='')
    ap.add_argument('--freno', type=float, default=4)
    ap.add_argument('--puerto', type=int, default=4340)
    ap.add_argument('--min-mb', type=int, default=3000)
    a = ap.parse_args()
    movil = a.plataforma == 'movil'
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    base = f'http://127.0.0.1:{a.puerto}'
    srv = servir(Path(a.dist).resolve(), a.puerto)
    try:
        with sync_playwright() as p:
            corridas = [corrida(a, p, movil, base, cfg, n + 1) for n in range(a.vueltas)]
    finally:
        srv.shutdown()
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'plataforma': a.plataforma, 'modo': a.modo, 'dist': a.dist,
           'freno_cpu': a.freno if movil else 1, 'red': RED_4G if movil else 'local sin límite (gzip)', 'corridas': corridas}
    Path(a.salida).parent.mkdir(parents=True, exist_ok=True)
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    log('->', a.salida)


if __name__ == '__main__':
    main()
