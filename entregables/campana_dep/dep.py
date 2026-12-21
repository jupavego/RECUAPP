"""Campaña de correos para UN departamento (generaliza entregables/valle/valle.py). Un solo script para cualquier departamento.

  python -X utf8 -I insumos/campana_dep/preparar.py <slug> <código> "<Nombre>"      # 1) datos (sin Chrome)
  python -X utf8 -I entregables/campana_dep/dep.py <slug> datos                     # 2) decide alcalde, Para y CC → muestra-<slug>/subregion.json + informe
  python -X utf8 -I entregables/campana_dep/dep.py <slug> html | correos            # 3) textos
  python -X utf8 -I entregables/campana_dep/dep.py <slug> pdf [nombres]             # 4) abre Chrome: va por la cola de TRADINGBOT
  python -X utf8 -I entregables/campana_dep/dep.py <slug> gmail [nombres]           # 5) gmail.js + lista índice → PDF para los lotes
  python -X utf8 -I entregables/campana_dep/dep.py <slug> control | tablero AAAA-MM-DD   # 6) envios.md / tablero (lee muestra-<slug>/borradores.json)

Reglas aprendidas en el Valle (2026-12-21):
 · El gancho es SIEMPRE el plan indicativo del SisPT (indicadores); no se buscan planes en PDF.
 · Alcalde: el de SIGEP solo se usa con nombre si lo respalda SECOP II o PEP (`confirmados.json`); si no, saludo genérico «Señor(a) Alcalde(sa)».
   Si SIGEP está vacío y PEP trae un solo nombre vigente desde 2024, se usa ese (una fuente, queda anotado).
 · Para: el de SIGEP solo si es institucional (bandera «ok») y su dominio lleva el nombre del municipio. Si no, el «Despacho» de SECOP II
   (mismo NIT), o el alterno de SECOP; un buzón de dependencia queda como último recurso y «por confirmar».
 · Ajustes a mano en insumos/<slug>/overrides.json: {"alcaldes": {"Muni": "Nombre" | ""}, "para": {"Muni": ["correo"]}, "cc": {"Muni": [...]},
   "excluir": {"Muni": "motivo"}, "dudas": {"Muni": "texto"}}
"""
import csv, importlib.util, json, pathlib, re, sys, unicodedata

AQUI = pathlib.Path(__file__).parent
ENT = AQUI.parent
RAIZ = ENT.parent
SLUG = sys.argv[1]
INS = RAIZ / 'insumos' / SLUG
OUT = ENT / f'muestra-{SLUG}'
CFG = json.loads((INS / 'config.json').read_text(encoding='utf-8'))
DEPTO = CFG['nombre']


def modulo(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


san = modulo('santander', ENT / 'santander' / 'santander.py')
san.INS, san.OUT = INS, OUT          # html(), pdf() y elegidos() de Santander leen estas globales
camp = san.camp
OV = json.loads((INS / 'overrides.json').read_text(encoding='utf-8')) if (INS / 'overrides.json').exists() else {}
letras = lambda s: re.sub(r'[^a-z]', '', unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower())
NO_CC = re.compile(r'(personal|humana|recursoshumanos|sistemas|institucional|gobiernoenlinea|soporte)')


def leer_csv(nombre):
    return {r['dane']: r for r in csv.DictReader(open(INS / nombre, encoding='utf-8-sig'))}


def dominio_ok(correo, muni):
    """El dominio debe llevar el nombre del municipio (Pradera traía un correo de palmira-valle.gov.co).
    Basta una palabra distintiva del nombre (San José de Toluviejo → «toluviejo»; Colosó → «colos»)."""
    d = letras(correo.split('@')[-1]); m = letras(muni)
    if m in d or m[:6] in d: return True
    sin = {'san', 'santa', 'santo', 'santiago', 'de', 'del', 'la', 'las', 'los', 'el', 'y'}
    pal = [letras(w) for w in re.split(r"\s+", unicodedata.normalize('NFD', muni).encode('ascii', 'ignore').decode().lower()) if w not in sin]
    return any(len(w) >= 4 and w[:max(4, len(w) - 1)] in d for w in pal)


def datos():
    sispt, alc = leer_csv('sispt_resumen.csv'), leer_csv('alcaldias_candidato.csv')
    cc = {c['municipio']: c for c in json.loads((INS / 'secop' / 'cc.json').read_text(encoding='utf-8'))}
    fuentes = json.loads((INS / 'secop' / 'fuentes_alcalde.json').read_text(encoding='utf-8'))
    conf = json.loads((INS / 'secop' / 'confirmados.json').read_text(encoding='utf-8'))
    munis, informe = [], []
    for x in json.loads((INS / 'index.json').read_text(encoding='utf-8')):
        m = x['municipio']; a, s, c, f = alc[x['dane']], sispt.get(x['dane']), cc[m], fuentes[m]
        notas, faltas = [], []
        # alcalde
        if m in OV.get('alcaldes', {}): nombre, ok = OV['alcaldes'][m], True
        elif conf[m]: nombre, ok = a['alcalde'], True
        elif not f['sigep'] and len(f['pep']) == 1: nombre, ok = ' '.join(w.capitalize() for w in f['pep'][0].split()), True; notas.append('nombre de PEP/SIGEP (una sola fuente)')
        else:
            nombre, ok = '', False
            faltas.append('alcalde sin contrastar: saludo genérico' + (f" (SIGEP: {f['sigep']}" + (f"; PEP: {', '.join(f['pep'])}" if f['pep'] else '') + ')' if f['sigep'] or f['pep'] else ''))
        if m in OV.get('dudas', {}): faltas.append(OV['dudas'][m])
        # Para
        correo = a['correo_sigep']; para = []
        if m in OV.get('para', {}): para = OV['para'][m]
        elif a['bandera'] == 'ok' and dominio_ok(correo, m): para = [correo]
        else:
            desp = [d for d in c['detalle'] if d[1] == 'Despacho' and d[3] in ('mismo NIT', 'dominio') and dominio_ok(d[0], m)]
            desp.sort(key=lambda d: d[3] != 'mismo NIT')
            motivo = a['bandera'] if a['bandera'] != 'ok' else 'dominio ajeno'
            if desp: para = [desp[0][0]]; notas.append(f"Para = Despacho de SECOP II ({desp[0][3]}); SIGEP trae «{correo or 'vacío'}» ({motivo})")
            elif c['para_alterno_secop'] and dominio_ok(c['para_alterno_secop'], m): para = [c['para_alterno_secop']]; notas.append(f"Para de SECOP II; SIGEP trae «{correo or 'vacío'}» ({motivo})"); faltas.append('confirmar el Para de SECOP')
            elif correo and a['bandera'] == 'buzón de dependencia' and dominio_ok(correo, m): para = [correo]; faltas.append(f'el Para es un buzón de dependencia ({correo})')
            else: faltas.append(f"sin correo oficial (SIGEP: {correo or 'vacío'}, {motivo})")
        ccs = [e for e in OV.get('cc', {}).get(m, c['cc']) if e not in para and not NO_CC.search(e.split('@')[0]) and dominio_ok(e, m)]
        n = int(s['productos']) if s else 0
        excl = OV.get('excluir', {}).get(m) or ('' if n else 'sin plan indicativo en SisPT') or ''
        if not para and not excl: excl = 'sin correo oficial'
        munis.append({'municipio': m, 'departamento': DEPTO, 'dane': x['dane'], 'indicadores': n, 'plan': s['plan'] if s else '', 'paginas': 0,
                      'gancho': 'indicadores' if n else '', 'plan_url': '', 'alcalde': nombre, 'nombre_confirmado': ok,
                      'para': para, 'cc': ccs, 'notas': notas, 'faltas': faltas, 'excluir': excl})
        informe.append((m, nombre or '(genérico)', ','.join(para), len(ccs), notas, faltas, excl))
    OUT.mkdir(exist_ok=True)
    (OUT / 'subregion.json').write_text(json.dumps({'departamento': DEPTO, 'municipios': munis}, ensure_ascii=False, indent=1), encoding='utf-8')
    (OUT / 'contactos.json').write_text(json.dumps({m['municipio']: m['cc'] for m in munis if m['cc']}, ensure_ascii=False, indent=1), encoding='utf-8')
    sin = [m for m in munis if m['excluir']]
    print(len(munis), 'municipios;', len(munis) - len(sin), 'con borrador posible;', sum(1 for m in munis if m['nombre_confirmado']), 'con nombre respaldado;',
          sum(1 for m in munis if not m['faltas']), 'sin ninguna duda')
    for m, nom, para, ncc, notas, faltas, excl in informe:
        if notas or faltas or excl: print(f' · {m}: {nom} → {para or "—"} (+{ncc} cc)', '|', '; '.join(notas + faltas + ([f"EXCLUIDO: {excl}"] if excl else [])))


def cuerpo(plantilla, x):
    return plantilla.format(alcalde=x['alcalde'], muni=x['municipio'], n=x['indicadores'], video=camp.VIDEO, depto=x['departamento'])


def marca_nombre(h):
    h = h.replace('<b>RECUAPP</b>', '<b>RECUA APP</b>')
    return re.sub(r'(?<![\w/.-])RECUAPP(?![\w/-]|\.\w)', 'Recua App', h)


def html(nombres):
    sel = [x['municipio'] for x in san.elegidos(nombres)]
    san.html(sel)


def correos(nombres):
    d = OUT / 'correos'; d.mkdir(parents=True, exist_ok=True)
    plantilla = (AQUI / 'cuerpo.txt').read_text(encoding='utf-8')
    for x in san.elegidos(nombres):
        m = x['municipio']; s = camp.slug(m)
        j = {'para': x['para'], 'cc': x['cc'], 'asunto': camp.asunto(m), 'cuerpo': cuerpo(plantilla, x),
             'adjunto': f'entregables/muestra-{SLUG}/municipios/RECUAPP-propuesta-{s}.pdf', 'por_confirmar': x['faltas']}
        (d / f'{s}.json').write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding='utf-8')
    print('correos:', len(san.elegidos(nombres)))


def control():
    f = OUT / 'borradores.json'
    borr = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    todos = json.loads((OUT / 'subregion.json').read_text(encoding='utf-8'))['municipios']
    def estado(m):
        if m['excluir']: return 'sin borrador: ' + m['excluir']
        pdf = OUT / 'municipios' / f"RECUAPP-propuesta-{camp.slug(m['municipio'])}.pdf"
        base = 'borrador ' + borr[m['municipio']] if m['municipio'] in borr else ('listo' if pdf.exists() else 'PDF sin imprimir')
        return base + ('' if not m['faltas'] else ' · ' + '; '.join(m['faltas']))
    filas = [f"| {m['municipio']} | {m['dane']} | {m['indicadores']} | {m['alcalde'] or '(genérico)'} | {' · '.join(m['para']) or '—'} | {', '.join(m['cc'])} | {estado(m)} | {'; '.join(m['notas'])} |" for m in todos]
    (OUT / 'envios.md').write_text(
        f'# Control de envíos — {DEPTO}\n\nGenerado por `entregables/campana_dep/dep.py {SLUG} control`. {len(todos)} municipios; borradores en Gmail: {len(borr)}.\n\n'
        '| Municipio | DANE | Indicadores | Alcalde(sa) | Para | Copias (CC) | Estado | Notas |\n|---|---|---|---|---|---|---|---|\n' + '\n'.join(filas) + '\n', encoding='utf-8')
    print('envios.md escrito')


def gmail(nombres):
    """gmail.js = plantilla RCT + datos RC {d:[[muni, indicadores, alcalde, depto, para, cc], …]} en el ORDEN de la lista impresa (índice = i del fragmento A)."""
    sel = [x for x in san.elegidos(nombres) if (OUT / 'municipios' / f"RECUAPP-propuesta-{camp.slug(x['municipio'])}.pdf").exists()]
    if not sel: sys.exit('gmail: no hay PDF impresos; corre antes «dep.py <slug> pdf» (por la cola de TRADINGBOT)')
    base = dict(sel[0]); base.update(departamento='{depto}', municipio='{muni}', alcalde='{alcalde}', indicadores='{pags}')
    plantilla = cuerpo((AQUI / 'cuerpo.txt').read_text(encoding='utf-8'), base)
    d = [[x['municipio'], x['indicadores'], x['alcalde'], x['departamento'], ','.join(x['para']), ','.join(x['cc'])] for x in sel]
    js = ('localStorage.RCT=' + json.dumps(plantilla, ensure_ascii=False) + ';localStorage.RC=JSON.stringify('
          + json.dumps({'sub': DEPTO, 'd': d}, ensure_ascii=False, separators=(',', ':')) + ');JSON.parse(localStorage.RC).d.length')
    (OUT / 'gmail.js').write_text(js, encoding='utf-8')
    ruta = f'C:\\\\Users\\\\jo\\\\Desktop\\\\JP\\\\RECUAPP\\\\entregables\\\\muestra-{SLUG}\\\\municipios\\\\'
    for i, x in enumerate(d): print(i, x[0], ruta.replace('\\\\', '\\') + f'RECUAPP-propuesta-{camp.slug(x[0])}.pdf')


def tablero(prevista):
    ENV = ENT / 'tablero-campana' / 'envios.json'
    datos_ = json.loads((OUT / 'subregion.json').read_text(encoding='utf-8'))['municipios']
    borr = json.loads((OUT / 'borradores.json').read_text(encoding='utf-8')) if (OUT / 'borradores.json').exists() else {}
    rows = json.loads(ENV.read_text(encoding='utf-8'))
    fijos = {'Enviado', 'Respondido', 'Radicado', 'Reunión agendada', 'Rebote parcial', 'Rebote total', 'Datos enviados'}
    previos = {(r['departamento'], r['municipio']): r for r in rows if r.get('departamento') == DEPTO}
    otros = [r for r in rows if r.get('departamento') != DEPTO]
    ajenos = {r['municipio'].split(' (')[0] for r in otros}
    nuevos = []
    for d in datos_:
        m = d['municipio']; nombre = f'{m} ({DEPTO})' if m in ajenos or sum(x['municipio'] == m for x in datos_) > 1 else m
        if (DEPTO, nombre) in previos and previos[DEPTO, nombre]['estado'] in fijos:
            nuevos.append(previos[DEPTO, nombre]); continue
        notas = '; '.join(d.get('notas') or [])
        r = {'subregion': DEPTO, 'departamento': DEPTO, 'municipio': nombre, 'alcalde': d['alcalde'] or 'saludo genérico', 'para': ','.join(d['para']),
             'cc': ','.join(d['cc']), 'fecha_envio': '', 'hora': '', 'radicado': ''}
        if m in borr:
            extra = ' Por confirmar: ' + '; '.join(d['faltas']) + '.' if d['faltas'] else ''
            r.update(estado='Borrador', fecha_prevista=prevista, accion='Revisar y enviar desde Gmail',
                     novedad=f'Borrador en recuaapp@gmail.com ({borr[m]}) con el PDF adjunto y firma de texto; gancho: {d["indicadores"]} indicadores del SisPT.' + extra + (f' Nota: {notas}' if notas else ''))
        else:
            faltas = '; '.join(d.get('faltas') or []) or d['excluir'] or 'sin borrador'
            r.update(estado='Sin propuesta', novedad=faltas[0].upper() + faltas[1:], accion='Conseguir el correo oficial o el plan para armar el borrador')
        nuevos.append(r)
    ENV.write_text(json.dumps(otros + nuevos, ensure_ascii=False, indent=1), encoding='utf-8')
    from collections import Counter
    print(len(nuevos), dict(Counter(r['estado'] for r in nuevos)))


if __name__ == '__main__':
    orden, resto = sys.argv[2], sys.argv[3:]
    if orden == 'datos': datos()
    elif orden == 'control': control()
    elif orden == 'tablero': tablero(resto[0])
    else: {'html': html, 'correos': correos, 'pdf': san.pdf, 'gmail': gmail}[orden](resto)
