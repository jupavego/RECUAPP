"""T32 · Una orden que arma todo el municipio: corre en orden los scripts que generan public/data/mapa3d/*-<id>.*, valida la
salida de cada paso y deja el informe de validación y el manifiesto de fuentes del municipio.

    python -I scripts/armar_municipio.py <DANE|id> [opciones]

    --en-seco          no escribe ni descarga nada: valida la configuración, los datos a mano, los paquetes y el orden de los pasos,
                       y valida (solo lectura) lo que ya exista. Sale con 2 si algún paso no podría correr.
    --validar          no corre ningún script: valida lo ya generado y escribe el informe y el manifiesto
    --desde P / --hasta P / --solo P[,Q] / --saltar P[,Q]   subconjunto de pasos (lo que queda fuera se da por hecho: sus
                       salidas deben existir ya)
    --procesos N       procesos a la vez, 1 (por defecto) o 2 (tope). Solo corren juntos los pasos que no comparten archivos.
    --lista            solo muestra los pasos y sus archivos

Una corrida real pesa (descargas, 10+ minutos, GB de memoria), así que NO corre sola: se envuelve en la cola de trabajos de
TRADINGBOT (C:/Users/jo/.claude/CLAUDE.md: un trabajo a la vez, prioridad IDLE, espera margen de RAM). Con la orden de arriba, el
orquestador mismo se encola (`submit`, que espera a que termine y devuelve su código) y dentro corre sus pasos de uno en uno.
Si la cola no está en el equipo, se detiene. --sin-cola (solo para pruebas) se salta esa regla.

Qué NO hace (y por qué se detiene en vez de inventar): lo que un municipio nuevo debe traer a mano (vias.igac, vias.calzada_zona,
y las exclusiones/uniones de OSM) lo pide el paso que lo usa; si falta, el plan lo marca «bloqueado» con el mensaje y no corre
nada de ese paso ni de los que dependen de él.

Salidas por municipio, en entregables/armado-municipio/<DANE>/:  informe-validacion.md y .json, manifiesto-fuentes.json, logs/<paso>.log
"""
import argparse, ast, hashlib, importlib.util, json, os, shutil, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, FIRST_COMPLETED, wait
from dataclasses import dataclass, field
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import municipio
import armar_validar as V

RAIZ = municipio.RAIZ
SCRIPTS = RAIZ / 'scripts'
COLA_PYTHON = Path(os.environ.get('RECUAPP_COLA_PYTHON', 'C:/Users/jo/Desktop/JP/TRADINGBOT/v2/.venv/Scripts/python.exe'))
COLA_DATOS = Path(os.environ.get('RECUAPP_COLA_DATOS', 'C:/Users/jo/Desktop/JP/TRADINGBOT/v2/data'))
MAX_PROCESOS = 2
COMPROBABLES = ('binarizar', 'relieve_niveles')
D = 'public/data/mapa3d/'


@dataclass
class Paso:
    id: str
    titulo: str
    cmd: list                       # argumentos tras el intérprete; {dane} se reemplaza
    entradas: list                  # rutas relativas a la raíz; {id} = número de municipio
    salidas: list
    validador: str | None = None
    tipo: str = 'py'                # py | node
    red: bool = False               # descarga de internet
    ram_mb: int = 800               # estimado (sin medir salvo lo dicho en el informe)
    minutos: int = 2                # estimado, para el tiempo límite (×6) y el plan
    aplica: object = None           # f(M) → motivo por el que no aplica (str) o None
    a_mano: object = None           # f(M) → lista de cosas que hay que traer a mano y faltan
    opcional: bool = False          # si falla, avisa y sigue
    nota: str = ''
    despues: list = field(default_factory=list)


def _no_arcgis(M):
    return None if M.catastro_arcgis() else 'el municipio no tiene catastro por servicio ArcGIS (catastro.tipo = overture)'


def _igac(M):
    f = []
    ruta = M.vias.get('igac')
    if not ruta:
        f.append(f'vias.igac en scripts/municipios/{M.dane}.json: archivo de vías del IGAC (geojson) del municipio, puesto en insumos/geografia/')
    elif not M.ruta(ruta).exists():
        f.append(f'el archivo del IGAC {ruta} no existe')
    return f


def _zona(M):
    return [] if M.vias.get('calzada_zona') else [
        f'vias.calzada_zona [x, z, radio_m] en scripts/municipios/{M.dane}.json: centro del casco urbano en el modelo del mapa y radio donde generar_calzada une las vías; para todo el municipio, un radio mayor que él (Girardota: 100000)']


def _pisos_locales(M):
    return None if (RAIZ / f'insumos/pisos-locales/pisos-locales-{M.id}.json').exists() else \
        f'no hay insumos/pisos-locales/pisos-locales-{M.id}.json (correcciones a mano; es opcional)'


def _arcgis_a_mano(M):
    c = M.catastro_arcgis()
    return [] if c else []


PASOS = [
    Paso('relieve', 'Relieve (AWS Terrain Tiles)', ['scripts/generar_relieve.py', '{dane}'], [], [D + 'relieve-{id}.json'],
         'relieve', red=True, ram_mb=600, minutos=3),
    Paso('vias_edificios', 'Vías (OSM) y edificios (Overture)', ['scripts/generar_vias_edificios.py', '{dane}'],
         [D + 'relieve-{id}.json'], [D + 'vias-{id}.json', D + 'edificios-{id}.json'], 'vias_edificios', red=True, ram_mb=1500, minutos=10),
    Paso('vias_meta', 'Etiquetas y señales de OSM', ['scripts/generar_vias_meta.py', '{dane}'],
         [D + 'vias-{id}.json', D + 'relieve-{id}.json'], [D + 'vias-meta-{id}.json', D + 'senales-{id}.json'], 'vias_meta', red=True, minutos=3),
    Paso('cauces', 'Ríos, quebradas y lagos (OSM)', ['scripts/generar_cauces.py', '{dane}'],
         [D + 'relieve-{id}.json'], [D + 'cauces-{id}.json'], 'cauces', red=True, minutos=3),
    Paso('infraestructura', 'Líneas, subestaciones y plantas (OSM)', ['scripts/generar_infraestructura.py', '{dane}'],
         [D + 'relieve-{id}.json'], [D + 'infraestructura-{id}.json'], 'infraestructura', red=True, minutos=2, opcional=True,
         nota='extra: si falla avisa y sigue'),
    Paso('catastro', 'Construcciones (catastro por servicio, o huellas de Overture)', ['scripts/generar_catastro_3d.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'vias-{id}.json', D + 'edificios-{id}.json'],
         [D + 'catastro-{id}.json', D + 'piscinas-{id}.json', D + 'canchas-{id}.json', D + 'parcelas-{id}.json'], 'catastro',
         red=True, ram_mb=1500, minutos=8),
    Paso('senalizacion', 'Cebras supuestas del casco urbano', ['scripts/generar_senalizacion.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'vias-{id}.json', D + 'vias-meta-{id}.json', D + 'catastro-{id}.json', D + 'senales-{id}.json'],
         [D + 'senales-{id}.json'], 'senalizacion', minutos=1),
    Paso('ortofoto', 'Ortofoto propia (Sentinel-2)', ['scripts/generar_ortofoto_s2.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'vias-{id}.json', D + 'edificios-{id}.json'], [D + 'ortofoto-{id}.jpg'], 'ortofoto',
         red=True, ram_mb=1500, minutos=30,
         nota='los de Girardota (cantera, barrios) se usan si existen; no hace falta que existan'),
    Paso('ortofoto_niveles', 'Ortofoto por niveles (teselas)', ['scripts/generar_ortofoto_niveles.py', '{dane}'],
         [D + 'ortofoto-{id}.jpg'], [D + 'ortofoto/{id}/indice.json'], 'ortofoto_niveles', ram_mb=600, minutos=2),
    Paso('asentar', 'Asentar vías y casas sobre el relieve (1.ª pasada)', ['scripts/asentar_vias_edificios.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'vias-{id}.json', D + 'vias-meta-{id}.json', D + 'catastro-{id}.json'],
         [D + 'rasante-{id}.json', D + 'catastro-asentado-{id}.json', 'insumos/asentamiento/conflictos-{id}.geojson'], 'asentar',
         ram_mb=1500, minutos=3),
    Paso('tallar', 'Tallar corredores en el relieve', ['scripts/tallar_corredores.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'rasante-{id}.json'], [D + 'relieve-{id}.json', 'insumos/asentamiento/relieve-{id}-sin-corredores.json'],
         'tallar', ram_mb=1500, minutos=3),
    Paso('asentar_2', 'Asentar de nuevo sobre el relieve tallado', ['scripts/asentar_vias_edificios.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'vias-{id}.json', D + 'vias-meta-{id}.json', D + 'catastro-{id}.json'],
         [D + 'rasante-{id}.json', D + 'catastro-asentado-{id}.json', 'insumos/asentamiento/conflictos-{id}.geojson'], 'asentar_final',
         ram_mb=1500, minutos=3),
    Paso('red_vial', 'Red vial oficial (IGAC) cruzada con OSM', ['scripts/red_vial_girardota.py', '{dane}'],
         [D + 'vias-{id}.json', '{igac}'], [D + 'red-vial-{id}.geojson', D + 'red-vial-{id}-informe.json', D + 'red-vial-{id}-vista.html'],
         'red_vial', a_mano=_igac, ram_mb=1000, minutos=2),
    Paso('red_vial_unificada', 'Red vial unificada', ['scripts/red_vial_unificada.py', '{dane}'],
         [D + 'vias-{id}.json', D + 'red-vial-{id}.geojson'], [D + 'red-vial-{id}-unificada.geojson', D + 'red-vial-{id}-unificada-informe.json'],
         'red_vial_unificada', ram_mb=1000, minutos=2),
    Paso('red_vial_estado', 'Tramos sin pavimentar', ['scripts/red_vial_estado.py', '{dane}'],
         [D + 'vias-{id}.json', D + 'vias-meta-{id}.json', D + 'rasante-{id}.json', D + 'red-vial-{id}-unificada.geojson'],
         [D + 'vias-estado-{id}.json'], 'red_vial_estado', minutos=1),
    Paso('ordenar_viviendas', 'Ordenar las viviendas frente a su vía', ['scripts/ordenar_viviendas.py', '{dane}'],
         [D + 'catastro-asentado-{id}.json', D + 'rasante-{id}.json'], [D + 'catastro-ordenado-{id}.json', 'insumos/asentamiento/ordenar-{id}.json'],
         'ordenar_viviendas', ram_mb=1500, minutos=3),
    Paso('cercas', 'Cercas de los predios (catastro)', ['scripts/generar_cercas.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'rasante-{id}.json', D + 'vias-{id}.json', D + 'catastro-ordenado-{id}.json'], [D + 'cercas-{id}.json'],
         'cercas', red=True, aplica=_no_arcgis, ram_mb=1500, minutos=5),
    Paso('jardines', 'Jardines y patios (catastro)', ['scripts/generar_jardines.py', '{dane}'],
         [D + 'relieve-{id}.json', D + 'vias-{id}.json', D + 'catastro-{id}.json'], [D + 'jardines-{id}.json'],
         'jardines', red=True, aplica=_no_arcgis, ram_mb=1500, minutos=5),
    Paso('pisos_imposibles', 'Corregir pisos imposibles', ['scripts/corregir_pisos_imposibles.py', '{dane}'],
         [D + 'catastro-{id}.json', D + 'catastro-asentado-{id}.json', D + 'catastro-ordenado-{id}.json'],
         [D + 'catastro-{id}.json', D + 'catastro-asentado-{id}.json', D + 'catastro-ordenado-{id}.json'], 'pisos', minutos=1),
    Paso('pisos_locales', 'Correcciones de pisos a mano (opcional)', ['scripts/aplicar_pisos_locales.py', '{dane}'],
         [D + 'catastro-{id}.json', D + 'catastro-asentado-{id}.json', D + 'catastro-ordenado-{id}.json', 'insumos/pisos-locales/pisos-locales-{id}.json'],
         [D + 'catastro-{id}.json', D + 'catastro-asentado-{id}.json', D + 'catastro-ordenado-{id}.json'], 'pisos', aplica=_pisos_locales, minutos=1),
    Paso('calzada', 'Calzada y acera: unión de todas las vías', ['scripts/generar_calzada.py', '{dane}'],
         [D + 'rasante-{id}.json', D + 'catastro-ordenado-{id}.json', D + 'relieve-{id}.json'], [D + 'calzada-{id}.json'], 'calzada',
         a_mano=_zona, ram_mb=3000, minutos=15, nota='con todo Girardota tardó >10 min (memoria sin medir: estimada)'),
    Paso('binarizar', 'Rasante y calzada en binario', ['scripts/binarizar_rasante_calzada.mjs', '{id}'],
         [D + 'rasante-{id}.json', D + 'calzada-{id}.json'], [D + 'rasante-{id}.bin', D + 'calzada-{id}.bin'], None, tipo='node', ram_mb=600, minutos=1),
    Paso('relieve_niveles', 'Relieve en binario por niveles', ['scripts/niveles_relieve.mjs', '{id}'],
         [D + 'relieve-{id}.json', D + 'ortofoto/{id}/indice.json'], [D + 'relieve-{id}.bin'], None, tipo='node', ram_mb=600, minutos=1),
    Paso('precalcular_cauces', 'Precálculo de cauces', ['scripts/precalcular_cauces.mjs', '{id}'],
         [D + 'cauces-{id}.json', D + 'rasante-{id}.bin', D + 'relieve-{id}.json'], [D + 'cauces-{id}.json'], 'precalcular_cauces', tipo='node', ram_mb=600, minutos=1),
]

# Los scripts que NO entran porque son de Girardota por naturaleza (T31, «Qué sigue fijo a Girardota») o no los usa el mapa:
FUERA = {
    'generar_barrios.py': 'capa de manzanas del AMVA y nombres del PBOT 2020 de Girardota',
    'generar_cantera.py': 'la cantera de Girardota', 'proyectar_trafico_trapiche.py': 'el peaje El Trapiche',
    'estimar_trafico_vias.py': 'calibrado con Girardota', 'generar_puntos.py': 'puntos de interés de Girardota',
    'generar_tanques.py': 'patio de tanques de Girardota', 'generar_instalaciones_agua.py': 'figura del PBOT de Girardota',
    'generar_redes_agua.py': 'geoportal de EPM (solo cubre su zona)', 'nivelar_plataformas.py': 'plataformas de Girardota',
    'generar_equipamientos_catastro.py': 'necesita los puntos de interés del municipio (T48/T35)',
    'generar_industrias_catastro.py': 'necesita el inventario de industrias del municipio (T48/T35)',
    'ordenar_manzanas.py': 'su salida (edificios-ordenados) no la lee el mapa', 'generar_relieve_vectorial.py': 'solo la usa una página de Girardota',
    'precalcular_sin_industrias.py': 'abre Chromium con la compilación del mapa (que sigue fija a Girardota, T48): se corre aparte, después de compilar',
    'hornear_teselas.mjs / hornear_hlod.mjs': 'necesitan el volcado del navegador (T41/T46): se corren aparte',
}


# ── resolución de rutas y plan ────────────────────────────────────────────────────────────────────────────
def resolver(M, plantilla):
    if plantilla == '{igac}':
        return M.vias.get('igac') or '(vias.igac sin configurar)'
    return plantilla.format(id=M.id, dane=M.dane)


def comando(M, p):
    interprete = sys.executable if p.tipo == 'py' else (shutil.which('node') or 'node')
    args = [a.format(id=M.id, dane=M.dane) for a in p.cmd]
    return ([interprete, '-I'] if p.tipo == 'py' else [interprete]) + args


def importaciones_que_faltan(script):
    """Paquetes de terceros que el script importa al nivel del módulo (fuera de try) y que este intérprete no tiene."""
    try:
        arbol = ast.parse((RAIZ / script).read_text(encoding='utf-8'))
    except (OSError, SyntaxError):
        return []
    faltan = []
    for nodo in arbol.body:
        nombres = [a.name for a in nodo.names] if isinstance(nodo, ast.Import) else \
                  [nodo.module] if isinstance(nodo, ast.ImportFrom) and nodo.module and nodo.level == 0 else []
        for n in nombres:
            raiz = n.split('.')[0]
            if raiz in sys.stdlib_module_names or (SCRIPTS / f'{raiz}.py').exists():
                continue
            if importlib.util.find_spec(raiz) is None:
                faltan.append(raiz)
    return sorted(set(faltan))


def cadena_de_pasos(M):
    """Pasos con su estado: correr | omitido | bloqueado, y de qué otros pasos depende (por archivos compartidos)."""
    pasos = []
    for p in PASOS:
        motivo = p.aplica(M) if p.aplica else None
        pasos.append({'p': p, 'omitido': motivo, 'bloqueos': [], 'por_hacer': [],
                      'entradas': [resolver(M, x) for x in p.entradas], 'salidas': [resolver(M, x) for x in p.salidas]})
    vivos = [x for x in pasos if not x['omitido']]
    for i, x in enumerate(vivos):
        previos = vivos[:i]
        for y in previos:     # conflicto de archivos: leo lo que otro escribe, escribo lo que otro lee o escribe
            if set(x['entradas']) & set(y['salidas']) or set(x['salidas']) & set(y['entradas']) or set(x['salidas']) & set(y['salidas']):
                x['bloqueos'].append(y['p'].id)
        for d in x['p'].despues:
            if d not in x['bloqueos']:
                x['bloqueos'].append(d)
    return pasos


def evaluar(M, pasos, seleccion):
    """Marca por_hacer (lo que impide correr cada paso) mirando lo que ya existe y lo que producirán los pasos anteriores."""
    producido = set()
    bloqueados = set()
    for x in pasos:
        p = x['p']
        x['en_seleccion'] = p.id in seleccion
        if x['omitido']:
            continue
        faltan = []
        if p.a_mano:
            faltan += [f'a mano: {t}' for t in p.a_mano(M)]
        if p.tipo == 'py':
            faltan += [f'paquete de Python «{m}» no instalado en {sys.executable}' for m in importaciones_que_faltan(p.cmd[0])]
        for e in x['entradas']:
            if e.startswith('(vias.igac'):
                continue                        # ya lo dice a_mano
            if not (RAIZ / e).exists() and e not in producido:
                faltan.append(f'falta la entrada {e}')
        if any(b in bloqueados for b in x['bloqueos']):
            faltan.append('depende de un paso bloqueado: ' + ', '.join(b for b in x['bloqueos'] if b in bloqueados))
        x['por_hacer'] = faltan
        if faltan and x['en_seleccion']:
            bloqueados.add(p.id)
        producido |= set(x['salidas'])


def seleccionar(pasos, a):
    ids = [x['p'].id for x in pasos]
    for nombre in [a.desde, a.hasta] + (a.solo or []) + (a.saltar or []):
        if nombre and nombre not in ids:
            sys.exit(f'No hay un paso «{nombre}». Pasos: {", ".join(ids)}')
    sel = list(ids)
    if a.desde: sel = sel[ids.index(a.desde):]
    if a.hasta: sel = [i for i in sel if ids.index(i) <= ids.index(a.hasta)]
    if a.solo: sel = [i for i in sel if i in a.solo]
    if a.saltar: sel = [i for i in sel if i not in a.saltar]
    return sel


def revisar_configuracion(M):
    """(errores, avisos) de la configuración del municipio y de lo que solo una persona puede decidir."""
    e = list(municipio.comprobar(M))
    a = []
    if not M.vias['osm_ids_excluidos'] and not M.vias['uniones']:
        a.append('vias.osm_ids_excluidos y vias.uniones están vacías: revisa a ojo el mapa por vías de OSM que atraviesen canchas o queden sueltas')
    if M.catastro.get('tipo') == 'overture':
        a.append('catastro.tipo = overture: sin pisos ni uso, solo huellas de Overture/OSM; no habrá cercas ni jardines')
    elif not M.catastro.get('canchas_cubiertas'):
        a.append('catastro.canchas_cubiertas vacío: las canchas cubiertas se dibujarán como descubiertas')
    if (RAIZ / f'{D}vias-{M.id}.json').exists() and not (RAIZ / f'public/data/mapa/municipios.json').exists():
        e.append('falta public/data/mapa/municipios.json')
    return e, a


# ── ejecución ─────────────────────────────────────────────────────────────────────────────────────────
def huella(ruta):
    h = hashlib.sha256()
    with open(ruta, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def correr_paso(M, x, carpeta):
    p = x['p']
    cmd = comando(M, p)
    (carpeta / 'logs').mkdir(parents=True, exist_ok=True)
    log = carpeta / 'logs' / f'{p.id}.log'
    t0 = time.time()
    env = {**os.environ, 'PYTHONIOENCODING': 'utf-8', 'PYTHONUTF8': '1'}
    with open(log, 'wb') as f:
        f.write(f'$ {" ".join(cmd)}\n'.encode())
        try:
            r = subprocess.run(cmd, cwd=RAIZ, stdout=f, stderr=subprocess.STDOUT, env=env, timeout=max(600, p.minutos * 60 * 6), stdin=subprocess.DEVNULL)
            codigo = r.returncode
        except subprocess.TimeoutExpired:
            codigo = 'tiempo agotado'
    return {'codigo': codigo, 'segundos': round(time.time() - t0, 1), 't0': t0, 'log': log.relative_to(RAIZ).as_posix()}


def cola_de_log(ruta, n=12):
    try:
        return (RAIZ / ruta).read_text(encoding='utf-8', errors='replace').strip().splitlines()[-n:]
    except OSError:
        return []


def validar_paso(M, x, t0=None):
    """Salidas presentes (y, si t0, escritas en esta corrida) y validador del paso → (metricas, errores, avisos)."""
    p = x['p']
    e, viejos = [], []
    for s in x['salidas']:
        ruta = RAIZ / s
        if not ruta.exists():
            e.append(f'no dejó {s}')
        elif ruta.stat().st_size == 0:
            e.append(f'{s} quedó vacío')
        elif t0 is not None and ruta.stat().st_mtime < t0 - 2:
            viejos.append(f'{s} no se reescribió en esta corrida (los pasos idempotentes no tocan lo que ya está bien; si no esperabas esto, mira el log)')
    if not e and p.tipo == 'node' and p.id in COMPROBABLES:      # esos scripts traen su propia comprobación sin pérdida (--comprobar)
        r = subprocess.run([shutil.which('node') or 'node', p.cmd[0], str(M.id), '--comprobar'], cwd=RAIZ, capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode != 0:
            e.append(f'{p.cmd[0]} --comprobar falló: ' + (r.stdout + r.stderr).strip()[-400:])
    if e or not p.validador:
        return {}, e, viejos
    try:
        m, e2, a = V.VALIDADORES[p.validador](M)
    except Exception as ex:
        return {}, [f'el validador no pudo leer la salida: {type(ex).__name__}: {ex}'], viejos
    return m, e2, a + viejos


def ejecutar(M, pasos, sel, a, carpeta):
    resultados = {}
    hechos, fallo = set(), None
    cola = [x for x in pasos if not x['omitido'] and x['p'].id in sel]
    ids_cola = {x['p'].id for x in cola}
    n = min(a.procesos, MAX_PROCESOS)

    def trabajo(x):
        r = correr_paso(M, x, carpeta)
        return x, r

    with ThreadPoolExecutor(max_workers=n) as pool:
        corriendo = {}
        while (cola or corriendo):
            if not fallo:
                for x in list(cola):
                    if len(corriendo) >= n:
                        break
                    pendientes = [b for b in x['bloqueos'] if b in ids_cola and b not in hechos]
                    if pendientes:
                        continue
                    cola.remove(x)
                    print(f'▶ {x["p"].id}: {x["p"].titulo}', flush=True)
                    corriendo[pool.submit(trabajo, x)] = x
            if not corriendo:
                break
            listos, _ = wait(corriendo, return_when=FIRST_COMPLETED)
            for fut in listos:
                x = corriendo.pop(fut)
                _, r = fut.result()
                p = x['p']
                if r['codigo'] != 0:
                    m, e, av = {}, [f'el script terminó con código {r["codigo"]}; últimas líneas de {r["log"]}:'] + ['    ' + l for l in cola_de_log(r['log'])], []
                else:
                    m, e, av = validar_paso(M, x, r['t0'])
                res = {**r, 'metricas': m, 'errores': e, 'avisos': av}
                resultados[p.id] = res
                print(f'{"✗" if e else "✓"} {p.id} ({r["segundos"]:.0f} s)', flush=True)
                for t in e: print('    ✗', t)
                for t in av: print('    ·', t)
                if e and p.opcional:
                    res['avisos'] += ['paso opcional: falló y se siguió'] ; res['errores'] = []; res['opcional_fallido'] = e
                    hechos.add(p.id)
                elif e:
                    fallo = fallo or p.id
                else:
                    hechos.add(p.id)
    return resultados, fallo


# ── informes ──────────────────────────────────────────────────────────────────────────────────────────
def manifiesto(M, pasos, resultados):
    capas = json.loads((RAIZ / 'public/data/fuentes.json').read_text(encoding='utf-8'))['capas']
    archivos, vistos = [], set()
    for x in pasos:
        if x['omitido']:
            continue
        for s in x['salidas']:
            if s in vistos or not (RAIZ / s).exists():
                continue
            vistos.add(s)
            rp = s[len('public/'):] if s.startswith('public/') else None
            ent = V.entrada_de_fuentes(rp, capas) if rp else None
            archivos.append({'archivo': s, 'bytes': (RAIZ / s).stat().st_size, 'sha256': huella(RAIZ / s), 'paso': x['p'].id,
                             'entrada_en_fuentes': ent['archivo'] if ent else None,
                             'fuentes': [{k: f.get(k) for k in ('nombre', 'licencia', 'uso_comercial') if k in f} for f in (ent or {}).get('fuentes', [])],
                             'supuesto': (ent or {}).get('supuesto')})
    return {
        'municipio': {'dane': M.dane, 'id': M.id, 'nombre': M.nombre, 'departamento': M.cfg.get('departamento')},
        'generado': time.strftime('%Y-%m-%d %H:%M:%S'),
        'configuracion': {k: M.cfg.get(k) for k in ('relieve', 'ortofoto', 'edificios', 'pbot')} | {'catastro': {k: M.catastro.get(k) for k in ('tipo', 'servicio', 'creditos')}, 'vias_igac': M.vias.get('igac')},
        'recuadro_oficial': M.recuadro, 'recuadro_con_margen': M.recuadro_con_margen,
        'fuentes_json': 'public/data/fuentes.json (una entrada por patrón de archivo; las licencias y créditos viven allí)',
        'sin_entrada_en_fuentes': [f['archivo'] for f in archivos if f['archivo'].startswith('public/') and f['entrada_en_fuentes'] is None],
        'archivos': archivos,
    }


def informe_md(M, pasos, sel, resultados, fallo, cfg_e, cfg_a, modo, man=None):
    L = [f'# Informe de validación · {M.nombre} ({M.dane}, id {M.id})', '',
         f'{time.strftime("%Y-%m-%d %H:%M")} · modo: {modo} · `python -I scripts/armar_municipio.py {M.dane}`', '']
    bloq = [x['p'].id for x in pasos if not x['omitido'] and x['p'].id in sel and x['por_hacer'] and x['p'].id not in resultados]
    malos = [i for i, r in resultados.items() if r['errores']]
    if fallo:
        estado = 'FALLÓ en «' + fallo + '»'
    elif cfg_e:
        estado = 'con errores de configuración'
    elif malos:
        estado = 'la validación de lo ya generado falla en: ' + ', '.join(malos)
    elif bloq:
        estado = f'NO se puede armar todavía: {len(bloq)} paso(s) bloqueado(s) ({", ".join(bloq)})'
    else:
        estado = 'sin errores'
    L += [f'**Resultado: {estado}.**', '']
    if cfg_e or cfg_a:
        L += ['## Configuración', *[f'- ✗ {t}' for t in cfg_e], *[f'- · {t}' for t in cfg_a], '']
    L += ['## Pasos', '', '| paso | estado | s | métricas |', '|---|---|---|---|']
    for x in pasos:
        p = x['p']
        r = resultados.get(p.id)
        if x['omitido']:
            est, seg, met = f'omitido: {x["omitido"]}', '', ''
        elif r:
            est = 'ERROR' if r['errores'] else ('ok (con avisos)' if r['avisos'] else 'ok')
            seg, met = f'{r["segundos"]:.0f}' if 'segundos' in r else '', ', '.join(f'{k}={v}' for k, v in r['metricas'].items())
        elif x['por_hacer'] and p.id in sel:
            est, seg, met = 'bloqueado', '', ''
        elif p.id not in sel:
            est, seg, met = 'fuera de la selección', '', ''
        else:
            est, seg, met = 'por correr', '', ''
        L.append(f'| `{p.id}` | {est} | {seg} | {met} |')
    L.append('')
    for x in pasos:
        p = x['p']; r = resultados.get(p.id)
        items = ([f'✗ {t}' for t in r['errores']] + [f'· {t}' for t in r['avisos']]) if r else []
        items += [f'⛔ {t}' for t in x['por_hacer'] if p.id in sel and not x['omitido'] and not r]
        if items:
            L += [f'### {p.id}', *[f'- {t}' for t in items], '']
    if man:
        L += ['## Fuentes', f'{len(man["archivos"])} archivos con huella en `manifiesto-fuentes.json`.']
        if man['sin_entrada_en_fuentes']:
            L += ['', '✗ Sin entrada en `public/data/fuentes.json` (el prebuild de licencias los rechazaría):', *[f'- {t}' for t in man['sin_entrada_en_fuentes']]]
        L.append('')
    L += ['## Lo que no corre este orquestador', *[f'- `{k}`: {v}' for k, v in FUERA.items()], '']
    return '\n'.join(L)


# ── línea de órdenes ──────────────────────────────────────────────────────────────────────────────────
def analizar(argv):
    ap = argparse.ArgumentParser(description='Arma public/data de un municipio (T32).', add_help=True)
    ap.add_argument('municipio', help='código DANE (05308) o número de municipio (49)')
    ap.add_argument('--en-seco', action='store_true')
    ap.add_argument('--validar', action='store_true')
    ap.add_argument('--lista', action='store_true')
    ap.add_argument('--desde'); ap.add_argument('--hasta')
    ap.add_argument('--solo', type=lambda s: s.split(',')); ap.add_argument('--saltar', type=lambda s: s.split(','))
    ap.add_argument('--procesos', type=int, default=1, choices=[1, 2])
    ap.add_argument('--en-cola', action='store_true', help='(interno) ya corre dentro de un trabajo de la cola')
    ap.add_argument('--sin-cola', action='store_true', help='(solo pruebas) no pasar por la cola de TRADINGBOT')
    return ap.parse_args(argv)


def por_la_cola(M, pasos, sel, argv):
    if not COLA_PYTHON.exists():
        sys.exit(f'No encuentro la cola de trabajos ({COLA_PYTHON}). Una corrida real debe ir por ella (C:/Users/jo/.claude/CLAUDE.md); '
                 'si este equipo no la tiene, dilo y se decide aparte (--sin-cola la salta, bajo tu responsabilidad).')
    ram = max([x['p'].ram_mb for x in pasos if not x['omitido'] and x['p'].id in sel] or [800])
    cmd = [str(COLA_PYTHON), '-m', 'eim.operation.jobs', '--data-dir', str(COLA_DATOS), 'submit', '--name', f'armar-{M.dane}',
           '--cwd', str(RAIZ), '--min-ram-mb', str(ram), '--', sys.executable, '-I', 'scripts/armar_municipio.py', *argv, '--en-cola']
    print('Se encola el trabajo (espera margen de CPU y RAM; la salida queda en TRADINGBOT/v2/data/jobs/out/):\n  ' + ' '.join(cmd), flush=True)
    sys.exit(subprocess.run(cmd, cwd=RAIZ).returncode)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    a = analizar(argv)
    M = municipio.cargar(a.municipio)
    pasos = cadena_de_pasos(M)
    sel = seleccionar(pasos, a)
    evaluar(M, pasos, sel)
    cfg_e, cfg_a = revisar_configuracion(M)
    carpeta = RAIZ / 'entregables/armado-municipio' / M.dane

    if a.lista:
        for x in pasos:
            p = x['p']
            print(f'{p.id:20s} {"omitido: " + x["omitido"] if x["omitido"] else p.titulo}\n    lee:   {", ".join(x["entradas"]) or "-"}\n    deja:  {", ".join(x["salidas"])}'
                  f'\n    espera a: {", ".join(x["bloqueos"]) or "-"}{"  [red]" if p.red else ""}  ~{p.minutos} min, {p.ram_mb} MB (estimado)')
        return 0

    if a.en_seco or a.validar:
        resultados = {}
        for x in pasos:
            if x['omitido'] or x['p'].id not in sel:
                continue
            if all((RAIZ / s).exists() for s in x['salidas']):     # solo lectura: valida lo que ya hay
                m, e, av = validar_paso(M, x)
                resultados[x['p'].id] = {'metricas': m, 'errores': e, 'avisos': av}
        man = manifiesto(M, pasos, resultados) if a.validar else None
        md = informe_md(M, pasos, sel, resultados, None, cfg_e, cfg_a, 'en seco (nada se escribió ni se descargó)' if a.en_seco else 'validar lo ya generado', man)
        if a.en_seco:
            print(md)
            bloqueados = [x['p'].id for x in pasos if not x['omitido'] and x['p'].id in sel and x['por_hacer'] and not all((RAIZ / s).exists() for s in x['salidas'])]
            malos = [i for i, r in resultados.items() if r['errores']]
            return 1 if cfg_e or malos else (2 if bloqueados else 0)
        carpeta.mkdir(parents=True, exist_ok=True)
        (carpeta / 'informe-validacion.md').write_text(md, encoding='utf-8')
        (carpeta / 'informe-validacion.json').write_text(json.dumps({'resultados': resultados, 'configuracion': {'errores': cfg_e, 'avisos': cfg_a}}, ensure_ascii=False, indent=1), encoding='utf-8')
        (carpeta / 'manifiesto-fuentes.json').write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding='utf-8')
        print(md)
        return 1 if cfg_e or any(r['errores'] for r in resultados.values()) or man['sin_entrada_en_fuentes'] else 0

    # corrida real
    if cfg_e:
        print('La configuración tiene errores; no se corre nada:'); [print('  ✗', t) for t in cfg_e]
        return 1
    bloq = [(x['p'].id, x['por_hacer']) for x in pasos if not x['omitido'] and x['p'].id in sel and x['por_hacer']]
    if bloq:
        print('Hay pasos que no pueden correr; no se corre nada hasta que se resuelva (o se excluyan con --saltar / --hasta):')
        for i, f in bloq:
            print(f'  ⛔ {i}'); [print('       -', t) for t in f]
        return 2
    if not (a.en_cola or a.sin_cola):
        por_la_cola(M, pasos, sel, argv)
    carpeta.mkdir(parents=True, exist_ok=True)
    resultados, fallo = ejecutar(M, pasos, sel, a, carpeta)
    # paso final: fuentes y licencias
    man = manifiesto(M, pasos, resultados)
    if not fallo:
        r_lic = subprocess.run([shutil.which('node') or 'node', 'scripts/comprobar_licencias.mjs'], cwd=RAIZ, capture_output=True, text=True, encoding='utf-8')
        err = []
        if man['sin_entrada_en_fuentes']:
            err.append('archivos sin entrada en public/data/fuentes.json: ' + ', '.join(man['sin_entrada_en_fuentes']))
        if r_lic.returncode != 0:
            err.append('scripts/comprobar_licencias.mjs falló: ' + (r_lic.stdout + r_lic.stderr).strip()[-600:])
        resultados['fuentes'] = {'codigo': 0, 'segundos': 0, 'metricas': {'archivos': len(man['archivos'])}, 'errores': err, 'avisos': []}
        if err:
            fallo = 'fuentes'
            for t in err: print('    ✗', t)
    md = informe_md(M, pasos, sel, resultados, fallo, cfg_e, cfg_a, 'corrida real', man)
    (carpeta / 'informe-validacion.md').write_text(md, encoding='utf-8')
    (carpeta / 'informe-validacion.json').write_text(json.dumps({'resultados': resultados, 'fallo': fallo, 'configuracion': {'errores': cfg_e, 'avisos': cfg_a}}, ensure_ascii=False, indent=1), encoding='utf-8')
    (carpeta / 'manifiesto-fuentes.json').write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Informe: {(carpeta / "informe-validacion.md").relative_to(RAIZ)}')
    if fallo:
        print(f'⛔ Se detuvo en «{fallo}». Para seguir tras corregir la causa: python -I scripts/armar_municipio.py {M.dane} --desde {fallo}')
        return 1
    print('✓ Municipio armado.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
