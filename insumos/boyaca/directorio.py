"""Directorio de alcaldías de Boyacá: index.json y alcaldias_candidato.csv.

  python -I insumos/boyaca/directorio.py
Fuentes: DIVIPOLA (datos.gov.co gdxc-w37w) → divipola_15.json; SIGEP «Universo de entidades» (h7zv-k39x) →
universo_alcaldias_15.json; nombres: Boyacá Radio 1-nov-2023 → alcaldes_boyacaradio2023.txt, con los cambios
conocidos por elecciones atípicas (CAMBIOS, abajo).
"""
import csv, json, pathlib, re, unicodedata

AQUI = pathlib.Path(__file__).parent
plano = lambda s: unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper().strip()

# Tildes que faltan en la nota de prensa y nombre oficial de DIVIPOLA
NOMBRE = {'Gameza': 'Gámeza', 'Umbita': 'Úmbita', 'Beteitiva': 'Betéitiva', 'Güicán': 'Güicán de la Sierra'}
# Cambios posteriores a 2023 (prensa, búsqueda web del 2026-12-13)
CAMBIOS = {
    'Tunja': ('Rafael Guillermo Acevedo Pedroza', 'elección atípica 26-jul-2026 (nulidad de Mikhail Krasnov); El Espectador, Caracol'),
    'Chitaraque': ('Óscar Fernando Calvo Hurtado', 'elección atípica 6-jul-2025, 53,35 % (muerte de Carlos Alberto Amador Ramos, 26-mar-2025; Wilson Jesús Parra Abaunza fue encargado); Boyacá 7 Días, 95.6 FM Gobernación'),
    'Duitama': ('Ingrith Rocío Bernal Mejía', 'elección atípica 4-may-2025 (nulidad de José Luis Bohórquez); Blu Radio. Tenía demanda por inhabilidad'),
}
# Alcalde por confirmar (vacío desde 2026-12-13). Belén: «Cabeto Pérez Díaz» es el nombre con que figura en resultados 2023, Gobernación y la alcaldía.
DUDA = {}

prensa = {}
for l in open(AQUI / 'alcaldes_boyacaradio2023.txt', encoding='utf-8'):
    if l.startswith('#') or '|' not in l: continue
    m, a, _ = l.rstrip('\n').split('|')
    prensa[plano(NOMBRE.get(m, m))] = (NOMBRE.get(m, m), a)
sigep = {plano(x['municipio']): x for x in json.loads((AQUI / 'universo_alcaldias_15.json').read_text(encoding='utf-8'))}


def tokens(s):
    return {t for t in re.split(r'\W+', plano(s)) if len(t) > 2}


def bandera(correo):
    c = (correo or '').strip().lower()
    if '@' not in c: return 'sin correo'
    dom = c.split('@')[1]
    if re.search(r'(hotmail|yahoo|gmail|outlook|live)\.', dom): return 'personal'
    if not re.fullmatch(r'[a-z]+-boyaca\.gov\.co', dom): return 'dominio raro'
    if not re.match(r'(alcaldia|contactenos|contactanos|despacho|alcalde|ventanilla|atencion)', c): return 'buzón de dependencia'
    return 'ok'


index, filas = [], []
for x in json.loads((AQUI / 'divipola_15.json').read_text(encoding='utf-8')):
    k = plano(x['nom_mpio']); muni, alc = prensa[k]; s = sigep[k]
    fuente = 'Boyacá Radio 2023'
    if muni in CAMBIOS: alc, fuente = CAMBIOS[muni]
    rep = (s.get('nombre_representante') or '').strip()
    coincide = 'si' if len(tokens(alc) & tokens(rep)) >= 2 else 'no'
    correo = (s.get('email') or '').strip()
    b = bandera(correo)
    index.append({'dane': x['cod_mpio'], 'municipio': muni})
    filas.append({'dane': x['cod_mpio'], 'municipio': muni, 'correo_sigep': correo.lower() if '@' in correo else '',
                  'bandera': b, 'web': s.get('ccb_pagina_web', ''), 'alcalde': alc, 'fuente_alcalde': fuente,
                  'alcalde_por_confirmar': DUDA.get(muni, ''), 'representante_sigep': rep,
                  'coincide_con_sigep': coincide, 'telefono': s.get('ccb_telefono', '')})
(AQUI / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding='utf-8')
with open(AQUI / 'alcaldias_candidato.csv', 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(filas[0])); w.writeheader(); w.writerows(filas)
from collections import Counter
print(len(filas), Counter(r['bandera'] for r in filas), 'coinciden con SIGEP:', sum(r['coincide_con_sigep'] == 'si' for r in filas))
for r in filas:
    if r['bandera'] != 'ok': print(' ', r['municipio'], '|', r['correo_sigep'], '|', r['bandera'])
print('no coinciden:', ', '.join(f"{r['municipio']} ({r['representante_sigep']})" for r in filas if r['coincide_con_sigep'] == 'no'))
