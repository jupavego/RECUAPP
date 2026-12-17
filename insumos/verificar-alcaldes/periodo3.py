"""PDF usado en cada propuesta: ¿menciona más un periodo anterior (incluido 2020-2024) que 2024-2027/2028?"""
import collections, json, logging, pathlib, re, unicodedata
from pypdf import PdfReader
logging.getLogger('pypdf').setLevel(logging.CRITICAL)
slug = lambda t: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', t.split(' (')[0].lower()).encode('ascii', 'ignore').decode()).strip('-')
S = r'\s*(?:[-–—_/]|a|al|y)\s*'
NUEVO = re.compile(r'2024' + S + r'202[78]')
VIEJO = re.compile(r'2020' + S + r'202[34]|2021' + S + r'2023|2016' + S + r'2019|2012' + S + r'2015')
for dep in ('boyaca', 'cundinamarca', 'eje-cafetero'):
    paginas = {}
    for f in pathlib.Path('insumos', dep).rglob('*.pdf'):
        try: paginas[f] = len(PdfReader(str(f)).pages)
        except Exception: pass
    for m in json.load(open(f'entregables/muestra-{dep}/subregion.json', encoding='utf-8'))['municipios']:
        if m.get('excluir'): continue
        k = slug(m['municipio']); cod = str(m['dane'])
        usados = [f for f, n in paginas.items() if n == m['paginas'] and (k in f.stem or f.stem.startswith(cod))]
        usados = usados or [f for f, n in paginas.items() if n == m['paginas']]
        if len(usados) != 1 and not (usados and k in usados[0].stem):
            print(f"{dep}|{m['municipio']}|sin ubicar ({len(usados)})", flush=True); continue
        p = PdfReader(str(usados[0])); t = ''
        for i in range(min(30, len(p.pages))):
            try: t += ' ' + (p.pages[i].extract_text() or '')
            except Exception: pass
        t = ' '.join(t.split()); n = len(NUEVO.findall(t)); v = len(VIEJO.findall(t))
        if len(t) < 300: continue
        if v > n or (n == 0 and len(re.findall('2024', t)) < 4):
            a = sorted(collections.Counter(re.findall(r'20(?:1\d|2[0-8])', t)).items(), key=lambda x: -x[1])[:4]
            print(f"{dep}|{m['municipio']}|REVISAR|nuevo={n} viejo={v} años={a}|{usados[0].name}|{t[:120]}", flush=True)
