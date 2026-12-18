"""T45 · A/B limpio. A = main (8744cf1d) · B = main + solo los cambios de T45 sin teselas (ortofoto y portada en AVIF, inicio, generador).
Lee ab/{A,B}-<cfg>.json (corridas de medir_rendimiento.py, 3 por configuración) y escribe ab/comparacion.md y comparacion-ab.json.
Mediana de las corridas; «rango» = min–max de B para decir si la diferencia cae dentro del ruido (CPU ajena incluida)."""
import json, statistics as st
from pathlib import Path
AQUI = Path(__file__).resolve().parent / 'ab'
CLAVES = ['descarga_total_MB', 'peticiones', 'primer_cuadro_s', 'listo_s', 'completo_s', 'cpu_hilo_s', 'tarea_mas_larga_ms', 'tbt_s', 'tareas_mayores_1s',
          'heap_tras_gc_mb', 'heap_pico_mb', 'acuse_toque_p50_ms', 'acuse_toque_p90_ms', 'retraso_toque_p90_ms']
VISTAS = ['01-general', '02-parque-catedral', '04-peaje-trapiche', '08-calle-parque']
def cargar(v, cfg):
    f = AQUI / f'{v}-{cfg}.json'
    return json.loads(f.read_text(encoding='utf-8')) if f.exists() else None
out, md = {}, ['| config | métrica | A (main) | B (+T45) | cambio | rango A | rango B |', '|---|---|---:|---:|---:|---|---|']
for cfg in ['escritorio-teselas', 'movil-teselas', 'escritorio-tiles0', 'movil-tiles0']:
    a, b = cargar('A', cfg), cargar('B', cfg)
    if not a or not b: md.append(f'| {cfg} | sin medir | | | | | |'); continue
    ma, mb = [r['metricas'] for r in a['corridas']], [r['metricas'] for r in b['corridas']]
    ca = st.median(r['entorno'].get('cpu_ajena_media', 0) if isinstance(r.get('entorno'), dict) else 0 for r in a['corridas'])
    cb = st.median(r['entorno'].get('cpu_ajena_media', 0) if isinstance(r.get('entorno'), dict) else 0 for r in b['corridas'])
    claves = CLAVES + [f'{v}.{k}' for v in VISTAS for k in ('triangulos', 'llamadas', 'geometrias')]
    out[cfg] = {'corridas': [len(ma), len(mb)], 'cpu_ajena_mediana': [ca, cb]}
    for k in claves:
        va, vb = [m[k] for m in ma if k in m], [m[k] for m in mb if k in m]
        if not va or not vb: continue
        x, y = st.median(va), st.median(vb)
        pct = (y - x) / x * 100 if x else 0
        out[cfg][k] = {'A': x, 'B': y, 'pct': round(pct, 2), 'rangoA': [min(va), max(va)], 'rangoB': [min(vb), max(vb)]}
        md.append(f'| {cfg} ({len(ma)}/{len(mb)} corr.) | {k} | {x:g} | {y:g} | {pct:+.1f} % | {min(va):g}–{max(va):g} | {min(vb):g}–{max(vb):g} |')
(AQUI / 'comparacion.md').write_text('\n'.join(md), encoding='utf-8')
Path(__file__).with_name('comparacion-ab.json').write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding='utf-8')
print('\n'.join(md))
