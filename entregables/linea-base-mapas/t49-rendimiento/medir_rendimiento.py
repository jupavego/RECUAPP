"""T49 · Prueba de rendimiento del mapa 3D de Recua App: una orden, un informe, y rojo lo que empeoró frente a la línea base.

Reúne lo que T40–T46 medían por separado (medir_t40/t42/t44/t46): primera visita en navegador nuevo y perfil vacío, compilación
de producción servida en 127.0.0.1 CON las cabeceras (CSP) de vercel.json, escritorio (1600 × 900) y teléfono emulado
(390 × 844 ×3, táctil, deviceMemory 4, CPU ×4, «Fast 4G»), modo por defecto (teselas) y `?tiles=0`.

Qué mide cada corrida (una corrida = un navegador nuevo):
- Carga: primer cuadro, listo y completo (reloj de la página), reloj externo hasta completo, descarga (MB y peticiones), tareas
  largas (la más larga, TBT), CPU del hilo principal hasta completo, acuse al tocar (solo teléfono), montón JS tras GC y
  pico de memoria de Chromium.
- Por vista fija de T25 (scripts/linea_base/camaras.json): tiempo de CPU por cuadro con performance.now() alrededor de
  renderer.render (NO requestAnimationFrame: rAF no baja de 16,7 ms y esconde el margen), percentiles 50/90/95/99, el cuadro
  con gl.finish() (incluye lo que tarda la GPU o el rasterizador por software), triángulos y llamadas de dibujo.
- El entorno, mientras corre: carga de CPU del equipo (propia y ajena), RAM libre mínima y el renderizador GL real. Si el entorno
  no es comparable con el de la línea base (otra GPU, equipo muy cargado), el informe lo dice y no marca rojo.

Uso (por la cola de TRADINGBOT; ver README.md):
  python -I medir_rendimiento.py --dist dist/t49/browser                      # informe contra linea-base.json (3 corridas)
  python -I medir_rendimiento.py --dist ... --guardar-base --motivo "..."     # actualiza la línea base a propósito
  python -I medir_rendimiento.py --dist ... --estudio-ruido 5                 # cuánto varía una misma versión
Solo necesita playwright y psutil (scripts/linea_base/.venv).
"""
import argparse, functools, gzip, http.server, json, os, platform, statistics, subprocess, sys, threading, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import ARGS_CHROMIUM, OCULTAR, Guardian, esperar_memoria  # noqa: E402

BASE_JSON = AQUI / 'linea-base.json'
CORRIDAS = AQUI / 'corridas'
log = lambda *x: print('[t49]', *x, flush=True)

# --- servidor con las cabeceras de Vercel -----------------------------------------------------------------------------
COMPRIMIBLE = ('.json', '.geojson', '.js', '.mjs', '.css', '.html', '.svg', '.bin', '.txt', '.webmanifest', '.glb')
CABECERAS = [(h['key'], h['value']) for h in json.loads((RAIZ / 'vercel.json').read_text(encoding='utf-8'))['headers'][0]['headers']
             if h['key'] != 'Strict-Transport-Security']
RED_4G = {'offline': False, 'latency': 165, 'downloadThroughput': 8.1e6 / 8, 'uploadThroughput': 1.35e6 / 8}
AGENTE_MOVIL = ('Mozilla/5.0 (Linux; Android 13; SM-A346M) AppleWebKit/537.36 (KHTML, like Gecko) '
                'Chrome/131.0.0.0 Mobile Safari/537.36')


class Estatico(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    cache = {}

    def log_message(self, *a):
        pass

    def end_headers(self):
        for k, v in CABECERAS:
            self.send_header(k, v)
        super().end_headers()

    def do_GET(self):
        ruta = self.translate_path(self.path.split('?')[0])
        if not os.path.isfile(ruta):
            ruta = os.path.join(self.directory, 'index.html')
        tipo = 'application/octet-stream' if ruta.endswith(('.bin', '.glb')) else self.guess_type(ruta)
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
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', puerto), functools.partial(Estatico, directory=str(carpeta)))
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# --- en la página -------------------------------------------------------------------------------------------------------
SONDAS = """
(() => {
  try { localStorage.setItem('mapa3d-tutorial-visto', '1'); } catch (e) {}
  window.__lt = []; window.__toques = []; window.__heapPico = 0;
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([+e.startTime.toFixed(1), +e.duration.toFixed(1)]); })
    .observe({ type: 'longtask', buffered: true }); } catch (e) {}
  addEventListener('pointerdown', e => { window.__toques.push(+(performance.now() - e.timeStamp).toFixed(1)); }, true);
  setInterval(() => { const m = performance.memory; if (m && m.usedJSHeapSize > window.__heapPico) window.__heapPico = m.usedJSHeapSize; }, 250);
})();"""
MEMORIA_4 = "Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => 4 });"
ESPERAR = "() => !!(window.__cargaMapa3d && window.__cargaMapa3d.completo)"
HEAP_GC = ("async () => { for (let i = 0; i < 3; i++) { window.gc && gc(); await new Promise(r => setTimeout(r, 400)); } "
           "return +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1); }")
QUIETAS = """() => { const c = window.__mapa3d, t = c && c.capaTeselas3d && c.capaTeselas3d.tiles;
  const niveles = c && c.capaTerrenoNiveles && c.capaTerrenoNiveles.pendientes ? c.capaTerrenoNiveles.pendientes() > 0 : false;
  if (!t) return !niveles; const s = t.stats; return s.downloading === 0 && s.parsing === 0 && s.queued === 0 && !niveles; }"""
FIJAR = """(v) => { const c = window.__mapa3d;
  const punto = (q) => ({ x: c.aX(q.lon), z: c.aZ(q.lat), y: c.alturaEn(q.lon, q.lat) + q.sobre_suelo_m });
  const p = punto(v.posicion), o = punto(v.objetivo);
  c.vuelo = null; c.camara.position.set(p.x, p.y, p.z); c.controles.target.set(o.x, o.y, o.z); c.controles.update();
  c.cielo?.orientar(c.controles.target.clone().sub(c.camara.position)); c.ultimoMovimiento = 0; return true; }"""
NOCHE = """async () => { const c = window.__mapa3d; let n = 0; while (c.momento() !== 'noche' && n++ < 4) c.cambiarMomento();
  await new Promise(r => setTimeout(r, 6000)); return c.momento(); }"""
FOTO = "(si) => { const c = window.__mapa3d; if (c.modoFoto() !== si) c.alternarFoto(); return c.modoFoto(); }"
# El tiempo de CPU de un cuadro: performance.now() alrededor de render(), n veces seguidas (sin rAF, que no baja de 16,7 ms).
# Después, unos cuadros con gl.finish() para incluir lo que tarda la GPU (o el rasterizador por software).
CUADROS = """(n) => { const c = window.__mapa3d, r = c.renderer, gl = r.getContext();
  r.render(c.escena, c.camara);
  const cpu = [], tot = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); r.render(c.escena, c.camara); cpu.push(performance.now() - t); }
  const m = Math.min(20, n);
  for (let i = 0; i < m; i++) { const t = performance.now(); r.render(c.escena, c.camara); gl.finish(); tot.push(performance.now() - t); }
  const i = r.info;
  return { cpu, tot, llamadas: i.render.calls, triangulos: i.render.triangles, geometrias: i.memory.geometries, texturas: i.memory.textures }; }"""
GL = """() => { try { const g = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
  const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); } catch (x) { return 'desconocido'; } }"""


def pct(v, q):
    v = sorted(v)
    return v[min(len(v) - 1, int(q * len(v)))] if v else None


def redondea(x, n=2):
    return None if x is None else round(x, n)


def tareas(lt, hasta_ms):
    t = [d for i, d in lt if i <= hasta_ms]
    return {'mas_larga_ms': round(max(t, default=0)), 'TBT_s': round(sum(d - 50 for d in t) / 1000, 2), 'n_mayores_50ms': len(t),
            'n_mayores_1s': sum(d > 1000 for d in t)}


def clasificar(url):
    u = url.split('?')[0]
    if '/data/mapa3d/teselas/' in u:
        return 'teselas'
    if '/data/' in u:
        return 'datos'
    return 'otros'


class Entorno:
    """Carga de CPU del equipo mientras corre la medición: del sistema, de lo propio (script + Chromium) y la «ajena» (la resta)."""

    def __init__(self):
        self.n = psutil.cpu_count() or 1
        self.yo = psutil.Process()
        self.sis, self.propia, self.libre = [], [], []
        self._fin = threading.Event()
        self._hilo = threading.Thread(target=self._vigilar, daemon=True)

    def _vigilar(self):
        psutil.cpu_percent(None)
        vistos = {}
        while not self._fin.wait(1.0):
            s = psutil.cpu_percent(None)
            p = 0.0
            try:
                for h in [self.yo] + self.yo.children(recursive=True):
                    pr = vistos.setdefault(h.pid, h)
                    p += pr.cpu_percent(None)
            except psutil.Error:
                pass
            self.sis.append(s)
            self.propia.append(min(100.0, p / self.n))
            self.libre.append(psutil.virtual_memory().available / 2**20)

    def __enter__(self):
        self._hilo.start()
        return self

    def __exit__(self, *_):
        self._fin.set()
        self._hilo.join(3)

    def resumen(self):
        ajena = [max(0.0, s - p) for s, p in zip(self.sis, self.propia)] or [0.0]
        return {'cpu_sistema_media_pct': redondea(statistics.mean(self.sis or [0]), 1), 'cpu_propia_media_pct': redondea(statistics.mean(self.propia or [0]), 1),
                'cpu_ajena_media_pct': redondea(statistics.mean(ajena), 1), 'cpu_ajena_p90_pct': redondea(pct(ajena, .9), 1),
                'ram_libre_min_mb': round(min(self.libre or [0])), 'nucleos': self.n}


def resumen_red(resp):
    tot = {'teselas': [0, 0], 'datos': [0, 0], 'otros': [0, 0]}
    for r in resp:
        if 'bytes' not in r or r.get('url', '').startswith('data:'):
            continue
        t = tot[clasificar(r['url'])]
        t[0] += r['bytes']
        t[1] += 1
    todo = sum(v[0] for v in tot.values())
    return {'descarga_total_MB': round(todo / 2**20, 2), 'peticiones': sum(v[1] for v in tot.values()),
            'descarga_datos_teselas_MB': round((tot['datos'][0] + tot['teselas'][0]) / 2**20, 2)}


def toque(cdp, x, y):
    t0 = time.perf_counter()
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    return (time.perf_counter() - t0) * 1000


def esperar_quietas(pg, maximo):
    t0, quieto = time.time(), 0
    while time.time() - t0 < maximo:
        pg.wait_for_timeout(500)
        quieto = quieto + 1 if pg.evaluate(QUIETAS) else 0
        if quieto >= 6:
            return True
    return False


def cadena_vistas(cfg, ids):
    todas = {v['id']: v for v in cfg['vistas_3d']}
    return [todas[i] for i in ids]


def correr(p, base, plataforma, variante, cfg, vistas):
    """Una corrida completa: devuelve el diccionario de métricas planas (clave → valor) y el detalle."""
    movil = plataforma == 'movil'
    consulta = '/mapa3d?perf' + ('&tiles=0' if variante == 'tiles0' else '')
    fila = {'plataforma': plataforma, 'variante': variante}
    consola = []
    with Guardian(1024) as g, Entorno() as ent:
        b = p.chromium.launch(headless=True, args=ARGS_CHROMIUM + ['--enable-precise-memory-info', '--js-flags=--expose-gc'])
        try:
            if movil:
                ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True,
                                    user_agent=AGENTE_MOVIL, locale='es-CO', timezone_id='America/Bogota')
                ctx.add_init_script(MEMORIA_4)
            else:
                ctx = b.new_context(viewport={'width': 1600, 'height': 900}, device_scale_factor=1, locale='es-CO', timezone_id='America/Bogota')
            ctx.add_init_script(SONDAS)
            pg = ctx.new_page()
            if movil:
                ctx.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', {'rate': 4})
            pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:200]}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:200]}'))
            cdp = ctx.new_cdp_session(pg)
            cdp.send('Network.enable')
            cdp.send('Network.setCacheDisabled', {'cacheDisabled': False})
            cdp.send('Performance.enable', {'timeDomain': 'threadTicks'})
            if movil:
                cdp.send('Network.emulateNetworkConditions', RED_4G)
            r = {}
            cdp.on('Network.requestWillBeSent', lambda e: r.setdefault(e['requestId'], {}).update(url=e['request']['url']))
            cdp.on('Network.loadingFinished', lambda e: r.setdefault(e['requestId'], {}).update(bytes=e.get('encodedDataLength', 0)))
            t0 = time.time()
            pg.goto(base + consulta, wait_until='domcontentloaded')
            pg.add_style_tag(content=OCULTAR)
            acuses = []
            completo = False
            while time.time() - t0 < 900:
                if movil and time.time() - t0 > 3:      # toque real cada ~0,7 s: lo que nota quien toca mientras carga
                    acuses.append(round(toque(cdp, 20, 430)))
                try:
                    completo = pg.evaluate(ESPERAR)
                except Exception:
                    completo = False
                if completo:
                    break
                pg.wait_for_timeout(500)
            if not completo:
                fila['error'] = 'no llegó a «completo» en 900 s'
                return fila, consola, g, ent
            reloj = round(time.time() - t0, 1)
            c = pg.evaluate('() => window.__cargaMapa3d')
            m = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
            esperar_quietas(pg, 300)
            lt = pg.evaluate('() => window.__lt')
            tq = tareas(lt, c['completo'])
            toques = pg.evaluate('() => window.__toques')
            met = {
                'primer_cuadro_s': round((c['primerCuadro'] - c['inicio']) / 1000, 1),
                'listo_s': round((c['listo'] - c['inicio']) / 1000, 1),
                'completo_s': round((c['completo'] - c['inicio']) / 1000, 1),
                'reloj_completo_s': reloj,
                'cpu_hilo_s': round(m.get('TaskDuration', 0), 2),
                'tarea_mas_larga_ms': tq['mas_larga_ms'], 'tbt_s': tq['TBT_s'], 'tareas_mayores_1s': tq['n_mayores_1s'],
                **resumen_red(list(r.values())),
            }
            if movil:
                met['acuse_toque_p90_ms'] = pct(acuses, .9)
                met['retraso_pagina_toque_p90_ms'] = pct(toques, .9)
            met['heap_tras_gc_mb'] = pg.evaluate(HEAP_GC)
            met['heap_pico_mb'] = round(pg.evaluate('() => window.__heapPico / 2 ** 20'), 1)
            fila['gl'] = pg.evaluate(GL)
            fila['tareas_largas'] = sorted(lt, key=lambda t: -t[1])[:8]
            # vistas fijas (T25): CPU por cuadro, triángulos y llamadas
            pg.evaluate(FOTO, True)
            for v in vistas:
                if v['hora'] == 'noche':
                    pg.evaluate(NOCHE)
                pg.evaluate(FIJAR, v['camara'] if 'camara' in v else v)
                pg.wait_for_timeout(1500)
                esperar_quietas(pg, 120)
                pg.wait_for_timeout(cfg.get('espera_tras_camara_ms', 6000))
                cu = pg.evaluate(CUADROS, 90)
                vid = v['id'].split('-', 1)[1]
                met[f'{vid}.triangulos'] = cu['triangulos']
                met[f'{vid}.llamadas'] = cu['llamadas']
                met[f'{vid}.cpu_p50_ms'] = redondea(pct(cu['cpu'], .5))
                met[f'{vid}.cpu_p90_ms'] = redondea(pct(cu['cpu'], .9))
                met[f'{vid}.cpu_p95_ms'] = redondea(pct(cu['cpu'], .95))
                met[f'{vid}.cpu_p99_ms'] = redondea(pct(cu['cpu'], .99))
                met[f'{vid}.cuadro_gl_p50_ms'] = redondea(pct(cu['tot'], .5), 1)
                met[f'{vid}.geometrias'] = cu['geometrias']
            met['pico_chromium_mb'] = round(g.pico_mb)
            fila['metricas'] = met
        finally:
            b.close()
    return fila, consola, g, ent


# --- comparación ----------------------------------------------------------------------------------------------------------
# kind: 'exacta' = determinista (se compara con tolerancia pequeña); 'tiempo' = ruidosa (umbral = máx(piso, 2 × ruido medido)).
# 'menor_es_mejor' siempre, salvo lo que se indica. piso_rel: umbral relativo mínimo; piso_abs: diferencia mínima en unidades.
def regla(clave):
    k = clave.split('.', 1)[-1]
    if k == 'triangulos':
        return {'tipo': 'exacta', 'piso_rel': 0.01, 'piso_abs': 0}
    if k in ('llamadas', 'geometrias'):
        return {'tipo': 'exacta', 'piso_rel': 0.01, 'piso_abs': 3}
    if k in ('descarga_total_MB', 'descarga_datos_teselas_MB'):
        return {'tipo': 'exacta', 'piso_rel': 0.01, 'piso_abs': 0.05}
    if k == 'peticiones':
        return {'tipo': 'exacta', 'piso_rel': 0.0, 'piso_abs': 2}
    if k in ('heap_tras_gc_mb', 'pico_chromium_mb'):
        return {'tipo': 'memoria', 'piso_rel': 0.05, 'piso_abs': 30}
    if k == 'heap_pico_mb':
        return {'tipo': 'memoria', 'piso_rel': 0.15, 'piso_abs': 60}      # se muestrea cada 250 ms: ruidoso
    if k in ('cpu_p90_ms', 'cpu_p95_ms', 'cpu_p99_ms'):
        # las colas dependen de lo que haga el equipo durante los 90 cuadros: en la validación del 17-dic una misma versión dio
        # +27 % en p90/p99 del teléfono entre sesiones con la mediana (p50) igual; piso 40 % y 2 ms
        return {'tipo': 'tiempo', 'piso_rel': 0.40, 'piso_abs': 2.0}
    if k.startswith('cpu_p') or k == 'cuadro_gl_p50_ms':
        return {'tipo': 'tiempo', 'piso_rel': 0.25, 'piso_abs': 1.0}
    if k == 'cpu_hilo_s':
        return {'tipo': 'tiempo', 'piso_rel': 0.15, 'piso_abs': 0.5}
    if k == 'tareas_mayores_1s':
        return {'tipo': 'tiempo', 'piso_rel': 0.0, 'piso_abs': 1}
    if k in ('acuse_toque_p90_ms', 'retraso_pagina_toque_p90_ms'):
        return {'tipo': 'tiempo', 'piso_rel': 0.30, 'piso_abs': 300}
    if k == 'tarea_mas_larga_ms':
        return {'tipo': 'tiempo', 'piso_rel': 0.30, 'piso_abs': 150}
    return {'tipo': 'tiempo', 'piso_rel': 0.20, 'piso_abs': 1.5}      # completo, listo, primer cuadro, TBT…


def ruido_rel(valores):
    """Dispersión relativa de una misma versión entre corridas, sin los extremos si hay 5 o más (una corrida suelta
    puede salir muy mala por lo que corra en el equipo; la mediana de tres corridas la ignora): rango / mediana."""
    v = sorted(x for x in valores if x is not None)
    if len(v) < 3:
        return None
    if len(v) >= 5:
        v = v[1:-1]
    med = statistics.median(v)
    return (v[-1] - v[0]) / med if med else 0.0


def umbral(clave, base):
    """Cuánto puede subir la mediana de las corridas nuevas sobre la de la base antes de contarse como peor:
    el mayor entre el piso de la métrica y el doble del ruido medido en la base."""
    r = regla(clave)
    rel = r['piso_rel']
    if r['tipo'] in ('tiempo', 'memoria'):
        ruido = ruido_rel(base.get('valores', []))
        if ruido is not None:
            rel = max(rel, 2 * ruido)
    return max(base['mediana'] * rel, r['piso_abs'])


def agrupar(corridas):
    """Lista de corridas → {configuración: {clave: [valores]}} y entornos."""
    out = {}
    for c in corridas:
        if 'metricas' not in c:
            continue
        cfg = f"{c['plataforma']}/{c['variante']}"
        d = out.setdefault(cfg, {'valores': {}, 'entornos': [], 'gl': set()})
        for k, v in c['metricas'].items():
            d['valores'].setdefault(k, []).append(v)
        d['entornos'].append(c['entorno'])
        d['gl'].add(c.get('gl'))
    return out


def resumir(agr):
    res = {}
    for cfg, d in agr.items():
        res[cfg] = {'n': len(next(iter(d['valores'].values()))), 'gl': sorted(x for x in d['gl'] if x), 'entorno': {
            'cpu_ajena_media_pct': redondea(statistics.mean(e['cpu_ajena_media_pct'] for e in d['entornos']), 1),
            'cpu_ajena_max_pct': max(e['cpu_ajena_p90_pct'] for e in d['entornos']),
            'ram_libre_min_mb': min(e['ram_libre_min_mb'] for e in d['entornos'])}, 'metricas': {}}
        for k, vals in d['valores'].items():
            vv = [x for x in vals if x is not None]
            if not vv:
                continue
            res[cfg]['metricas'][k] = {'mediana': round(statistics.median(vv), 3), 'min': min(vv), 'max': max(vv), 'valores': vv,
                                       'ruido_rel': redondea(ruido_rel(vv), 3)}
    return res


ROJO, AMARILLO, VERDE, GRIS, FIN = '\033[31;1m', '\033[33m', '\033[32m', '\033[90m', '\033[0m'
CARGA_MAX_PCT = 75          # carga ajena media por encima de esto: la comparación de tiempos no es fiable


def comparar(nuevo, base):
    """→ lista de filas {cfg, clave, base, ahora, umbral, estado, nota}. estado: ok | mejor | ROJO | AMARILLO | sin_base."""
    filas, avisos = [], []
    for cfg, n in nuevo.items():
        b = base['configuraciones'].get(cfg)
        if not b:
            avisos.append(f'{cfg}: no hay línea base para esta configuración')
            continue
        incomp = []
        if set(n['gl']) != set(b['gl']):
            incomp.append(f"otro renderizador GL (base {b['gl']}, ahora {n['gl']})")
        if n['entorno']['cpu_ajena_media_pct'] > CARGA_MAX_PCT:
            incomp.append(f"equipo cargado: {n['entorno']['cpu_ajena_media_pct']} % de CPU ajena (límite {CARGA_MAX_PCT} %)")
        if incomp:
            avisos.append(f'{cfg}: NO COMPARABLE en tiempos: ' + '; '.join(incomp))
        for k, m in n['metricas'].items():
            bm = b['metricas'].get(k)
            if not bm:
                continue
            r = regla(k)
            u = umbral(k, bm)
            ahora, antes = m['mediana'], bm['mediana']
            peor_en_todas = m['min'] > antes          # incluso la mejor corrida nueva queda sobre la base
            if ahora > antes + u and peor_en_todas:
                estado = 'ROJO'
            elif ahora > antes + u:
                estado = 'AMARILLO'          # la mediana pasa pero alguna corrida no: pudo ser ruido, repetir
            elif ahora < antes - u:
                estado = 'mejor'
            else:
                estado = 'ok'
            nota = ''
            if estado in ('ROJO', 'AMARILLO') and incomp and r['tipo'] in ('tiempo', 'memoria'):
                estado, nota = 'AMARILLO', 'no comparable: ' + ' / '.join(incomp)
            filas.append({'cfg': cfg, 'clave': k, 'tipo': r['tipo'], 'base': antes, 'ahora': ahora, 'umbral': round(u, 3),
                          'min': m['min'], 'max': m['max'], 'estado': estado, 'nota': nota})
    return filas, avisos


def imprimir(filas, avisos, base, nuevo):
    color = {'ROJO': ROJO, 'AMARILLO': AMARILLO, 'mejor': VERDE, 'ok': GRIS}
    print(f"\n=== Informe de rendimiento · línea base {base['commit']} ({base['fecha']}) ===")
    for cfg, n in nuevo.items():
        e = n['entorno']
        print(f"  {cfg}: {n['n']} corridas · GL {n['gl']} · CPU ajena {e['cpu_ajena_media_pct']} % · RAM libre mín. {e['ram_libre_min_mb']} MB")
    for a in avisos:
        print(f'{AMARILLO}  ! {a}{FIN}')
    for cfg in nuevo:
        print(f'\n-- {cfg}')
        print(f"{'métrica':<40}{'base':>10}{'ahora':>10}{'umbral':>9}  estado")
        for f in [x for x in filas if x['cfg'] == cfg]:
            if f['estado'] == 'ok' and not f['clave'].split('.')[-1] in ('completo_s', 'primer_cuadro_s', 'listo_s', 'cpu_hilo_s', 'cpu_p90_ms',
                                                                            'cpu_p99_ms', 'triangulos', 'descarga_total_MB', 'pico_chromium_mb'):
                continue
            print(f"{color[f['estado']]}{f['clave']:<40}{f['base']:>10}{f['ahora']:>10}{'±' + str(f['umbral']):>9}  {f['estado']} {f['nota']}{FIN}")
    rojos = [f for f in filas if f['estado'] == 'ROJO']
    amar = [f for f in filas if f['estado'] == 'AMARILLO']
    print()
    if rojos:
        print(f'{ROJO}EMPEORÓ: {len(rojos)} métricas en rojo{FIN}: ' + ', '.join(f"{f['cfg']} {f['clave']}" for f in rojos[:12]))
    else:
        print(f'{VERDE}Nada en rojo.{FIN}' + (f' {len(amar)} en amarillo (dudosas: repetir o revisar la carga del equipo).' if amar else ''))


def html(filas, avisos, base, nuevo, ruta):
    css = 'body{font:14px system-ui;margin:2em}td,th{padding:3px 10px;text-align:right}td:first-child,th:first-child{text-align:left}.ROJO{background:#fdd;color:#900;font-weight:bold}.AMARILLO{background:#ffe9b0}.mejor{color:#070}.ok{color:#666}'
    out = [f'<meta charset=utf-8><style>{css}</style><h1>Rendimiento del mapa 3D · Recua App</h1><p>Línea base {base["commit"]} ({base["fecha"]}). Generado {time.strftime("%Y-%m-%d %H:%M")}.</p>']
    out += [f'<p class=AMARILLO>⚠ {a}</p>' for a in avisos]
    for cfg in nuevo:
        out.append(f'<h2>{cfg}</h2><table><tr><th>métrica<th>base<th>ahora<th>umbral<th>estado')
        for f in [x for x in filas if x['cfg'] == cfg]:
            out.append(f"<tr class={f['estado']}><td>{f['clave']}<td>{f['base']}<td>{f['ahora']}<td>±{f['umbral']}<td>{f['estado']} {f['nota']}")
        out.append('</table>')
    Path(ruta).write_text('\n'.join(out), encoding='utf-8')


def commit_actual():
    try:
        c = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=RAIZ, capture_output=True, text=True).stdout.strip()
        sucio = bool(subprocess.run(['git', 'status', '--porcelain', '--', 'src', 'public', 'package.json'], cwd=RAIZ, capture_output=True, text=True).stdout.strip())
        return c + ('+cambios' if sucio else '')
    except Exception:
        return 'desconocido'


PERFILES = {
    'completo': [('escritorio', 'teselas'), ('movil', 'teselas'), ('escritorio', 'tiles0'), ('movil', 'tiles0')],
    'rapido': [('escritorio', 'teselas'), ('movil', 'teselas')],
}
VISTAS_ESC = ['3d-01-general', '3d-02-parque-catedral', '3d-03-la-holanda', '3d-04-peaje-trapiche', '3d-05-cantera',
              '3d-06-vereda-alta-el-yarumo', '3d-08-calle-parque', '3d-07-noche-cabecera']
VISTAS_MOV = ['3d-01-general', '3d-02-parque-catedral', '3d-08-calle-parque']


def guardar_base(res, meta, motivo):
    antes = json.loads(BASE_JSON.read_text(encoding='utf-8')) if BASE_JSON.exists() else {}
    hist = antes.get('historial', [])
    if antes:
        hist.append({'fecha': antes['fecha'], 'commit': antes['commit'], 'reemplazada_porque': motivo})
    confs = antes.get('configuraciones', {})       # solo se reemplazan las configuraciones medidas ahora
    confs.update(res)
    BASE_JSON.write_text(json.dumps({**meta, 'motivo': motivo, 'configuraciones': confs, 'historial': hist}, ensure_ascii=False, indent=1), encoding='utf-8')
    log(f'línea base actualizada en {BASE_JSON} ({", ".join(res)}); motivo: {motivo}')


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--dist', required=True, help='carpeta compilada (dist/…/browser)')
    ap.add_argument('--perfil', choices=list(PERFILES), default='completo')
    ap.add_argument('--corridas', type=int, default=3)
    ap.add_argument('--estudio-ruido', type=int, metavar='N', help='N corridas por configuración sin comparar: guarda corridas/estudio-ruido.json')
    ap.add_argument('--guardar-base', action='store_true', help='reemplaza linea-base.json con estas corridas (a propósito)')
    ap.add_argument('--motivo', default='')
    ap.add_argument('--desde-estudio', nargs='+', metavar='JSON', help='con --guardar-base: usa los resúmenes de estudios de ruido ya medidos (no corre nada)')
    ap.add_argument('--solo', help='una configuración, p. ej. movil/teselas')
    ap.add_argument('--puerto', type=int, default=4349)
    ap.add_argument('--min-mb', type=int, default=2500, help='RAM libre que se espera antes de cada corrida')
    ap.add_argument('--sin-fallar', action='store_true', help='código de salida 0 aunque haya rojos')
    a = ap.parse_args()
    if a.guardar_base and not a.motivo:
        sys.exit('--guardar-base pide --motivo "por qué esta mejora (o cambio) es legítima"')
    if a.desde_estudio:
        if not (a.guardar_base and a.motivo):
            sys.exit('--desde-estudio va con --guardar-base y --motivo')
        res, meta = {}, None
        for ruta in a.desde_estudio:
            e = json.loads(Path(ruta).read_text(encoding='utf-8'))
            for c in e['resumen'].values():
                for m in c['metricas'].values():
                    m['ruido_rel'] = redondea(ruido_rel(m['valores']), 3)      # con la regla vigente
            res.update(e['resumen'])
            meta = meta or e['meta']
        return guardar_base(res, meta, a.motivo)
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    n = a.estudio_ruido or a.corridas
    combos = [c for c in PERFILES[a.perfil] if not a.solo or f'{c[0]}/{c[1]}' == a.solo]
    CORRIDAS.mkdir(exist_ok=True)
    srv = servir(Path(a.dist).resolve(), a.puerto)
    corridas = []
    t_ini = time.time()
    try:
        with sync_playwright() as p:
            for plat, var in combos:
                vistas = cadena_vistas(cfg, VISTAS_MOV if plat == 'movil' else VISTAS_ESC)
                for i in range(n):
                    if not esperar_memoria(a.min_mb, 1800):
                        sys.exit(2)
                    t0 = time.time()
                    for intento in (1, 2, 3):      # el guardián mata el navegador si la RAM libre baja de 1 GB (captura de TRADINGBOT): se espera y se repite
                        try:
                            f, consola, g, ent = correr(p, f'http://127.0.0.1:{a.puerto}', plat, var, cfg, vistas)
                            if not g.abortado:
                                break
                        except Exception as e:      # navegador cerrado a la fuerza, etc.
                            log(f'{plat}/{var}: intento {intento} falló: {str(e).splitlines()[0][:120]}')
                            f, consola, g, ent = {'plataforma': plat, 'variante': var, 'error': str(e)[:200]}, [], None, None
                        log(f'{plat}/{var}: intento {intento} descartado (poca RAM libre); espero y repito')
                        time.sleep(60)
                        esperar_memoria(a.min_mb, 1800)
                    if g is None or g.abortado or 'metricas' not in f:
                        log(f'{plat}/{var}: corrida {i + 1} sin resultado, se omite')
                        continue
                    f['entorno'] = {**ent.resumen(), 'ram_libre_min_guardian_mb': round(g.min_disponible_mb)}
                    f['consola'] = consola[:10]
                    f['duracion_s'] = round(time.time() - t0)
                    corridas.append(f)
                    if a.estudio_ruido:      # se guarda tras cada corrida: si el trabajo muere, no se pierde lo medido
                        (CORRIDAS / f'estudio-ruido{("-" + a.solo.replace("/", "-")) if a.solo else ""}.json').write_text(json.dumps(
                            {'meta': {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'commit': commit_actual(), 'dist': a.dist, 'equipo': platform.node(),
                                      'nucleos': psutil.cpu_count(), 'ram_total_mb': round(psutil.virtual_memory().total / 2**20), 'parcial': True},
                             'resumen': resumir(agrupar(corridas))}, ensure_ascii=False, indent=1), encoding='utf-8')
                    mm = f.get('metricas', {})
                    log(f"{plat}/{var} #{i + 1}/{n}: {f['duracion_s']} s · completo {mm.get('completo_s')} s · CPU hilo {mm.get('cpu_hilo_s')} s · "
                        f"pico {mm.get('pico_chromium_mb')} MB · CPU ajena {f['entorno']['cpu_ajena_media_pct']} % · errores consola {len(consola)}"
                        + (f" · {f['error']}" if 'error' in f else ''))
    finally:
        srv.shutdown()
    agr = agrupar(corridas)
    res = resumir(agr)
    meta = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'commit': commit_actual(), 'dist': a.dist, 'equipo': platform.node(),
            'nucleos': psutil.cpu_count(), 'ram_total_mb': round(psutil.virtual_memory().total / 2**20), 'duracion_total_s': round(time.time() - t_ini)}
    sufijo = ('-' + a.solo.replace('/', '-')) if a.solo else ''
    (CORRIDAS / f'ultimas-corridas{sufijo}.json').write_text(json.dumps({'meta': meta, 'corridas': corridas}, ensure_ascii=False, indent=1), encoding='utf-8')
    if a.estudio_ruido:
        (CORRIDAS / f'estudio-ruido{sufijo}.json').write_text(json.dumps({'meta': meta, 'resumen': res}, ensure_ascii=False, indent=1), encoding='utf-8')
        log(f'estudio de ruido guardado en corridas/estudio-ruido{sufijo}.json')
        return
    if a.guardar_base:
        return guardar_base(res, meta, a.motivo)
    if not BASE_JSON.exists():
        sys.exit('no hay linea-base.json: córrelo con --guardar-base --motivo "primera línea base"')
    base = json.loads(BASE_JSON.read_text(encoding='utf-8'))
    filas, avisos = comparar(res, base)
    imprimir(filas, avisos, base, res)
    html(filas, avisos, base, res, CORRIDAS / 'ultimo-informe.html')
    (CORRIDAS / 'ultimo-informe.json').write_text(json.dumps({'meta': meta, 'avisos': avisos, 'filas': filas}, ensure_ascii=False, indent=1), encoding='utf-8')
    log(f'informe: {CORRIDAS / "ultimo-informe.html"} · {meta["duracion_total_s"]} s en total')
    if any(f['estado'] == 'ROJO' for f in filas) and not a.sin_fallar:
        sys.exit(1)


if __name__ == '__main__':
    main()
