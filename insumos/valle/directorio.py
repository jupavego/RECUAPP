"""index.json y alcaldias_candidato.csv de Valle del Cauca (adaptado de insumos/cundinamarca/directorio.py).

  python -I insumos/valle/directorio.py
Fuentes: fuentes.py (DIVIPOLA y SIGEP) y alcaldes.txt (Municipio|Alcalde|fuente; lo que no esté ahí sale del representante de SIGEP).
"""
import csv, json, pathlib, re, unicodedata

AQUI = pathlib.Path(__file__).parent
DEPS = {'76': 'Valle del Cauca'}
plano = lambda s: unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper().strip()
MENORES = {'De', 'Del', 'La'}


def titulo(s):
    p = [w.capitalize() for w in s.split()]
    return ' '.join(w.lower() if i and w in MENORES else w for i, w in enumerate(p))


def tokens(s):
    return {t for t in re.split(r'\W+', plano(s)) if len(t) > 2}


def bandera(correo):
    c = (correo or '').strip().lower()
    if '@' not in c: return 'sin correo'
    local, dom = c.split('@')
    if re.search(r'(hotmail|yahoo|gmail|outlook|live)\.', dom): return 'personal'
    if not dom.endswith('.gov.co') and dom != 'municipiodepacora.gov.co': return 'dominio raro'
    if re.search(r'personal|humana|humano|sistemas|institucional|gobiernoenlinea|hospital', c): return 'no apto'
    if not re.match(r'(alcaldia|contactenos|contactanos|contacto|despacho|alcalde|ventanilla|atencion|servicioalcliente)', local): return 'buzón de dependencia'
    return 'ok'


# Nombres de municipio con su escritura normal (DIVIPOLA viene en mayúsculas)
def nombre(s):
    return titulo(s)


prensa = {}
f = AQUI / 'alcaldes.txt'
for l in f.read_text(encoding='utf-8').splitlines() if f.exists() else []:
    if l.startswith('#') or '|' not in l: continue
    m, a, fu = l.split('|'); prensa[plano(m)] = (a, fu)
sigep = {(x['iddepartamento'], plano(x['municipio'])): x for x in json.loads((AQUI / 'universo_alcaldias.json').read_text(encoding='utf-8'))}

index, filas = [], []
for x in sorted(json.loads((AQUI / 'divipola.json').read_text(encoding='utf-8')), key=lambda x: x['cod_mpio']):
    dep = x['cod_dpto']; k = plano(x['nom_mpio']); s = sigep[(dep, 'CALI' if k == 'SANTIAGO DE CALI' else k)]; muni = 'Cali' if k == 'SANTIAGO DE CALI' else nombre(x['nom_mpio'])
    rep = (s.get('nombre_representante') or '').strip(); rep = '' if rep == 'NULL' else ' '.join(rep.split())
    alc, fuente = prensa.get(k, (titulo(rep), 'SIGEP'))
    correo = (s.get('email') or '').strip()
    index.append({'dane': x['cod_mpio'], 'municipio': muni, 'departamento': DEPS[dep]})
    filas.append({'dane': x['cod_mpio'], 'departamento': DEPS[dep], 'municipio': muni, 'correo_sigep': correo.lower() if '@' in correo else '',
                  'bandera': bandera(correo), 'web': '' if s.get('ccb_pagina_web', 'NULL') in ('NULL', None) else s['ccb_pagina_web'],
                  'alcalde': alc, 'fuente_alcalde': fuente, 'representante_sigep': rep,
                  'coincide_con_sigep': 'si' if len(tokens(alc) & tokens(rep)) >= 2 else 'no'})
(AQUI / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding='utf-8')
with open(AQUI / 'alcaldias_candidato.csv', 'w', encoding='utf-8-sig', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(filas[0])); w.writeheader(); w.writerows(filas)
from collections import Counter
print(len(filas), Counter(r['bandera'] for r in filas), '· sin alcalde:', [r['municipio'] for r in filas if not r['alcalde']])
for r in filas:
    if r['bandera'] != 'ok': print(' ', r['municipio'], '|', r['correo_sigep'], '|', r['bandera'])
