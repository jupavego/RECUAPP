"""Tablero: nombre correcto del alcalde y nota de que ya está el borrador de corrección (sin enviar)."""
import json, pathlib
A = pathlib.Path(__file__).parent
C = {j['municipio']: j for j in (json.loads(f.read_text(encoding='utf-8')) for f in (A / 'correcciones').glob('*.json'))}
import importlib.util
s = importlib.util.spec_from_file_location('c', A / 'correcciones.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
ruta = 'entregables/tablero-campana/envios.json'
d = json.load(open(ruta, encoding='utf-8')); n = 0
for x in d:
    k = x['municipio']
    if k not in C or x.get('departamento', x.get('subregion')) not in ('Santander', 'Boyacá', 'Cundinamarca') or not x.get('fecha_envio'): continue
    nuevo = next((v for (_, mm), v in m.NOMBRES.items() if mm == k), None)
    if nuevo and x['alcalde'] != nuevo:
        x['novedad'] += f" El correo original iba a nombre de {x['alcalde']}."
        x['alcalde'] = nuevo
    nota = 'Borrador de corrección en Gmail (16-dic), sin enviar.'
    if nota not in x['novedad']: x['novedad'] += ' ' + nota
    x['accion'] = 'Revisar y enviar el borrador de corrección'; n += 1
json.dump(d, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, indent=1); print(n)
