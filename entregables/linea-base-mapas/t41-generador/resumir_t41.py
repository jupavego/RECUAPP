"""T41 · Tablas del README desde hoy.json, teselas.json, horneado.json y capturas/diferencias.json → tablas.md.
    python -I resumir_t41.py
"""
import json, re, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
leer = lambda n: json.loads((AQUI / n).read_text(encoding='utf-8'))
mb = lambda b: f'{b / 1e6:.2f}'.replace('.', ',')
num = lambda v, d=1: f'{v:,.{d}f}'.replace(',', ' ').replace('.', ',').replace(' ', '.')


def red(rs):
    d = [r for r in rs if '/data/' in r['url'] and not r.get('fallo')]
    t = [r for r in d if '/teselas/' in r['url']]
    return {'data': sum(r.get('bytes', 0) for r in d), 'teselas': sum(r.get('bytes', 0) for r in t), 'peticiones': len(d),
            'peticiones_teselas': len(t), 'resto': {re.sub(r'.*/data/|\?.*', '', r['url']): r.get('bytes', 0) for r in d if '/teselas/' not in r['url']}}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    hoy, tes, h = leer('hoy.json'), leer('teselas.json'), leer('horneado.json')
    dia = lambda filas: next(f for f in filas if 'hora=noche' not in f['consulta'])
    H, T = dia(hoy), dia(tes)
    out = ['# Tablas de T41 (generadas por resumir_t41.py)', '']

    out += ['## Bytes del tileset por nivel', '', '| Nivel | Lado | Error geométrico | Teselas | MB | MB gzip | MB brotli | Triángulos (M, con instancias) | Árboles |',
            '|---|---:|---:|---:|---:|---:|---:|---:|---:|']
    gz = {}
    for a in h['archivos']:
        gz[a['nivel']] = gz.get(a['nivel'], 0) + a['gzip']
    for n in h['niveles']:
        if not n['teselas']:
            continue
        out.append(f"| {n['nivel']} | {n['lado']} m | {n['error']} | {n['teselas']} | {mb(n['bytes'])} | {mb(gz.get(n['nivel'], 0))} | {mb(n['brotli'])} | "
                   f"{num(n['triangulos'] / 1e6, 2)} | {n['instancias']} |")
    t = h['total']
    out.append(f"| **total** | | | {t['teselas']} | {mb(t['bytes'])} | {mb(sum(gz.values()))} | {mb(t['brotli'])} | | |")
    out.append('')

    rh, rt = red(H['respuestas_inicial']), red(T['respuestas_inicial'])
    out += ['## Vista inicial: bytes por la red (gzip del servidor local; en producción, brotli)', '',
            '| | hoy | teselas (?tiles=1) |', '|---|---:|---:|',
            f"| `/data/` en total (MB) | {mb(rh['data'])} | **{mb(rt['data'])}** |",
            f"| de ello, teselas (MB / peticiones) | — | {mb(rt['teselas'])} / {rt['peticiones_teselas']} |",
            f"| peticiones a `/data/` | {rh['peticiones']} | {rt['peticiones']} |", '']
    sobran = sorted(((k, v) for k, v in rh['resto'].items() if k not in rt['resto']), key=lambda x: -x[1])
    if sobran:
        out += ['Archivos que hoy se bajan y con teselas no: ' + ', '.join(f'`{k}` ({v / 1e3:.0f} KB)' for k, v in sobran), '']

    fila = lambda nombre, f: (f"| {nombre} | {num(f['reloj_completo_s'])} | {num(f['reloj_vista_inicial_s'])} | {num(f['cpu_completo']['TaskDuration'])} | "
                              f"{num(f['cpu_vista_inicial']['TaskDuration'])} | {num(f['cpu_estable']['TaskDuration'])} | {num(f['heap_tras_gc_mb'], 0)} | {f['pico_chromium_mb']} | "
                              f"{num(f['render_inicial']['triangulos'] / 1e6, 2)} | {f['render_inicial']['llamadas']} |")
    out += ['## CPU y memoria al cargar (escritorio 1600×900, perfil vacío, `?perf` de T40)', '',
            '| | «completo», s | vista inicial lista, s | CPU hilo principal hasta «completo», s | … hasta vista inicial, s | … hasta quieto, s | montón JS tras GC, MB | pico Chromium, MB | triángulos dibujados (M) | llamadas |',
            '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|', fila('hoy', H), fila('teselas', T)]
    for nombre, filas in (('hoy', hoy), ('teselas', tes)):
        for f in filas:
            if 'hora=noche' in f['consulta']:
                out.append(fila(f'{nombre}, de noche', f))
    out.append('')

    out += ['## Vistas fijas: lo que se dibuja', '', '| Vista | hoy: triángulos (M) / llamadas | teselas: triángulos (M) / llamadas | teselas cargadas (acumulado) |', '|---|---:|---:|---:|']
    for v, rhv in H.get('render_vistas', {}).items():
        rtv = T.get('render_vistas', {}).get(v)
        tv = (T.get('teselas_vistas') or {}).get(v, {}).get('teselas') or {}
        if rtv:
            out.append(f"| {v} | {num(rhv['triangulos'] / 1e6, 2)} / {rhv['llamadas']} | {num(rtv['triangulos'] / 1e6, 2)} / {rtv['llamadas']} | "
                       f"{tv.get('teselas', '—')} ({mb(tv.get('bytes', 0))} MB) |")
    out.append('')

    dif = AQUI / 'capturas' / 'diferencias.json'
    if dif.exists():
        out += ['## Capturas: diferencia por píxel (hoy frente a teselas)', '', '| Vista | diferencia media (0–255) | píxeles que cambian > 24 |', '|---|---:|---:|']
        for v, d in json.loads(dif.read_text(encoding='utf-8')).items():
            if 'error' in d:
                out.append(f'| {v} | {d["error"]} | |')
            else:
                out.append(f"| {v} | {num(d['diferencia_media'])} | {num(100 * d['pixeles_que_cambian'])} % |")
        out.append('')

    out += ['## Año y clic (teselas)', '']
    for a in T.get('anio', []):
        out.append(f"- {a['anio']}: el catastro del año pide {a['pide']} construcciones; las teselas cargadas dibujan {a['dibujadas']} "
                   f"({a['dibujadasQueNoPide']} que no tocan) en {a['mallas']} mallas; cajas de cámara y luces: {a['cajas']}.")
    c = T.get('clic')
    out.append(f'- Clic: {json.dumps(c, ensure_ascii=False)}')
    out.append('')
    (AQUI / 'tablas.md').write_text('\n'.join(out), encoding='utf-8')
    print('\n'.join(out))


if __name__ == '__main__':
    main()
