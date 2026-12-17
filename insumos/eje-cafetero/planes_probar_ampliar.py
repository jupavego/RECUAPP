"""Prueba los enlaces de planes/ampliar.json que hablan de 2024-2027: descarga cada PDF y cuenta sus páginas.

  python -X utf8 -I insumos/eje-cafetero/planes_probar_ampliar.py

Escribe planes/ampliar_paginas.json  {municipio: [{url, titulo, paginas, error}]}, guardando tras cada municipio
(se puede retomar). Los PDF quedan en planes/pdf_ampliar/<sha1>.pdf y solo se leen con pypdf para contar páginas.
"""
import hashlib, io, json, pathlib, re, urllib.request
from pypdf import PdfReader

PL = pathlib.Path(__file__).parent / 'planes'
DIR = PL / 'pdf_ampliar'; DIR.mkdir(exist_ok=True)
SAL = PL / 'ampliar_paginas.json'
H = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36'}
V = re.compile(r'2024|2027|2028'); P = re.compile(r'\.pdf|/files/', re.I)
TOPE = 80 * 2**20

a = json.loads((PL / 'ampliar.json').read_text(encoding='utf-8'))
sal = json.loads(SAL.read_text(encoding='utf-8')) if SAL.exists() else {}
for m, L in a.items():
    if m in sal: continue
    res, vistos = [], set()
    for x in L:
        u, t = x['url'], x['titulo']
        if not (V.search(u + t) and P.search(u)) or re.search(r'2020|2023', t) or u in vistos: continue
        vistos.add(u)
        r = {'url': u, 'titulo': t[:200], 'paginas': 0, 'error': ''}
        f = DIR / (hashlib.sha1(u.encode()).hexdigest() + '.pdf')
        try:
            if not f.exists():
                with urllib.request.urlopen(urllib.request.Request(u.replace(' ', '%20'), headers=H), timeout=60) as resp:
                    b = resp.read(TOPE + 1)
                if len(b) > TOPE: raise ValueError('más de 80 MB')
                if not b.startswith(b'%PDF'): raise ValueError('no es PDF')
                f.write_bytes(b)
            r['paginas'] = len(PdfReader(io.BytesIO(f.read_bytes())).pages)
        except Exception as e:
            r['error'] = str(e)[:80]
        res.append(r)
    sal[m] = res
    mejor = max(res, key=lambda r: r['paginas'], default={'paginas': 0, 'titulo': ''})
    print(m, len(res), 'probados; mayor', mejor['paginas'], 'págs.:', mejor['titulo'][:70].replace('\n', ' '), flush=True)
    SAL.write_text(json.dumps(sal, ensure_ascii=False, indent=1), encoding='utf-8')
