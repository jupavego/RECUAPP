"""Mapa político de Colombia por municipio para el panel de visitas (/admin/visitas).

Sale del MGN 2018 del DANE (insumos/geografia/dane_cnpv2018/clase, no versionado): une cabecera, centros poblados y
rural de cada municipio y simplifica todo junto (coverage_simplify), para que los límites vecinos sigan calzando.
Los nombres salen de insumos/santander/sispt_entidades.json por código DANE; las áreas no municipalizadas, de la DIVIPOLA.

Escribe public/data/mapa/colombia-municipios.json (GeoJSON): c = código DANE, n = nombre, d = departamento,
p = [lng, lat] de la cabecera, desde donde se reparten los puntos de las visitas. Al final van los límites
departamentales como MultiLineString. Tarda unos 2 minutos.

Uso:  python -I scripts/generar_municipios_colombia.py
"""
import json, pathlib, struct

import numpy as np
import shapefile
import shapely
import shapely.geometry
from shapely.geometry import mapping

RAIZ = pathlib.Path(__file__).resolve().parents[1]
CAPA = RAIZ / 'insumos/geografia/dane_cnpv2018/clase/MGN_ANM_MPIOCL'
SALIDA = RAIZ / 'public/data/mapa/colombia-municipios.json'
TOLERANCIA = .008   # grados (~900 m): suficiente para verse a escala de departamento
DECIMALES = 3

DEPTOS = {
    '05': 'Antioquia', '08': 'Atlántico', '11': 'Bogotá D. C.', '13': 'Bolívar', '15': 'Boyacá', '17': 'Caldas',
    '18': 'Caquetá', '19': 'Cauca', '20': 'Cesar', '23': 'Córdoba', '25': 'Cundinamarca', '27': 'Chocó', '41': 'Huila',
    '44': 'La Guajira', '47': 'Magdalena', '50': 'Meta', '52': 'Nariño', '54': 'Norte de Santander', '63': 'Quindío',
    '66': 'Risaralda', '68': 'Santander', '70': 'Sucre', '73': 'Tolima', '76': 'Valle del Cauca', '81': 'Arauca',
    '85': 'Casanare', '86': 'Putumayo', '88': 'San Andrés y Providencia', '91': 'Amazonas', '94': 'Guainía',
    '95': 'Guaviare', '97': 'Vaupés', '99': 'Vichada',
}
# el SisPT no los trae, o los trae sin tildes
ARREGLOS = {
    '11001': 'Bogotá D. C.', '88001': 'San Andrés', '91263': 'El Encanto', '91405': 'La Chorrera', '91407': 'La Pedrera',
    '91430': 'La Victoria', '91460': 'Mirití-Paraná', '91530': 'Puerto Alegría', '91536': 'Puerto Arica',
    '91669': 'Puerto Santander', '91798': 'Tarapacá', '94663': 'Mapiripana', '94883': 'San Felipe',
    '94884': 'Puerto Colombia', '94885': 'La Guadalupe', '94886': 'Cacahual', '94887': 'Pana Pana', '94888': 'Morichal',
    '05360': 'Itagüí', '05756': 'Sonsón', '05665': 'San Pedro de Urabá', '19517': 'Páez', '52835': 'San Andrés de Tumaco', '97161': 'Carurú', '54003': 'Ábrego',
    '97511': 'Pacoa', '97777': 'Papunahua', '97889': 'Yavaraté',
}


def nombre_propio(s: str) -> str:
    """'Puerto nariño' → 'Puerto Nariño'; 'san josé de la montaña' → 'San José de la Montaña'"""
    sal = []
    for i, p in enumerate(s.lower().split()):
        menor = i > 0 and (p in ('de', 'del', 'y') or (p in ('la', 'las', 'los', 'el') and sal[-1] == 'de'))
        sal.append(p if menor else '-'.join(x[:1].upper() + x[1:] for x in p.split('-')))
    return ' '.join(sal)


def solo_areas(g):
    """Quita las líneas y puntos sueltos que deja el redondeo."""
    trozos = [p for x in shapely.get_parts(g) for p in shapely.get_parts(x) if p.geom_type == 'Polygon']
    return shapely.multipolygons(trozos) if trozos else shapely.MultiPolygon()


def exteriores(f, inicio):
    """Contornos exteriores de un registro del .shp, con los vértices en la rejilla de DECIMALES y sin repetidos seguidos.

    Los vecinos comparten vértices, así que ambos lados del límite se redondean igual y siguen calzando; con eso la
    capa de 150 MB cabe en poca memoria. Los huecos se omiten: son la cabecera y los centros poblados del mismo
    municipio, que se unen después.
    """
    f.seek(inicio + 8)
    partes, puntos = struct.unpack('<2i', f.read(44)[36:44])
    cortes = np.append(np.frombuffer(f.read(4 * partes), '<i4'), puntos)
    xy = np.frombuffer(f.read(16 * puntos), '<f8').reshape(-1, 2)
    sal = []
    for a, b in zip(cortes[:-1], cortes[1:]):
        x, y = (xy[a:b] - xy[a]).T
        if np.sum(x[:-1] * y[1:] - x[1:] * y[:-1]) > 0:   # antihorario: hueco
            continue
        r = np.round(xy[a:b], DECIMALES)
        r = r[np.append(True, np.any(r[1:] != r[:-1], axis=1))]
        if len(r) >= 4:
            sal.append(solo_areas(shapely.make_valid(shapely.Polygon(r))))
    return sal


def limites_departamentales(municipios):
    """Contorno de cada departamento, sacado de los municipios ya simplificados para que calce con ellos."""
    por_depto = {}
    for r in municipios:
        por_depto.setdefault(r['properties']['c'][:2], []).append(shapely.geometry.shape(r['geometry']))
    sal = []
    for d, gs in sorted(por_depto.items()):
        trozos = [shapely.Polygon(p.exterior) for p in shapely.get_parts(shapely.union_all(gs))]
        lineas = [[[round(x, DECIMALES), round(y, DECIMALES)] for x, y in p.exterior.coords] for p in trozos if p.area > 2e-4]
        sal.append({'type': 'Feature', 'geometry': {'type': 'MultiLineString', 'coordinates': lineas},
                    'properties': {'d': DEPTOS[d]}})
    return sal


entidades = json.loads((RAIZ / 'insumos/santander/sispt_entidades.json').read_text(encoding='utf-8'))
nombres = {e['idEntidadTerritorial']: nombre_propio(e['nombreEntidadTerritorial'].split(',')[0])
           for d in entidades for e in d['entidadesTerritoriales']} | ARREGLOS

capa = shapefile.Reader(str(CAPA), encoding='latin1')
codigos, clases = zip(*[(r['MPIO_CDPMP'], str(r['CLAS_CCDGO'])) for r in capa.iterRecords(fields=['MPIO_CDPMP', 'CLAS_CCDGO'])])
indice = np.frombuffer((CAPA.with_suffix('.shx')).read_bytes()[100:], '>i4').reshape(-1, 2)[:, 0].astype(int) * 2
with open(CAPA.with_suffix('.shp'), 'rb') as f:
    geoms = [exteriores(f, i) for i in indice]

cabeceras, partes = {}, {}
for cod, cl, g in zip(codigos, clases, geoms):
    partes.setdefault(cod, []).extend(g)
    if cl == '1' and g:
        cabeceras[cod] = shapely.point_on_surface(max(g, key=shapely.area))
cods = sorted(partes)
del geoms
unidos = []
for c in cods:
    g = partes.pop(c)
    unidos.append(solo_areas(shapely.union_all(g, grid_size=10 ** -DECIMALES)))
simples = shapely.coverage_simplify(np.array(unidos, dtype=object), TOLERANCIA)

rasgos = []
for c, original, g in zip(cods, unidos, simples):
    trozos = [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon']
    mayor = max(trozos, key=lambda p: p.area)
    # fuera islotes y astillas, y los huecos mínimos que deja la unión de las tres clases
    trozos = [shapely.Polygon(p.exterior, [h for h in p.interiors if shapely.Polygon(h).area > 1e-4])
              for p in trozos if p is mayor or p.area > 2e-4]
    p = cabeceras.get(c) or shapely.point_on_surface(max(shapely.get_parts(original), key=shapely.area))
    geo = mapping(shapely.MultiPolygon(trozos))
    coords = [[[[round(x, DECIMALES), round(y, DECIMALES)] for x, y in a] for a in pol] for pol in geo['coordinates']]
    rasgos.append({'type': 'Feature', 'id': int(c), 'geometry': {'type': 'MultiPolygon', 'coordinates': coords},
                   'properties': {'c': c, 'n': nombres[c], 'd': DEPTOS[c[:2]], 'p': [round(p.x, 4), round(p.y, 4)]}})
rasgos += limites_departamentales(rasgos)
SALIDA.write_text(json.dumps({'type': 'FeatureCollection', 'features': rasgos}, ensure_ascii=False, separators=(',', ':')),
                  encoding='utf-8', newline='\n')
print(len(cods), 'municipios,', SALIDA.stat().st_size // 1024, 'KB')
