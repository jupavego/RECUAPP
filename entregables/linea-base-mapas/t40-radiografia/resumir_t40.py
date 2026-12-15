"""T40 · Junta las mediciones (medir_t40.py), los análisis de traza (analizar_t40.py) y los tamaños comprimidos
(comprimir.mjs → tamanos.json) en una tabla por capa y por vista. Escribe resumen.json y tablas.md en esta carpeta.

Uso: python -I resumir_t40.py
"""
import json, re, statistics, sys
from collections import defaultdict
from pathlib import Path

AQUI = Path(__file__).resolve().parent

# capa → (archivos de /data/ que la alimentan, etapas de ?perf, lotes, grupos de la escena)
CAPAS = [
    ('Terreno y ortofoto', r'relieve-|ortofoto-|cantera-|mapa/municipios|mapa/territorio',
     ['preparar (foto, cantera)', 'terreno (construir) y envío al hilo de calzada'], [], ['terreno', 'cantera', 'borde municipal']),
    ('Vías, calzada y aceras', r'vias-49|vias-meta|vias-estado|rasante-|calzada-',
     ['rasante', 'plazas (nivelar)', 'vías', 'estado vial', 'estructuras viales', 'puentes', 'calzada (espera del hilo y mallas)'], [],
     ['vías', 'calzada', 'aceras', 'franjas', 'estructuras viales', 'puentes', 'marcaciones']),
    ('Ríos y quebradas', r'cauces-', ['cauces'], [], ['ríos', 'halos de ríos']),
    ('Edificios y fachadas', r'catastro-ordenado|catastro-asentado|catastro-49',
     ['edificios: quitar industrias', 'edificios (tandas)'], ['fachadas (lotes)'], ['edificios', 'fachadas', 'luces del pueblo']),
    ('Árboles', r'(?!)', ['árboles de jardín (ubicar)', 'árboles de calle (ubicar)', 'vegetación'], [], ['árboles']),
    ('Jardines, parcelas, piscinas, canchas y cercas', r'jardines-|parcelas-|piscinas-|canchas-|cercas-',
     ['jardines', 'piscinas (y cercas: solo programar)', 'canchas', 'parcelas'], ['cercas (lotes)'],
     ['jardines', 'parcelas', 'piscinas', 'canchas', 'cercas']),
    ('Equipamientos y sitios', r'sitios-|equipamientos-catastro|mapa/puntos',
     ['equipamientos (ubicar)', 'equipamientos (modelos)', 'pines y balizas'], [], ['equipamientos', 'pines', 'auras']),
    ('Industrias', r'industrias-', ['industrias (ubicar)', 'industrias (modelos)'], [], ['industrias', 'humo']),
    ('Tráfico y gente', r'(?!)', ['tráfico'], [], ['tráfico', 'gente', 'vehículo']),
    ('Redes, tanques e infraestructura', r'tanques-|infraestructura-|instalaciones-agua', ['tanques', 'infraestructura e instalaciones de agua'], [],
     ['tanques', 'redes', 'redes de agua']),
    ('Señales', r'senales-', ['señales'], [], ['señalización']),
    ('Cielo, avión y pájaros', r'boeing-787', ['pájaros'], [], ['cielo', 'avión', 'pájaros']),
    ('Datos de fichas (población, plan)', r'poblacion|plan/', [], [], []),
]


def leer(n):
    p = AQUI / n
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else None


def med(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None


def capa_de_url(u):
    for nombre, rx, *_ in CAPAS:
        if re.search(rx, u):
            return nombre
    return None


def ruta(u):
    return re.sub(r'^https?://[^/]+/', '', u).split('?')[0]


def bytes_por_capa(corrida, tamanos):
    r = defaultdict(lambda: {'archivos': [], 'bytes': 0, 'gzip': 0, 'brotli': 0, 'transferidos': 0})
    vistos = set()
    for x in corrida['respuestas']:
        u = ruta(x['url'])
        if u in vistos or x.get('fallo'):
            continue
        vistos.add(u)
        capa = capa_de_url(u) if u.startswith('data/') else None
        if capa is None:
            capa = 'Datos de fichas (población, plan)' if u.startswith('data/') else (
                'Página: portada (fotos)' if u.startswith('img/') else 'Página: código, estilos y fuentes')
        t = tamanos.get(u) or {}
        f = r[capa]
        f['archivos'].append(u)
        f['bytes'] += t.get('bytes', x.get('decod', 0))
        f['gzip'] += t.get('gzip', x.get('bytes', 0))
        f['brotli'] += t.get('brotli', x.get('bytes', 0))
        f['transferidos'] += x.get('bytes', 0)
    return r


def descarga_por_capa(carga):
    """De la cronología de recursos de la página (?perf): desde que pide el primero hasta que llega el último."""
    r = {}
    for d in carga['descargas']:
        capa = capa_de_url(d['archivo'])
        if not capa:
            continue
        a, b = r.get(capa, (1e18, 0))
        r[capa] = (min(a, d['inicio']), max(b, d['fin']))
    return {k: {'desde_s': round(v[0] / 1000, 2), 'hasta_s': round(v[1] / 1000, 2)} for k, v in r.items()}


def tiempos_por_capa(analisis_lista):
    """Medianas de armado/dibujo/libre/gc de las etapas de cada capa + lotes + lectura de sus archivos."""
    r = {}
    for nombre, rx, etapas, lotes, _ in CAPAS:
        filas = []
        for an in analisis_lista:
            E = {e['etapa']: e for e in an['etapas']}
            f = defaultdict(float)
            for et in etapas:
                e = E.get(et)
                if not e:
                    continue
                f['pared'] += e['pared_ms']
                f['armado'] += e.get('armado', 0)
                f['dibujo'] += e.get('dibujo', 0)
                f['libre'] += e.get('libre', 0) + e.get('ratos libres', 0)
                f['gc'] += e.get('gc (dentro de lo anterior)', 0)
                f['otros lotes'] += e.get('fachadas (lotes)', 0) + e.get('cercas (lotes)', 0)
                f['imagen'] += e.get('decodificar imagen', 0)
            for l in lotes:
                f['lotes'] += an['lotes'].get(l, {}).get('ms', 0)
            f['lectura'] = sum(v['ms'] for u, v in an['lectura_por_archivo'].items() if re.search(rx, u))
            f['calculo'] = f['armado'] + f['lotes'] + f['lectura'] + f['imagen']
            filas.append(f)
        r[nombre] = {k: round(med([f[k] for f in filas]), 0) for k in
                     ('pared', 'armado', 'lotes', 'lectura', 'imagen', 'calculo', 'dibujo', 'libre', 'gc', 'otros lotes')} if filas else {}
    return r


def memoria_por_capa(corrida):
    et = [e for e in corrida['carga']['etapas'] if not e['nombre'].startswith('primer') and e.get('heapMB') is not None]
    delta, ant = {}, None
    for e in et:
        delta[e['nombre']] = round(e['heapMB'] - ant, 1) if ant is not None else e['heapMB']
        ant = e['heapMB']
    r = {nombre: round(sum(delta.get(x, 0) for x in etapas), 1) for nombre, _, etapas, *_ in CAPAS}
    r['(datos descargados y convertidos, al cerrar «descargas»)'] = delta.get('descargas')
    r['(montón al terminar las etapas)'] = ant
    return r, delta


def vistas_por_capa(corridas, vid):
    """Suma por capa (grupos de la escena) de la vista; mediana entre corridas."""
    r = {}
    for nombre, *_, grupos in CAPAS:
        filas = []
        for c in corridas:
            v = c.get('vistas', {}).get(vid)
            if not v:
                continue
            xs = [x for x in v['capas'] if x['capa'] in grupos]
            tris_ahora = sum(x['trisAhora'] for x in xs)
            sub3 = sum(x['trisAhora'] * (x['sub3px'] or 0) for x in xs)
            sub1 = sum(x['trisAhora'] * (x['sub1px'] or 0) for x in xs)
            filas.append({'triangulos': sum(x['triangulos'] for x in xs), 'trisAhora': tris_ahora,
                          'llamadas': sum(x['llamadasAhora'] for x in xs), 'sombra': sum(x['sombra'] for x in xs),
                          'geometriaMB': sum(x['geometriaMB'] for x in xs), 'texturasMB': sum(x['texturasMB'] for x in xs),
                          'sub3': sub3 / tris_ahora if tris_ahora else None, 'sub1': sub1 / tris_ahora if tris_ahora else None})
        if filas:
            r[nombre] = {k: med([f[k] for f in filas]) for k in filas[0]}
    otros = []
    for c in corridas[:1]:
        v = c.get('vistas', {}).get(vid)
        if v:
            todos = {g for *_, gs in CAPAS for g in gs}
            otros = [x for x in v['capas'] if x['capa'] not in todos]
    if otros:
        r['(otros grupos)'] = {'triangulos': sum(x['triangulos'] for x in otros), 'trisAhora': sum(x['trisAhora'] for x in otros),
                               'llamadas': sum(x['llamadasAhora'] for x in otros), 'sombra': 0,
                               'geometriaMB': sum(x['geometriaMB'] for x in otros), 'texturasMB': sum(x['texturasMB'] for x in otros),
                               'sub3': None, 'sub1': None, 'grupos': [x['capa'] for x in otros]}
    return r


def totales(simple, analisis):
    buenas = [c for c in simple['corridas'] if 'error' not in c] if simple else []
    t = {k: med([c['carga'][k] / 1000 for c in buenas]) for k in ('primerCuadro', 'listo', 'completo')} if buenas else {}
    t['heap_pico_mb'] = med([c['heap_pico_mb'] for c in buenas])
    t['heap_tras_gc_mb'] = med([c.get('heap_tras_gc_mb') for c in buenas])
    t['pico_chromium_mb'] = med([c['pico_chromium_mb'] for c in buenas])
    t['con_traza'] = {k: med([a['carga_s'][k] for a in analisis]) for k in ('primerCuadro', 'listo', 'completo')}
    tramo = 'entrar al mapa → listo'
    ks = set().union(*[a['tramos'][tramo].keys() for a in analisis])
    t['reparto_hasta_listo_ms'] = {k: med([a['tramos'][tramo].get(k, 0) for a in analisis]) for k in ks}
    t['reparto_tras_listo_ms'] = {k: med([a['tramos']['listo → completo'].get(k, 0) for a in analisis]) for k in
                                  set().union(*[a['tramos']['listo → completo'].keys() for a in analisis])}
    t['otros_hilos_hasta_listo_ms'] = {}
    for a in analisis:
        for h, v in a['otros_hilos'].items():
            t['otros_hilos_hasta_listo_ms'].setdefault(h.split(' (')[0], []).append(v[tramo])
    t['otros_hilos_hasta_listo_ms'] = {k: med(v) for k, v in t['otros_hilos_hasta_listo_ms'].items()}
    return t


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    tamanos = leer('tamanos.json') or {}
    res = {}
    for plat in ('escritorio', 'movil'):
        traza, simple, memoria = leer(f'{plat}-traza.json'), leer(f'{plat}-simple.json'), leer(f'{plat}-memoria.json')
        analisis = [leer(f'{plat}-traza-analisis-{i}.json') for i in (1, 2)]
        analisis = [a for a in analisis if a]
        corridas = [c for c in (traza['corridas'] if traza else []) + (simple['corridas'] if simple else []) if 'error' not in c]
        base = (simple or traza)['corridas'][0]
        mem, delta = memoria_por_capa(memoria['corridas'][0]) if memoria else ({}, {})
        res[plat] = {
            'totales': totales(simple, analisis),
            'bytes': bytes_por_capa(base, tamanos),
            'descarga': descarga_por_capa(base['carga']),
            'tiempos': tiempos_por_capa(analisis),
            'memoria_retenida_mb': mem, 'memoria_por_etapa_mb': delta,
            'vistas': {vid: vistas_por_capa(corridas, vid) for vid in ('inicial', '3d-01-general', '3d-02-parque-catedral')},
            'etapas_traza': analisis[0]['etapas'] if analisis else [],
            'lectura_por_archivo': analisis[0]['lectura_por_archivo'] if analisis else {},
        }
    (AQUI / 'resumen.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')

    # tablas en markdown (se pegan en el README)
    L = []
    f1 = lambda x: '—' if x is None else f'{x:,.1f}'.replace(',', ' ').replace('.', ',')
    f0 = lambda x: '—' if x is None else f'{x:,.0f}'.replace(',', '.')
    fm = lambda x: '—' if not x else f'{x / 1e6:.2f}'.replace('.', ',')
    fk = lambda b: '—' if not b else f'{b / 2 ** 10:,.0f}'.replace(',', '.')
    fp = lambda x: '—' if x is None else f'{100 * x:.0f} %'
    for plat in ('escritorio', 'movil'):
        R = res[plat]
        L.append(f'\n### {plat}\n')
        L.append('| Capa | KB brotli (sin comprimir) | Descarga, s (desde–hasta) | Lectura ms | Armado ms (+lotes) | Pared de sus etapas ms | de ello GC ms | Memoria retenida MB |')
        L.append('|---|---:|---:|---:|---:|---:|---:|---:|')
        for nombre, *_ in CAPAS:
            b = R['bytes'].get(nombre, {})
            d = R['descarga'].get(nombre)
            t = R['tiempos'].get(nombre, {})
            L.append(f"| {nombre} | {fk(b.get('brotli'))} ({fk(b.get('bytes'))}) | "
                     f"{'—' if not d else f'{d['desde_s']:.1f}–{d['hasta_s']:.1f}'.replace('.', ',')} | {f0(t.get('lectura'))} | "
                     f"{f0(t.get('armado'))}{'' if not t.get('lotes') else ' + ' + f0(t.get('lotes'))} | {f0(t.get('pared'))} | {f0(t.get('gc'))} | "
                     f"{f1(R['memoria_retenida_mb'].get(nombre))} |")
        for extra in ('Página: código, estilos y fuentes', 'Página: portada (fotos)'):
            b = R['bytes'].get(extra, {})
            L.append(f"| {extra} | {fk(b.get('brotli'))} ({fk(b.get('bytes'))}) | | | | | | |")
        for vid in ('inicial', '3d-02-parque-catedral'):
            V = R['vistas'][vid]
            L.append(f'\n**{plat} · vista {vid}**\n')
            L.append('| Capa | Triángulos cargados M | Dibujados M | Llamadas | Geometría MB | Texturas MB | Dibujado < 3 px |')
            L.append('|---|---:|---:|---:|---:|---:|---:|')
            for nombre in [n for n, *_ in CAPAS] + ['(otros grupos)']:
                v = V.get(nombre)
                if not v or not (v['triangulos'] or v['llamadas'] or v['texturasMB']):
                    continue
                L.append(f"| {nombre} | {fm(v['triangulos'])} | {fm(v['trisAhora'])} | {f0(v['llamadas'])} | {f1(v['geometriaMB'])} | "
                         f"{f1(v['texturasMB'])} | {fp(v['sub3'])} |")
    (AQUI / 'tablas.md').write_text('\n'.join(L), encoding='utf-8')
    print('\n'.join(L))
    for plat in res:
        print(plat, json.dumps(res[plat]['totales'], ensure_ascii=False))


if __name__ == '__main__':
    main()
