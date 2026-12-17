"""Propuesta y correo de Recua App para los municipios de Cundinamarca (copiado de entregables/boyaca/boyaca.py). Gancho: indicadores de producto del plan indicativo (SisPT)
o, si SisPT no está, las páginas del Plan de Desarrollo 2024-2027 (insumos/cundinamarca/planes/paginas.csv, como en Antioquia).

  python -I entregables/cundinamarca/cundinamarca.py datos                 # muestra-cundinamarca/subregion.json
  python -I entregables/cundinamarca/cundinamarca.py html ["Zipaquirá" …]      # sin nombres: todos los que tienen plan SisPT
  python -I entregables/cundinamarca/cundinamarca.py correos ["Zipaquirá" …]
  python -I entregables/cundinamarca/cundinamarca.py pdf "Zipaquirá" …         # abre Chrome: va por la cola de TRADINGBOT
  python -I entregables/cundinamarca/cundinamarca.py control               # muestra-cundinamarca/envios.md
  python -I entregables/cundinamarca/cundinamarca.py gmail [nombres]        # muestra-cundinamarca/gmail.js (RCT + RC)

Reutiliza entregables/santander/santander.py (que a su vez usa la plantilla de Antioquia sin tocarla): solo cambian
las rutas, los datos y el cuerpo del correo (entregables/cundinamarca/cuerpo.txt: enlace a /girardota/ y firma de TEXTO,
porque con la tarjeta en imagen Gmail bloqueó el PDF como «executables and archives»).
"""
import csv, importlib.util, json, pathlib, re, sys

AQUI = pathlib.Path(__file__).parent
ENT = AQUI.parent
RAIZ = ENT.parent
INS = RAIZ / 'insumos' / 'cundinamarca'
OUT = ENT / 'muestra-cundinamarca'


def modulo(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


san = modulo('santander', ENT / 'santander' / 'santander.py')
san.INS, san.OUT = INS, OUT          # html(), pdf() y elegidos() de Santander leen estas globales
camp = san.camp
MALOS = ('personal', 'dominio raro', 'sin correo', 'no apto')


def leer_csv(nombre):
    f = INS / nombre
    return {r['dane']: r for r in csv.DictReader(open(f, encoding='utf-8-sig'))} if f.exists() else {}


def datos():
    sispt, alc, pags = leer_csv('sispt_resumen.csv'), leer_csv('alcaldias_candidato.csv'), leer_csv('planes/paginas.csv')
    cc = {c['municipio']: c for c in json.loads((INS / 'secop' / 'cc.json').read_text(encoding='utf-8'))}
    munis = []
    for x in json.loads((INS / 'index.json').read_text(encoding='utf-8')):
        a, s, c = alc[x['dane']], sispt.get(x['dane']), cc[x['municipio']]
        n = int(s['productos']) if s and int(s['productos']) else 0
        p = pags.get(x['dane']); np_ = int(p['paginas']) if p and int(p['paginas'] or 0) >= camp.MIN_PAGS else 0
        para, notas, faltas = [a['correo_sigep']] if a['correo_sigep'] else [], [], []
        if a['bandera'] in MALOS:
            if c['para_alterno_secop']:
                para = [c['para_alterno_secop']]
                notas.append(f"Para tomado de SECOP II (mismo NIT); SIGEP trae «{a['correo_sigep'] or 'sin correo'}» ({a['bandera']})")
                faltas.append('confirmar el Para de SECOP')
            else:
                para = []; faltas.append(f"sin correo oficial (SIGEP: {a['correo_sigep'] or 'vacío'}, {a['bandera']})")
        elif a['bandera'] != 'ok':
            notas.append(f"el Para es un buzón de dependencia ({a['correo_sigep']})")
        if a['alcalde_por_confirmar']: faltas.append('alcalde por confirmar: ' + a['alcalde_por_confirmar'])
        gancho = 'indicadores' if n else 'paginas' if np_ else ''
        if not gancho: faltas.append('sin plan: ni SisPT ni el PDF del Plan de Desarrollo')
        if gancho == 'paginas' and np_ < 120:   # puede ser solo el acuerdo o un proyecto: abrir el PDF antes de enviar
            faltas.append(f"confirmar que el PDF ({np_} págs.) es el plan completo: {p['titulo'][:70]}")
        if a['fuente_alcalde'] != 'Blu Radio 2023': notas.append('alcalde: ' + a['fuente_alcalde'])
        munis.append({'municipio': x['municipio'], 'dane': x['dane'], 'indicadores': n, 'plan': s['plan'] if s else '', 'paginas': np_,
                      'gancho': gancho, 'plan_url': p['url'] if p and np_ else '',
                      'alcalde': a['alcalde'], 'nombre_confirmado': a['coincide_con_sigep'] == 'si',
                      'para': para, 'cc': [x for x in c['cc'] if not re.match(r'(personal|humana|recursoshumanos|sistemas|institucional|gobiernoenlinea)@', x)],  # buzones no aptos, como en el Para
                      'notas': notas, 'faltas': faltas,
                      # excluir = no se genera PDF ni correo; el resto queda generado aunque tenga dudas
                      'excluir': '' if gancho else 'sin plan: ni SisPT ni el PDF del Plan de Desarrollo'})
    OUT.mkdir(exist_ok=True)
    (OUT / 'subregion.json').write_text(json.dumps({'departamento': 'Cundinamarca', 'municipios': munis}, ensure_ascii=False, indent=1), encoding='utf-8')
    (OUT / 'contactos.json').write_text(json.dumps({m['municipio']: m['cc'] for m in munis if m['cc']}, ensure_ascii=False, indent=1), encoding='utf-8')
    listos = [m for m in munis if not m['faltas']]
    print(len(munis), 'municipios;', sum(1 for m in munis if m['indicadores']), 'con plan SisPT;', sum(1 for m in munis if m['gancho'] == 'paginas'), 'con páginas del PDF;', len(listos), 'listos sin dudas;',
          sum(m['nombre_confirmado'] for m in listos), 'de ellos con nombre contrastado en SIGEP')


def cuerpo(plantilla, x):
    m = x['municipio']; t = plantilla.format(alcalde=x['alcalde'], muni=m, n=x['indicadores'], video=camp.VIDEO)
    if x['gancho'] == 'paginas':
        a = (f"El plan indicativo 2024-2027 que {m} reportó al DNP (SisPT) tiene {x['indicadores']} indicadores de producto. "
             "Es un trabajo enorme, y merece que la gente pueda verlo sin tener que revisarlos uno por uno.")
        assert a in t
        t = t.replace(a, f"El Plan de Desarrollo 2024-2027 de {m} tiene {x['paginas']} páginas. "
                         "Es un trabajo enorme, y merece que la gente pueda verlo sin tener que leerlas todas.")
        t = t.replace('preparada con base en su plan indicativo.', 'preparada con base en su plan de desarrollo.')
    return t


def marca_nombre(h):
    """Nombre de marca para personas: «Recua App» (RECUA APP en el encabezado en mayúsculas). Rutas y archivos siguen RECUAPP."""
    h = h.replace('<b>RECUAPP</b>', '<b>RECUA APP</b>')
    return re.sub(r'(?<![\w/.-])RECUAPP(?![\w/-]|\.\w)', 'Recua App', h)


def html(nombres):
    """Con indicadores: la versión de Santander. Con páginas: la plantilla de Antioquia tal cual (gancho de páginas),
    sin la fila SisPT en fuentes y con el directorio de SIGEP."""
    sel = san.elegidos(nombres)
    ind = [x['municipio'] for x in sel if x['gancho'] == 'indicadores']
    if ind: san.html(ind)
    pag = [x for x in sel if x['gancho'] == 'paginas']
    if not pag: return
    gn = san.modulo('gn', ENT / 'muestra-nordeste' / 'generar_nordeste.py'); gm = gn.gm
    gm.base = gm.base.replace('</style>', gn.CSS + camp.CSS_MODS + '</style>', 1)
    filas = list(gn.FILAS); del filas[1]
    filas[-1] = ('#8FD6B0', 'Directorio de entidades públicas', 'Correos institucionales publicados en datos.gov.co (SIGEP), para dirigir esta propuesta.', 'Función Pública')
    gn.FILAS = filas
    mods = (ENT / 'campana' / 'modulos.html').read_text(encoding='utf-8').replace('@@CAB@@', gm.cab('Módulos en desarrollo'))
    out = OUT / 'municipios'; out.mkdir(parents=True, exist_ok=True)
    for x in pag:
        muni, n = x['municipio'], x['paginas']
        h = gm.exigir(gm.construir(muni, n), 'Noviembre de 2026', 'Diciembre de 2026')
        marca = '<!-- 8 · EL RETO + CONTACTO -->'; assert marca in h
        f = gn.fuentes(muni, n, x['dane'])
        if len(muni) > 12:
            f = f.replace('font-size:34pt">Fuentes empleadas en el análisis', 'font-size:28pt">Fuentes del análisis', 1)
            f = f.replace('<div class="tabla-f">', '<div class="tabla-f" style="gap:1.8mm">', 1)
        h = gm.renumerar(h.replace(marca, mods.replace('@@MUNI@@', muni) + f + marca, 1))
        h = h.replace('url(../img/', 'url(../../muestra-municipios/img/').replace('src="../img/', 'src="../../muestra-municipios/img/')
        h = h.replace('url(img/', 'url(../../muestra-municipios/img/')
        h = marca_nombre(h)
        (out / f'{camp.slug(muni)}.html').write_text(h, encoding='utf-8'); print('html', camp.slug(muni), n, 'págs.')


def correos(nombres):
    d = OUT / 'correos'; d.mkdir(parents=True, exist_ok=True)
    plantilla = (AQUI / 'cuerpo.txt').read_text(encoding='utf-8')
    for x in san.elegidos(nombres):
        m = x['municipio']; s = camp.slug(m)
        j = {'para': x['para'], 'cc': x['cc'], 'asunto': camp.asunto(m),
             'cuerpo': cuerpo(plantilla, x),
             'adjunto': f'entregables/muestra-cundinamarca/municipios/RECUAPP-propuesta-{s}.pdf',
             'por_confirmar': x['faltas']}
        (d / f'{s}.json').write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding='utf-8')
        print('correo', s)


def control():
    f = OUT / 'borradores.json'   # municipio → fecha del borrador en Gmail (verificado con su PDF)
    global BORR; BORR = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    todos = json.loads((OUT / 'subregion.json').read_text(encoding='utf-8'))['municipios']
    def estado(m):
        if m['excluir']: return 'sin propuesta: ' + m['excluir']
        pdf = OUT / 'municipios' / f"RECUAPP-propuesta-{camp.slug(m['municipio'])}.pdf"
        base = 'listo' if pdf.exists() else 'PDF sin imprimir'
        if m['municipio'] in BORR: base = 'borrador ' + BORR[m['municipio']]
        return base + ('' if not m['faltas'] else ' · por confirmar: ' + '; '.join(m['faltas']))
    filas = [f"| {m['municipio']} | {m['dane']} | {m['indicadores'] or (str(m['paginas']) + ' págs.' if m['paginas'] else '—')} | {m['alcalde']}{'' if m['nombre_confirmado'] else ' (sin contrastar)'} | "
             f"{' · '.join(m['para']) or '—'} | {', '.join(m['cc'])} | {estado(m)} | {'; '.join(m['notas'])} |" for m in todos]
    n_listo = sum(1 for m in todos if not m['excluir'] and not m['faltas'])
    (OUT / 'envios.md').write_text(
        '# Control de envíos — Cundinamarca\n\n'
        f'Generado por `entregables/cundinamarca/cundinamarca.py control`. {len(todos)} municipios; {n_listo} listos sin dudas. '
        f'Borradores en Gmail (recuaapp@gmail.com, firma de texto, PDF adjunto): {len(BORR)}, verificados uno por uno. Nada se ha enviado.\n\n'
        '- Para: correo institucional de SIGEP (datos.gov.co h7zv-k39x). Si SIGEP trae un correo personal o de dominio raro, se propone el '
        'de la propia alcaldía en SECOP II (mismo NIT) y queda «por confirmar»; nunca se deduce por patrón.\n'
        '- Copias (CC): SECOP II (b6m4-qgqv y 4ex9-j3n8), detalle en `insumos/cundinamarca/secop/cc.json`. Ninguna dirección se probó enviando.\n'
        '- Nombres: Blu Radio, 30-oct-2023 (la nota abrevia algunos nombres). Cambio conocido: Villeta (atípica 9-nov-2025: Bernardo Olaya Triana). '
        'Soacha completado con el expediente judicial (Víctor Julián Sánchez Acosta). «sin contrastar» = no coincide con el representante de SIGEP '
        '(que suele estar desactualizado). Antes de enviar, confirmar que cada alcalde sigue en el cargo.\n'
        '- Gancho: indicadores de producto del plan indicativo 2024-2027 en SisPT (DNP); mientras SisPT no responda, las páginas del PDF del '
        'Plan de Desarrollo 2024-2027 publicado por la alcaldía (`insumos/cundinamarca/planes/paginas.csv`, con el enlace de cada uno).\n'
        '- Correo: `entregables/cundinamarca/cuerpo.txt` (enlace a https://recuaapp.com/girardota/ y firma de texto, sin la tarjeta). '
        'Plazo de respuesta: 15 días hábiles desde la radicación (Ley 1755 de 2015, art. 14).\n\n'
        '| Municipio | DANE | Indicadores / páginas | Alcalde(sa) | Para | Copias (CC) | Estado | Notas |\n|---|---|---|---|---|---|---|---|\n'
        + '\n'.join(filas) + '\n', encoding='utf-8')
    print('envios.md:', n_listo, 'listos sin dudas de', len(todos))


def gmail(nombres):
    """gmail.js: plantilla RCT (cuerpo con firma de texto) y datos RC {sub, d:[[muni, págs, alcalde, femenino, para, cc], …]}.
    Solo los que tienen PDF impreso y no están excluidos."""
    sel = [x for x in san.elegidos(nombres) if (OUT / 'municipios' / f"RECUAPP-propuesta-{camp.slug(x['municipio'])}.pdf").exists()]
    base = dict(sel[0]); base.update(municipio='{muni}', alcalde='{alcalde}', paginas='{pags}', gancho='paginas', indicadores=0)
    plantilla = cuerpo((AQUI / 'cuerpo.txt').read_text(encoding='utf-8'), base)
    d = [[x['municipio'], x['paginas'], x['alcalde'], 0, ','.join(x['para']), ','.join(x['cc'])] for x in sel]
    js = ('localStorage.RCT=' + json.dumps(plantilla, ensure_ascii=False) + ';localStorage.RC=JSON.stringify('
          + json.dumps({'sub': 'Cundinamarca', 'd': d}, ensure_ascii=False, separators=(',', ':')) + ');JSON.parse(localStorage.RC).d.length')
    (OUT / 'gmail.js').write_text(js, encoding='utf-8')
    for i, x in enumerate(d): print(i, x[0], f'RECUAPP-propuesta-{camp.slug(x[0])}.pdf', 'SIN PARA' if not x[4] else '')


if __name__ == '__main__':
    orden, nombres = sys.argv[1], sys.argv[2:]
    if orden == 'datos': datos()
    elif orden == 'control': control()
    else: {'html': html, 'correos': correos, 'pdf': san.pdf, 'gmail': gmail}[orden](nombres)
