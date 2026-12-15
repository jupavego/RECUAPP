"""T40 · Reparte la traza de Chrome de una carga del mapa 3D (medir_t40.py --modo traza) por etapa y por capa.

Por cada tarea de primer nivel del hilo principal (RunTask) se mira qué tiene dentro:
  - `FireAnimationFrame`             → **dibujo** (el bucle de requestAnimationFrame: actualizar y renderizar)
  - `XHRLoad` / `XHRReadyStateChange` → **lectura** de esa dirección (HttpClient: JSON.parse y la conversión en el pipe)
  - `FireIdleCallback`               → **ratos libres** (nubes volumétricas y lo que espera a que no haya nada)
  - decodificar imágenes             → **lectura** (imagen)
  - lo demás (temporizadores, promesas, mensajes) → **armado** (cálculo de geometría y escena)
Los lotes de fachadas y cercas (`window.__sumasMapa3d`, tramos exactos) se restan del armado de la etapa en que caen y se
cuentan aparte. **Libre** = tiempo de pared de la etapa en que el hilo principal no hace nada: espera red, el hilo de
calzada o la GPU (compilar sombreadores con KHR_parallel_shader_compile).

Uso: python -I analizar_t40.py <medicion.json> [--vuelta 1]  →  escribe <medicion>-analisis.json
"""
import argparse, bisect, json, re, sys
from collections import defaultdict
from pathlib import Path

TOP = {'RunTask', 'ThreadControllerImpl::RunTask', 'ThreadPool_RunTask'}
GC = re.compile(r'^(MinorGC|MajorGC|V8\.GC_|BlinkGC\.AtomicPhase|ScavengeGC|V8\.GCFinalizeMC|V8\.GCScavenger|V8\.GCCompactor)')
IMAGEN = {'Decode Image', 'ImageDecodeTask', 'Decode LazyPixelRef'}


def cargar_traza(ruta):
    d = json.loads(Path(ruta).read_text(encoding='utf-8'))
    return d['traceEvents'] if isinstance(d, dict) else d


def hilos(ev):
    nombres = {}
    for e in ev:
        if e.get('ph') == 'M' and e.get('name') == 'thread_name':
            nombres[(e['pid'], e['tid'])] = e['args'].get('name', '')
    return nombres


def tareas(ev, pid, tid):
    """Tareas de primer nivel del hilo, con su clase y la dirección de XHR si la hay."""
    xs = [e for e in ev if e.get('pid') == pid and e.get('tid') == tid and e.get('ph') == 'X' and 'dur' in e]
    xs.sort(key=lambda e: (e['ts'], -e['dur']))
    top, hijos = [], []
    fin = -1
    for e in xs:
        if e['name'] in TOP and e['ts'] >= fin:
            top.append({'ts': e['ts'], 'dur': e['dur'], 'nombres': set(), 'url': None, 'gc': 0.0, 'img': 0.0})
            fin = e['ts'] + e['dur']
        elif top and e['ts'] < fin:
            t = top[-1]
            t['nombres'].add(e['name'])
            if e['name'] in ('XHRLoad', 'XHRReadyStateChange') and not t['url']:
                t['url'] = (e.get('args', {}).get('data') or {}).get('url')
            if GC.match(e['name']):
                t['gc'] += e['dur']
            if e['name'] in IMAGEN:
                t['img'] += e['dur']
    for t in top:
        n = t['nombres']
        t['clase'] = ('dibujo' if 'FireAnimationFrame' in n else 'lectura' if t['url'] else
                      'ratos libres' if 'FireIdleCallback' in n else
                      'arranque' if n & {'ParseHTML', 'EvaluateScript'} and not n & {'TimerFire', 'FunctionCall'} else 'armado')
        t['img'] = min(t['img'], t['dur'])
        del t['nombres']
    return top


def solape(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0))


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('medicion')
    ap.add_argument('--vuelta', type=int, default=1)
    a = ap.parse_args()
    med = json.loads(Path(a.medicion).read_text(encoding='utf-8'))
    c = med['corridas'][a.vuelta - 1]
    carga, sumas = c['carga'], c.get('sumas', {})
    ev = cargar_traza(Path(a.medicion).with_name(c['traza']))
    th = hilos(ev)
    marca = [e for e in ev if e.get('name') == 'mapa3d:inicio' and 'user_timing' in e.get('cat', '')]
    if not marca:
        sys.exit('no está la marca mapa3d:inicio en la traza')
    m = marca[-1]
    pid, tid = m['pid'], m['tid']
    if th.get((pid, tid)) != 'CrRendererMain':
        tid = next(t for (p, t), n in th.items() if p == pid and n == 'CrRendererMain')
    t0 = m['ts']                            # µs de la traza en mapa3d:inicio
    a_ts = lambda ms: t0 + (ms - carga['inicio']) * 1000     # ms de performance.now() → µs de la traza

    top = tareas(ev, pid, tid)
    # lotes: tramos en ms de performance.now()
    lotes = []
    for nombre, s in sumas.items():
        tr = s.get('tramos', [])
        lotes += [(a_ts(tr[i]), a_ts(tr[i + 1]), nombre) for i in range(0, len(tr), 2)]
    lotes.sort()

    ts_datos = a_ts(carga['datos'])

    def repartir(i0, i1):
        r = defaultdict(float)
        for t in top:
            ov = solape(t['ts'], t['ts'] + t['dur'], i0, i1)
            if ov <= 0:
                continue
            clase = t['clase']
            frac = ov / t['dur'] if t['dur'] else 0
            if t['img']:                          # decodificar imágenes (al subir texturas o leer píxeles): aparte
                r['decodificar imagen'] += t['img'] * frac / 1000
                ov -= t['img'] * frac
            if clase == 'lectura':
                # el último XHR en llegar dispara forkJoin y, en su mismo manejador, la construcción hasta el primer await:
                # solo es lectura lo que pasa antes de la marca «datos»
                lect = solape(t['ts'], min(t['ts'] + t['dur'], ts_datos), i0, i1) * (ov / (ov + t['img'] * frac) if ov + t['img'] * frac else 0)
                r['lectura'] += lect / 1000
                ov -= lect
                clase = 'armado'
            if clase == 'armado' and lotes:
                k = bisect.bisect_left(lotes, (t['ts'] - 60_000_000,))
                for l0, l1, nom in lotes[max(0, k - 2):]:
                    if l0 > t['ts'] + t['dur']:
                        break
                    o = solape(l0, l1, max(t['ts'], i0), min(t['ts'] + t['dur'], i1))
                    if o > 0:
                        r[nom] += o / 1000
                        ov -= o
                ov = max(ov, 0)
            r[clase] += ov / 1000
            r['gc (dentro de lo anterior)'] += t['gc'] * (ov / t['dur'] if t['dur'] else 0) / 1000
        ocupado = sum(v for k, v in r.items() if not k.startswith('gc'))
        r['libre'] = max(0.0, (i1 - i0) / 1000 - ocupado)
        return {k: round(v, 1) for k, v in r.items()}

    etapas = []
    for e in carga['etapas']:
        if e['nombre'].startswith('primer'):
            continue
        i0, i1 = a_ts(e['desde']), a_ts(e['desde'] + e['ms'])
        etapas.append({'etapa': e['nombre'], 'desde_s': round((e['desde'] - carga['inicio']) / 1000, 2),
                       'pared_ms': round(e['ms'], 1), **repartir(i0, i1)})
    fin_traza = max(t['ts'] + t['dur'] for t in top)
    nav = [e for e in ev if e.get('name') in ('navigationStart', 'NavigationStart') and e.get('pid') == pid]
    ts_nav = min((e['ts'] for e in nav), default=a_ts(0))
    tramos = {
        'antes de entrar al mapa (abrir la página, Angular, portada)': (ts_nav, t0),
        'entrar al mapa → listo': (t0, a_ts(carga['listo'])),
        'listo → completo': (a_ts(carga['listo']), a_ts(carga['completo'])),
        'completo → fin de los lotes (+3 s)': (a_ts(carga['completo']), fin_traza),
    }
    totales = {k: {'pared_ms': round((v[1] - v[0]) / 1000, 1), **repartir(*v)} for k, v in tramos.items()}

    # lectura por dirección, en toda la traza
    lectura = defaultdict(lambda: {'ms': 0.0, 'veces': 0})
    for t in top:
        if t['clase'] == 'lectura':
            u = re.sub(r'^https?://[^/]+/', '', t['url']).split('?')[0]
            lectura[u]['ms'] += max(0, min(t['ts'] + t['dur'], ts_datos) - t['ts']) / 1000
            lectura[u]['veces'] += 1
    lectura = {k: {'ms': round(v['ms'], 1), 'veces': v['veces']} for k, v in sorted(lectura.items(), key=lambda x: -x[1]['ms'])}

    # otros hilos del mismo proceso (calzada) y el hilo principal de la GPU
    otros = {}
    for (p, t), n in th.items():
        if (p == pid and n.startswith('DedicatedWorker')) or n == 'CrGpuMain':
            ts_ = [e for e in ev if e.get('pid') == p and e.get('tid') == t and e.get('ph') == 'X' and e.get('name') in TOP]
            if not ts_:
                continue
            dentro = lambda i0, i1: round(sum(solape(e['ts'], e['ts'] + e['dur'], i0, i1) for e in ts_) / 1000, 1)
            otros[f'{n} ({p}:{t})'] = {k: dentro(*v) for k, v in tramos.items()}

    res = {'medicion': Path(a.medicion).name, 'vuelta': a.vuelta, 'plataforma': med['plataforma'],
           'carga_s': {k: round(carga[k] / 1000, 2) for k in ('inicio', 'primerCuadro', 'listo', 'completo')},
           'tramos': totales, 'etapas': etapas, 'lectura_por_archivo': lectura, 'otros_hilos': otros,
           'lotes': {k: {'ms': round(v['ms'], 1), 'veces': v['veces'], 'desde_s': round((v['primera'] - carga['inicio']) / 1000, 2),
                         'hasta_s': round((v['ultima'] - carga['inicio']) / 1000, 2)} for k, v in sumas.items()}}
    salida = Path(a.medicion).with_name(Path(a.medicion).stem + f'-analisis-{a.vuelta}.json')
    salida.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    for k, v in totales.items():
        print(f'{k}: {v}')
    print('-> ', salida)


if __name__ == '__main__':
    main()
