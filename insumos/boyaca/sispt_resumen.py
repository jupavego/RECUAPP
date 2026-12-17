"""Resumen de los planes indicativos SisPT de Boyacá → sispt_resumen.csv (mismas columnas que Santander).

  python -I insumos/boyaca/sispt_resumen.py
Cada hoja trae dos filas de encabezado; se cuentan las filas con código DANE.
"""
import csv, json, pathlib, openpyxl

AQUI = pathlib.Path(__file__).parent
idx = json.loads((AQUI / 'index.json').read_text(encoding='utf-8'))
filas, faltan = [], []
for x in idx:
    f = AQUI / 'sispt_plan_indicativo' / f"{x['dane']}.xlsx"
    if not f.exists(): faltan.append(x['municipio']); continue
    wb = openpyxl.load_workbook(f, read_only=True)
    def datos(hoja):
        if hoja not in wb.sheetnames: return []
        return [r for r in wb[hoja].iter_rows(values_only=True) if r and str(r[0] or '').strip() == x['dane']]
    prod = datos('Plan indicativo - Productos')
    filas.append({'dane': x['dane'], 'municipio': x['municipio'], 'productos': len(prod),
                  'lineas': len(datos('Líneas estratégicas')), 'resultado': len(datos('Indicadores de resultado')),
                  'plan': (prod[0][2] if prod else '')})
with open(AQUI / 'sispt_resumen.csv', 'w', encoding='utf-8-sig', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=['dane', 'municipio', 'productos', 'lineas', 'resultado', 'plan']); w.writeheader(); w.writerows(filas)
p = sorted(r['productos'] for r in filas)
print(len(filas), 'planes;', 'sin archivo:', len(faltan), faltan[:10])
if p: print('productos: mín', p[0], 'mediana', p[len(p) // 2], 'máx', p[-1], '· con 0:', [r['municipio'] for r in filas if not r['productos']])
