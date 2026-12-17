"""Segunda vuelta para los «sin dato» y «distinto»: contratos desde 2024 y también supervisor y ordenador de pago.
Actualiza cruce.json (campos visto, ultima, quien)."""
import json, pathlib, sys, time, unicodedata, urllib.parse, urllib.request
AQUI = pathlib.Path(__file__).parent
sys.path.insert(0, str(AQUI))
from verificar import norm, pide, igual, NO
res = json.loads((AQUI / 'cruce.json').read_text(encoding='utf-8'))
for x in res:
    if x['estado'] == 'ok': continue
    m = x['municipio'].split(' (')[0]
    ciudades = ','.join("'" + c.replace("'", "''") + "'" for c in {m, m.upper(), norm(m), norm(m).title()})
    dep = x['departamento']
    hallado, quien = [], {}
    for campo in ('nombre_ordenador_del_gasto', 'nombre_supervisor', 'nombre_ordenador_de_pago'):
        r = pide({'$select': f'nombre_entidad,{campo} as p,count(*) as n,max(fecha_de_firma) as ultima',
                  '$where': f"departamento in('{dep}','{norm(dep).title()}') and ciudad in({ciudades}) and fecha_de_firma>'2024-01-01'",
                  '$group': f'nombre_entidad,{campo}', '$limit': 5000})
        for c in r:
            e = norm(c.get('nombre_entidad')) + ' '
            if not any(k in e for k in ('ALCALD', 'MUNICIP')) or any(k in e for k in NO): continue
            if c.get('p') and igual(x['alcalde'], c['p']): hallado.append((c.get('ultima', '')[:10], int(c['n']), campo))
        if hallado: break
    if hallado:
        x['visto'] = max(h[0] for h in hallado); x['veces'] = sum(h[1] for h in hallado); x['quien'] = hallado[0][2]
(AQUI / 'cruce.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
for est in ('sin dato', 'distinto'):
    l = [x for x in res if x['estado'] == est]
    print(est, len(l), 'hallados:', '; '.join(f"{x['municipio']} {x['visto']} x{x['veces']} {x['quien'].split('_')[1]}" for x in l if x.get('visto')))
    print('  quedan:', ', '.join(x['municipio'] for x in l if not x.get('visto')))
