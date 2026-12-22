"""T31 · Configuración por municipio: lo que cambia de un municipio a otro vive en scripts/municipios/<DANE>.json.

Los scripts de ortofoto, relieve, vías y catastro lo usan así (la ruta se pone antes del import porque con `python -I` la
carpeta del script no está en sys.path):

    sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
    M = municipio.desde_argv()          # primer argumento sin «--»: código DANE (05308) o número de municipio (49); sin él, Girardota
    MUNICIPIO = M.id                    # número con que se nombran los archivos (relieve-<id>.json …)

Desde la línea de órdenes:
    python -I scripts/municipio.py ver 05308          # configuración resuelta (recuadro del límite oficial incluido)
    python -I scripts/municipio.py comprobar [05308]  # valida el esquema y que las rutas de insumos existan
    python -I scripts/municipio.py nuevo 05002 [--escribir]
                                                      # borrador de configuración para un municipio nuevo, solo con datos ya
                                                      # presentes en el repositorio (no descarga nada); sin --escribir solo lo muestra

Esquema (esquema = 1). Lo marcado «obligatorio» debe estar; el resto tiene el valor por defecto que se dice.

    dane            obligatorio  código DIVIPOLA de 5 cifras, texto («05308»)
    id              obligatorio  posición en public/data/mapa/municipios.json (nombra los archivos: relieve-49.json)
    nombre          obligatorio
    relieve  {margen_grados: 0.012, zoom: 13, paso_m: 25}  El recuadro del mapa es el recuadro `b` del límite oficial de
                    municipios.json (Mapa Veredal Digital de Antioquia, DAP Gobernación) más el margen; no se copia a mano.
    ortofoto        {fuente: 'sentinel-2', epsg: 32618, ancho: 3072, desde: '2025-01-01', hasta: '2026-12-10'}
    vias            {igac: ruta|null, osm_ids_excluidos: [], uniones: [], calzada_zona: [x, z, radio_m]|null}
                    calzada_zona: centro del casco y radio donde generar_calzada une todas las vías. Un radio mayor que el municipio
                    (100000 en Girardota, como se publicó) lo cubre entero; con 900 solo quedaba el casco (T32).
    edificios       {fuente: 'overture'}
    catastro        tipo 'arcgis': {servicio, capas: {urbanas: n, rurales: n}, campos: {predio, uso, pisos, tipo,
                    no_convencional, sotanos}, codigos: {piscina, cancha, lote, usos}, canchas_cubiertas: [[lat, lon]],
                    zonas_urbanizacion: [[oeste, este, sur, norte]], creditos}
                    tipo 'overture' (sin catastro): solo las huellas de edificios-<id>.json (sin pisos ni uso); no baja nada.
    pbot            informativo: {documento, anio}  (nombres de barrios y figuras; ningún script lo lee todavía)
"""
import json, re, sys, unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CARPETA = Path(__file__).resolve().parent / 'municipios'
MUNICIPIOS_JSON = RAIZ / 'public/data/mapa/municipios.json'
DEFECTO = '05308'          # Girardota: sin argumento, los scripts siguen trabajando con él como hasta ahora
ESQUEMA = 1

POR_DEFECTO = {
    'relieve': {'margen_grados': 0.012, 'zoom': 13, 'paso_m': 25},
    'ortofoto': {'fuente': 'sentinel-2', 'epsg': 32618, 'ancho': 3072, 'desde': '2025-01-01', 'hasta': '2026-12-10'},
    'vias': {'igac': None, 'osm_ids_excluidos': [], 'uniones': [], 'calzada_zona': None},
    'edificios': {'fuente': 'overture'},
    'catastro': {'tipo': 'overture'},
    'pbot': {},
}
CAMPOS_CATASTRO = ('predio', 'uso', 'pisos', 'tipo', 'no_convencional', 'sotanos')


class Municipio:
    def __init__(self, cfg):
        self.cfg = cfg
        self.dane = cfg['dane']
        self.id = int(cfg['id'])
        self.nombre = cfg['nombre']
        for k, v in POR_DEFECTO.items():
            setattr(self, k, {**v, **cfg.get(k, {})})

    def __repr__(self):
        return f'Municipio({self.dane} {self.nombre}, id {self.id})'

    @property
    def limite(self):
        """Entrada del límite oficial en municipios.json: {id, n, b: [oeste, sur, este, norte], c: [lat, lon], g: polilínea}."""
        d = json.loads(MUNICIPIOS_JSON.read_text(encoding='utf-8'))
        m = next((x for x in d['municipios'] if x['id'] == self.id), None)
        if m is None:
            sys.exit(f'municipios.json no tiene el municipio {self.id} ({self.nombre})')
        return m

    @property
    def recuadro(self):
        """[oeste, sur, este, norte] del límite oficial, sin margen."""
        return list(self.limite['b'])

    @property
    def recuadro_con_margen(self):
        """Recuadro del relieve y de todo lo demás: el del límite más relieve.margen_grados por cada lado."""
        o, s, e, n = self.recuadro
        g = self.relieve['margen_grados']
        return [o - g, s - g, e + g, n + g]

    def ruta(self, relativa):
        return RAIZ / relativa if relativa else None

    def catastro_arcgis(self):
        """Configuración del catastro por servicio ArcGIS, o None si el municipio no tiene catastro (tipo 'overture')."""
        return self.catastro if self.catastro.get('tipo') == 'arcgis' else None


def _leer_todas():
    cfgs = []
    for f in sorted(CARPETA.glob('*.json')):
        c = json.loads(f.read_text(encoding='utf-8'))
        if f.stem != c.get('dane'):
            sys.exit(f'{f.name}: el nombre del archivo debe ser el código DANE ({c.get("dane")})')
        cfgs.append(c)
    return cfgs


def cargar(clave):
    """Municipio por código DANE («05308») o por número de municipio (49 o «49»)."""
    clave = str(clave).strip()
    cfgs = _leer_todas()
    es_dane = len(clave) == 5 and clave.isdigit()
    hallado = next((c for c in cfgs if (c['dane'] == clave if es_dane else str(c['id']) == clave)), None)
    if hallado is None:
        con = ', '.join(f"{c['dane']} ({c['nombre']}, id {c['id']})" for c in cfgs) or 'ninguno'
        sys.exit(f'No hay configuración para «{clave}» en scripts/municipios/. Municipios configurados: {con}. '
                 f'Para uno nuevo: python -I scripts/municipio.py nuevo <DANE> --escribir')
    faltan = [k for k in ('dane', 'id', 'nombre') if k not in hallado]
    if faltan:
        sys.exit(f'scripts/municipios/{hallado["dane"]}.json: faltan {faltan}')
    return Municipio(hallado)


def desde_argv(argv=None):
    """Municipio que pide la línea de órdenes: el primer argumento que no empieza por «--»; sin él, Girardota."""
    argv = sys.argv[1:] if argv is None else argv
    pos = [a for a in argv if not a.startswith('--')]
    return cargar(pos[0] if pos else DEFECTO)


# ── validación y borrador ──────────────────────────────────────────────────────────────────────────────

def comprobar(m):
    """Lista de problemas de una configuración (vacía si está bien)."""
    p = []
    c = m.cfg
    if c.get('esquema') != ESQUEMA:
        p.append(f'esquema {c.get("esquema")} (se esperaba {ESQUEMA})')
    if not re.fullmatch(r'\d{5}', m.dane):
        p.append('dane debe ser texto de 5 cifras')
    lim = m.limite
    if _sin_tildes(lim['n']) != _sin_tildes(m.nombre):
        p.append(f'el nombre «{m.nombre}» no coincide con el del límite oficial («{lim["n"]}»)')
    o, s, e, n = m.recuadro
    if not (o < e and s < n):
        p.append('recuadro del límite inválido')
    cat = m.catastro
    if cat.get('tipo') == 'arcgis':
        for k in ('servicio', 'capas', 'campos', 'codigos'):
            if k not in cat:
                p.append(f'catastro.{k} falta')
        for k in CAMPOS_CATASTRO:
            if k not in cat.get('campos', {}):
                p.append(f'catastro.campos.{k} falta')
    elif cat.get('tipo') != 'overture':
        p.append(f'catastro.tipo «{cat.get("tipo")}» desconocido (arcgis | overture)')
    if m.vias.get('igac') and not m.ruta(m.vias['igac']).exists():
        p.append(f'vias.igac: no existe {m.vias["igac"]}')
    z = m.vias.get('calzada_zona')
    if z is not None and len(z) != 3:
        p.append('vias.calzada_zona debe ser [x, z, radio_m]')
    if m.edificios['fuente'] != 'overture':
        p.append(f'edificios.fuente «{m.edificios["fuente"]}» no implementada (solo overture)')
    return p


def _sin_tildes(t):
    return unicodedata.normalize('NFD', t).encode('ascii', 'ignore').decode().lower().strip()


def borrador(dane):
    """Configuración mínima para un municipio nuevo, a partir de datos ya presentes en el repositorio (no descarga nada)."""
    indice = RAIZ / 'insumos/plan_base/index.json'
    nombre = next((x['municipio'] for x in json.loads(indice.read_text(encoding='utf-8')) if x['dane'] == dane), None) if indice.exists() else None
    if nombre is None:
        sys.exit(f'No encuentro el código {dane} en insumos/plan_base/index.json: pásame el nombre con --nombre')
    d = json.loads(MUNICIPIOS_JSON.read_text(encoding='utf-8'))
    m = next((x for x in d['municipios'] if _sin_tildes(x['n']) == _sin_tildes(nombre)), None)
    if m is None:
        sys.exit(f'«{nombre}» no está en municipios.json')
    return {
        'esquema': ESQUEMA, 'dane': dane, 'id': m['id'], 'nombre': m['n'], 'departamento': 'Antioquia',
        'notas': 'BORRADOR: falta elegir la fuente de catastro, el IGAC de vías, la zona de la calzada y revisar la ortofoto.',
        'ortofoto': {'epsg': 32618 if m['b'][0] < -72 else 32619},
        'vias': {'igac': None, 'osm_ids_excluidos': [], 'uniones': [], 'calzada_zona': None},
        'edificios': {'fuente': 'overture'},
        'catastro': {'tipo': 'overture'},
    }


def _main(argv):
    if len(argv) < 1 or argv[0] not in ('ver', 'comprobar', 'nuevo'):
        sys.exit(__doc__)
    orden, resto = argv[0], argv[1:]
    if orden == 'nuevo':
        dane = next((a for a in resto if not a.startswith('--')), None)
        if not dane:
            sys.exit('Falta el código DANE')
        b = borrador(dane)
        txt = json.dumps(b, ensure_ascii=False, indent=2)
        if '--escribir' in resto:
            destino = CARPETA / f'{dane}.json'
            if destino.exists():
                sys.exit(f'{destino.name} ya existe: no lo piso')
            destino.write_text(txt + '\n', encoding='utf-8')
            print(f'escrito {destino.relative_to(RAIZ)}')
        else:
            print(txt)
        return
    pos = [a for a in resto if not a.startswith('--')]
    objetivos = [cargar(pos[0])] if pos else [Municipio(c) for c in _leer_todas()]
    mal = 0
    for m in objetivos:
        if orden == 'ver':
            print(m, '\n recuadro oficial:', m.recuadro, '\n con margen:    ', m.recuadro_con_margen)
            print(json.dumps(m.cfg, ensure_ascii=False, indent=1))
        else:
            problemas = comprobar(m)
            print(f'{m}: ' + ('OK' if not problemas else ''))
            for q in problemas:
                print('  ·', q)
            mal += bool(problemas)
    sys.exit(1 if mal else 0)


if __name__ == '__main__':
    _main(sys.argv[1:])
