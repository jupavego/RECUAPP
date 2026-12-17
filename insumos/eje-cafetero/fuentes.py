"""Bases abiertas de Caldas (17), Quindío (63) y Risaralda (66): DIVIPOLA y SIGEP (datos.gov.co).
  python -I insumos/eje-cafetero/fuentes.py   -> divipola.json y universo_alcaldias.json
"""
import json, pathlib, urllib.parse, urllib.request

AQUI = pathlib.Path(__file__).parent
DEPS = {'17': 'Caldas', '63': 'Quindío', '66': 'Risaralda'}


def get(recurso, **q):
    u = f'https://www.datos.gov.co/resource/{recurso}.json?' + urllib.parse.urlencode({f'${k}': v for k, v in q.items()})
    return json.loads(urllib.request.urlopen(u, timeout=90).read().decode('utf-8'))


div = get('gdxc-w37w', where="cod_dpto in('17','63','66')", limit=200)
uni = get('h7zv-k39x', where="iddepartamento in('17','63','66') AND naturaleza_juridica='ALCALDÍA'", limit=500)
for n, d in (('divipola', div), ('universo_alcaldias', uni)):
    (AQUI / f'{n}.json').write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
for c, n in DEPS.items():
    print(n, 'DIVIPOLA', sum(x['cod_dpto'] == c for x in div), 'SIGEP', sum(x['iddepartamento'] == c for x in uni))

# SECOP II: plan anual de adquisiciones y contactos de entidades, para las copias (cc.py)
def paginas(recurso, where):
    out = []
    while True:
        d = get(recurso, where=where, order=':id', limit=50000, offset=len(out))
        out += d
        if len(d) < 50000: return out


NOMBRES = "('Caldas','Quindío','Quindio','Risaralda')"
for n, d in (('paa', get('b6m4-qgqv', where=f'departamento_paa in{NOMBRES} AND anno>=\'2024\'', limit=50000)),
             ('contactos', paginas('4ex9-j3n8', f'departamento in{NOMBRES}'))):
    (AQUI / 'secop').mkdir(exist_ok=True)
    (AQUI / 'secop' / f'{n}.json').write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
    print(n, len(d), 'renglones')
