"""T30: junta las mediciones de esta carpeta en resumen.json (medianas, bytes por la red y cifras para comparar.html).

Bytes «comprimidos» = estimación de lo que viajaría desde Vercel/Cloudflare: los tipos de texto (js, css, html, json,
svg…) con gzip nivel 6 (lo que comprimen al vuelo; con brotli saldría algo menos), y el resto tal cual (jpg, png, .bin
de T9 que ya va comprimido por dentro, glb, pmtiles, woff2). El servidor local no comprime: por eso se estima.

    python -I entregables/linea-base-mapas/t30-final/resumir_t30.py
"""
import gzip, json, statistics, sys
from pathlib import Path
from urllib.parse import urlsplit

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
DIST = RAIZ / 'dist' / 'recuapp' / 'browser'
TEXTO = {'.js', '.mjs', '.css', '.html', '.json', '.geojson', '.svg', '.txt', '.webmanifest', '.xml', '.csv'}


def leer(n):
    p = AQUI / n
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else None


_cache = {}


def comprimido(ruta, crudo):
    f = DIST / ruta.lstrip('/')
    if f.is_dir() or not f.exists():
        f = DIST / 'index.html' if not Path(ruta).suffix else f
    if not f.exists():
        return crudo
    if f.suffix.lower() not in TEXTO:
        return f.stat().st_size
    if f not in _cache:
        _cache[f] = len(gzip.compress(f.read_bytes(), 6))
    return _cache[f]


def bytes_carga(corrida):
    tot = {'peticiones': 0, 'crudo': 0, 'comprimido': 0, 'data_peticiones': 0, 'data_crudo': 0, 'data_comprimido': 0,
           'externas': []}
    for r in corrida.get('respuestas', []):
        u = urlsplit(r['url'])
        if u.scheme not in ('http', 'https'):
            continue
        tot['peticiones'] += 1
        if u.hostname != '127.0.0.1':
            tot['externas'].append(u.hostname)
            continue
        c = comprimido(u.path, r['bytes'])
        tot['crudo'] += r['bytes']
        tot['comprimido'] += c
        if u.path.startswith('/data/'):
            tot['data_peticiones'] += 1
            tot['data_crudo'] += r['bytes']
            tot['data_comprimido'] += c
    tot['externas'] = sorted(set(tot['externas']))
    return tot


def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 2) if xs else None


def rango(xs):
    xs = [x for x in xs if x is not None]
    return [min(xs), max(xs)] if xs else None


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    res = {}
    for plat in ('escritorio', 'movil'):
        d = leer(f'carga-{plat}.json')
        if not d:
            continue
        buenas = [c for c in d['corridas'] if 'error' not in c]
        r = {'cargas': len(buenas), 'fallidas': len(d['corridas']) - len(buenas)}
        for k in ('primerCuadro', 'listo', 'completo', 'heap_pico_mb', 'heap_reposo_20s_mb', 'pico_chromium_mb'):
            r[k] = {'mediana': med([c.get(k) for c in buenas]), 'rango': rango([c.get(k) for c in buenas])}
        if buenas:
            r['red'] = bytes_carga(buenas[0])
        r['consola'] = sorted({m for c in d['corridas'] for m in c.get('consola', [])})
        if 'consola_sin_perf' in d:
            r['consola_sin_perf'] = d['consola_sin_perf']
        res[f'carga_{plat}'] = r
    for plat in ('escritorio', 'movil'):
        corr = [x for x in (leer(f'vistas-{plat}-{i}.json') for i in (1, 2)) if x]
        if not corr:
            continue
        r = {'corridas': len(corr), 'vistas': {}}
        for vid in corr[0]['vistas']:
            fs = [c['vistas'][vid] for c in corr if vid in c['vistas']]
            r['vistas'][vid] = {
                'triangulos_dibujados_M': med([f['trisAhora'] / 1e6 for f in fs]),
                'llamadas': med([f['llamadasAhora'] for f in fs]),
                'gpu_triangulos_M': med([f['cuadro']['gpuTriangulos'] / 1e6 for f in fs]),
                'gpu_llamadas': med([f['cuadro']['gpuLlamadas'] for f in fs]),
                'cuadro_ms': med([f['cuadro']['msMediana'] for f in fs]),
                'cuadro_ms_corridas': [f['cuadro']['msMediana'] for f in fs],
            }
        r['triangulos_cargados_M'] = med([c['vistas']['3d-01-general']['triangulosCargados'] / 1e6 for c in corr])
        r['geometria_MB'] = med([c['vistas']['3d-01-general']['geometriaMB'] for c in corr])
        r['heap_pico_MB'] = med([c['estado_final']['heapPicoMB'] for c in corr])
        r['heap_cargado_MB'] = med([c['estado']['heapMB'] for c in corr])
        r['heap_tras_gc_MB'] = med([c.get('heap_tras_gc_mb') for c in corr])
        r['pico_chromium_mb'] = med([c['pico_chromium_mb'] for c in corr])
        r['carga_s'] = {k: med([c['carga_s'].get(k) for c in corr]) for k in ('primerCuadro', 'listo', 'completo')}
        r['fps'] = {vid: {m: {'fps': med([c['fps'][vid][m]['fps'] for c in corr]),
                              'ms_mediana': med([c['fps'][vid][m]['msMediana'] for c in corr])}
                          for m in ('moviendo', 'reposo_25_35s')} for vid in corr[0]['fps']}
        r['estado'] = corr[0]['estado']
        r['errores'] = sorted({e for c in corr for e in c['errores']})
        res[f'vistas_{plat}'] = r
    for nombre in ('capturas-hoy', 'base-hoy'):
        m = leer(f'{nombre}/medidas.json')
        if not m or 'mapa3d' not in m:
            continue
        cs = [c for c in m['mapa3d']['cargas'] if 'error' not in c and 'omitida' not in c]
        res[f'frio_dev_{nombre}'] = {
            'cargas': len(cs),
            'escena_construida_s': {'mediana': med([c['segundos_hasta_escena_construida'] for c in cs]),
                                    'rango': rango([c['segundos_hasta_escena_construida'] for c in cs])},
            'ultima_descarga_s': med([c['segundos_hasta_ultima_descarga'] for c in cs]),
            'peticiones': med([c['peticiones'] for c in cs]),
            'bytes_MB': med([c['bytes'] / 1e6 for c in cs]),
            'peticiones_google': med([c['peticiones_google'] for c in cs]),
            'pico_chromium_mb': {'mediana': med([c['pico_chromium_mb'] for c in cs]),
                                 'max': max([c['pico_chromium_mb'] for c in cs] or [None])},
        }
        if 'mapa2d' in m:
            res[f'mapa2d_{nombre}'] = {k: m['mapa2d'].get(k) for k in ('segundos_desde_clic_hasta_mosaicos',
                                                                     'carga_inicial_del_mapa', 'sesion_completa')}
    mem = leer('memoria.json')
    if mem:
        res['memoria_f2'] = {k: mem[k] for k in ('reposo_mb', 'reposo_sin_gc_mb', 'reposo_chromium_mb', 'fuga_por_vuelta_mb',
                                                 'fuga_chromium_por_vuelta_mb', 'pico_chromium_mb')}
    cache = leer('cache.json')
    if cache:
        res['cache'] = {k: v for k, v in cache.items() if k not in ('registro', 'peticiones')}
    f = lambda x: f'{x:.1f}'.replace('.', ',')
    ce, fb, fh, ve = res.get('carga_escritorio'), res.get('frio_dev_base-hoy'), res.get('frio_dev_capturas-hoy'), res.get('vistas_escritorio')
    if ce and fb and fh and ve:
        res['cifras_portada'] = [
            {'nombre': 'primer cuadro (producción)', 'hoy': f(ce['primerCuadro']['mediana']) + ' s', 'antes': '22,3 s'},
            {'nombre': 'escena construida, misma franja', 'hoy': f(fh['escena_construida_s']['mediana']) + ' s',
             'antes': f(fb['escena_construida_s']['mediana']) + ' s'},
            {'nombre': 'triángulos, calle del parque', 'hoy': f(ve['vistas']['3d-08-calle-parque']['triangulos_dibujados_M']) + ' M',
             'antes': '14,0 M'},
            {'nombre': 'cuadros/s sin tocarlo', 'hoy': '10', 'antes': '30'},
            {'nombre': 'peticiones al volver', 'hoy': str(res.get('cache', {}).get('visitas', {}).get('segunda', {}).get('peticiones_data', '?')), 'antes': '29'},
        ]
    (AQUI / 'resumen.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(res, ensure_ascii=False, indent=1)[:12000])


if __name__ == '__main__':
    main()
