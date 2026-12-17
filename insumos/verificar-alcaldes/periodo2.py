"""Sobre el PDF usado en cada propuesta (mismo municipio y número de páginas): cuenta menciones de cada periodo."""
import json, logging, pathlib, re, unicodedata
from pypdf import PdfReader
logging.getLogger('pypdf').setLevel(logging.CRITICAL)
slug = lambda t: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', t.split(' (')[0].lower()).encode('ascii', 'ignore').decode()).strip('-')
S = r'\s*(?:[-–—_/]|a|al|y)\s*'
NUEVO = re.compile(r'2024' + S + r'2027')
VIEJO = re.compile(r'(?:2020|2021)' + S + r'2023|2016' + S + r'2019')
marcados = {l.split('|')[1].replace('\\', '/').split('/')[-1] for l in open('insumos/verificar-alcaldes/periodo.out', encoding='utf-8', errors='replace')}
for dep in ('boyaca', 'cundinamarca', 'eje-cafetero'):
    s = json.load(open(f'entregables/muestra-{dep}/subregion.json', encoding='utf-8'))
    pdfs = list(pathlib.Path('insumos', dep).rglob('*.pdf'))
    for m in s['municipios']:
        if m.get('excluir'): continue
        mios = [f for f in pdfs if f.name.startswith(slug(m['municipio']) + '__') or f.stem in (slug(m['municipio']), str(m['dane'])) or f.name.startswith(str(m['dane']) + '_')]
        usados = []
        for f in mios:
            try:
                p = PdfReader(str(f))
                if len(p.pages) == m['paginas']: usados.append((f, p))
            except Exception: pass
        if not usados:
            print(f"{dep}|{m['municipio']}|sin archivo|{m['paginas']}", flush=True); continue
        f, p = usados[0]
        if len(usados) == 1 and f.name not in marcados: continue
        n = v = chars = 0
        for i in range(min(60, len(p.pages))):
            try: t = ' '.join((p.pages[i].extract_text() or '').split())
            except Exception: continue
            chars += len(t); n += len(NUEVO.findall(t)); v += len(VIEJO.findall(t))
        if n == 0 or v > n:
            print(f"{dep}|{m['municipio']}|{'VIEJO' if v > n else 'sin prueba'}|nuevo={n} viejo={v} chars={chars}|{f.name}", flush=True)
