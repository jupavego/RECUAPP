"""Anota en el tablero los nombres mal escritos en correos ya enviados (verificación 2026-12-16)."""
import json
ERR = {  # (municipio en el tablero): (nombre correcto, respaldo)
    'Bucaramanga': ('Cristian Fernando Portilla Pérez', 'elección atípica del 14-dic-2025'),
    'Florián': ('Néstor Orlando Delgado Pardo', 'reconteo de 2023 y contratos SECOP II'),
    'Molagavita': ('Luis Arnulfo Ramírez López', 'fallo del Consejo de Estado, jun-2025'),
    'Nuevo Colón': ('Edison Alejandro Reyes Muñoz', 'elección atípica del 4-may-2025'),
    'La Victoria': ('Anatolio José Benito Alvarado', 'elección atípica del 4-may-2025'),
    'Busbanzá': ('Rodolfo Andrés Torres Agudelo', 'firma del plan y contratos SECOP II'),
    'Fómeque': ('Eduar Esneider Acosta Vargas', 'Función Pública y contratos SECOP II'),
    'Vianí': ('Tatiana Suárez Motta (alcaldesa)', 'firma del plan y contratos SECOP II'),
    'Cubará': ('Gildardo Murcia Buitrago', 'gabinete del plan y contratos SECOP II'),
}
ruta = 'entregables/tablero-campana/envios.json'
datos = json.load(open(ruta, encoding='utf-8'))
filas = datos if isinstance(datos, list) else next(v for v in datos.values() if isinstance(v, list))
hechas = []
for x in filas:
    m = x['municipio'].split(' (')[0]
    if m in ERR and x.get('departamento', x.get('subregion')) in ('Santander', 'Boyacá', 'Cundinamarca') and x.get('fecha_envio'):
        nota = f"Nombre equivocado en el correo enviado: es {ERR[m][0]} ({ERR[m][1]})."
        if nota not in x.get('novedad', ''):
            x['novedad'] = f"{x.get('novedad', '')} {nota}".strip()
            x['accion'] = 'Reenviar con el nombre correcto'
        hechas.append((m, x.get('departamento')))
json.dump(datos, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(hechas), hechas)
