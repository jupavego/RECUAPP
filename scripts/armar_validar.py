"""T32 · Validadores de cada paso de scripts/armar_municipio.py.

Cada validador recibe el municipio (scripts/municipio.py) y devuelve (metricas, errores, avisos):
  errores   algo que hace inservible la salida del paso: el orquestador se detiene y dice la causa
  avisos    algo que conviene mirar pero no impide seguir
  metricas  las cifras medidas (van al informe de validación)
Solo leen archivos ya escritos (nunca bajan ni escriben nada); se pueden correr sobre cualquier municipio ya generado:
    python -I scripts/armar_validar.py <DANE> [paso ...]

Los umbrales se calibraron con Girardota (datos publicados) y se dejaron con holgura; están arriba de cada función.
"""
import base64, hashlib, json, math, sys
from fnmatch import fnmatchcase
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio

RAIZ = municipio.RAIZ
DATOS = RAIZ / 'public/data/mapa3d'


def ruta(M, nombre):
    return DATOS / nombre.format(id=M.id)


def leer(M, nombre):
    p = ruta(M, nombre)
    if not p.exists():
        raise FileNotFoundError(f'falta {p.relative_to(RAIZ).as_posix()}')
    return json.loads(p.read_text(encoding='utf-8'))


# ── utilidades de decodificación (formato «primera pareja absoluta, el resto diferencias») ─────────────────

def decodificar_filas(filas, k, desde=1):
    """Lista de filas [..., x0, y0, dx, dy, ...] → (lon, lat) de todos los puntos juntos, y el índice de fila de cada punto."""
    lon, lat, quien = [], [], []
    for i, f in enumerate(filas):
        a = np.asarray(f[desde:], dtype=np.int64)
        if len(a) < 2:
            continue
        a = a[:len(a) // 2 * 2].reshape(-1, 2)
        lon.append(np.cumsum(a[:, 0]) / k)
        lat.append(np.cumsum(a[:, 1]) / k)
        quien.append(np.full(len(a), i))
    if not lon:
        return np.zeros(0), np.zeros(0), np.zeros(0, dtype=int)
    return np.concatenate(lon), np.concatenate(lat), np.concatenate(quien)


def decodificar_polilinea(texto, precision=4):
    """Polilínea codificada (la de «g» en municipios.json) → [(lon, lat), ...]."""
    i, lat, lon, out = 0, 0, 0, []
    while i < len(texto):
        for eje in (0, 1):
            desp, res = 0, 0
            while True:
                b = ord(texto[i]) - 63; i += 1
                res |= (b & 31) << desp; desp += 5
                if b < 32:
                    break
            d = ~(res >> 1) if res & 1 else res >> 1
            if eje == 0: lat += d
            else: lon += d
        out.append((lon / 10 ** precision, lat / 10 ** precision))
    return out


def poligono_limite(M):
    """Límite oficial del municipio como polígono shapely (en grados), o None si «g» no se puede leer."""
    try:
        from shapely.geometry import Polygon
        # «g»: lista de polígonos; cada uno, una lista de anillos (el primero es el exterior) en polilínea codificada
        pol = []
        for poligono in M.limite['g']:
            anillos = [decodificar_polilinea(t) for t in poligono]
            pol.append(Polygon(anillos[0], [h for h in anillos[1:] if len(h) > 3]).buffer(0))
        from shapely.ops import unary_union
        return unary_union(pol)
    except Exception:
        return None


def cobertura_celdas(lon, lat, M, celda=0.005):
    """Fracción de las celdas de ~550 m del límite oficial (centro dentro del polígono) que tienen al menos un punto: mide si
    los datos cubren todo el municipio (y no solo una parte). None si el límite no se puede leer."""
    pol = poligono_limite(M)
    if pol is None or len(lon) == 0:
        return None
    import shapely
    o, s, e, n = M.recuadro
    gx = np.arange(o + celda / 2, e, celda); gy = np.arange(s + celda / 2, n, celda)
    X, Y = np.meshgrid(gx, gy)
    dentro = shapely.contains_xy(pol, X.ravel(), Y.ravel()).reshape(X.shape)
    ix = np.clip(((lon - o) / celda).astype(int), 0, len(gx) - 1); iy = np.clip(((lat - s) / celda).astype(int), 0, len(gy) - 1)
    con = np.zeros(X.shape, dtype=bool); con[iy, ix] = True
    return float((con & dentro).sum() / max(1, dentro.sum()))


def relieve_matriz(rel):
    return np.frombuffer(base64.b64decode(rel['dm']), dtype='<i2').astype(np.float64).reshape(rel['ny'], rel['nx']) / 10


def altura_relieve(rel, H, lon, lat):
    """Altura del relieve (m) por interpolación bilineal, como la del mapa."""
    o, s, e, n = rel['bbox']
    nx, ny = rel['nx'], rel['ny']
    fx = (lon - o) / (e - o) * (nx - 1)
    fy = (n - lat) / (n - s) * (ny - 1)
    x0 = np.clip(fx.astype(int), 0, nx - 2); y0 = np.clip(fy.astype(int), 0, ny - 2)
    dx = fx - x0; dy = fy - y0
    return (H[y0, x0] * (1 - dx) * (1 - dy) + H[y0, x0 + 1] * dx * (1 - dy)
            + H[y0 + 1, x0] * (1 - dx) * dy + H[y0 + 1, x0 + 1] * dx * dy)


def _existen(M, nombres, errores):
    for n in nombres:
        if not ruta(M, n).exists():
            errores.append(f'falta {ruta(M, n).relative_to(RAIZ).as_posix()}')
    return not errores


# ── relieve ────────────────────────────────────────────────────────────────────────────────────────────
PASO_M = (8, 80)            # tamaño de celda aceptable (m); Girardota ~25 m
RANGO_ALTURA = (-100, 6000)


def v_relieve(M):
    m, e, a = {}, [], []
    rel = leer(M, 'relieve-{id}.json')
    esperado = M.recuadro_con_margen
    dif = max(abs(x - y) for x, y in zip(rel['bbox'], esperado))
    m['bbox'] = rel['bbox']; m['dif_bbox_grados'] = round(dif, 6)
    if dif > 1e-4:
        e.append(f'el recuadro del relieve {rel["bbox"]} no es el del límite oficial más margen {esperado}')
    H = relieve_matriz(rel)
    m['celdas'] = [rel['nx'], rel['ny']]
    if H.size != rel['nx'] * rel['ny']:
        e.append('el tamaño de la cuadrícula no cuadra con nx × ny')
    if (H <= -3276).any():
        e.append('hay celdas sin dato (−32768)')
    m['alt_min'], m['alt_max'] = float(H.min()), float(H.max())
    if abs(m['alt_min'] - rel['min']) > 0.2 or abs(m['alt_max'] - rel['max']) > 0.2:
        e.append(f'min/max declarados ({rel["min"]:.1f}/{rel["max"]:.1f}) no son los de la cuadrícula ({m["alt_min"]:.1f}/{m["alt_max"]:.1f})')
    if m['alt_min'] < RANGO_ALTURA[0] or m['alt_max'] > RANGO_ALTURA[1]:
        e.append(f'alturas fuera de lo plausible {RANGO_ALTURA}: {m["alt_min"]:.0f}…{m["alt_max"]:.0f} m')
    if m['alt_max'] - m['alt_min'] < 20:
        a.append('el relieve casi no tiene desnivel (<20 m): ¿terreno plano o descarga fallida?')
    o, s, e_, n = rel['bbox']
    paso = (e_ - o) * 111320 * math.cos(math.radians((s + n) / 2)) / (rel['nx'] - 1)
    m['paso_m'] = round(paso, 1)
    if not PASO_M[0] <= paso <= PASO_M[1]:
        e.append(f'celda de {paso:.1f} m fuera de {PASO_M}')
    m['tallado'] = bool(rel.get('corredores'))
    return m, e, a


# ── vías y edificios (OSM / Overture) ────────────────────────────────────────────────────────────────────
COBERTURA_MIN = 0.50         # celdas del límite oficial con algún dato: error por debajo de esto, aviso por debajo de COBERTURA_AVISO
COBERTURA_AVISO = 0.80       # Girardota publicada: vías 0,96, edificios 0,95, catastro 0,95


def v_vias_edificios(M):
    m, e, a = {}, [], []
    vias, edif = leer(M, 'vias-{id}.json'), leer(M, 'edificios-{id}.json')
    if not vias['v']:
        e.append('vias: ninguna vía descargada')
    if not edif['e']:
        e.append('edificios: ninguna huella descargada')
    if e:
        return m, e, a
    clases = {f[0] for f in vias['v']}
    if not clases <= {0, 1, 2}:
        e.append(f'clases de vía desconocidas: {sorted(clases - {0, 1, 2})}')
    m['vias'] = len(vias['v']); m['edificios'] = len(edif['e'])
    lon, lat, _ = decodificar_filas(vias['v'], vias['k'])
    elon, elat, _ = decodificar_filas(edif['e'], edif['k'])
    o, s, e_, n = M.recuadro_con_margen
    tol = 0.02
    for nombre, x, y in (('vias', lon, lat), ('edificios', elon, elat)):
        fuera = float(((x < o - tol) | (x > e_ + tol) | (y < s - tol) | (y > n + tol)).mean())
        m[f'{nombre}_fuera_del_recuadro'] = round(fuera, 4)
        if fuera > 0.01:
            e.append(f'{nombre}: {fuera:.1%} de los puntos cae fuera del recuadro del municipio')
        d = cobertura_celdas(x, y, M)
        if d is not None:
            m[f'{nombre}_cobertura'] = round(d, 3)
            if d < COBERTURA_MIN:
                e.append(f'{nombre}: datos en solo {d:.0%} del territorio del límite oficial (mínimo {COBERTURA_MIN:.0%}); ¿descarga incompleta o de otra zona?')
            elif d < COBERTURA_AVISO:
                a.append(f'{nombre}: datos en el {d:.0%} del territorio (hay zonas sin dato; en municipios con mucho monte es normal)')
    if m['vias'] < 30:
        a.append(f'solo {m["vias"]} vías: municipio muy pequeño o descarga incompleta')
    if m['edificios'] < 200:
        a.append(f'solo {m["edificios"]} edificios')
    return m, e, a


def v_vias_meta(M):
    m, e, a = {}, [], []
    vias, meta = leer(M, 'vias-{id}.json'), leer(M, 'vias-meta-{id}.json')
    m['filas_vias'], m['filas_meta'] = len(vias['v']), len(meta['v'])
    if len(vias['v']) != len(meta['v']):
        e.append(f'vias-meta tiene {len(meta["v"])} filas y vias {len(vias["v"])}: deben ser las mismas y en el mismo orden')
    if not ruta(M, 'senales-{id}.json').exists():
        e.append('falta senales-<id>.json')
    return m, e, a


def v_cauces(M):
    m, e, a = {}, [], []
    c = leer(M, 'cauces-{id}.json')
    m['cauces'] = len(c.get('c', [])); m['lagos'] = len(c.get('l', []))
    if not c.get('c'):
        a.append('sin cauces en superficie (OSM no trae ríos o quebradas en este municipio)')
    return m, e, a


def v_infraestructura(M):
    m, e, a = {}, [], []
    d = leer(M, 'infraestructura-{id}.json')
    m.update({k: len(d.get(k, [])) for k in ('lineas', 'subs', 'plantas')})
    if not any(m.values()):
        a.append('infraestructura vacía')
    return m, e, a


# ── catastro ──────────────────────────────────────────────────────────────────────────────────────────
PISOS_MAX_AVISO = 15


def v_catastro(M):
    m, e, a = {}, [], []
    c = leer(M, 'catastro-{id}.json')
    n = len(c['e'])
    m['construcciones'] = n; m['tipo'] = M.catastro.get('tipo')
    for k in ('p', 'u', 'r', 's'):
        if len(c[k]) != n:
            e.append(f'catastro: la lista «{k}» tiene {len(c[k])} elementos y «e» {n}')
    if n == 0:
        e.append('catastro vacío')
        return m, e, a
    lon, lat, _ = decodificar_filas(c['e'], c['k'], desde=1)
    d = cobertura_celdas(lon, lat, M)
    if d is not None:
        m['cobertura'] = round(d, 3)
        if d < COBERTURA_MIN:
            e.append(f'catastro: construcciones en solo {d:.0%} del territorio del límite oficial (mínimo {COBERTURA_MIN:.0%})')
        elif d < COBERTURA_AVISO:
            a.append(f'catastro: construcciones en el {d:.0%} del territorio')
    pisos = np.asarray(c['p'], dtype=float)
    m['pisos_max'] = int(pisos.max()); m['pisos_medio'] = round(float(pisos.mean()), 2)
    if M.catastro.get('tipo') == 'arcgis' and pisos.max() == 0:
        e.append('catastro por servicio sin un solo dato de pisos: ¿nombres de campos mal puestos en catastro.campos?')
    if pisos.max() > 40:
        e.append(f'pisos imposibles ({int(pisos.max())}) antes de corregir_pisos_imposibles')
    return m, e, a


def v_senalizacion(M):
    m, e, a = {}, [], []
    d = leer(M, 'senales-{id}.json')
    s = d['s'] if isinstance(d, dict) else d
    m['senales'] = len(s)
    if not s:
        a.append('sin señales (ni de OSM ni supuestas)')
    return m, e, a


# ── ortofoto ──────────────────────────────────────────────────────────────────────────────────────────
def v_ortofoto(M):
    m, e, a = {}, [], []
    from PIL import Image
    p = ruta(M, 'ortofoto-{id}.jpg')
    if not p.exists():
        return m, [f'falta {p.relative_to(RAIZ).as_posix()}'], a
    m['bytes'] = p.stat().st_size
    if m['bytes'] < 100_000:
        e.append(f'ortofoto de solo {m["bytes"]} bytes')
    Image.MAX_IMAGE_PIXELS = None
    im = Image.open(p); ancho, alto = im.size
    m['px'] = [ancho, alto]
    if ancho != M.ortofoto['ancho']:
        e.append(f'ancho {ancho} px, la configuración pide {M.ortofoto["ancho"]}')
    o, s, e_, n = M.recuadro_con_margen
    proporcion = ((n - s) * 110574) / ((e_ - o) * 111320 * math.cos(math.radians((s + n) / 2)))
    m['proporcion_esperada'] = round(proporcion, 3); m['proporcion'] = round(alto / ancho, 3)
    if abs(alto / ancho / proporcion - 1) > 0.03:
        e.append(f'la proporción de la imagen ({alto / ancho:.3f}) no es la del recuadro ({proporcion:.3f}): ¿recortada a otro recuadro?')
    pequena = im.convert('RGB').resize((256, max(1, round(256 * alto / ancho))))
    a_ = np.asarray(pequena).astype(int).sum(axis=2)
    vacio = float(((a_ < 30) | (a_ > 735)).mean())
    m['fraccion_vacia'] = round(vacio, 4)
    if vacio > 0.02:
        e.append(f'{vacio:.1%} de la ortofoto es negro o blanco puro (sin dato / nube): cobertura incompleta')
    return m, e, a


def v_ortofoto_niveles(M):
    m, e, a = {}, [], []
    carpeta = DATOS / 'ortofoto' / str(M.id)
    ind = carpeta / 'indice.json'
    if not ind.exists():
        return m, [f'falta {ind.relative_to(RAIZ).as_posix()}'], a
    i = json.loads(ind.read_text(encoding='utf-8'))
    jpg = ruta(M, 'ortofoto-{id}.jpg')
    if jpg.exists():
        huella = hashlib.sha256(jpg.read_bytes()).hexdigest()[:10]
        m['origen'] = i.get('origen')
        if i.get('origen') != huella:
            e.append('la pirámide de teselas no es la de la ortofoto actual (vuelve a correr ortofoto_niveles)')
    faltan = [t['archivo'] for t in i['teselas'] + [i['base']] if not (carpeta / t['archivo']).exists()]
    m['archivos'] = len(i['teselas']) + 1
    if faltan:
        e.append(f'faltan {len(faltan)} teselas, p. ej. {faltan[0]}')
    return m, e, a


# ── malla vial ────────────────────────────────────────────────────────────────────────────────────────
BRECHA_MEDIANA_MAX = 2.5     # m, |relieve − rasante| en vías sin puente; Girardota publicada: mediana 1,29, p95 2,66
BRECHA_P95_MAX = 6.0
COBERTURA_CALZADA_MIN = 0.95  # Girardota: 0,995


def _rasante_coherente(M):
    e = []
    r = leer(M, 'rasante-{id}.json')
    n = len(r['v'])
    for k in ('w', 'y', 'm', 'l'):
        if len(r[k]) != n:
            e.append(f'rasante: «{k}» tiene {len(r[k])} elementos y «v» {n}')
    if n == 0:
        e.append('rasante vacía')
        return r, e
    mal = 0
    for fila, w, y in zip(r['v'][:2000], r['w'][:2000], r['y'][:2000]):
        pts = (len(fila) - 1) // 2
        if len(w) != 4 * pts or len(y) != 4 * pts:
            mal += 1
    if mal:
        e.append(f'rasante: {mal} filas con anchos o alturas que no corresponden a sus vértices')
    return r, e


def v_asentar(M):
    m, e, a = {}, [], []
    r, e = _rasante_coherente(M)
    m['filas_rasante'] = len(r['v'])
    cat, asen = leer(M, 'catastro-{id}.json'), leer(M, 'catastro-asentado-{id}.json')
    m['construcciones'] = len(asen['e'])
    if len(asen['e']) != len(cat['e']):
        e.append(f'catastro-asentado tiene {len(asen["e"])} construcciones y catastro {len(cat["e"])}: asentar no pierde ni agrega')
    if len(asen.get('n', [])) != len(asen['e']):
        e.append('catastro-asentado: la lista de pisos «n» no cuadra con las construcciones')
    return m, e, a


def brecha_via_terreno(M):
    """(mediana, p95, p99) de |relieve − rasante| en vías sin puente, en m."""
    rel, r = leer(M, 'relieve-{id}.json'), leer(M, 'rasante-{id}.json')
    H = relieve_matriz(rel)
    gaps = []
    for i in range(0, len(r['v']), 2):
        if r['m'][i][0]:
            continue
        a = np.asarray(r['v'][i][1:], dtype=np.int64)
        a = a[:len(a) // 2 * 2].reshape(-1, 2)
        lon, lat = np.cumsum(a[:, 0]) / r['k'], np.cumsum(a[:, 1]) / r['k']
        y = np.cumsum(np.asarray(r['y'][i])[0::4]) if False else np.asarray(r['y'][i])[0::4].astype(float)
        y = np.cumsum(y)
        if len(y) != len(lon):
            continue
        gaps.append(np.abs(altura_relieve(rel, H, lon, lat) - (rel['min'] + y / 100)))
    if not gaps:
        return None
    g = np.concatenate(gaps)
    return float(np.median(g)), float(np.percentile(g, 95)), float(np.percentile(g, 99))


def v_tallar(M):
    m, e, a = {}, [], []
    rel = leer(M, 'relieve-{id}.json')
    copia = RAIZ / f'insumos/asentamiento/relieve-{M.id}-sin-corredores.json'
    m['tallado'] = bool(rel.get('corredores'))
    if not rel.get('corredores'):
        e.append('el relieve no trae «corredores»: tallar_corredores no se aplicó')
    if not copia.exists():
        e.append(f'falta la copia sin tallar {copia.relative_to(RAIZ).as_posix()}')
    else:
        antes = relieve_matriz(json.loads(copia.read_text(encoding='utf-8')))
        despues = relieve_matriz(rel)
        if antes.shape != despues.shape:
            e.append('el relieve tallado y el original no tienen la misma cuadrícula')
        else:
            d = np.abs(antes - despues)
            m['celdas_cambiadas'] = int((d > 0.05).sum()); m['cambio_max_m'] = round(float(d.max()), 1)
            if d.max() > 30:
                a.append(f'el tallado cambia una celda hasta {d.max():.0f} m: revisa los corredores')
    return m, e, a


def v_asentar_final(M):
    """Lo de v_asentar más la brecha entre la rasante y el relieve ya tallado."""
    m, e, a = v_asentar(M)
    b = brecha_via_terreno(M)
    if b:
        m['brecha_mediana_m'], m['brecha_p95_m'], m['brecha_p99_m'] = (round(x, 2) for x in b)
        if b[0] > BRECHA_MEDIANA_MAX or b[1] > BRECHA_P95_MAX:
            e.append(f'la rasante se separa del relieve: mediana {b[0]:.2f} m (máx {BRECHA_MEDIANA_MAX}), p95 {b[1]:.2f} m (máx {BRECHA_P95_MAX}); ¿falta tallar y asentar de nuevo?')
    return m, e, a


def _geojson_basico(M, nombre):
    g = leer(M, nombre)
    return len(g.get('features', []))


def v_red_vial(M):
    m, e, a = {}, [], []
    m['tramos'] = _geojson_basico(M, 'red-vial-{id}.geojson')
    if not m['tramos']:
        e.append('red-vial: ningún tramo del IGAC se cruzó con el municipio')
    return m, e, a


def v_red_vial_unificada(M):
    m, e, a = {}, [], []
    m['tramos'] = _geojson_basico(M, 'red-vial-{id}-unificada.geojson')
    if not m['tramos']:
        e.append('red vial unificada vacía')
    return m, e, a


def v_red_vial_estado(M):
    m, e, a = {}, [], []
    d = leer(M, 'vias-estado-{id}.json')
    m['tramos_sin_pavimentar'] = len(d['v'])
    if not d['v']:
        a.append('ningún tramo sin pavimentar (¿OSM e IGAC no dicen nada de la superficie?)')
    return m, e, a


def v_ordenar_viviendas(M):
    m, e, a = {}, [], []
    asen, ord_ = leer(M, 'catastro-asentado-{id}.json'), leer(M, 'catastro-ordenado-{id}.json')
    m['antes'], m['despues'] = len(asen['e']), len(ord_['e'])
    f = len(ord_['e']) / max(1, len(asen['e']))
    m['conservadas'] = round(f, 4)
    if f < 0.80:
        e.append(f'ordenar_viviendas descartó el {1 - f:.0%} de las construcciones (esperado < 20%)')
    elif f < 0.95:
        a.append(f'ordenar_viviendas descartó el {1 - f:.0%} de las construcciones')
    for k in ('p', 'u', 'r', 's', 'n', 'a', 'f'):
        if k in ord_ and len(ord_[k]) != len(ord_['e']):
            e.append(f'catastro-ordenado: «{k}» tiene {len(ord_[k])} elementos y «e» {len(ord_["e"])}')
    return m, e, a


def v_cercas(M):
    m, e, a = {}, [], []
    d = leer(M, 'cercas-{id}.json')
    m['claves'] = [k for k in d if k != 'k']
    return m, e, a


def v_jardines(M):
    m, e, a = {}, [], []
    d = leer(M, 'jardines-{id}.json')
    m['jardines'], m['arboles'] = len(d['j']), len(d['a'])
    if not d['j']:
        a.append('sin jardines')
    return m, e, a


def v_pisos(M):
    m, e, a = {}, [], []
    for n in ('catastro', 'catastro-asentado', 'catastro-ordenado'):
        d = leer(M, n + '-{id}.json')
        mx = max(d['p']) if d['p'] else 0
        m[f'pisos_max_{n}'] = mx
        if mx > PISOS_MAX_AVISO:
            e.append(f'{n}: queda una construcción de {mx} pisos (corregir_pisos_imposibles debía bajar de {PISOS_MAX_AVISO})')
    return m, e, a


def v_calzada(M):
    m, e, a = {}, [], []
    c, r = leer(M, 'calzada-{id}.json'), leer(M, 'rasante-{id}.json')
    m.update(principal=len(c['principal']), local=len(c['local']), acera=len(c['acera']))
    if len(c['cortes']) != len(r['v']):
        e.append(f'calzada: {len(c["cortes"])} cortes y la rasante tiene {len(r["v"])} filas; deben ser las mismas y en el mismo orden (¿rasante regenerada sin volver a correr generar_calzada?)')
    if not (c['principal'] or c['local']):
        e.append('calzada vacía')
        return m, e, a
    from shapely.geometry import Polygon
    from shapely.strtree import STRtree
    import shapely

    def anillo(a_):
        p = np.asarray(a_).reshape(-1, 2)
        return np.cumsum(p, axis=0) / c['k']
    pols = []
    for l in c['principal'] + c['local']:
        try:
            pols.append(Polygon(anillo(l[0]), [anillo(h) for h in l[1:]]).buffer(0))
        except Exception:
            continue
    o, s, e_, n = M.recuadro_con_margen
    xs = np.concatenate([p.bounds[::2] for p in pols]); ys = np.concatenate([p.bounds[1::2] for p in pols])
    if xs.min() < o - 0.02 or xs.max() > e_ + 0.02 or ys.min() < s - 0.02 or ys.max() > n + 0.02:
        e.append('hay polígonos de calzada fuera del recuadro del municipio')
    # cobertura: los vértices de la rasante (sin puentes ni senderos) que caen sobre la calzada ya unida
    zona = M.vias.get('calzada_zona')
    arbol = STRtree(pols)
    dentro = total = dentro_g = total_g = 0
    for i, fila in enumerate(r['v']):
        if r['m'][i][0] or fila[0] not in (0, 1):
            continue
        p = np.asarray(fila[1:], dtype=np.int64)
        p = p[:len(p) // 2 * 2].reshape(-1, 2)
        lon, lat = np.cumsum(p[:, 0]) / r['k'], np.cumsum(p[:, 1]) / r['k']
        for j in range(0, len(lon), 8):      # cobertura de todo el municipio, solo informativa
            total_g += 1
            dentro_g += len(arbol.query(shapely.Point(lon[j], lat[j]), predicate='intersects')) > 0
        if zona is not None:     # solo la zona donde generar_calzada une las vías
            cx, cz, rad = zona
            lon0, lat0 = (o + e_) / 2, (s + n) / 2
            xm = (lon - lon0) * 111320 * math.cos(math.radians(lat0)); zm = -(lat - lat0) * 110574
            k = np.hypot(xm - cx, zm - cz) <= rad - 20
            lon, lat = lon[k], lat[k]
        for j in range(0, len(lon), 4):
            total += 1
            dentro += len(arbol.query(shapely.Point(lon[j], lat[j]), predicate='intersects')) > 0
    if total_g:
        m['cobertura_municipio'] = round(dentro_g / total_g, 4)
        if dentro_g / total_g < 0.90:
            a.append(f'la calzada une solo las vías de la zona (vias.calzada_zona): el {dentro_g / total_g:.0%} de las vías del municipio tiene calzada; '
                     'el resto sigue como cintas con cruces propios (así se vería distinto fuera del casco)')
    if total:
        m['cobertura_rasante'] = round(dentro / total, 4); m['vertices_medidos'] = total
        if dentro / total < COBERTURA_CALZADA_MIN:
            e.append(f'solo el {dentro / total:.1%} de los vértices de la rasante caen sobre la calzada (mínimo {COBERTURA_CALZADA_MIN:.0%}): la calzada no cuadra con la rasante')
    else:
        a.append('la zona de la calzada (vias.calzada_zona) no contiene ninguna vía: ¿centro mal puesto?')
    return m, e, a


def v_precalcular_cauces(M):
    m, e, a = {}, [], []
    c = leer(M, 'cauces-{id}.json')
    m['con_precalculo'] = 'p' in c
    if 'p' not in c:
        e.append('cauces sin la clave «p» (precalcular_cauces no escribió)')
    return m, e, a


def v_binarios(M):
    m, e, a = {}, [], []
    for n in ('rasante-{id}.bin', 'calzada-{id}.bin', 'relieve-{id}.bin'):
        p = ruta(M, n)
        m[p.name] = p.stat().st_size if p.exists() else None
        if not p.exists():
            e.append(f'falta {p.name}')
    return m, e, a


VALIDADORES = {
    'relieve': v_relieve, 'vias_edificios': v_vias_edificios, 'vias_meta': v_vias_meta, 'cauces': v_cauces,
    'infraestructura': v_infraestructura, 'catastro': v_catastro, 'senalizacion': v_senalizacion, 'ortofoto': v_ortofoto,
    'ortofoto_niveles': v_ortofoto_niveles, 'asentar': v_asentar, 'tallar': v_tallar, 'asentar_final': v_asentar_final,
    'red_vial': v_red_vial, 'red_vial_unificada': v_red_vial_unificada, 'red_vial_estado': v_red_vial_estado,
    'ordenar_viviendas': v_ordenar_viviendas, 'cercas': v_cercas, 'jardines': v_jardines, 'pisos': v_pisos,
    'calzada': v_calzada, 'precalcular_cauces': v_precalcular_cauces, 'binarios': v_binarios,
}


# ── manifiesto de fuentes ─────────────────────────────────────────────────────────────────────────────
def entrada_de_fuentes(rel_publico, capas):
    """Entrada de public/data/fuentes.json que cubre un archivo (por patrón), o None."""
    for c in capas:
        if not c['archivo'].startswith('(') and fnmatchcase(rel_publico, c['archivo']):
            return c
    return None


def sin_entrada_en_fuentes(archivos):
    """De una lista de rutas relativas a public/, las que ninguna entrada de fuentes.json cubre."""
    capas = json.loads((RAIZ / 'public/data/fuentes.json').read_text(encoding='utf-8'))['capas']
    return [a for a in archivos if entrada_de_fuentes(a, capas) is None]


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    M = municipio.cargar(args[0] if args else municipio.DEFECTO)
    pedidos = args[1:] or list(VALIDADORES)
    malos = 0
    for nombre in pedidos:
        try:
            m, e, a = VALIDADORES[nombre](M)
        except Exception as ex:      # un archivo ausente o mal formado es un error del paso, no un fallo del validador
            m, e, a = {}, [f'{type(ex).__name__}: {ex}'], []
        malos += bool(e)
        print(f'{"FALLA" if e else "ok   "} {nombre}: {json.dumps(m, ensure_ascii=False)}')
        for x in e: print('   ✗', x)
        for x in a: print('   ·', x)
    sys.exit(1 if malos else 0)
