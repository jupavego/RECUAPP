"""Marca como 'indicadores' (SisPT) los municipios aptos que estaban sin propuesta, y devuelve la lista por departamento."""
import json, pathlib, openpyxl
R = pathlib.Path('entregables'); O = pathlib.Path('insumos/verificar-alcaldes/sispt84')
env = json.load(open(R / 'tablero-campana/envios.json', encoding='utf-8'))
apt = {}
for x in env:
    if x['estado'] != 'Sin propuesta' or not x['para']: continue
    n = x['novedad']
    if 'Confirmar el Para' in n or 'buzón de dependencia' in n or 'sin contrastar' in n: continue
    apt.setdefault(x.get('departamento') or x['subregion'], []).append(x['municipio'])
carp = {'Boyacá': 'boyaca', 'Cundinamarca': 'cundinamarca', 'Caldas': 'eje-cafetero', 'Quindío': 'eje-cafetero'}
for dep, munis in apt.items():
    if dep not in carp: print('otra vía:', dep, munis); continue
    f = R / f'muestra-{carp[dep]}' / 'subregion.json'; d = json.load(open(f, encoding='utf-8'))
    for m in d['municipios']:
        if m['municipio'] not in munis: continue
        c = m['dane']; wb = openpyxl.load_workbook(O / f'{c}.xlsx', read_only=True)
        rows = [r for r in wb['Plan indicativo - Productos'].iter_rows(values_only=True) if r and str(r[0]).strip() == c]
        m.update(indicadores=len(rows), plan=str(rows[0][2]).strip(), gancho='indicadores', paginas=0, excluir='', faltas=[],
                 plan_url=f'https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{c}')
    json.dump(d, open(f, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(dep, len(munis), munis)
json.dump(apt, open(O / 'aptos.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
