"""Tablero de la campaña RECUAPP a alcaldías.

Fuente única: envios.json (un renglón por municipio). Al actualizar basta con cambiar en cada
renglón `estado`, `fecha_envio`, `hora`, `radicado`, `novedad` y `accion`; este script recalcula
`llamar` (8 días hábiles) y `vence` (15 días hábiles, Ley 1755 de 2015) y escribe tablero.html.

Estados: Reunión agendada, Respondido, Radicado, Datos enviados, Rebote parcial, Rebote total, Enviado,
Borrador, Sin propuesta, Retomar en 2027 (dijeron «por ahora no»: lleva `retomar` AAAA-MM-DD, la fecha desde la que se les vuelve a escribir). Un borrador puede llevar `fecha_prevista` (AAAA-MM-DD) para estimar sus
plazos; una reunión va en `reunion` como "AAAA-MM-DD HH:MM" y sale en Próximas fechas.

El mapa usa croquis.json (Antioquia, Santander, Boyacá, Cundinamarca, Caldas, Risaralda, Quindío, Tolima, Valle del Cauca,
Córdoba, Sucre, Bolívar, Cesar y Norte de Santander; ver generar_croquis.py y generar_croquis_santander.py); los nombres que
allí van distinto se cruzan con ALIAS.

Uso:  python -I generar_tablero.py [--corte "3 de diciembre de 2026"]
"""
import datetime as dt, json, pathlib, sys

aqui = pathlib.Path(__file__).parent

# Festivos de Colombia (ley Emiliani) del periodo de la campaña.
FESTIVOS = {dt.date(*f) for f in [
    (2026, 12, 8), (2026, 12, 25), (2027, 1, 1), (2027, 1, 11), (2027, 3, 22),
    (2027, 3, 25), (2027, 3, 26), (2027, 5, 1), (2027, 5, 10), (2027, 5, 31), (2027, 6, 7)]}


# Nombres de la campaña que en la capa del croquis van distinto.
ALIAS = {'Carolina del Príncipe': 'Carolina', 'San Andrés de Cuerquia': 'San Andrés', 'El Peñol': 'Peñol',
         'San Pedro de los Milagros': 'San Pedro', 'El Retiro': 'Retiro'}


# Nombres cortos de la campaña fuera de Antioquia que en el croquis van con su nombre oficial.
ALIAS_DEPTO = {'Ubaté': 'Villa de San Diego de Ubaté'}

# Código DANE de cada departamento fuera de Antioquia: sus siluetas van en croquis.json como «DANE:NOMBRE».
DANE_DEPTO = {'Santander': '68', 'Boyacá': '15', 'Cundinamarca': '25', 'Caldas': '17', 'Risaralda': '66', 'Quindío': '63',
              'Tolima': '73', 'Valle del Cauca': '76', 'Córdoba': '23', 'Sucre': '70', 'Bolívar': '13', 'Cesar': '20',
              'Norte de Santander': '54'}


# Proyección del croquis (x = a·lon + b, y = c·lat + d), recuperada de los centroides de Antioquia
# (ver generar_croquis_santander.py). Sirve para llevar cada silueta a coordenadas reales en el panel 3D.
PROY = [308.10043588599666, 23762.894884063033, -310.39238831126477, 2754.571851714705]


def clave_maps():
    """Clave de Maps JavaScript API de la app (environment.ts); el panel 3D solo carga al pulsar «Ver en 3D»."""
    import re
    f = aqui.parents[1] / 'src' / 'environments' / 'environment.ts'
    m = re.search(r"googleMapsApiKey:\s*'([^']+)'", f.read_text(encoding='utf-8')) if f.exists() else None
    return m.group(1) if m else ''


# Estados en los que la alcaldía ya respondió: no se cuentan plazos de llamada ni de vencimiento.
SIN_PLAZO = {'Respondido', 'Reunión agendada', 'Rebote total', 'Retomar en 2027'}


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
    # Mapa: cada renglón se cruza con su silueta en croquis-antioquia.json (ver generar_croquis.py).
    # croquis.json = Antioquia + Santander (generar_croquis_santander.py); si falta, solo Antioquia.
    fuente = aqui / 'croquis.json' if (aqui / 'croquis.json').exists() else aqui / 'croquis-antioquia.json'
    croquis = json.loads(fuente.read_text(encoding='utf-8'))
    sys.path.insert(0, str(aqui))
    from generar_croquis import clave
    sin_silueta = []
    for r in rows:
        dep = r.get('departamento', 'Antioquia')
        if dep in DANE_DEPTO:
            base = r['municipio'].replace(f' ({dep})', '')
            k = DANE_DEPTO[dep] + ':' + clave(ALIAS_DEPTO.get(base, base))
        else:
            k = clave(ALIAS.get(r['municipio'], r['municipio']))
        if k in croquis['municipios']:
            croquis['municipios'][k]['campana'] = r['municipio']
        else:
            sin_silueta.append(r['municipio'])
    if sin_silueta:
        print('sin silueta en el mapa:', ', '.join(sin_silueta))
    croquis['proy'] = PROY; croquis['clave3d'] = clave_maps()
    js = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    html = (aqui / 'plantilla.html').read_text(encoding='utf-8')
    html = html.replace('__DATOS__', js(rows), 1).replace('__CROQUIS__', js(croquis), 1).replace('__CORTE__', corte, 1)
    html = html.replace('__FESTIVOS__', js(sorted(f.isoformat() for f in FESTIVOS)), 1)
    # Pestaña «Mapa 3D»: plan de mejora salido de la auditoría (entregables/auditoria-mapa3d/informe.md).
    plan = aqui / 'plan-mapa3d.json'
    html = html.replace('__PLAN__', js(json.loads(plan.read_text(encoding='utf-8'))) if plan.exists() else 'null', 1)
    (aqui / 'tablero.html').write_text(html, encoding='utf-8')
    from collections import Counter
    print('tablero.html:', len(rows), 'municipios ·', dict(Counter(r['estado'] for r in rows)))


if __name__ == '__main__':
    main()
