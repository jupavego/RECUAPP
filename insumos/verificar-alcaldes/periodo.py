"""¿El PDF usado en cada propuesta es el plan 2024-2027? Mira las primeras 12 páginas."""
import logging, pathlib, re
from pypdf import PdfReader
logging.getLogger('pypdf').setLevel(logging.CRITICAL)
for dep in ('boyaca', 'cundinamarca', 'eje-cafetero'):
    for f in sorted(pathlib.Path('insumos', dep).rglob('*.pdf')):
        try:
            p = PdfReader(str(f)); t = ''
            for i in range(min(12, len(p.pages))):
                t += ' ' + (p.pages[i].extract_text() or '')
                if re.search(r'2\s*0\s*2\s*4\s*[-–—_a/]+\s*2\s*0\s*2\s*7', t): break
            t = ' '.join(t.split())
        except Exception as e:
            print(f'error|{f}|{e}', flush=True); continue
        if re.search(r'202\s*4\s*[-–—_a/y ]+\s*202\s*7', t): continue
        viejo = re.search(r'20(20|21|16)\s*[-–—_a/y ]+\s*20(23|19)', t)
        print(f"{'VIEJO' if viejo else ('sin texto' if len(t) < 300 else 'sin periodo')}|{f}|{viejo.group(0) if viejo else ''}", flush=True)
