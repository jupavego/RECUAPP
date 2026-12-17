"""Pone (o actualiza) los 116 municipios de Cundinamarca en entregables/tablero-campana/envios.json.

Lee muestra-cundinamarca/subregion.json (datos) y borradores.json (municipio -> fecha del borrador).
Borrador en Gmail -> «Borrador» con fecha_prevista; el resto -> «Sin propuesta» con la razón.
Los renglones de Cundinamarca que ya digan Enviado / Respondido / Radicado / Reunión no se tocan.
Después correr generar_tablero.py para recalcular plazos y el HTML.

Uso: python -X utf8 -I entregables/cundinamarca/tablero.py AAAA-MM-DD   (fecha prevista de envío)
"""
import json, pathlib, sys

raiz = pathlib.Path(__file__).resolve().parents[1]
mu = raiz / 'muestra-cundinamarca'
ENV = raiz / 'tablero-campana' / 'envios.json'
DEP = 'Cundinamarca'
prevista = sys.argv[1]

datos = json.loads((mu / 'subregion.json').read_text(encoding='utf-8'))['municipios']
borr = json.loads((mu / 'borradores.json').read_text(encoding='utf-8'))
rows = json.loads(ENV.read_text(encoding='utf-8'))
fijos = {'Enviado', 'Respondido', 'Radicado', 'Reunión agendada', 'Rebote parcial', 'Rebote total', 'Datos enviados'}
previos = {r['municipio']: r for r in rows if r.get('departamento') == DEP}
otros = [r for r in rows if r.get('departamento') != DEP]
ajenos = {r['municipio'].split(' (')[0] for r in otros}

nuevos = []
for d in datos:
    m = d['municipio']
    nombre = m + f' ({DEP})' if m in ajenos else m
    if nombre in previos and previos[nombre]['estado'] in fijos:
        nuevos.append(previos[nombre])
        continue
    notas = '; '.join(d.get('notas') or [])
    r = {'subregion': DEP, 'departamento': DEP, 'municipio': nombre, 'alcalde': d['alcalde'],
         'para': ','.join(d['para']), 'cc': ','.join(d['cc']), 'fecha_envio': '', 'hora': '', 'radicado': ''}
    if m in borr:
        r.update(estado='Borrador', fecha_prevista=prevista,
                 novedad=f'Borrador en recuaapp@gmail.com ({borr[m]}) con el PDF adjunto y firma de texto; '
                         f'gancho: {d["paginas"]} págs. del plan.' + (f' Nota: {notas}' if notas else ''),
                 accion='Revisar y enviar desde Gmail')
    else:
        faltas = '; '.join(d.get('faltas') or []) or 'sin borrador'
        r.update(estado='Sin propuesta', novedad=faltas[0].upper() + faltas[1:] + (f'. Nota: {notas}' if notas else ''),
                 accion='Conseguir el Plan de Desarrollo 2024-2027 para armar la propuesta' if not d['paginas']
                 else 'Confirmar contacto o plan antes de crear el borrador')
    nuevos.append(r)

ENV.write_text(json.dumps(otros + nuevos, ensure_ascii=False, indent=1), encoding='utf-8')
from collections import Counter
print(DEP, len(nuevos), dict(Counter(r['estado'] for r in nuevos)),
      '· renombrados:', [r['municipio'] for r in nuevos if '(' in r['municipio']])
