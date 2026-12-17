"""Planes que faltan, desde el repositorio público de la ESAP (repositoriocdim.esap.edu.co). Cada PDF se verifica por sus primeras páginas.
  python -X utf8 -I insumos/eje-cafetero/planes_esap.py      -> planes/esap.csv  (+ planes/pdf_esap/)
"""
import csv, io, json, logging, pathlib, re, unicodedata, urllib.request
from pypdf import PdfReader
logging.disable(logging.CRITICAL)
AQUI = pathlib.Path(__file__).parent; PL = AQUI / 'planes'; DST = PL / 'pdf_esap'; DST.mkdir(exist_ok=True)
API = 'https://repositoriocdim.esap.edu.co/server/api/core'
ITEMS = {'Supía': ['d2b10426-ade7-4fd8-bed1-a7c8812542f5', 'b6b6b59f-73d5-47c1-bc44-6c5cefa4dea8'],
         'Villamaría': ['26401a48-6588-4d02-ae39-c2d30c4dfcb3'], 'Pereira': ['a248fb72-90b2-4b42-9a85-a8dfe728e5d7'],
         'Aguadas': ['a184eed3-e189-450d-9229-048ef18a1233', 'd5f4f6c1-c7bd-48f1-953c-f92891dcb151'],
         'Córdoba': ['8dc11937-a385-4a59-b067-4a055b60f7d7'], 'Chinchiná': ['cb68952f-8b92-4044-b596-99ba7c26cdfa'],
         'Filadelfia': ['cddc7c0e-e362-45e1-8f34-6c13b977a8c1'], 'Marulanda': ['d9a937a0-3f16-4c14-9c36-bfd7a2463beb'],
         'Viterbo': ['38f529f7-7e6a-4d94-a5e9-c78e12595ca9'], 'Buenavista': ['ef824305-8c22-4e58-b658-2cc216cc7bcf'],
         'La Merced': ['72cf9004-540a-4d93-bebe-740800f6c768', '4f513cd1-a0cd-4e06-bc43-7b7a0c6a7751', 'd5f4f6c1-c7bd-48f1-953c-f92891dcb151', 'b6b6b59f-73d5-47c1-bc44-6c5cefa4dea8']}
H = {'User-Agent': 'Mozilla/5.0'}
plano = lambda s: re.sub(r'\s+', ' ', unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode())


def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=120).read()
def j(u): return json.loads(get(u))


dane = {r['municipio']: r['dane'] for r in csv.DictReader(open(AQUI / 'alcaldias_candidato.csv', encoding='utf-8-sig'))}
filas = []
for m, ids in ITEMS.items():
    mejor = None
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
