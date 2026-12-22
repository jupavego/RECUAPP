"""Aplica al catastro del mapa 3D las correcciones de pisos que el catastro público aún no trae (remodelaciones, pisos nuevos).

El catastro de Girardota publicado por el Área Metropolitana es la versión editada en 2021 y es la fuente de las alturas: en el
casco nada es alto si el catastro no lo dice. Lo construido después (un piso nuevo sobre una casa, una casa demolida y
reconstruida) se corrige aquí, construcción por construcción, en cualquier parte del casco o del campo, con su fuente.

Entrada (a mano, NO va al repositorio, que es público: puede traer puntos de viviendas de personas concretas):
    insumos/pisos-locales/pisos-locales-<id>.json
    {"correcciones": [
        {"lat": 6.37538, "lon": -75.44335,     # un punto dentro de la construcción (clic derecho en Google Maps → copiar)
         "pisos": 1,                           # pisos reales hoy
         "alcance": "predio",                  # "predio" (por defecto): todas las construcciones de su predio en el catastro;
                                               # "pieza": solo la construcción que contiene el punto
         "fuente": "conocimiento local",       # conocimiento local | licencia de construcción | verificado en terreno | Street View
         "fecha": "2026-12-01",
         "nota": "texto libre (sin datos personales)",
         "pendiente": false}                   # true: se guarda pero no se aplica (por ejemplo, falta confirmar el punto)
    ]}

Salida: los tres catastros del mapa (catastro, asentado y ordenado) con los pisos y la altura cambiados, y en cada uno la lista
"loc": [[índice, pisos del catastro, altura del catastro], ...] con lo que había antes. Al volver a correr, primero se restaura
lo de "loc" y luego se aplica el archivo de nuevo, así que quitar una corrección del archivo la deshace. Se corre al final, después
de corregir_pisos_imposibles.py, y otra vez si se regenera el catastro.

El predio de cada construcción sale de la descarga cruda del catastro (insumos/catastro/construcciones-*-<id>.geojson, campo
PK_PREDIOS), porque los archivos del mapa no lo guardan.

Uso:      python -I scripts/aplicar_pisos_locales.py [id_municipio]   (por defecto 49 = Girardota)
Requiere: pip install shapely
"""
import json, math, sys
from pathlib import Path

from shapely.geometry import Point, Polygon, shape
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
ENTRADA = RAIZ / f'insumos/pisos-locales/pisos-locales-{MUNICIPIO}.json'
ALTO_PISO = 3.0          # m, el mismo de generar_catastro_3d.py
CERCA = 8                # m: si el punto no cae dentro de ninguna construcción, la más cercana a menos de esto
RADIO_PREDIO = 80        # m: hasta dónde se buscan las demás construcciones del mismo predio

if not ENTRADA.exists():
    sys.exit(f'No existe {ENTRADA.relative_to(RAIZ)}: nada que aplicar.')
correcciones = json.loads(ENTRADA.read_text(encoding='utf-8'))['correcciones']

# construcciones crudas del catastro con su predio
crudas, predios = [], []
for capa in ('urbanas', 'rurales'):
    ruta = RAIZ / f'insumos/catastro/construcciones-{capa}-{MUNICIPIO}.geojson'
    if ruta.exists():
        for f in json.loads(ruta.read_text(encoding='utf-8'))['features']:
            crudas.append(shape(f['geometry']).buffer(0)); predios.append(f['properties']['PK_PREDIOS'])
arbol_crudo = STRtree(crudas)


def predio_de(punto):
    for i in arbol_crudo.query(punto, predicate='within'):
        return predios[i]
    i = arbol_crudo.nearest(punto)
    return predios[i] if crudas[i].distance(punto) * 111000 < 1 else None


def anillo(e, k):
    x, y, pts = e[1], e[2], [(e[1] / k, e[2] / k)]
    for i in range(3, len(e), 2):
        x += e[i]; y += e[i + 1]; pts.append((x / k, y / k))
    return Polygon(pts).buffer(0)


for nombre in ('catastro', 'catastro-asentado', 'catastro-ordenado'):
    ruta = RAIZ / f'public/data/mapa3d/{nombre}-{MUNICIPIO}.json'
    if not ruta.exists():
        continue
    d = json.loads(ruta.read_text(encoding='utf-8'))
    for n, pisos, alto in d.pop('loc', []):          # deshacer la pasada anterior
        d['p'][n] = pisos; d['e'][n][0] = alto
    k = d['k']
    indices = [n for n in range(len(d['e'])) if d['r'][n] in (0, 1)]
    poligonos = [anillo(d['e'][n], k) for n in indices]
    arbol = STRtree(poligonos)
    m_lon = 111320 * math.cos(math.radians(6.4))
    loc, informe = {}, []
    for c in correcciones:
        if c.get('pendiente'):
            continue
        punto = Point(c['lon'], c['lat'])
        dentro = list(arbol.query(punto, predicate='within'))
        if dentro:
            j = dentro[0]
        else:
            j = int(arbol.nearest(punto))
            if poligonos[j].distance(punto) * 110574 > CERCA:
                informe.append(f"  sin construcción a menos de {CERCA} m de ({c['lat']}, {c['lon']})"); continue
        objetivo = [j]
        if c.get('alcance', 'predio') == 'predio':
            pk = predio_de(poligonos[j].representative_point())
            if pk:
                cerca = arbol.query(punto.buffer(RADIO_PREDIO / 110574))
                objetivo = [q for q in cerca if predio_de(poligonos[q].representative_point()) == pk] or [j]
        for q in objetivo:
            n = indices[q]
            loc.setdefault(n, [n, d['p'][n], d['e'][n][0]])
            d['p'][n] = int(c['pisos']); d['e'][n][0] = round(c['pisos'] * ALTO_PISO, 1)
        antes = sorted({loc[indices[q]][1] for q in objetivo})
        informe.append(f"  ({c['lat']}, {c['lon']}): {len(objetivo)} construcción(es), pisos del catastro {antes} -> {c['pisos']}  [{c.get('fuente', '')}]")
    if loc:
        d['loc'] = sorted(loc.values())
    ruta.write_text(json.dumps(d, separators=(',', ':')), encoding='utf-8')
    print(f'{nombre}: {len(loc)} construcciones corregidas')
    print('\n'.join(informe))
