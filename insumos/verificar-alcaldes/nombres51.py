"""Contrasta el alcalde de cada uno de los 51 con el representante legal de la alcaldía en SECOP II (4ex9-j3n8)."""
import json, re, unicodedata, urllib.request, urllib.parse
R = json.load(open('insumos/verificar-alcaldes/correos_final.json', encoding='utf-8'))
DEP = {'Santander': 'Santander', 'Boyacá': 'Boyac', 'Cundinamarca': 'Cundinamarca', 'Caldas': 'Caldas', 'Quindío': 'Quind'}
pl = lambda s: set(re.findall(r'[a-z]{3,}', unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()))
res = {}
for m, v in R.items():
    mm = re.sub(r'\(.*?\)', '', m).strip().upper().replace("'", "''"); dep = DEP.get(v['dep'], 'Antioquia').upper()
    u = 'https://www.datos.gov.co/resource/4ex9-j3n8.json?' + urllib.parse.urlencode({'$where': f"upper(ciudad) like '%{mm}%' AND upper(departamento) like '%{dep}%' AND (upper(nombre_entidad) like '%ALCALD%' OR upper(nombre_entidad) like '%MUNICIPIO%')", '$limit': 20})
    try: rows = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read())
    except Exception as e: res[m] = ('error', str(e)[:40]); continue
    reps = {r.get('nombre_representante_legal', '') for r in rows}
    a = pl(v['alcalde']); mejor = max((len(a & pl(r)) / max(len(a), 1), r) for r in reps) if reps else (0, '')
    res[m] = ('ok' if mejor[0] >= 0.6 else 'DIFIERE' if reps else 'sin dato', v['alcalde'], mejor[1])
json.dump(res, open('insumos/verificar-alcaldes/nombres51.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
from collections import Counter
print(Counter(r[0] for r in res.values()))
for m, r in res.items():
    if r[0] in ('DIFIERE', 'error'): print(m, r)
print('sin dato:', [m for m, r in res.items() if r[0] == 'sin dato'])
