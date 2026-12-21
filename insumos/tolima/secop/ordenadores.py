"""Quién firma como ordenador del gasto en los contratos de cada alcaldía desde 2025 (SECOP II, jbjy-vk9h).
Sirve para contrastar el nombre del alcalde(sa). Solo trae nombres y conteos. Escribe secop/ordenadores.json."""
import json, pathlib, time, urllib.parse, urllib.request
AQUI = pathlib.Path(__file__).parent
ms = json.loads((AQUI.parents[2] / 'entregables/muestra-tolima/subregion.json').read_text(encoding='utf-8'))['municipios']


def pide(params):
    u = 'https://www.datos.gov.co/resource/jbjy-vk9h.json?' + urllib.parse.urlencode(params)
    for k in range(4):
        try: return json.load(urllib.request.urlopen(u, timeout=120))
        except Exception as e: err = e; time.sleep(3)
    raise err


out = {}
for m in ms:
    if m['excluir']: continue
    r = pide({'$select': 'nombre_entidad,nit_entidad,nombre_ordenador_del_gasto,count(*) as n,max(fecha_de_firma) as ultima',
              '$where': f"departamento in('{m['departamento']}','{m['departamento'].upper()}') and upper(ciudad) like '%' and upper(nombre_entidad) like '%{m['municipio'].upper()}%' and fecha_de_firma>'2025-06-01'",
              '$group': 'nombre_entidad,nit_entidad,nombre_ordenador_del_gasto', '$order': 'n desc', '$limit': 12})
    out[m['municipio']] = r
    ent = [x for x in r if any(k in x['nombre_entidad'].upper() for k in ('ALCALD', 'MUNICIPIO'))]
    print(m['municipio'], '|', m['alcalde'], '|', ' ; '.join(f"{x.get('nombre_ordenador_del_gasto')} {x['n']} {x.get('ultima','')[:7]} [{x['nombre_entidad'][:30]}]" for x in ent[:4]))
(AQUI / 'ordenadores.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
