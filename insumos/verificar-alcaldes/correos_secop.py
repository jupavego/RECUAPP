"""Correos de las alcaldías en SECOP II (datos.gov.co, 4ex9-j3n8): solo @...gov.co de entidades 'alcaldía/municipio'."""
import json, re, unicodedata, urllib.request, urllib.parse
S = json.load(open('insumos/verificar-alcaldes/sin-correo.json', encoding='utf-8'))
W = {r[1]: r for r in json.load(open('insumos/verificar-alcaldes/correos_web.json', encoding='utf-8'))}
DEP = {'Santander': 'Santander', 'Boyacá': 'Boyac', 'Cundinamarca': 'Cundinamarca', 'Caldas': 'Caldas', 'Quindío': 'Quind'}
plano = lambda s: unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
def q(where):
    u = 'https://www.datos.gov.co/resource/4ex9-j3n8.json?' + urllib.parse.urlencode({'$where': where, '$limit': 80})
    return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read())
out = {}
for x in S:
    m = re.sub(r'\(.*?\)', '', x['municipio']).strip(); dep = DEP.get(x['dep'], 'Antioquia')
    like = lambda s: s.upper().replace("'", "''")
    try: rows = q(f"upper(ciudad) like '%{like(m)}%' AND upper(departamento) like '%{like(dep)}%'")
    except Exception as e: out[x['municipio']] = {'error': str(e)}; continue
    ok = set()
    for r in rows:
        n = plano(r.get('nombre_entidad'))
        if not re.search(r'alcaldia|municipio|municipal', n) or re.search(r'concejo|personeria|hospital|e\.?s\.?e|instituci|empresa|colegio|inder|deport|cultura|acueducto|asociacion|junta', n): continue
        for k in ('correo_electronico', 'correo_representante_legal'):
            e = (r.get(k) or '').strip().lower()
            if re.fullmatch(r'[\w.\-+]+@[\w.\-]*gov\.co', e): ok.add(e)
    out[x['municipio']] = sorted(ok)
json.dump(out, open('insumos/verificar-alcaldes/correos_secop.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for x in S:
    w = W[x['municipio']][3]; s = out[x['municipio']]
    print(x['dep'][:6], '|', x['municipio'], '| SECOP:', s if isinstance(s, list) else s, '| WEB:', w)
