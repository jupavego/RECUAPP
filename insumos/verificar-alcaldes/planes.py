"""Para los que SECOP no confirma: busca en el PDF del plan de desarrollo (Boyacá y Cundinamarca) el nombre enviado.
Escribe en cruce.json: plan = 'ok' | 'revisar' | 'sin texto' | 'sin plan', y sigep = si/no (prensa y SIGEP coinciden)."""
import csv, json, logging, pathlib, re, unicodedata
from pypdf import PdfReader
logging.getLogger('pypdf').setLevel(logging.CRITICAL)
AQUI = pathlib.Path(__file__).parent; INS = AQUI.parent
DIR = {'Santander': 'santander', 'Boyacá': 'boyaca', 'Cundinamarca': 'cundinamarca'}
def norm(t): return ' '.join(unicodedata.normalize('NFD', t).encode('ascii', 'ignore').decode().lower().split())
def leer(f): return list(csv.DictReader(open(f, encoding='utf-8-sig'))) if f.exists() else []
res = json.loads((AQUI / 'cruce.json').read_text(encoding='utf-8'))
cand = {d: {norm(r['municipio']): r for r in leer(INS / v / 'alcaldias_candidato.csv')} for d, v in DIR.items()}
planes = {}
for d, v in DIR.items():
    P = INS / v / 'planes'
    for f in ('paginas.csv', 'manuales.csv', 'ampliar_elegidos.csv'):
        for r in leer(P / f):
            a = r.get('archivo') or ''
            for c in (P / 'pdf' / a, P / 'pdf_manual' / a, P / 'pdf_ampliar' / a, P / a):
                if a and c.is_file(): planes[d, norm(r['municipio'])] = c; break
for x in res:
    k = norm(x['municipio'].split(' (')[0]); d = x['departamento']
    a = cand[d].get(k, {}); x['sigep'] = a.get('coincide_con_sigep', '')
    if x['estado'] == 'ok': continue
    if x['departamento'] == 'Santander': continue
    f = planes.get((d, k))
    if not f: x['plan'] = 'sin plan'; continue
    try:
        r = PdfReader(str(f)); t = ''
        for i in range(min(30, len(r.pages))):
            try: t += ' ' + (r.pages[i].extract_text() or '')
            except Exception: pass
    except Exception as e: x['plan'] = 'sin plan'; continue
    n = norm(t)
    if len(n) < 800: x['plan'] = 'sin texto'; x['archivo'] = str(f); continue
    tk = [w for w in norm(x['alcalde']).split() if len(w) > 2 and w not in ('del',)]
    juntos = any(re.search(r'\b' + a_ + r'\b(?: \S+){0,2}? ' + b_ + r'\b', n) for i, a_ in enumerate(tk) for b_ in tk[i + 1:])
    x['plan'] = 'ok' if juntos else 'revisar'; x['archivo'] = str(f)
    if not juntos:
        x['cerca'] = [m.group(0) for m in re.finditer(r'.{0,60}\balcalde(?:sa)? (?:municipal|de |2024|popular).{0,30}', n)][:3]
(AQUI / 'cruce.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
for x in res:
    if x.get('plan'): print(f"{x['departamento'][:5]}|{x['municipio']}|{x['estado']}|{x['alcalde']}|{x['plan']}" + ('|' + ' // '.join(x.get('cerca', [])) if x['plan'] == 'revisar' else ''))
