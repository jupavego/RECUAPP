"""Maceo (Magdalena Medio, Antioquia): propuesta con indicadores de SisPT (118) usando la plantilla de Santander."""
import importlib.util, json, pathlib
RAIZ = pathlib.Path('.'); ENT = RAIZ / 'entregables'
def mod(n, p):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
san = mod('san', ENT / 'santander' / 'santander.py'); camp = san.camp
OUT = ENT / 'muestra-magdalena medio'; san.OUT = OUT
f = OUT / 'subregion.json'; d = json.load(open(f, encoding='utf-8'))
x = next(m for m in d['municipios'] if m['municipio'] == 'Maceo')
x.update(indicadores=118, plan='PLAN DE DESARROLLO TERRITORIAL MACEO INCLUYENTE', gancho='indicadores', excluir='', nombre_confirmado=True)
json.dump(d, open(f, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
san.html(['Maceo'])
h = OUT / 'municipios' / 'maceo.html'
cun = mod('cun', ENT / 'cundinamarca' / 'cundinamarca.py')
h.write_text(cun.marca_nombre(h.read_text(encoding='utf-8')), encoding='utf-8')
t = (ENT / 'eje-cafetero' / 'cuerpo.txt').read_text(encoding='utf-8').format(alcalde=x['alcalde'], muni='Maceo', n=118, video=camp.VIDEO, depto='la subregión Magdalena Medio')
t = t.replace('Señor(a) Alcalde(sa)', 'Señora Alcaldesa', 1)
(OUT / 'correos').mkdir(exist_ok=True)
(OUT / 'correos' / 'maceo.json').write_text(json.dumps({'para': x['para'], 'cc': [], 'asunto': camp.asunto('Maceo'), 'cuerpo': t,
    'adjunto': 'entregables/muestra-magdalena medio/municipios/RECUAPP-propuesta-maceo.pdf', 'por_confirmar': []}, ensure_ascii=False, indent=1), encoding='utf-8')
print(t[:200])
