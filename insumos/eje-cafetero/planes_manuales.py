"""PDF del Plan de Desarrollo 2024-2027 de las alcaldías con sitio propio (fuera de la plataforma Territoriales).
Enlaces hallados en búsqueda web el 2026-12-16 (sitio oficial o Drive enlazado desde él). Escribe planes/manuales.csv,
que planes_descargar.py suma a paginas.csv.  python -I insumos/eje-cafetero/planes_manuales.py
"""
import csv, importlib.util, io, pathlib, sys
from pypdf import PdfReader
sys.stdout.reconfigure(encoding='utf-8')
AQUI = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location('pd', AQUI / 'planes_descargar.py'); pd = importlib.util.module_from_spec(spec); spec.loader.exec_module(pd)
L = [
 ('Circasia', 'https://www.circasia-quindio.gov.co/Transparencia/PlaneacionGestionyControl/Plan%20de%20Desarrollo%20JUNTOS%20PODEMOS%202024-2027.pdf', 'Plan de Desarrollo «Juntos Podemos» 2024-2027'),
 ('Riosucio', 'https://riosucio-caldas.com/wp/wp-content/uploads/2026/06/plan_desarrollo_2024_2027.pdf', 'Plan de Desarrollo 2024-2027 (enlazado desde el sitio de la alcaldía)'),
 ('Armenia', 'https://drive.google.com/file/d/17fnp_8598PXLx5uVHZEUjR2QwmXx7fJN/view', 'Plan de Desarrollo 2024-2027 «Armenia con más oportunidades»'),
 ('Dosquebradas', 'https://dosquebradas.gov.co/web/index.php/repositorio?task=download.send&id=11371:plan-de-desarrollo-territorial-2024-2027-transformemos-a-dosquebradas&catid=918', 'Plan de Desarrollo Territorial 2024-2027 «Transformemos a Dosquebradas»'),
]
dane = {r['municipio']: r['dane'] for r in csv.DictReader(open(AQUI / 'alcaldias_candidato.csv', encoding='utf-8-sig'))}
dst = AQUI / 'planes' / 'pdf_manual'; dst.mkdir(parents=True, exist_ok=True)
filas = []
for m, u, t in L:
    try:
        b = pd.bajar(u); f = dst / f'{pd.slug(m)}.pdf'; f.write_bytes(b)
        n = len(PdfReader(io.BytesIO(b)).pages); filas.append([dane[m], m, n, u, t, f.name]); print(m, n, 'págs.', round(len(b) / 1e6, 1), 'MB', flush=True)
    except Exception as e: print(m, 'FALLÓ', str(e)[:100], flush=True)
with open(AQUI / 'planes' / 'manuales.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['dane', 'municipio', 'paginas', 'url', 'titulo', 'archivo']); w.writerows(filas)
