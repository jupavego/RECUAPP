"""Arma propuesta (HTML) y texto del correo para los municipios con buzón oficial recién encontrado (carpeta entregables/muestra-sispt)."""
import importlib.util, json, pathlib, openpyxl, re
RAIZ = pathlib.Path('.').resolve(); ENT = RAIZ / 'entregables'; A = RAIZ / 'insumos' / 'verificar-alcaldes'; OUT = ENT / 'muestra-sispt'
def mod(n, p):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
san = mod('san', ENT / 'santander' / 'santander.py'); camp = san.camp; cun = mod('cun', ENT / 'cundinamarca' / 'cundinamarca.py')
F = json.load(open(A / 'correos_final.json', encoding='utf-8'))
DANE = {r['municipio']: r['dane'] for r in json.load(open(A / 'sispt84' / 'resultado.json', encoding='utf-8')) if r.get('dane')}
DANE.update({'Belmira': '05088', 'Ituango': '05361', 'Valdivia': '05854'})
SUB = {'Santander': 'Santander', 'Boyacá': 'Boyacá', 'Cundinamarca': 'Cundinamarca', 'Caldas': 'Caldas', 'Quindío': 'Quindío'}
FIX = {'Cajicá': 'Fabiola Jácome Rincón', 'La Calera': 'Juan Carlos Hernández Arévalo', 'Tenjo': 'Iván David Nemocón Espinosa'}
FEM = {'Cajicá', 'Puente Nacional'}
for k, v in FIX.items(): F[k]['alcalde'] = v
EXCL = {'Betulia (Santander)': 'sin código DANE confiable en SisPT'}
munis = []
for m, v in F.items():
    if m in EXCL: continue
    c = DANE[m]; wb = openpyxl.load_workbook(A / 'sispt84' / f'{c}.xlsx', read_only=True)
    rows = [r for r in wb['Plan indicativo - Productos'].iter_rows(values_only=True) if r and str(r[0]).strip() == c]
    munis.append({'municipio': m, 'dane': c, 'indicadores': len(rows), 'plan': str(rows[0][2]).strip(), 'gancho': 'indicadores', 'paginas': 0,
                  'alcalde': v['alcalde'], 'nombre_confirmado': True, 'para': [v['para']], 'cc': v['cc'], 'excluir': '', 'faltas': [], 'dep': v['dep'],
                  'plan_url': f'https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{c}'})
OUT.mkdir(exist_ok=True); san.OUT = OUT
(OUT / 'subregion.json').write_text(json.dumps({'departamento': 'varios', 'municipios': munis}, ensure_ascii=False, indent=1), encoding='utf-8')
san.html([x['municipio'] for x in munis])
plan = (ENT / 'eje-cafetero' / 'cuerpo.txt').read_text(encoding='utf-8'); (OUT / 'correos').mkdir(exist_ok=True)
for x in munis:
    s = camp.slug(x['municipio']); h = OUT / 'municipios' / f'{s}.html'; h.write_text(cun.marca_nombre(h.read_text(encoding='utf-8')), encoding='utf-8')
    depto = SUB.get(x['dep']) or ('la subregión ' + x['dep'])
    t = plan.format(alcalde=x['alcalde'], muni=x['municipio'], n=x['indicadores'], video=camp.VIDEO, depto=depto)
    if x['municipio'] in FEM: t = t.replace('Señor(a) Alcalde(sa)', 'Señora Alcaldesa', 1)
    (OUT / 'correos' / f'{s}.json').write_text(json.dumps({'para': x['para'], 'cc': x['cc'], 'asunto': camp.asunto(x['municipio']), 'cuerpo': t,
        'adjunto': f'entregables/muestra-sispt/municipios/RECUAPP-propuesta-{s}.pdf'}, ensure_ascii=False, indent=1), encoding='utf-8')
print(len(munis), 'armados')
