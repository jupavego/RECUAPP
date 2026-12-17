"""Primeras páginas de cada plan elegido, para confirmar a ojo que es el plan 2024-2027 del municipio.
  python -X utf8 -I insumos/eje-cafetero/revisar.py
"""
import csv, logging, pathlib, re, unicodedata
from pypdf import PdfReader
logging.disable(logging.CRITICAL)
PL = pathlib.Path(__file__).parent / 'planes'
plano = lambda s: re.sub(r'\s+', ' ', unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode())
for r in csv.DictReader(open(PL / 'paginas.csv', encoding='utf-8')):
    f = next(p for p in (PL / 'pdf' / r['archivo'], PL / 'pdf_manual' / r['archivo'], PL / r['archivo']) if p.is_file())
    pdf = PdfReader(f)
    ini = plano(' '.join(pdf.pages[i].extract_text() or '' for i in range(min(8, len(pdf.pages)))))
    nombre = plano(r['municipio']) in ini
    años = bool(re.search(r'2024 ?[-–a] ?20?2[78]', ini))
    marca = [w for w in ('diagnostico', 'preliminar', 'anteproyecto', 'proyecto de acuerdo', '2020-2023') if w in ini[:1500]]
    print(r['municipio'], r['paginas'], 'nombre' if nombre else 'SIN-NOMBRE', '2024' if años else 'SIN-AÑOS', marca, ('| ' + ini[:160]) if (marca or not nombre or not años) else '')
