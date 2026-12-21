"""Tablero: 92 borradores ya enviados el 17-dic (según Enviados de Gmail) y 35 borradores nuevos; 15 retenidos y Betulia anotados."""
import json
A = 'insumos/verificar-alcaldes/'; ruta = 'entregables/tablero-campana/envios.json'
d = json.load(open(ruta, encoding='utf-8')); F = json.load(open(A + 'correos_final.json', encoding='utf-8'))
L = json.load(open(A + 'gmail-nuevos51.json', encoding='utf-8')); ret = set(json.load(open(A + 'retenidos.json', encoding='utf-8')))
# 1) los 92 que el usuario envió el 17-dic (45 Eje + 33 SisPT = filas en Borrador; 14 correcciones = filas con acción de corrección)
env = corr = 0
for x in d:
    if x['estado'] == 'Borrador':
        x.update(estado='Enviado', fecha_envio='2026-12-17', accion='', nota_envio='Enviado el 17-dic desde recuaapp@gmail.com (comprobado en Enviados).'); env += 1
    elif x.get('accion') == 'Revisar y enviar el borrador de corrección':
        x['novedad'] = x['novedad'].replace('Borrador de corrección en Gmail (16-dic), sin enviar.', 'Corrección enviada el 17-dic.'); x['accion'] = ''; corr += 1
# 2) borradores nuevos y retenidos
idx = {}
for x in d: idx.setdefault(x['municipio'], []).append(x)
def fila(m, dep):
    c = [x for x in idx.get(m, []) if x['subregion'] == dep and x['estado'] == 'Sin propuesta'] or [x for x in idx.get(m, []) if x['estado'] == 'Sin propuesta']
    if len(c) != 1: print('AMBIGUO', m, dep, len(c)); return None
    return c[0]
nb = nr = 0
for m, p, cc, su, _ in L:
    x = fila(m, F[m]['dep'])
    if not x: continue
    x.update(estado='Borrador', alcalde=F[m]['alcalde'], para=p, cc=cc, destinatarios=1 + len([c for c in cc.split(',') if c.strip()]),
             novedad='Propuesta armada el 17-dic con los indicadores del plan en SisPT; buzón oficial hallado en el sitio de la alcaldía o SECOP II; borrador en Gmail, sin enviar.',
             accion='Revisar y enviar el borrador'); nb += 1
for m in ret:
    x = fila(m, F[m]['dep'])
    if x: x.update(para=F[m]['para'], cc=', '.join(F[m]['cc']), novedad='Propuesta y buzón listos (17-dic), pero el nombre del alcalde no coincide con SECOP II.', accion='Confirmar el nombre del alcalde y crear el borrador'); nr += 1
x = fila('Betulia', 'Santander')
if x: x['novedad'] = 'Buzón hallado (despacho), pero falta código DANE confiable en SisPT para armar la propuesta.'; x['accion'] = 'Hallar el código DANE y armar la propuesta'
json.dump(d, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, indent=1); print('enviados', env, 'correcciones', corr, 'borradores', nb, 'retenidos', nr)
