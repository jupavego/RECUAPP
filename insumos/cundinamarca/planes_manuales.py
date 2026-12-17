"""PDF del Plan de Desarrollo 2024-2027 de las alcaldías con sitio propio (fuera de la plataforma Territoriales).
Enlaces hallados en búsqueda web el 2026-12-15 (sitio oficial o Drive enlazado desde él). Escribe planes/manuales.csv,
que planes_descargar.py suma a paginas.csv.  python -I insumos/cundinamarca/planes_manuales.py
"""
import csv, importlib.util, io, pathlib, sys
from pypdf import PdfReader
sys.stdout.reconfigure(encoding='utf-8')
AQUI = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location('pd', AQUI / 'planes_descargar.py'); pd = importlib.util.module_from_spec(spec); spec.loader.exec_module(pd)
L = [
 ('Chía', 'https://chia-cundinamarca.gov.co/acuerdos/2024/ACUERDO%20219%20DE%202024%20SANCIONADO.pdf', 'Acuerdo 219 de 2024 (adopta el Plan de Desarrollo 2024-2027)'),
 ('Cajicá', 'https://cajica.gov.co/docdown/archi/2024/Acuerdo/GACETA%20ACUERDO%20No.01%20PLAN%20DE%20DESARROLLO.pdf', 'Acuerdo 01 de 2024, «Cajicá Ideal 2024-2027»'),
 ('Soacha', 'https://alcaldiasoacha.gov.co/Transparencia/PlaneacionGestionyControl/Acuerdo%20No.%2013%20de%202024%20-%20Plan%20de%20Desarrollo%20El%20Desarrollo%20es%20el%20Plan%202024%20-%202027.pdf', 'Acuerdo 13 de 2024, «El Desarrollo es el Plan 2024-2027»'),
 ('Anapoima', 'https://www.anapoima-cundinamarca.gov.co/MiMunicipio/ProgramadeGobierno/Plan%20de%20Desarrollo%202024%20-%202027.pdf', 'Acuerdo 002 de 2024, «Anapoima en Marcha»'),
 ('Cota', 'https://www.cota-cundinamarca.gov.co/Transparencia/PlaneacionGestionyControl/ACUERDO_NO_02_PLAN_DE_DESARROLLO_C.pdf', 'Acuerdo 02 de 2024, «Cota Renace 2024-2027»'),
 ('Fusagasugá', 'https://drive.google.com/file/d/1MfYowK7xor85a67j7YoBsnyINUiOlmfg/view', 'Acuerdo 04 de 2024, «Fusagasugá Florece» (Drive enlazado desde observatorio.alcaldiafusagasuga.gov.co)'),
 ('La Calera', 'https://www.lacalera-cundinamarca.gov.co/Transparencia/SiteAssets/Paginas/Plan-de-desarrollo/Plan%20de%20Desarrollo%20Alcald%C3%ADa%20de%20La%20Calera.pdf', '«La Calera un Lugar para Todos» 2024-2027'),
 ('Silvania', 'https://www.silvania-cundinamarca.gov.co/Transparencia/PlaneacionGestionyControl/PDM-2024-2027.pdf', 'Acuerdo 08 de 2024, «Compromiso Social por Silvania 2024-2027»'),
 ('Sopó', 'https://sopo-cundinamarca.gov.co/loader.php?lServicio=Tools2&lTipo=descargas&lFuncion=visorpdf&idHash=2miHrqWU6wAEvb4n6SV5Ozo4SWV0MXc9PQ&pdf=1', 'Acuerdo 008 de 2024, «Sopó Cuenta Contigo» 2024-2027'),
 ('Tenjo', 'https://www.tenjo-cundinamarca.gov.co/Transparencia/Normatividad/ACUERDO%20MUNICIPAL%20004%20DE%202024.pdf', 'Acuerdo 004 de 2024, «Ahora es el tiempo de Tenjo 2024-2027»'),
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
