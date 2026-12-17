"""Prueba SisPT para los municipios 'Sin propuesta': descarga el Excel y cuenta indicadores de producto y periodo."""
import json, glob, urllib.request, pathlib, openpyxl, re, sys
R = pathlib.Path('entregables'); OUT = pathlib.Path('insumos/verificar-alcaldes/sispt84')
env = json.load(open(R / 'tablero-campana/envios.json', encoding='utf-8'))
sin = [x for x in env if x['estado'] == 'Sin propuesta']
dane = {}
for f in glob.glob(str(R / 'muestra-*/subregion.json')):
    for m in json.load(open(f, encoding='utf-8'))['municipios']:
        dane.setdefault(m['municipio'], m.get('dane') or m.get('codigo'))
res = []
for x in sin:
    k = x['municipio']; d = dane.get(k)
    r = dict(sub=x['subregion'], municipio=k, dane=d, estado='sin dane')
    if d:
        d = str(d).zfill(5); p = OUT / f'{d}.xlsx'
        try:
            if not p.exists():
                rq = urllib.request.Request(f'https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{d}', headers={'User-Agent': 'Mozilla/5.0'})
                b = urllib.request.urlopen(rq, timeout=60).read(); p.write_bytes(b)
            wb = openpyxl.load_workbook(p, read_only=True)
            hoja = next((s for s in wb.sheetnames if 'Productos' in s), None)
            n = 0; plan = ''
            if hoja:
                for row in wb[hoja].iter_rows(values_only=True):
                    if row and str(row[0]).strip() == d: n += 1; plan = plan or str(row[2])
            r.update(estado='ok' if n else 'vacío', indicadores=n, plan=plan[:80], hojas=len(wb.sheetnames))
        except Exception as e:
            r.update(estado='error ' + str(e)[:60])
    res.append(r); print(r, flush=True)
json.dump(res, open(OUT / 'resultado.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
