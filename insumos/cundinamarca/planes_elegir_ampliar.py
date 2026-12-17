"""Plan elegido a ojo (por título) entre los PDF que probó planes_probar_ampliar.py, 2026-12-15.
Escribe planes/ampliar_elegidos.csv, que planes_descargar.py suma a paginas.csv (como manuales.csv).
Descartados: Tocaima (solo informes de gestión), Caparrapí, La Palma, Pulí, Ubalá, Yacopí (anexos o menos de 50 págs.),
Guachetá 140 págs. (es el manual de funciones: se toma el acuerdo 002 de 2024), Tausa 280 (informe de gestión 2025).
  python -X utf8 -I insumos/cundinamarca/planes_elegir_ampliar.py
"""
import csv, hashlib, json, pathlib
AQUI = pathlib.Path(__file__).parent; PL = AQUI / 'planes'
ELEGIDO = {  # municipio: final de la URL elegida
    'Albán': '29190_acuerdo-n-008--2024.pdf', 'Arbeláez': '45758_plan-de-desarrollo.pdf',
    'Bituima': '38210_acuerdo-no200032024008-de-31-de-mayo-del-2024.pdf', 'Bojacá': '43496_acuerdo-0052024_plan-de-desarrollo-20242027.pdf',
    'Cáqueza': 'an-de-desarrollo-municipal-20242028-unidos-por-el-cambio.pdf', 'Carmen de Carupa': '30383_decreto-n023-27-de-junio-de-2024.pdf',
    'Chipaque': 'sarrollo-municipal-unidos-transformamos-vidas-2024--2027.pdf', 'Chocontá': 'dedesarrollochocontaeficientealserviciodelagente20242028.pdf',
    'Funza': '122466_acuerdo-n-007-de-2024_.pdf', 'Guachetá': '46486_acuerdo-0022024.pdf', 'La Peña': '38053_plan-de-desarrollo-20242028.pdf',
    'Nariño': '49379_plan-de-desarrollo-comprimido.pdf', 'Nimaima': '35335_plan-de-desarrollo-municipal.pdf',
    'Paime': '-desarrollo-municipal-paime-progreso-para-todos-20242028.pdf', 'Paratebueno': '32298_acuerdo_n_005_de_2024_pdm_final.pdf',
    'San Antonio del Tequendama': '57024_a-documento-tecnico-sat.pdf', 'San Francisco': 'acuerd-n003-plan-desarrolo-municipal-20242027_compressed.pdf',
    'Sasaima': '25767_acuerdo-no-002-de-2024.pdf', 'Sutatausa': '74620_acuerdo-n0072024-1.pdf', 'Tabio': '57109_documento-pdt-final.pdf',
    'Tausa': '44024_plan-de-desarrollo.pdf', 'Tena': '69148_acuerdo_municipal_006_024.pdf',
    'Tibacuy': '45436_tibacuy_nuestro_territoriopdt30demayo.pdf', 'Zipacón': '37221_acuerdo-06-plan-de-desarrollo-2024.pdf'}
pr = json.loads((PL / 'ampliar_paginas.json').read_text(encoding='utf-8'))
dane = {d['municipio']: d['dane'] for d in json.loads((AQUI.parents[1] / 'entregables/muestra-cundinamarca/subregion.json').read_text(encoding='utf-8'))['municipios']}
with open(PL / 'ampliar_elegidos.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['dane', 'municipio', 'paginas', 'url', 'titulo', 'archivo'])
    for m, fin in ELEGIDO.items():
        r = next(r for r in pr[m] if r['url'].endswith(fin) and r['paginas'])
        w.writerow([dane[m], m, r['paginas'], r['url'], ' '.join(r['titulo'].split())[:200], '../pdf_ampliar/' + hashlib.sha1(r['url'].encode()).hexdigest() + '.pdf'])
        print(m, r['paginas'])
