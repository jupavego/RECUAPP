"""T41 · Mapa 3D por teselas frente a hoy: bytes, CPU del hilo principal, memoria, capturas, año y clic.

Una corrida = un navegador nuevo, perfil vacío, compilación de producción servida en 127.0.0.1 (el servidor de T40, con
gzip para lo que el sitio comprime, .glb incluido: en producción llegan con brotli). Variantes:
  hoy      /mapa3d?perf
  teselas  /mapa3d?perf&tiles=1
Para cada una:
- Carga (`?perf` de T40): etapas, «listo» y «completo»; con teselas, además cuándo la cola del cargador queda vacía.
- CPU del hilo principal (CDP Performance.getMetrics: TaskDuration y ScriptDuration) hasta «completo» y hasta que las
  teselas de la vista inicial terminan; montón JS tras recolectar; pico de los procesos de Chromium.
- Red: bytes por la red (los que el servidor manda: gzip donde aplica) de /data/ y de las teselas, hasta la vista inicial.
- Vista inicial: triángulos y llamadas del renderizador; con teselas, lo que dibujan las teselas.
- Capturas en modo foto de las vistas fijas (camaras.json: 3d-01 general, 3d-02 parque, 3d-04 peaje, 3d-05 cantera) más
  3d-08 calle del parque, y la vista inicial tal cual; con --noche, otra carga con ?hora=noche para 3d-07.
- Con teselas: el año (2018 y 2050: qué construcciones dibujan las teselas frente a las que pide el catastro de ese año)
  y el clic (la construcción bajo el centro de la pantalla en el parque cae dentro de su huella del catastro).

Por la cola de TRADINGBOT, un navegador a la vez (ver C:/Users/jo/.claude/CLAUDE.md):
    <venv de T25>/python.exe -I medir_t41.py --dist dist/recuapp/browser --variante hoy --salida hoy.json
    <venv de T25>/python.exe -I medir_t41.py --dist dist/recuapp/browser --variante teselas --salida teselas.json
"""
import argparse, base64, importlib.util, json, sys, time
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
# en producción (Cloudflare + Vercel) los .glb también llegan con brotli (comprobado el 2026-12-16 con las teselas de T50)
t40.COMPRIMIBLE = t40.COMPRIMIBLE + ('.glb',)
log = lambda *x: print('[t41]', *x, flush=True)
VISTAS = ['3d-01-general', '3d-02-parque-catedral', '3d-04-peaje-trapiche', '3d-05-cantera', '3d-08-calle-parque']

TESELAS_QUIETAS = """() => { const c = window.__mapa3d, t = c && c.capaTeselas3d && c.capaTeselas3d.tiles;
  if (!t) return true; const s = t.stats; return s.downloading === 0 && s.parsing === 0 && s.queued === 0; }"""
CIFRAS = """() => { const c = window.__mapa3d; const k = c.capaTeselas3d.medirCarga(); const i = c.renderer.info;
  return { teselas: k, render: { llamadas: i.render.calls, triangulos: i.render.triangles, geometrias: i.memory.geometries, texturas: i.memory.textures } }; }"""
RENDER = """() => { const c = window.__mapa3d; c.renderer.render(c.escena, c.camara); const i = c.renderer.info;
  return { llamadas: i.render.calls, triangulos: i.render.triangles, geometrias: i.memory.geometries }; }"""
FOTO = """(si) => { const c = window.__mapa3d; if (c.modoFoto() !== si) c.alternarFoto(); return c.modoFoto(); }"""
# construcciones que dibujan las teselas cargadas (por su rasgo) y las que el catastro pide en el año
ANIO = """async (anio) => { const c = window.__mapa3d; c.cambiarAnio(anio); await new Promise(r => setTimeout(r, 1500));
  const pide = new Set(c.capaEdificios.indicesParaAnio(anio)); const dib = new Set(); let mallas = 0;
  for (const m of c.capaTeselas3d.conRasgo) { mallas++; const f = m.userData.rasgos, idx = m.geometry.index.array, n = m.geometry.drawRange.count;
    for (let t = 0; t < Math.min(n, idx.length); t += 3) dib.add(f[idx[t]]); }
  let fuera = 0; for (const r of dib) if (!pide.has(r)) fuera++;
  return { anio, pide: pide.size, dibujadas: dib.size, dibujadasQueNoPide: fuera, mallas, cajas: [...c.cajasViv.values()].reduce((s, l) => s + l.length, 0) }; }"""
# clic: la construcción bajo el centro del lienzo (rasgo del vértice) y si el punto cae en su huella del catastro
CLIC = """() => { const c = window.__mapa3d, r = c.raycaster; let h = null, rayos = 0;
  // el primer punto de una rejilla alrededor del centro que cae sobre una construcción (el centro puede ser la plaza)
  for (let k = 0; k <= 8 && !h; k++) for (let a = 0; a < Math.max(1, 8 * k) && !h; a++) {
    const t = a / Math.max(1, 8 * k) * 2 * Math.PI; r.setFromCamera({ x: 0.06 * k * Math.cos(t), y: 0.06 * k * Math.sin(t) }, c.camara);
    rayos++; h = c.capaTeselas3d.edificioEnTeselas(r); }
  if (!h) return { rayos, acierto: null };
  const b = c.edificiosBase, ring = c.desdeDeltas(b.e[h.indice], b.k, 1), xs = ring.map(q => c.aX(q[0])), zs = ring.map(q => c.aZ(q[1]));
  let dentro = false; for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
    if ((zs[i] > h.punto.z) !== (zs[j] > h.punto.z) && h.punto.x < (xs[j] - xs[i]) * (h.punto.z - zs[i]) / (zs[j] - zs[i]) + xs[i]) dentro = !dentro; }
  const d = Math.min(...xs.map((x, i) => Math.hypot(x - h.punto.x, zs[i] - h.punto.z)));
  return { rayos, indice: h.indice, punto: [h.punto.x, h.punto.y, h.punto.z].map(v => +v.toFixed(1)), dentroDeLaHuella: dentro, distanciaAlContornoM: +d.toFixed(2), pisos: b.p?.[h.indice] ?? null }; }"""


def metricas(cdp):
    m = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    return {k: round(m.get(k, 0), 3) for k in ('TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'JSHeapUsedSize')}


def esperar_quietas(pg, maximo=240):
    t0, quieto = time.time(), 0
    while time.time() - t0 < maximo:
        pg.wait_for_timeout(500)
        quieto = quieto + 1 if pg.evaluate(TESELAS_QUIETAS) else 0
        if quieto >= 6:
            return round(time.time() - t0, 1)
    return None


# lo que flota sobre el lienzo (barra, panel de ?perf, avisos) se esconde para que la captura sea solo la escena
LIMPIAR = """() => { const lienzo = document.querySelector('app-mapa3d canvas'); let n = 0;
  for (const e of document.body.querySelectorAll('*')) { if (e === lienzo || e.contains(lienzo)) continue;
    const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'absolute') { e.style.visibility = 'hidden'; n++; } }
  return n; }"""


def captura(pg, carpeta, nombre):
    pg.evaluate(LIMPIAR)
    lienzo = pg.locator('app-mapa3d canvas').first
    ruta = carpeta / f'{nombre}.png'
    lienzo.screenshot(path=str(ruta))
    return ruta.name


def correr(a, p, variante, cfg, noche=False):
    consulta = '/mapa3d?perf' + ('&tiles=1' if variante == 'teselas' else '') + ('&hora=noche' if noche else '')
    fila = {'variante': variante, 'consulta': consulta}
    carpeta = Path(a.capturas)
    carpeta.mkdir(parents=True, exist_ok=True)
    with Guardian(1024) as g:
        b, pg = t40.nuevo(p, False, 1, gc=True)
        consola = []
        pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:300]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:300]}'))
        respuestas = t40.red(pg, False)
        cdp = pg.context.new_cdp_session(pg)
        cdp.send('Performance.enable', {'timeDomain': 'threadTicks'})
        t0 = time.time()
        pg.goto(a.base + consulta, wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function(t40.ESPERAR, timeout=1_500_000, polling=250)
        fila['reloj_completo_s'] = round(time.time() - t0, 1)
        fila['cpu_completo'] = metricas(cdp)
        fila['teselas_quietas_s'] = esperar_quietas(pg)
        fila['reloj_vista_inicial_s'] = round(time.time() - t0, 1)
        fila['cpu_vista_inicial'] = metricas(cdp)
        fila['carga'] = pg.evaluate('() => window.__cargaMapa3d')
        fila['camara_inicial'] = pg.evaluate(t40.CAMARA)
        fila['render_inicial'] = pg.evaluate(RENDER)
        if variante == 'teselas':
            fila['teselas_inicial'] = pg.evaluate(CIFRAS)
        fila['respuestas_inicial'] = respuestas()
        # lo que sigue armándose por lotes tras «completo» (fachadas, en hoy): se espera a que las geometrías dejen de cambiar
        quieto, ultimo, t1 = 0, None, time.time()
        while time.time() - t1 < 120 and quieto < 5:
            pg.wait_for_timeout(1000)
            n = pg.evaluate("() => window.__mapa3d.renderer.info.memory.geometries")
            quieto = quieto + 1 if n == ultimo else 0
            ultimo = n
        fila['reloj_estable_s'] = round(time.time() - t0, 1)
        fila['cpu_estable'] = metricas(cdp)
        fila['heap_tras_gc_mb'] = pg.evaluate(t40.HEAP_GC)
        fila['pico_chromium_mb'] = round(g.pico_mb)
        fila['capturas'] = {}
        sufijo = '-noche' if noche else ''
        pg.evaluate(FOTO, True)
        if not noche:
            pg.wait_for_timeout(2000)
            fila['capturas']['inicial'] = captura(pg, carpeta, f'{variante}-inicial')
        vistas = {v['id']: v for v in cfg['vistas_3d']}
        for vid in (['3d-07-noche-cabecera'] if noche else VISTAS):
            v = vistas[vid]
            pg.evaluate(t40.FIJAR, v['camara'])
            pg.wait_for_timeout(1500)
            q = esperar_quietas(pg, 120)
            pg.wait_for_timeout(cfg.get('espera_tras_camara_ms', 6000))
            fila['capturas'][vid + sufijo] = captura(pg, carpeta, f'{variante}-{vid}{sufijo}')
            fila.setdefault('render_vistas', {})[vid + sufijo] = pg.evaluate(RENDER)
            if variante == 'teselas':
                fila.setdefault('teselas_vistas', {})[vid + sufijo] = {**pg.evaluate(CIFRAS), 'espera_s': q}
            if vid == '3d-02-parque-catedral' and variante == 'teselas' and not noche:
                pg.evaluate(FOTO, False)
                fila['clic'] = pg.evaluate(CLIC)
                pg.evaluate(FOTO, True)
        if variante == 'teselas' and not noche:
            fila['anio'] = [pg.evaluate(ANIO, x) for x in (2018, 2050, 2025)]
        fila['respuestas_total'] = respuestas()
        fila['consola'] = consola[:40]
        b.close()
    if g.abortado:
        fila['abortado'] = g.abortado
    return fila


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--variante', choices=['hoy', 'teselas'], required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--capturas', default=str(AQUI / 'capturas' / 'png'))
    ap.add_argument('--noche', action='store_true')
    ap.add_argument('--puerto', type=int, default=4262)
    ap.add_argument('--min-mb', type=int, default=2800)
    a = ap.parse_args()
    a.base = f'http://127.0.0.1:{a.puerto}'
    cfg = json.loads((RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    srv = t40.servir(Path(a.dist), a.puerto)
    filas = []
    with sync_playwright() as p:
        for noche in ([False, True] if a.noche else [False]):
            if not esperar_memoria(a.min_mb, 1800):
                sys.exit(2)
            f = correr(a, p, a.variante, cfg, noche)
            filas.append(f)
            log(f"{a.variante}{' noche' if noche else ''}: completo {f['reloj_completo_s']} s, vista inicial {f['reloj_vista_inicial_s']} s, "
                f"CPU {f['cpu_vista_inicial']['TaskDuration']:.1f} s, montón tras GC {f['heap_tras_gc_mb']} MB, pico {f['pico_chromium_mb']} MB")
    srv.shutdown()
    Path(a.salida).write_text(json.dumps(filas, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
