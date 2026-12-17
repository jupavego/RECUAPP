"""Directorio de alcaldías de Cundinamarca: index.json y alcaldias_candidato.csv (adaptado de insumos/boyaca/directorio.py).

  python -I insumos/cundinamarca/directorio.py
Fuentes: DIVIPOLA (datos.gov.co gdxc-w37w, cod_dpto 25) → divipola_25.json; SIGEP «Universo de entidades» (h7zv-k39x) →
universo_alcaldias_25.json; nombres: Blu Radio 30-oct-2023 → alcaldes_bluradio2023.txt, con los cambios conocidos (CAMBIOS).
"""
import csv, json, pathlib, re, unicodedata

AQUI = pathlib.Path(__file__).parent
plano = lambda s: unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper().strip()

# Nombre corto para el correo y la propuesta (DIVIPOLA: «Villa de San Diego de Ubaté»)
NOMBRE = {'Villa de San Diego de Ubaté': 'Ubaté'}
# Cambios posteriores a 2023 (prensa, búsqueda web del 2026-12-15)
CAMBIOS = {
    'Villeta': ('Bernardo Olaya Triana', 'elección atípica 9-nov-2025, 39,48 % (nulidad de Yosimar Reyes Acevedo); Registraduría, El Espectador'),
}
DUDA = {}

prensa = {}
for l in open(AQUI / 'alcaldes_bluradio2023.txt', encoding='utf-8'):
    if l.startswith('#') or '|' not in l: continue
    m, a, _ = l.rstrip('\n').split('|')
    prensa[plano(m)] = (NOMBRE.get(m, m), a)
sigep = {plano(x['municipio']): x for x in json.loads((AQUI / 'universo_alcaldias_25.json').read_text(encoding='utf-8'))}


def tokens(s):
    return {t for t in re.split(r'\W+', plano(s)) if len(t) > 2}


def bandera(correo):
    c = (correo or '').strip().lower()
    if '@' not in c: return 'sin correo'
    dom = c.split('@')[1]
    if re.search(r'(hotmail|yahoo|gmail|outlook|live)\.', dom): return 'personal'
    if not dom.endswith('.gov.co'): return 'dominio raro'
    if re.search(r'personal|humana|recursoshumanos|sistemas|institucional|gobiernoenlinea', c.split('@')[0]): return 'no apto'   # nómina, sistemas…
    if not re.match(r'(alcaldia|contactenos|contactanos|contacto|despacho|alcalde|ventanilla|atencion)', c): return 'buzón de dependencia'
    return 'ok'


index, filas = [], []
for x in json.loads((AQUI / 'divipola_25.json').read_text(encoding='utf-8')):
    k = plano(x['nom_mpio']); muni, alc = prensa[k]; s = sigep[k]
    fuente = 'Blu Radio 2023'
    if muni in CAMBIOS: alc, fuente = CAMBIOS[muni]
    rep = (s.get('nombre_representante') or '').strip()
    rep = '' if rep == 'NULL' else rep
    coincide = 'si' if len(tokens(alc) & tokens(rep)) >= 2 else 'no'
    correo = (s.get('email') or '').strip()
    b = bandera(correo)
    web = s.get('ccb_pagina_web', '') or ''
    index.append({'dane': x['cod_mpio'], 'municipio': muni})
    filas.append({'dane': x['cod_mpio'], 'municipio': muni, 'correo_sigep': correo.lower() if '@' in correo else '',
                  'bandera': b, 'web': '' if web == 'NULL' else web, 'alcalde': alc, 'fuente_alcalde': fuente,
                  'alcalde_por_confirmar': DUDA.get(muni, ''), 'representante_sigep': rep,
                  'coincide_con_sigep': coincide, 'telefono': s.get('ccb_telefono', '')})
(AQUI / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding='utf-8')
with open(AQUI / 'alcaldias_candidato.csv', 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(filas[0])); w.writeheader(); w.writerows(filas)
from collections import Counter
print(len(filas), Counter(r['bandera'] for r in filas), 'coinciden con SIGEP:', sum(r['coincide_con_sigep'] == 'si' for r in filas))
for r in filas:
    if r['bandera'] != 'ok': print(' ', r['municipio'], '|', r['correo_sigep'], '|', r['bandera'])
