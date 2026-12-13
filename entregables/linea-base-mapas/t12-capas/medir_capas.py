"""T12: costo por capa del mapa 3D en la vista general (3d-01) y en una vista cercana (3d-08).

Abre /mapa3d?capas en Chromium sin interfaz (las mismas opciones que scripts/linea_base/capturar.py), espera a que la
escena termine, fija la cámara de cada vista y llama a `resumenCapas(false)` del componente: mallas, triángulos y
llamadas de dibujo por grupo de capa (cargado y lo que la cámara dibuja ahora) y memoria de geometría. Revisa además que
ningún objeto quede suelto en la raíz de la escena ni ninguna malla sin nombre, y guarda lo que la app imprimió en la
consola con `?capas`.

Necesita una compilación de desarrollo (usa `ng.getComponent`) servida aparte. Por la cola de TRADINGBOT:

    python -m eim.operation.jobs ... submit --name recuapp-t12-capas --cwd <worktree> --min-ram-mb 3500 -- \
      <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t12-capas/medir_capas.py \
      --url http://localhost:<puerto> --salida entregables/linea-base-mapas/t12-capas/capas.json
"""
import argparse, json, sys, time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
from capturar import FIJAR_3D, LISTO_3D, OCULTAR, Guardian, navegador, pagina_nueva  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

VISTAS = ['3d-01-general', '3d-08-calle-parque']
BOTONES = [
    ('Redes de servicios', 'c.alternarRedes();'),
    ('Barrios', 'c.alternarBarrios();'),
    ('Tráfico estimado', 'c.alternarFlujo();'),
    ('Ríos y quebradas (sistema hídrico)', 'c.alternarSistemaHidrico();'),
    ('Pines de la primera categoría de la leyenda', 'c.alternarCapa(c.leyenda[0].id);'),
    ('Subterráneo', 'c.alternarSubterraneo();'),
]

REVISAR = """() => { const c = ng.getComponent(document.querySelector('app-mapa3d'));
  const sueltos = c.escena.children.filter(o => !(o.isGroup && c.gruposCapa.get(o.name) === o)).map(o => o.type + ':' + (o.name || '-'));
  let sinNombre = 0, total = 0; const porCapa = {};
  c.escena.traverse(o => { if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return; total++;
    if (!o.name) { sinNombre++; let p = o; while (p.parent && p.parent !== c.escena) p = p.parent; const k = o.type + ' en ' + p.name; porCapa[k] = (porCapa[k] ?? 0) + 1; } });
  const nombres = {}; c.escena.traverse(o => { if (o.name && (o.isMesh || o.isLine || o.isPoints || o.isSprite)) nombres[o.name] = (nombres[o.name] ?? 0) + 1; });
  return { grupos: [...c.gruposCapa.keys()], sueltos, renderizables: total, sinNombre, sinNombrePorCapa: porCapa, nombres }; }"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', required=True)
    ap.add_argument('--salida', required=True)
    a = ap.parse_args()
    cfg = json.loads((RAIZ / 'scripts' / 'linea_base' / 'camaras.json').read_text(encoding='utf-8'))
    vistas = {v['id']: v for v in cfg['vistas_3d']}
    res = {'fecha': time.strftime('%Y-%m-%d %H:%M'), 'url': a.url, 'vistas': {}}
    consola = []
    with Guardian(1024) as g, sync_playwright() as p:
        b = navegador(p)
        pg = pagina_nueva(b, {'ancho': 1600, 'alto': 900}, 1)
        pg.on('console', lambda m: consola.append(m.text) if '[capas]' in m.text or m.type == 'table' else None)
        pg.goto(a.url.rstrip('/') + '/mapa3d?capas', wait_until='domcontentloaded')
        pg.add_style_tag(content=OCULTAR)
        pg.wait_for_function(LISTO_3D, timeout=900_000, polling=500)
        pg.wait_for_timeout(8000)          # el resumen automático de ?capas sale 3 s después de construida la escena
        res['revision'] = pg.evaluate(REVISAR)
        for vid in VISTAS:
            v = vistas[vid]
            pg.evaluate(FIJAR_3D, {'foto': v.get('foto', True), 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
            pg.wait_for_timeout(6000)
            info = pg.evaluate("() => { const c = ng.getComponent(document.querySelector('app-mapa3d')); const i = c.renderer.info;"
                               " const capas = c.resumenCapas(false);"
                               " return { capas, llamadas: capas.reduce((s, x) => s + x.llamadasAhora, 0), triangulos: capas.reduce((s, x) => s + x.trisAhora, 0),"
                               " geometrias: i.memory.geometries, texturas: i.memory.textures }; }")
            res['vistas'][vid] = info
            print(f"[capas] {vid}: {info['llamadas']} llamadas, {info['triangulos'] / 1e6:.2f} M triángulos dibujados ahora (estimado)", flush=True)
        # barra de capas: cada botón debe encender su capa y, al volver a tocarlo, dejarla como estaba
        v = vistas['3d-01-general']
        pg.evaluate(FIJAR_3D, {'foto': False, 'posicion': v['camara']['posicion'], 'objetivo': v['camara']['objetivo']})
        pg.wait_for_timeout(4000)
        foto = lambda: {f['capa']: [round(f['trisAhora']), f['llamadasAhora']] for f in pg.evaluate(
            "() => ng.getComponent(document.querySelector('app-mapa3d')).resumenCapas(false)")}
        res['barra'] = []
        for nombre, js in BOTONES:
            base = foto()
            pg.evaluate(f"() => {{ const c = ng.getComponent(document.querySelector('app-mapa3d')); {js} }}")
            pg.wait_for_timeout(8000)          # barrios, tráfico y redes se descargan al primer toque
            encendido = foto()
            pg.evaluate(f"() => {{ const c = ng.getComponent(document.querySelector('app-mapa3d')); {js} }}")
            pg.wait_for_timeout(3000)
            apagado = foto()
            cambio = {k: [base.get(k), encendido.get(k)] for k in set(base) | set(encendido) if base.get(k) != encendido.get(k)}
            vuelve = {k: [base.get(k), apagado.get(k)] for k in set(base) | set(apagado) if base.get(k) != apagado.get(k)}
            res['barra'].append({'boton': nombre, 'al_encender': cambio, 'tras_apagar_difiere': vuelve})
            print(f"[barra] {nombre}: enciende {sorted(cambio)}; al apagar queda distinto: {sorted(vuelve) or 'nada'}", flush=True)
        b.close()
    res['consola'] = consola
    res['pico_chromium_mb'] = round(g.pico_mb)
    Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    r = res['revision']
    print(f"[capas] {len(r['grupos'])} grupos; sueltos en la raíz: {r['sueltos']}; sin nombre: {r['sinNombre']} de {r['renderizables']} {r['sinNombrePorCapa']}", flush=True)
    print(f"[capas] consola: {len(consola)} mensajes; pico Chromium {g.pico_mb:.0f} MB -> {a.salida}", flush=True)


if __name__ == '__main__':
    main()
