"""Ordenadores del gasto de unos municipios, con primera y última firma desde 2024 (para ver si hubo relevo)."""
import pathlib, sys, json
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from verificar import norm, pide, NO
for arg in sys.argv[1:]:
    dep, m = arg.split(':')
    ciudades = ','.join(f"'{c}'" for c in {m, m.upper(), norm(m), norm(m).title()})
    r = pide({'$select': 'nombre_entidad,nombre_ordenador_del_gasto as p,count(*) as n,min(fecha_de_firma) as a,max(fecha_de_firma) as b',
              '$where': f"departamento='{dep}' and ciudad in({ciudades}) and fecha_de_firma>'2024-01-01'",
              '$group': 'nombre_entidad,nombre_ordenador_del_gasto', '$order': 'n desc', '$limit': 500})
    l = [c for c in r if any(k in norm(c['nombre_entidad']) for k in ('ALCALD', 'MUNICIP')) and not any(k in norm(c['nombre_entidad']) + ' ' for k in NO) and c.get('p') not in (None, 'No definido')]
    print(m, '|', ' ; '.join(f"{c['p']} {c['n']} {c['a'][:7]}→{c['b'][:7]}" for c in l[:4]))
