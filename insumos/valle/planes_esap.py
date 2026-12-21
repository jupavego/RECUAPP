"""Planes que faltan, desde el repositorio público de la ESAP (repositoriocdim.esap.edu.co). Cada PDF se verifica por sus primeras páginas.
  python -X utf8 -I insumos/valle/planes_esap.py      -> planes/esap.csv  (+ planes/pdf_esap/)
"""
import csv, io, json, logging, pathlib, re, unicodedata, urllib.request
from pypdf import PdfReader
logging.disable(logging.CRITICAL)
AQUI = pathlib.Path(__file__).parent; PL = AQUI / 'planes'; DST = PL / 'pdf_esap'; DST.mkdir(exist_ok=True)
API = 'https://repositoriocdim.esap.edu.co/server/api/core'
H = {'User-Agent': 'Mozilla/5.0'}
plano = lambda s: re.sub(r'\s+', ' ', unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode())


def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=120).read()
def j(u): return json.loads(get(u))


import urllib.parse
NO = re.compile(r'programa de gobierno|armoniz|seguimiento|infancia|proyecto de acuerdo|rendici|ajuste|informe|tesis|diagn', re.I)
def buscar(m):
    ids = []
    for q in (f'Plan de Desarrollo {m} Valle del Cauca 2024-2027', f'Plan de Desarrollo Municipal {m} 2024 2027'):
        try:
            o = j(f'{API[:-4]}discover/search/objects?' + urllib.parse.urlencode({'query': q, 'size': 20}))['_embedded']['searchResult']['_embedded']['objects']
        except Exception as e:
            print(m, 'búsqueda falló', str(e)[:60], flush=True); continue
        for x in o:
            i = x['_embedded']['indexableObject']; meta = ' '.join(v['value'] for l in i.get('metadata', {}).values() for v in l)
            t = plano(i['name'])
            if 'desarrollo' in t and re.search(r'202[4-7]', t + meta) and not NO.search(i['name']) and plano(m) in plano(i['name'] + ' ' + meta) and i['uuid'] not in ids:
                ids.append(i['uuid'])
    return ids
dane = {r['municipio']: r['dane'] for r in csv.DictReader(open(AQUI / 'alcaldias_candidato.csv', encoding='utf-8-sig'))}
filas = []
for m in dane:
    ids = buscar(m); mejor = None
    if not ids: print(m, 'sin items', flush=True)
    for i in ids:
        try:
            titulo = j(f'{API}/items/{i}')['name']
            for b in j(f'{API}/items/{i}/bundles')['_embedded']['bundles']:
                if b['name'] != 'ORIGINAL': continue
                for bs in j(b['_links']['bitstreams']['href'])['_embedded']['bitstreams']:
                    if not bs['name'].lower().endswith('.pdf') or bs['sizeBytes'] > 100e6: continue
                    u = f"{API}/bitstreams/{bs['uuid']}/content"
                    f = DST / f"{dane[m]}_{bs['uuid'][:8]}.pdf"
                    if not f.exists():
                        d = get(u)
                        if not d.startswith(b'%PDF'): continue
                        f.write_bytes(d)
                    pdf = PdfReader(f); n = len(pdf.pages)
                    ini = plano(' '.join(pdf.pages[k].extract_text() or '' for k in range(min(10, n))))
                    nombre = plano(m) in ini
                    print(m, '|', titulo[:60], '|', bs['name'][:60], '|', n, 'págs.', 'nombre' if nombre else ('SIN-TEXTO' if len(ini) < 200 else 'OTRO'), flush=True)
                    propio = nombre or (plano(m) in plano(titulo + ' ' + bs['name']))
                    if propio and (not mejor or n > mejor[2]): mejor = [dane[m], m, n, u, titulo[:200], '../pdf_esap/' + f.name]
        except Exception as e:
            print(m, i[:8], 'FALLÓ', str(e)[:80], flush=True)
    if mejor: filas.append(mejor)
with open(PL / 'esap.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['dane', 'municipio', 'paginas', 'url', 'titulo', 'archivo']); w.writerows(filas)
print(len(filas), 'planes verificados')
