"""T46 · Con las teselas nuevas (jardines y ríos horneados): año, noche y conducción. Escritorio, build por defecto.

Cada paso deja una captura en capturas/png/modos-*.png y cifras en modos.json: construcciones dibujadas contra las que pide el
catastro en el año, triángulos de jardines que se siguen dibujando (rasgo SIN_ANIO = 65535), ríos del agua con su tinte,
luz de la noche en el material del agua y las aceras, y la conducción (carro) sin errores de consola.
"""
import importlib.util, json, sys, time
from pathlib import Path
AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
spec = importlib.util.spec_from_file_location('medir_t46', AQUI / 'medir_t46.py')
t46 = importlib.util.module_from_spec(spec); spec.loader.exec_module(t46)
t40, t41 = t46.t40, t46.t41
from capturar import OCULTAR, Guardian, esperar_memoria  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

CIFRAS = """() => { const c = window.__mapa3d, T = c.capaTeselas3d; let jardines = 0, edif = new Set(), aguaMallas = 0, orilla = 0, luzAgua = null, luzAcera = null;
  for (const m of T.conRasgo) { const f = m.userData.rasgos, idx = m.geometry.index.array, n = Math.min(m.geometry.drawRange.count, idx.length);
    if (!f) continue; for (let t = 0; t < n; t += 3) { const r = f[idx[t]]; if (r === 65535) jardines++; else edif.add(r); } }
  c.escena.traverse(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    if (o.geometry.getAttribute('tinte')) { aguaMallas++; luzAgua = o.material.color.getHexString(); }
    if (o.material.vertexColors && o.material.isMeshBasicMaterial) { orilla++; luzAcera = o.material.color.getHexString(); } });
  const pide = new Set(c.capaEdificios.indicesParaAnio(c.anio())); let fuera = 0; for (const r of edif) if (!pide.has(r)) fuera++;
  return { anio: c.anio(), momento: c.momento(), edificiosDibujados: edif.size, edificiosQuePideElCatastro: pide.size, edificiosFueraDelAnio: fuera,
    triangulosDeJardinesDibujados: jardines, mallasDeAgua: aguaMallas, mallasBasicasConColorPorVertice: orilla, colorMaterialAgua: luzAgua, colorMaterialAceraOrilla: luzAcera,
    sinLuz: c.uSinLuz ? c.uSinLuz.value : null }; }"""
A_RIO = """() => { const c = window.__mapa3d; const r = [...c.rios.values()].find(x => /medell/i.test(x.nombre)) ?? [...c.rios.values()][0];
  const [lon, lat] = r.ancla, x = c.aX(lon), z = c.aZ(lat), y = c.alturaEn(lon, lat); c.vuelo = null;
  c.camara.position.set(x + 500, y + 350, z + 500); c.controles.target.set(x, y, z); c.controles.update(); return r.nombre; }"""

def main():
    sys.stdout.reconfigure(encoding='utf-8')
    dist = sys.argv[1] if len(sys.argv) > 1 else 'dist-hornear/browser'
    cfg = json.loads((RAIZ / 'scripts/linea_base/camaras.json').read_text(encoding='utf-8'))
    vistas = {v['id']: v for v in cfg['vistas_3d']}
    srv = t40.servir(Path(dist), 4287)
    carpeta = AQUI / 'capturas' / 'png'; carpeta.mkdir(parents=True, exist_ok=True)
    out, consola = {}, []
    with sync_playwright() as p, Guardian(1024) as g:
        if not esperar_memoria(2000, 1800): sys.exit(2)
        b, pg = t40.nuevo(p, False, 1, gc=True)
        pg.on('console', lambda m: consola.append(f'[{m.type}] {m.text[:240]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: consola.append(f'[pageerror] {str(e)[:240]}'))
        pg.goto('http://127.0.0.1:4287/mapa3d?perf', wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function(t40.ESPERAR, timeout=900000, polling=1000)
        t41.esperar_quietas(pg, 300)
        def vista(vid, nombre):
            pg.evaluate(t40.FIJAR, vistas[vid]['camara']); pg.wait_for_timeout(1500); t41.esperar_quietas(pg, 120); pg.wait_for_timeout(5000)
            t41.captura(pg, carpeta, nombre)
        pg.evaluate(t41.FOTO, True)
        vista('3d-02-parque-catedral', 'modos-dia-2025-parque')
        out['dia'] = pg.evaluate(CIFRAS)
        pg.evaluate("() => window.__mapa3d.cambiarAnio(2018)"); pg.wait_for_timeout(3000); t41.esperar_quietas(pg, 60)
        t41.captura(pg, carpeta, 'modos-anio-2018-parque'); out['anio_2018'] = pg.evaluate(CIFRAS)
        pg.evaluate("() => window.__mapa3d.cambiarAnio(2050)"); pg.wait_for_timeout(3000); t41.esperar_quietas(pg, 60)
        t41.captura(pg, carpeta, 'modos-anio-2050-parque'); out['anio_2050'] = pg.evaluate(CIFRAS)
        pg.evaluate("() => window.__mapa3d.cambiarAnio(2025)"); pg.wait_for_timeout(2000)
        out['rio_dia'] = pg.evaluate(A_RIO); pg.wait_for_timeout(1500); t41.esperar_quietas(pg, 120); pg.wait_for_timeout(4000)
        t41.captura(pg, carpeta, 'modos-dia-rio')
        for _ in range(4):
            if pg.evaluate("() => window.__mapa3d.momento()") == 'noche': break
            pg.evaluate("() => window.__mapa3d.cambiarMomento()"); pg.wait_for_timeout(2500)
        pg.wait_for_timeout(4000); t41.esperar_quietas(pg, 60)
        t41.captura(pg, carpeta, 'modos-noche-rio'); out['noche_rio'] = pg.evaluate(CIFRAS)
        vista('3d-02-parque-catedral', 'modos-noche-parque'); out['noche_parque'] = pg.evaluate(CIFRAS)
        pg.evaluate("() => window.__mapa3d.cambiarMomento()")   # vuelve hacia el día
        pg.wait_for_timeout(1500)
        pg.evaluate(t41.FOTO, False)
        pg.evaluate("() => { const c = window.__mapa3d; c.alternarConduccion('carro'); c.empezarEnCentro(); }"); pg.wait_for_timeout(8000)
        out['conduccion'] = pg.evaluate("() => ({ conduciendo: window.__mapa3d.conduciendo() })")
        t41.captura(pg, carpeta, 'modos-conduccion'); out['conduccion_cifras'] = pg.evaluate(CIFRAS)
        pg.evaluate("() => window.__mapa3d.alternarConduccion('carro')"); pg.wait_for_timeout(1500)
        out['consola'] = consola[:40]
        b.close()
    srv.shutdown()
    (AQUI / 'modos.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(out, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
