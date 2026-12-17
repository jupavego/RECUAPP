"""Busca el Plan de Desarrollo 2024-2027 en el sitio de cada alcaldía de Caldas, Quindío y Risaralda (plataforma Territoriales de la AND:
/api/v1/contents?KeyWord=...). Un sitio a la vez. Escribe planes/candidatos.json con los hallazgos y los enlaces (archivo o Drive).
  python -I insumos/eje-cafetero/planes_buscar.py                 # todos
  python -I insumos/eje-cafetero/planes_buscar.py --reintentar    # solo los que fallaron: otra variante del dominio, más espera
"""
import csv, json, pathlib, re, sys, time, urllib.parse, urllib.request
sys.stdout.reconfigure(encoding='utf-8')
INS = pathlib.Path(__file__).parent
H = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36', 'Accept': 'application/json'}

HTTP = '--http' in sys.argv          # para los que siguen sin responder: http:// en vez de https://
REINTENTAR = '--reintentar' in sys.argv or HTTP
ESQ = 'http' if HTTP else 'https'

def get(u, t=60 if REINTENTAR else 30):
    return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=t).read().decode('utf-8', 'ignore')

def host(m, web):
    if web.startswith('http'): return urllib.parse.urlparse(web).netloc
    return 'www.' + re.sub(r'[^a-z]', '', m) + '-' + SUF[m] + '.gov.co'

_n = lambda s: __import__('unicodedata').normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode()
SUF = {_n(r['municipio']): _n(r['departamento']) for r in csv.DictReader(open(INS / 'alcaldias_candidato.csv', encoding='utf-8-sig'))}
PLAN = re.compile(r'plan\s+(municipal\s+)?de\s+desarrollo|adopta\s+el\s+plan|pdm|pdt', re.I)
prev = json.loads((INS / 'planes' / 'candidatos.json').read_text(encoding='utf-8')) if REINTENTAR else {}
res = dict(prev)
for r in csv.DictReader(open(INS / 'alcaldias_candidato.csv', encoding='utf-8-sig')):
    m = r['municipio']; h = host(__import__('unicodedata').normalize('NFKD', m.lower()).encode('ascii', 'ignore').decode(), r['web'])
    if REINTENTAR:
        if prev.get(m, {}).get('plataforma'): continue
        hosts = [h, h[4:] if h.startswith('www.') else 'www.' + h]
        base = __import__('unicodedata').normalize('NFKD', m.lower()).encode('ascii', 'ignore').decode()
        hosts.append('www.' + re.sub(r'[^a-z]', '', base) + '-' + SUF[base] + '.gov.co')
        hosts.insert(0, re.sub(r'[^a-z]', '', base) + SUF[base] + '.micolombiadigital.gov.co')   # espejo: responde cuando el sitio no
        hosts = list(dict.fromkeys(hosts))
    else: hosts = [h]
    for h in hosts:
      o = {'dane': r['dane'], 'host': h, 'esquema': ESQ, 'plataforma': False, 'hallazgos': []}
      try:
          for kw in ('plan de desarrollo 2024', 'plan de desarrollo 2024-2027', 'adopta el plan de desarrollo'):
              j = json.loads(get(f'{ESQ}://{h}/api/v1/contents?KeyWord={urllib.parse.quote(kw)}&pageSize=30'))
              o['plataforma'] = True
              for x in j['results']:
                  txt = f"{x['name']} {x.get('metaDescription') or ''}"
                  if PLAN.search(txt) and re.search(r'202[3-7]', txt) and x['friendlyName'] not in [y['fn'] for y in o['hallazgos']]:
                      o['hallazgos'].append({'fn': x['friendlyName'], 'tipo': x['contentType'], 'nombre': x['name'], 'desc': (x.get('metaDescription') or '')[:200]})
              time.sleep(1)
          for y in o['hallazgos'][:8]:
              if y['tipo'] != 'Document': continue
              d = json.loads(get(f"{ESQ}://{h}/api/v1/contents/{y['fn']}"))
              y['embed'] = d.get('embedUrl'); y['archivos'] = [f.get('url') or f.get('fileUrl') or f for f in d.get('files') or []]
              y['pdfs'] = sorted(set(re.findall(r'https?://[^"\\\s]+?\.pdf', json.dumps(d), re.I)))
              time.sleep(1)
      except Exception as e:
        o['error'] = str(e)[:120]
      if o['plataforma']: break
    res[m] = o
    print(m, h, 'plataforma' if o['plataforma'] else o.get('error', ''), len(o['hallazgos']), flush=True)
    (INS / 'planes' / 'candidatos.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')   # guarda a cada paso
(INS / 'planes').mkdir(exist_ok=True)
(INS / 'planes' / 'candidatos.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
print('plataforma:', sum(o['plataforma'] for o in res.values()), 'con hallazgos:', sum(bool(o['hallazgos']) for o in res.values()))
