"""T42 · Mapa 3D por teselas como modo normal frente al modo anterior (?tiles=0): bytes de la primera visita, tiempos,
CPU, memoria, capturas, año, noche, recorrido de memoria por el municipio y liberación al salir.

Una corrida = un navegador nuevo, perfil vacío, compilación de producción servida en 127.0.0.1 (el servidor de T40, con
gzip para lo que el sitio comprime; los .glb también, como en producción con brotli). Variantes:
  antes    /mapa3d?perf&tiles=0      (el modo anterior: todo se arma en el navegador; salida de emergencia)
  teselas  /mapa3d?perf              (lo normal desde T42)
Plataformas: escritorio 1600 × 900; teléfono emulado de T40 (390 × 844 ×3, táctil, deviceMemory 4 → modo ligero de
T15, CPU ×4 y red «Fast 4G»).

Por corrida:
- Carga (`?perf` de T40): primer cuadro, listo y completo; con teselas, cuándo la cola del cargador queda vacía.
- Bytes por la red hasta la vista inicial quieta (primera visita, perfil vacío): /data/, código, portada y total.
- CPU del hilo principal (CDP TaskDuration) hasta «completo» y hasta la vista inicial; montón JS tras recolectar; pico
  de los procesos de Chromium.
- Capturas en modo foto de las vistas fijas (escritorio) o de la inicial (teléfono).
- Con --recorrido (teselas): la cámara recorre el municipio de punta a punta a 400 m del suelo; en cada parada, caché
  del cargador (MB), montón y geometrías: el tope de la caché no se puede pasar.
- Con --salir: tras todo, se sale del mapa por el enrutador (sin recargar) y se mide qué queda (T6).

Por la cola de TRADINGBOT, un navegador a la vez (ver C:/Users/jo/.claude/CLAUDE.md):
    <venv con playwright y psutil>/python.exe -I medir_t42.py --dist dist/recuapp/browser --variante teselas --plataforma escritorio --salida teselas-escritorio.json --recorrido --salir --noche
"""
import argparse, importlib.util, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


t40 = _cargar('medir_t40', AQUI.parent / 't40-radiografia' / 'medir_t40.py')
t41 = _cargar('medir_t41', AQUI.parent / 't41-generador' / 'medir_t41.py')
t40.COMPRIMIBLE = t40.COMPRIMIBLE + ('.glb',)
log = lambda *x: print('[t42]', *x, flush=True)
VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-05-cantera', '3d-08-calle-parque']

MEMORIA = """() => { const c = window.__mapa3d; const m = c.capaTeselas3d && c.capaTeselas3d.memoria(); const i = c.renderer.info;
  return { cache: m, geometrias: i.memory.geometries, texturas: i.memory.textures,
    montonMB: +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1),
    deCerca: c.capaTeselas3d ? c.capaTeselas3d.pedidosDeCerca : null }; }"""
# paradas del recorrido: una rejilla de 5 × 5 sobre el recuadro del municipio, en serpentina, cámara a 400 m del suelo
# mirando un punto a 700 m hacia el norte (como quien vuela bajo de punta a punta)
PARADA = """(q) => { const c = window.__mapa3d; const x = (q.i / 4 - 0.5) * c.ancho * 0.9, z = (q.j / 4 - 0.5) * c.alto * 0.9;
  const lon = c.lon0 + x / c.mLon, lat = c.lat0 - z / c.mLat; const suelo = c.alturaEn(lon, lat);
  c.vuelo = null; c.camara.position.set(x, suelo + 400, z + 700); c.controles.target.set(x, suelo, z);
  c.controles.update(); c.ultimoMovimiento = 0; c.ultimaActividad = performance.now(); return [x, z].map(v => Math.round(v)); }"""
NOCHE = """async () => { const c = window.__mapa3d; let n = 0; while (c.momento() !== 'noche' && n++ < 4) c.cambiarMomento();
  await new Promise(r => setTimeout(r, 6000)); return { momento: c.momento(), luces: !!c.lucesPueblo, cajas: [...c.cajasViv.values()].reduce((s, l) => s + l.length, 0) }; }"""
# a una página fuera del recorrido (las secciones del recorrido no destruyen el mapa)
SALIR = """() => { const a = [...document.querySelectorAll('a[href]')].find(e => /\\/(interactuemos|privacidad)/.test(e.getAttribute('href') || ''));
  if (!a) return null; a.click(); return a.getAttribute('href'); }"""
TRAS_SALIR = """() => { const c = window.__mapa3d; return { tiles: c && c.capaTeselas3d ? !!c.capaTeselas3d.tiles : null,
  conRasgo: c && c.capaTeselas3d && c.capaTeselas3d.conRasgo ? c.capaTeselas3d.conRasgo.size : null,
  lienzos: document.querySelectorAll('canvas').length, mapa: !!document.querySelector('app-mapa3d') }; }"""


def clasificar(url):
    u = url.split('?')[0]
    if '/data/mapa3d/teselas/' in u:
        return 'teselas'
    if '/data/' in u:
        return 'datos'
    if '/img/portada/' in u:
        return 'portada'
    if u.endswith(('.js', '.css', '.html', '/mapa3d')) or '127.0.0.1' in u and '.' not in u.rsplit('/', 1)[-1]:
        return 'código'
    return 'otros'


def resumir_red(resp):
    tot = {}
    for r in resp:
        if 'bytes' not in r or r.get('url', '').startswith('data:'):
            continue
        k = clasificar(r['url'])
        tot.setdefault(k, [0, 0])
        tot[k][0] += r['bytes']
        tot[k][1] += 1
    out = {k: {'MB': round(v[0] / 2**20, 2), 'peticiones': v[1]} for k, v in tot.items()}
    out['total'] = {'MB': round(sum(v[0] for v in tot.values()) / 2**20, 2), 'peticiones': sum(v[1] for v in tot.values())}
    out['datos_y_teselas_MB'] = round((tot.get('datos', [0])[0] + tot.get('teselas', [0])[0]) / 2**20, 2)
    archivos = sorted(((r['url'].split('?')[0].split('/data/')[-1], r['bytes']) for r in resp
                       if 'bytes' in r and '/data/' in r.get('url', '') and '/teselas/' not in r['url']), key=lambda x: -x[1])
    out['archivos_datos'] = [[a, round(b / 1024)] for a, b in archivos]
    return out


def correr(a, p, cfg):
    movil = a.plataforma == 'movil'
    consulta = '/mapa3d?perf' + ('&tiles=0' if a.variante == 'antes' else '')
    fila = {'variante': a.variante, 'plataforma': a.plataforma, 'consulta': consulta}
    carpeta = AQUI / 'capturas' / 'png'
    carpeta.mkdir(parents=True, exist_ok=True)
    pref = f'{a.variante}-{a.plataforma}'
    with Guardian(1024) as g:
        b, pg = t40.nuevo(p, movil, 4 if movil else 1, gc=True)
        consola = []
        pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:300]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:300]}'))
        respuestas = t40.red(pg, movil)
        cdp = pg.context.new_cdp_session(pg)
        cdp.send('Performance.enable', {'timeDomain': 'threadTicks'})
        t0 = time.time()
        pg.goto(a.base + consulta, wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function(t40.ESPERAR, timeout=1_500_000, polling=250)
        fila['reloj_completo_s'] = round(time.time() - t0, 1)
        fila['cpu_completo'] = t41.metricas(cdp)
        fila['teselas_quietas_s'] = t41.esperar_quietas(pg, 300)
        # lo que se arma por lotes después de «completo» (fachadas y cercas en el modo anterior): hasta que las geometrías
        # dejan de cambiar
        quieto, ultimo, t1 = 0, None, time.time()
        while time.time() - t1 < 180 and quieto < 5:
            pg.wait_for_timeout(1000)
            n = pg.evaluate("() => window.__mapa3d.renderer.info.memory.geometries")
            quieto = quieto + 1 if n == ultimo else 0
            ultimo = n
        fila['reloj_vista_inicial_s'] = round(time.time() - t0, 1)
        fila['cpu_vista_inicial'] = t41.metricas(cdp)
        fila['carga'] = pg.evaluate('() => window.__cargaMapa3d')
        fila['camara_inicial'] = pg.evaluate(t40.CAMARA)
        fila['render_inicial'] = pg.evaluate(t41.RENDER)
        resp = respuestas()
        fila['red_primera_visita'] = resumir_red(resp)
        fila['heap_tras_gc_mb'] = pg.evaluate(t40.HEAP_GC)
        fila['memoria_inicial'] = pg.evaluate(MEMORIA)
        fila['pico_chromium_mb'] = round(g.pico_mb)
        fila['capturas'] = {}
        pg.evaluate(t41.FOTO, True)
        pg.wait_for_timeout(2000)
        fila['capturas']['inicial'] = t41.captura(pg, carpeta, f'{pref}-inicial')
        if not movil:
            vistas = {v['id']: v for v in cfg['vistas_3d']}
            for vid in VISTAS:
                pg.evaluate(t40.FIJAR, vistas[vid]['camara'])
                pg.wait_for_timeout(1500)
                q = t41.esperar_quietas(pg, 120)
                pg.wait_for_timeout(cfg.get('espera_tras_camara_ms', 6000))
                fila['capturas'][vid] = t41.captura(pg, carpeta, f'{pref}-{vid}')
                fila.setdefault('render_vistas', {})[vid] = {**pg.evaluate(t41.RENDER), 'espera_teselas_s': q, 'memoria': pg.evaluate(MEMORIA)}
            if a.variante == 'teselas':
                pg.evaluate(t40.FIJAR, vistas['3d-02-parque-catedral']['camara'])
                t41.esperar_quietas(pg, 60)
                pg.evaluate(t41.FOTO, False)
                fila['anio'] = [pg.evaluate(t41.ANIO, x) for x in (2018, 2050, 2025)]
                fila['clic'] = pg.evaluate(t41.CLIC)
                pg.evaluate(t41.FOTO, True)
            if a.noche:
                pg.evaluate(t40.FIJAR, vistas['3d-07-noche-cabecera']['camara'])
                fila['noche'] = pg.evaluate(NOCHE)
                t41.esperar_quietas(pg, 60)
                pg.wait_for_timeout(cfg.get('espera_tras_camara_ms', 6000))
                fila['capturas']['3d-07-noche'] = t41.captura(pg, carpeta, f'{pref}-3d-07-noche')
        if a.recorrido and a.variante == 'teselas':
            paradas = []
            for j in range(5):
                for i in (range(5) if j % 2 == 0 else range(4, -1, -1)):
                    xz = pg.evaluate(PARADA, {'i': i, 'j': j})
                    pg.wait_for_timeout(800)
                    q = t41.esperar_quietas(pg, 90)
                    m = pg.evaluate(MEMORIA)
                    paradas.append({'i': i, 'j': j, 'xz': xz, 'espera_s': q, **{k: m[k] for k in ('cache', 'geometrias', 'montonMB')}})
                    log(f"parada {i},{j}: caché {m['cache']['cacheMB'] if m['cache'] else '-'} MB, montón {m['montonMB']} MB")
            fila['recorrido'] = paradas
            fila['recorrido_heap_tras_gc_mb'] = pg.evaluate(t40.HEAP_GC)
            fila['pico_chromium_tras_recorrido_mb'] = round(g.pico_mb)
        if a.salir:
            antes = pg.evaluate(t40.HEAP_GC)
            destino = pg.evaluate(SALIR)
            pg.wait_for_timeout(3000)
            despues = pg.evaluate(t40.HEAP_GC)
            fila['salir'] = {'destino': destino, 'heap_antes_mb': antes, 'heap_despues_mb': despues, **pg.evaluate(TRAS_SALIR)}
            # el mismo destino en una página nueva del mismo contexto: lo que pesa sin haber abierto el mapa
            if destino:
                pg2 = pg.context.new_page()
                pg2.goto(a.base + destino, wait_until='domcontentloaded')
                pg2.wait_for_timeout(4000)
                fila['salir']['heap_destino_limpio_mb'] = pg2.evaluate(t40.HEAP_GC)
                pg2.close()
        fila['respuestas_total'] = resumir_red(respuestas())
        fila['consola'] = consola[:40]
        b.close()
    if g.abortado:
        fila['abortado'] = g.abortado
    return fila


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--variante', choices=['antes', 'teselas'], required=True)
    ap.add_argument('--plataforma', choices=['escritorio', 'movil'], default='escritorio')
    ap.add_argument('--salida', required=True)
    ap.add_argument('--recorrido', action='store_true')
    ap.add_argument('--salir', action='store_true')
    ap.add_argument('--noche', action='store_true')
    ap.add_argument('--puerto', type=int, default=4263)
    ap.add_argument('--min-mb', type=int, default=2800)
    a = ap.parse_args()
    a.base = f'http://127.0.0.1:{a.puerto}'
    cfg = json.loads((RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    srv = t40.servir(Path(a.dist), a.puerto)
    with sync_playwright() as p:
        if not esperar_memoria(a.min_mb, 1800):
            sys.exit(2)
        f = correr(a, p, cfg)
    srv.shutdown()
    Path(a.salida).write_text(json.dumps(f, ensure_ascii=False, indent=1), encoding='utf-8')
    r = f['red_primera_visita']
    log(f"{a.variante} {a.plataforma}: completo {f['reloj_completo_s']} s, /data/+teselas {r['datos_y_teselas_MB']} MB, total {r['total']['MB']} MB, "
        f"CPU {f['cpu_vista_inicial']['TaskDuration']:.1f} s, montón {f['heap_tras_gc_mb']} MB, pico {f['pico_chromium_mb']} MB")


if __name__ == '__main__':
    main()
