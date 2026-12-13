"""Línea base visual de los mapas de RECUAPP (T25): captura las vistas fijas de camaras.json y mide la carga.

Abre cada vista en Chromium sin interfaz (Playwright), espera a que el mapa termine de cargar y guarda un PNG
por vista en entregables/linea-base-mapas/<carpeta>/, más medidas.json con las cifras. Sirve para repetir el
mismo encuadre después de cambiar la ortofoto o el mapa 2D y comparar (T26, T27, T30).

La cámara se fija desde fuera, sin código nuevo en la app: en desarrollo Angular expone `ng.getComponent`,
y con él se llega a la cámara del mapa 3D (`camara`, `controles`) y al mapa de Google del 2D (`mapa`).
El momento del día usa el parámetro que ya existe (`/mapa3d?hora=noche`). Por eso hay que capturar contra
`ng serve` (modo desarrollo), no contra el sitio publicado.

Las vistas se capturan de una en una (el mapa 3D sin interfaz pasa de 1 GB). En este equipo va por la cola de
TRADINGBOT (ver C:/Users/jo/.claude/CLAUDE.md):

    C:/Users/jo/Desktop/JP/TRADINGBOT/v2/.venv/Scripts/python.exe -m eim.operation.jobs \
      --data-dir C:/Users/jo/Desktop/JP/TRADINGBOT/v2/data submit --name recuapp-linea-base \
      --cwd <worktree> --min-ram-mb 1500 -- scripts/linea_base/.venv/Scripts/python.exe -I \
      scripts/linea_base/capturar.py --carpeta 2026-12-12

Preparación (una vez):  python -m venv scripts/linea_base/.venv
                        scripts/linea_base/.venv/Scripts/python.exe -m pip install playwright==1.49.1
                        (usa el Chromium 1148 que ya está en %LOCALAPPDATA%/ms-playwright; si falta:
                         scripts/linea_base/.venv/Scripts/python.exe -m playwright install chromium)

Opciones:  --url http://localhost:4200   --carpeta <nombre>   --solo 3d|2d   --vista <id> (repetible)
           --sin-google  (no carga el mapa 2D: cada carga de Google Maps cuenta para la facturación)
"""
import argparse, datetime as dt, json, os, sys, time
from pathlib import Path

import threading

import psutil
from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent.parent
CAMARAS = AQUI / 'camaras.json'

# hosts que cuentan como «peticiones a Google» en el mapa 2D
GOOGLE = ('googleapis.com', 'gstatic.com', 'google.com', 'ggpht.com', 'googleusercontent.com')

class Guardian:
    """Vigila la memoria mientras corre el navegador: anota el pico del árbol de procesos de Chromium y la memoria
    disponible más baja, y si la disponible baja de `piso_mb` mata el navegador para no ahogar la captura de TRADINGBOT."""

    def __init__(self, piso_mb=1024):
        self.piso = piso_mb * 2**20
        self.yo = psutil.Process()
        self.pico_mb = 0.0
        self.min_disponible_mb = psutil.virtual_memory().available / 2**20
        self.abortado = None
        self._fin = threading.Event()
        self._hilo = threading.Thread(target=self._vigilar, daemon=True)

    def hijos(self):
        try:
            return [h for h in self.yo.children(recursive=True) if 'chrom' in h.name().lower() or 'headless' in h.name().lower()]
        except psutil.Error:
            return []

    def _vigilar(self):
        while not self._fin.wait(0.5):
            hijos = self.hijos()
            rss = 0
            for h in hijos:
                try:
                    rss += h.memory_info().rss
                except psutil.Error:
                    pass
            disp = psutil.virtual_memory().available
            self.pico_mb = max(self.pico_mb, rss / 2**20)
            self.min_disponible_mb = min(self.min_disponible_mb, disp / 2**20)
            if disp < self.piso and hijos and not self.abortado:
                self.abortado = f'memoria disponible {disp / 2**20:.0f} MB < {self.piso / 2**20:.0f} MB'
                print(f'[guardian] ABORTA: {self.abortado}', flush=True)
                for h in hijos:
                    try:
                        h.kill()
                    except psutil.Error:
                        pass

    def __enter__(self):
        self._hilo.start()
        return self

    def __exit__(self, *_):
        self._fin.set()
        self._hilo.join(2)

    def resumen(self):
        return {'pico_chromium_mb': round(self.pico_mb), 'min_disponible_mb': round(self.min_disponible_mb),
                'abortado': self.abortado}


def esperar_memoria(min_mb, espera_s):
    """Antes de abrir el navegador: espera a que haya `min_mb` disponibles; False si no llegan a tiempo."""
    t0 = time.time()
    while True:
        disp = psutil.virtual_memory().available / 2**20
        if disp >= min_mb:
            print(f'[memoria] {disp:.0f} MB disponibles (pide {min_mb})', flush=True)
            return True
        if time.time() - t0 > espera_s:
            print(f'[memoria] solo {disp:.0f} MB disponibles tras {espera_s:.0f} s (pide {min_mb}): no se abre', flush=True)
            return False
        time.sleep(5)


# solo en la imagen (no se acepta ni se toca en la app): el aviso de privacidad tapa el borde inferior del mapa
# y el «cerrojo» del recorrido (capa transparente que pide un clic para explorar el mapa)
OCULTAR = 'app-consent-banner, .cerrojo { display: none !important; }'

ARGS_CHROMIUM = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']


class Red:
    """Cuenta peticiones y bytes transferidos (lo que viaja por la red, comprimido) con el protocolo de Chrome."""

    def __init__(self, pagina):
        self.cdp = pagina.context.new_cdp_session(pagina)
        self.cdp.send('Network.enable')
        self.cdp.send('Network.setCacheDisabled', {'cacheDisabled': True})
        self.urls, self.bytes, self.ultima = {}, {}, time.time()
        self.pendientes = set()
        self.cdp.on('Network.requestWillBeSent', self._pide)
        self.cdp.on('Network.loadingFinished', self._fin)
        self.cdp.on('Network.loadingFailed', self._falla)

    def _pide(self, e):
        self.urls[e['requestId']] = e['request']['url']
        self.pendientes.add(e['requestId'])
        self.ultima = time.time()

    def _fin(self, e):
        self.bytes[e['requestId']] = e.get('encodedDataLength', 0)
        self.pendientes.discard(e['requestId'])
        self.ultima = time.time()

    def _falla(self, e):
        self.pendientes.discard(e['requestId'])
        self.ultima = time.time()

    def marca(self):
        return set(self.urls)

    def resumen(self, desde=frozenset()):
        ids = [i for i in self.urls if i not in desde]
        def es_google(u):
            host = u.split('/')[2] if '://' in u else ''
            return any(host == g or host.endswith('.' + g) for g in GOOGLE)
        goog = [i for i in ids if es_google(self.urls[i])]
        por_host = {}
        for i in goog:
            h = self.urls[i].split('/')[2]
            por_host[h] = por_host.get(h, 0) + 1
        return {
            'peticiones': len(ids),
            'bytes': sum(self.bytes.get(i, 0) for i in ids),
            'peticiones_google': len(goog),
            'bytes_google': sum(self.bytes.get(i, 0) for i in goog),
            'google_por_host': dict(sorted(por_host.items(), key=lambda kv: -kv[1])),
        }

    def esperar_quieta(self, pagina, quieto_s=3.0, tope_s=120.0):
        """Espera a que pasen `quieto_s` segundos sin peticiones nuevas ni pendientes."""
        t0 = time.time()
        while time.time() - t0 < tope_s:
            pagina.wait_for_timeout(250)
            if not self.pendientes and time.time() - self.ultima >= quieto_s:
                return True
        return False


def navegador(p):
    return p.chromium.launch(headless=True, args=ARGS_CHROMIUM)


def pagina_nueva(b, ventana, dpr):
    ctx = b.new_context(viewport={'width': ventana['ancho'], 'height': ventana['alto']}, device_scale_factor=dpr,
                        locale='es-CO', timezone_id='America/Bogota')
    # el tutorial del mapa 3D tapa la vista la primera vez
    ctx.add_init_script("try{localStorage.setItem('mapa3d-tutorial-visto','1')}catch(e){}")
    return ctx.new_page()


# ───────────────────────── mapa 3D ─────────────────────────

LISTO_3D = """() => { const e = document.querySelector('app-mapa3d'); if (!e || !window.ng) return false;
  const c = ng.getComponent(e); return !!c && c.construido && !c.cargando(); }"""

# fija la cámara a partir de lon/lat y alturas sobre el suelo; devuelve las coordenadas de la escena usadas
FIJAR_3D = """(v) => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  if (c.modoFoto() !== v.foto) c.alternarFoto();
  const punto = (q) => { const x = c.aX(q.lon), z = c.aZ(q.lat); return { x, z, y: c.alturaEn(q.lon, q.lat) + q.sobre_suelo_m }; };
  const p = punto(v.posicion), o = punto(v.objetivo);
  c.vuelo = null;
  c.camara.position.set(p.x, p.y, p.z);
  c.controles.target.set(o.x, o.y, o.z);
  c.controles.update();
  c.cielo?.orientar(c.controles.target.clone().sub(c.camara.position));
  c.ultimoMovimiento = 0;
  return { posicion: [p.x, p.y, p.z].map(n => +n.toFixed(2)), objetivo: [o.x, o.y, o.z].map(n => +n.toFixed(2)),
           momento: c.momento(), foto: c.modoFoto(), lienzo: [c.renderer.domElement.width, c.renderer.domElement.height] }; }"""

INFO_3D = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const gl = c.renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return { gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
           lon0: c.lon0, lat0: c.lat0, mLon: c.mLon, mLat: c.mLat, fov: c.camara.fov }; }"""


CONSULTA = ''  # parámetros extra para la URL del 3D (--consulta), p. ej. para un interruptor de desarrollo


def capturar_3d(p, cfg, vistas, carpeta, base, min_mb=3500, espera_s=1800, piso_mb=1024):
    """Una vista a la vez y un navegador nuevo por vista (se cierra entre una y otra): cada vista es una carga en frío."""
    medidas, resueltas = [], {}
    for v in vistas:
        hora, ancho, alto = v.get('hora', 'dia'), v['ventana']['ancho'], v['ventana']['alto']
        grupo = [v]
        if not esperar_memoria(min_mb, espera_s):
            medidas.append({'vista': v['id'], 'omitida': f'menos de {min_mb} MB disponibles'})
            continue
        with Guardian(piso_mb) as g:
            try:
                carga = _cargar_y_capturar_3d(p, cfg, grupo, carpeta, base, hora, ancho, alto, resueltas)
            except Exception as e:  # el guardián mató el navegador, o falló la carga
                carga = {'vista': v['id'], 'error': str(e).splitlines()[0][:300]}
        carga.update(g.resumen())
        medidas.append(carga)
        print(f"[3d] {v['id']}: pico Chromium {g.pico_mb:.0f} MB, mínimo disponible {g.min_disponible_mb:.0f} MB", flush=True)
        if g.abortado:
            print('[3d] se detiene la captura del 3D por memoria', flush=True)
            break
    return medidas, resueltas


def _cargar_y_capturar_3d(p, cfg, grupo, carpeta, base, hora, ancho, alto, resueltas):
    if True:
        b = navegador(p)
        pg = pagina_nueva(b, {'ancho': ancho, 'alto': alto}, cfg.get('dpr', 1))
        red = Red(pg)
        params = ([] if hora == 'dia' else [f'hora={hora}']) + ([CONSULTA] if CONSULTA else [])
        url = base + cfg['ruta_3d'] + ('?' + '&'.join(params) if params else '')
        print(f'[3d] abriendo {url} ({ancho}×{alto})', flush=True)
        t0 = time.time()
        pg.goto(url, wait_until='domcontentloaded')
        pg.wait_for_function(LISTO_3D, timeout=900_000, polling=500)
        t_listo = time.time() - t0
        quieta = red.esperar_quieta(pg, 3.0, 180.0)
        t_red = red.ultima - t0
        carga = {'vista': grupo[0]['id'], 'url': url, 'ventana': [ancho, alto], 'segundos_hasta_escena_construida': round(t_listo, 1),
                 'segundos_hasta_ultima_descarga': round(t_red, 1), 'red_quieta': quieta, **red.resumen()}
        carga['info'] = pg.evaluate(INFO_3D)
        print(f'[3d] listo en {t_listo:.1f} s; red quieta a {t_red:.1f} s; {carga["peticiones"]} peticiones, '
              f'{carga["bytes"] / 1e6:.1f} MB', flush=True)
        for v in grupo:
            r = pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'],
                                       'objetivo': v['camara']['objetivo']})
            # sombras, nivel de detalle y atmósfera se ajustan en los cuadros siguientes
            pg.wait_for_timeout(int(cfg.get('espera_tras_camara_ms', 6000)))
            red.esperar_quieta(pg, 1.5, 60.0)
            destino = carpeta / f"{v['id']}.png"
            pg.locator('app-mapa3d canvas').first.screenshot(path=str(destino), style=OCULTAR)
            resueltas[v['id']] = r
            print(f"[3d] {v['id']} → {destino.name}", flush=True)
        b.close()
        return carga


# ───────────────────────── mapa 2D ─────────────────────────

LISTO_2D = """() => { const e = document.querySelector('app-mapa'); if (!e || !window.ng) return false;
  const c = ng.getComponent(e); return !!c && !!c.mapa && c.listo() && !!c.territorio() && !c.cargandoTerritorio(); }"""

FIJAR_2D = """(v) => new Promise(res => { const c = ng.getComponent(document.querySelector('app-mapa'));
  const m = c.mapa;
  if (v.capas) { c.verVeredas.set(v.capas.veredas); c.verCorregimientos.set(v.capas.corregimientos); c.relleno.set(v.capas.relleno); }
  c.puntoSel.set(null);
  let hecho = false;
  const ml = typeof m.jumpTo === 'function';   // MapLibre (T28) o Google Maps (línea base del 2026-12-12)
  const fin = () => { if (hecho) return; hecho = true;
    res(ml ? { centro: m.getCenter(), zoom: m.getZoom(), zoom_google: m.getZoom() + 1 }
           : { centro: m.getCenter().toJSON(), zoom: m.getZoom() }); };
  setTimeout(fin, 15000);
  if (ml) {
    // MapLibre usa teselas de 512 px: el zoom de Google (256 px) es uno más para el mismo encuadre
    setTimeout(() => { m.once('idle', fin); m.jumpTo({ zoom: v.zoom - 1, center: [v.centro.lng, v.centro.lat] }); }, 300);
    return;
  }
  // si el encuadre no cambia, 'idle' no llega: el tope de 15 s cierra igual
  google.maps.event.addListenerOnce(m, 'idle', () => {
    google.maps.event.addListenerOnce(m, 'tilesloaded', fin); setTimeout(fin, 8000); });
  m.setZoom(v.zoom); m.setCenter({ lat: v.centro.lat, lng: v.centro.lng }); })"""

ESPERAR_MOSAICOS_2D = """() => new Promise(r => { const m = ng.getComponent(document.querySelector('app-mapa')).mapa;
  setTimeout(r, 20000);
  if (typeof m.jumpTo === 'function') { if (m.loaded() && m.areTilesLoaded()) r(); else m.once('idle', r); return; }
  google.maps.event.addListenerOnce(m, 'tilesloaded', r); })"""


def capturar_2d(p, cfg, vistas, carpeta, base):
    v0 = vistas[0]['ventana']
    b = navegador(p)
    pg = pagina_nueva(b, v0, cfg.get('dpr', 1))
    red = Red(pg)
    # /mapa es la página del recorrido: el mapa 3D, justo arriba, también podría cargarse. Se bloquean sus datos en
    # esta sesión para que no se mezclen con las cifras del 2D ni sumen 2,5 GB de memoria.
    pg.route('**/data/mapa3d/**', lambda ruta: ruta.abort())
    url = base + cfg['ruta_2d']
    print(f'[2d] abriendo {url}', flush=True)
    t0 = time.time()
    pg.goto(url, wait_until='domcontentloaded')
    # Google (línea base): en desarrollo el mapa espera al botón «Cargar mapa» (environment.mapaGoogleAuto = false).
    # MapLibre (T28): no hay botón; el mapa se crea al aparecer app-mapa, y desde ahí se mide.
    pg.wait_for_function("() => window.ng && document.querySelector('app-mapa') && ng.getComponent(document.querySelector('app-mapa'))",
                         timeout=120_000, polling=50)
    antes = red.marca()
    t_clic = time.time()
    con_boton = pg.get_by_role('button', name='Cargar mapa').count() > 0
    if con_boton:
        # el botón lo tapan el cerrojo y el aviso de privacidad: se llama a lo mismo que hace el botón
        pg.evaluate("() => ng.getComponent(document.querySelector('app-mapa')).cargarMapa()")
    pg.wait_for_function(LISTO_2D, timeout=180_000, polling=100)
    pg.evaluate(ESPERAR_MOSAICOS_2D)
    t_fin = time.time()
    t_tiles = t_fin - t_clic
    red.esperar_quieta(pg, 3.0, 120.0)
    carga = {'url': url, 'ventana': [v0['ancho'], v0['alto']],
             'segundos_desde_clic_hasta_mosaicos': round(t_tiles, 1),
             'segundos_desde_clic_hasta_ultima_descarga': round(red.ultima - t_clic, 1),
             'segundos_pagina_hasta_boton': round(t_clic - t0, 1),
             'segundos_pagina_hasta_mosaicos': round(t_fin - t0, 1),
             'con_boton_cargar': con_boton,
             'carga_inicial_del_mapa': red.resumen(antes)}
    print(f'[2d] mosaicos en {t_tiles:.1f} s; Google: {carga["carga_inicial_del_mapa"]["peticiones_google"]} peticiones',
          flush=True)
    resueltas, por_vista = {}, {}
    for v in vistas:
        if v['ventana'] != v0:
            pg.set_viewport_size({'width': v['ventana']['ancho'], 'height': v['ventana']['alto']})
        marca = red.marca()
        r = pg.evaluate(FIJAR_2D, v)
        red.esperar_quieta(pg, 2.0, 60.0)
        pg.wait_for_timeout(int(cfg.get('espera_2d_ms', 1500)))
        destino = carpeta / f"{v['id']}.png"
        pg.locator('app-mapa .mapa__lienzo').screenshot(path=str(destino), style=OCULTAR)
        resueltas[v['id']] = r
        por_vista[v['id']] = red.resumen(marca)
        print(f"[2d] {v['id']} → {destino.name} (Google +{por_vista[v['id']]['peticiones_google']})", flush=True)
    carga['por_vista'] = por_vista
    carga['sesion_completa'] = red.resumen(frozenset())
    b.close()
    return carga, resueltas


# ───────────────────────── ortofoto ─────────────────────────

def medir_ortofoto(ruta):
    from struct import unpack
    datos = ruta.read_bytes()
    ancho = alto = None
    i = 2
    while i < len(datos):  # cabecera SOF del JPEG
        if datos[i] != 0xFF:
            break
        marca, largo = datos[i + 1], unpack('>H', datos[i + 2:i + 4])[0]
        if marca in (0xC0, 0xC1, 0xC2):
            alto, ancho = unpack('>HH', datos[i + 5:i + 9])
            break
        i += 2 + largo
    out = {'ruta': str(ruta.relative_to(RAIZ)).replace('\\', '/'), 'bytes': len(datos),
           'megabytes': round(len(datos) / 1e6, 2), 'ancho_px': ancho, 'alto_px': alto}
    relieve = ruta.parent / 'relieve-49.json'
    if relieve.exists() and ancho:
        import math
        o, s, e, n = json.loads(relieve.read_text(encoding='utf-8'))['bbox']
        ancho_m = (e - o) * 111320 * math.cos(math.radians((s + n) / 2))
        alto_m = (n - s) * 110574
        out['recuadro_m'] = [round(ancho_m), round(alto_m)]
        out['metros_por_pixel'] = [round(ancho_m / ancho, 2), round(alto_m / alto, 2)]
    return out


def main():
    # la consola de Windows (cp1252) no tiene «→»: sin esto un print rompe la vista justo después de la captura
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding='utf-8', errors='replace')
        except AttributeError:
            pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--url', default=None, help='servidor de desarrollo (por defecto el de camaras.json)')
    ap.add_argument('--carpeta', default=dt.date.today().isoformat(), help='subcarpeta de entregables/linea-base-mapas')
    ap.add_argument('--solo', choices=['3d', '2d'])
    ap.add_argument('--vista', action='append', help='captura solo estas vistas (id)')
    ap.add_argument('--sin-google', action='store_true')
    ap.add_argument('--lanzado', default='cola de TRADINGBOT, prioridad IDLE',
                    help='cómo se lanzó esta corrida (se anota en medidas.json)')
    ap.add_argument('--min-mb', type=int, default=3500, help='memoria disponible para abrir cada vista del 3D')
    ap.add_argument('--piso-mb', type=int, default=1024, help='aborta si la memoria disponible baja de esto')
    ap.add_argument('--esperar-s', type=int, default=1800, help='cuánto esperar a que haya memoria antes de cada vista')
    ap.add_argument('--ortofoto', default='public/data/mapa3d/ortofoto-49.jpg',
                    help='archivo a medir (relativo a la raíz del repositorio)')
    ap.add_argument('--consulta', default='', help='parámetros extra para la URL del 3D (clave=valor&...)')
    a = ap.parse_args()
    global CONSULTA
    CONSULTA = a.consulta

    cfg = json.loads(CAMARAS.read_text(encoding='utf-8'))
    base = (a.url or cfg['url_base']).rstrip('/')
    carpeta = RAIZ / 'entregables' / 'linea-base-mapas' / a.carpeta
    carpeta.mkdir(parents=True, exist_ok=True)
    filtro = (lambda v: v['id'] in a.vista) if a.vista else (lambda v: True)
    v3 = [v for v in cfg['vistas_3d'] if filtro(v)]
    v2 = [v for v in cfg['vistas_2d'] if filtro(v)]

    archivo = carpeta / 'medidas.json'
    medidas = json.loads(archivo.read_text(encoding='utf-8')) if archivo.exists() else {}
    medidas.update({
        'fecha': dt.datetime.now().isoformat(timespec='seconds'),
        'servidor': base,
        'condiciones': ('Chromium 1148 sin interfaz (Playwright 1.49.1), caché desactivada, una vista a la vez. Los '
                        'tiempos dependen de la carga del equipo y de cómo se lanzó (ver «lanzado» en cada mapa): '
                        'compárense solo con corridas hechas igual.'),
        'ortofoto': medir_ortofoto(RAIZ / a.ortofoto),
    })
    resueltas = medidas.setdefault('camaras_resueltas', {})
    with sync_playwright() as p:
        if v3 and a.solo != '2d':
            m3, r3 = capturar_3d(p, cfg, v3, carpeta, base, a.min_mb, a.esperar_s, a.piso_mb)
            previas = {c.get('vista'): c for c in medidas.get('mapa3d', {}).get('cargas', [])}
            previas.update({c.get('vista'): c for c in m3})
            picos = [c.get('pico_chromium_mb', 0) for c in previas.values()]
            medidas['mapa3d'] = {'lanzado': a.lanzado, 'cargas': list(previas.values()), 'pico_chromium_mb': max(picos or [0]),
                                 'min_disponible_mb': min([c['min_disponible_mb'] for c in previas.values()
                                                           if 'min_disponible_mb' in c] or [None])}
            resueltas.update(r3)
        if v2 and a.solo != '3d' and not a.sin_google:
            m2, r2 = capturar_2d(p, cfg, v2, carpeta, base)
            medidas['mapa2d'] = {'lanzado': a.lanzado, **m2}
            resueltas.update(r2)
    archivo.write_text(json.dumps(medidas, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'medidas → {archivo}', flush=True)


if __name__ == '__main__':
    sys.exit(main())
