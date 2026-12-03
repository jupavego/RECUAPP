"""Tablero de la campaña RECUAPP a alcaldías.

Fuente única: envios.json (un renglón por municipio). Al actualizar basta con cambiar en cada
renglón `estado`, `fecha_envio`, `hora`, `radicado`, `novedad` y `accion`; este script recalcula
`llamar` (8 días hábiles) y `vence` (15 días hábiles, Ley 1755 de 2015) y escribe tablero.html.

Estados: Reunión agendada, Respondido, Radicado, Datos enviados, Rebote parcial, Enviado,
Borrador, Sin propuesta. Un borrador puede llevar `fecha_prevista` (AAAA-MM-DD) para estimar sus
plazos; una reunión va en `reunion` como "AAAA-MM-DD HH:MM" y sale en Próximas fechas.

Uso:  python -I generar_tablero.py [--corte "3 de diciembre de 2026"]
"""
import datetime as dt, json, pathlib, sys

aqui = pathlib.Path(__file__).parent

# Festivos de Colombia (ley Emiliani) del periodo de la campaña.
FESTIVOS = {dt.date(*f) for f in [
    (2026, 12, 8), (2026, 12, 25), (2027, 1, 1), (2027, 1, 11), (2027, 3, 22),
    (2027, 3, 25), (2027, 3, 26), (2027, 5, 1), (2027, 5, 10), (2027, 5, 31), (2027, 6, 7)]}


# Estados en los que la alcaldía ya respondió: no se cuentan plazos de llamada ni de vencimiento.
SIN_PLAZO = {'Respondido', 'Reunión agendada'}


def habiles(desde, n):
    d = desde
    while n > 0:
        d += dt.timedelta(days=1)
        if d.weekday() < 5 and d not in FESTIVOS:
            n -= 1
    return d


def main():
    corte = sys.argv[sys.argv.index('--corte') + 1] if '--corte' in sys.argv else None
    rows = json.loads((aqui / 'envios.json').read_text(encoding='utf-8'))
    for r in rows:
        base = r.get('fecha_envio') or (r.get('fecha_prevista') if r.get('estado') == 'Borrador' else '')
        if r.get('estado') in SIN_PLAZO:
            base = ''
        if base:
            f = dt.date.fromisoformat(base)
            r['llamar'], r['vence'] = habiles(f, 8).isoformat(), habiles(f, 15).isoformat()
        else:
            r['llamar'] = r['vence'] = ''
        r['destinatarios'] = len([x for x in f"{r.get('para', '')},{r.get('cc', '')}".split(',') if x])
    (aqui / 'envios.json').write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf-8')

    if not corte:
        hoy = dt.date.today()
        meses = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()
        corte = f'{hoy.day} de {meses[hoy.month - 1]} de {hoy.year}'
    datos = json.dumps(rows, ensure_ascii=False).replace('</', '<\\/')
    html = (aqui / 'plantilla.html').read_text(encoding='utf-8')
    html = html.replace('__DATOS__', datos, 1).replace('__CORTE__', corte, 1)
    (aqui / 'tablero.html').write_text(html, encoding='utf-8')
    from collections import Counter
    print('tablero.html:', len(rows), 'municipios ·', dict(Counter(r['estado'] for r in rows)))


if __name__ == '__main__':
    main()
