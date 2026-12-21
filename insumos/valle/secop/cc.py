# Copias (CC) y, para los «por confirmar», un «Para» alternativo, con correos oficiales de SECOP II (datos.gov.co):
# b6m4-qgqv (PAA, departamento_paa Caldas/Quindío/Risaralda) y 4ex9-j3n8 (contactos de entidades de los tres). Adaptado de insumos/santander/secop/cc.py.
#   python -I insumos/valle/secop/cc.py      → secop/cc.json
# Solo cuentan correos del dominio oficial de la alcaldía, que salgan de la propia alcaldía (mismo NIT) o de su dominio
# publicado en SIGEP. Nunca se deducen por patrón.
import json, re, csv, unicodedata, collections, pathlib
R = pathlib.Path(__file__).parent.parent
load = lambda p: json.loads((R / p).read_text(encoding='utf-8'))
plano = lambda s: unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
nit = lambda s: ''.join(c for c in str(s) if c.isdigit())[:9]
alc = list(csv.DictReader(open(R / 'alcaldias_candidato.csv', encoding='utf-8-sig')))
U = {plano(x['municipio']): x for x in load('universo_alcaldias.json')}
DIV = {x['cod_mpio']: ('cali' if plano(x['nom_mpio']) == 'santiago de cali' else plano(x['nom_mpio'])) for x in load('divipola.json')}
paa, con = load('secop/paa.json'), load('secop/contactos.json')
codigo_nit = {c['codigo_entidad']: nit(c.get('nit_entidad')) for c in con}

fuentes = collections.defaultdict(dict)      # correo -> {fuente: año}
por_nit = collections.defaultdict(set)       # nit -> correos
for p in paa:
    e = (p.get('correo_contacto') or '').strip().lower()
    if '@' not in e: continue
    fuentes[e]['PAA'] = max(fuentes[e].get('PAA', ''), p['anno'])
    n = codigo_nit.get(p['codigo_entidad'])
    if n: por_nit[n].add(e)
for c in con:
    for k in ('correo_electronico', 'correo_representante_legal'):
        e = (c.get(k) or '').strip().lower()
        if '@' in e:
            fuentes[e].setdefault('registro', ''); por_nit[nit(c.get('nit_entidad'))].add(e)

NO = re.compile(r'concejo|personer|hospital|^ese|judicial|inspecc|comisar|contratac|compras|almacen|tesorer|hacienda|presupuesto|archivo|pqr|siau|nomina|control|juridic|sisben|vivienda|deporte|cultura|transito|umata|agro|ambient|victima|salud|biblioteca|enlace|prensa|comunica|sistemas|calidad|talento|recaudo|impuesto|tics?$|notifica')
CLASES = [('Despacho', r'^(alcaldia|alcalde|alcaldesa|despacho|alcaldiamunicipal|secretariaprivada|secdespacho)'),
          ('Planeación', r'planeacion'), ('Gobierno / Administrativa', r'gobierno|general|administrativ'),
          ('Educación / Social', r'educacion|social|desarrollo'), ('Atención', r'^(contactenos|contactanos|contacto|ventanillaunica|atencion)')]


def clase(local):
    for i, (n, rx) in enumerate(CLASES):
        if re.search(rx, local): return i, n


salida = []
for a in alc:
    m = a['municipio']; u = U[DIV[a['dane']]]
    mio = nit(u['ccb_nit_inst'])
    to = a['correo_sigep']
    dom = {to.split('@')[1]} if a['bandera'] not in ('personal', 'dominio raro', 'sin correo', 'no apto') else set()
    propios = por_nit.get(mio, set())
    if not dom:  # dominio oficial que usa la propia alcaldía (mismo NIT) en SECOP
        dom = {e.split('@')[1] for e in propios if re.search(r'\.gov\.co$', e) and not re.search(r'personer|concejo|hospital|ese|empresa|emp', e.split('@')[1])}
    cands = []
    for e in set(fuentes) | propios:
        if '@' not in e or e == to or e.split('@')[1] not in dom: continue
        loc = e.split('@')[0]
        c = clase(loc)
        if not c or NO.search(loc) or 'palneacion' in loc or 'apoyo' in loc or 'auxiliar' in loc: continue
        if not re.fullmatch(r'[\w.\-]+', loc): continue
        f = fuentes.get(e, {})
        cands.append((c[0], -int(f.get('PAA') or 0), len(loc), e, c[1], f, e in propios))
    cands.sort()
    alterno = ''
    if a['bandera'] in ('personal', 'dominio raro', 'sin correo', 'no apto'):
        prim = [c for c in cands if c[0] in (0, 4)]
        if prim: alterno = prim[0][3]; cands = [c for c in cands if c[3] != alterno]
    cc, vistas = [], collections.Counter()
    for c in cands:
        if c[0] < 4 and vistas[c[0]] < 1: cc.append(c); vistas[c[0]] += 1
    salida.append({'municipio': m, 'para_sigep': to, 'bandera': a['bandera'], 'para_alterno_secop': alterno,
                   'dominio': sorted(dom), 'cc': [c[3] for c in cc],
                   'detalle': [(c[3], c[4], c[5], 'mismo NIT' if c[6] else 'dominio') for c in cc]})
(R / 'secop' / 'cc.json').write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding='utf-8')
n = collections.Counter(len(s['cc']) for s in salida)
print(len(salida), 'municipios · copias por municipio:', sorted(n.items()))
for s in salida:
    if s['bandera'] in ('personal', 'dominio raro', 'sin correo', 'no apto'):
        print('  POR CONFIRMAR', s['municipio'], '|', s['para_sigep'], '→', s['para_alterno_secop'] or '(sin alterno)', '|', ','.join(s['cc']))
