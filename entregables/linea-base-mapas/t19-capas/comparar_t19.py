"""T19: compara el volcado de todas las capas de dos corridas de medir_t19.py (antes y después).

    python -I comparar_t19.py antes.json despues.json [--salida comparar-volcado.json]

Malla por malla y campo por campo, como `../t19a-modulos/comparar_volcado.py`, pero en todas las capas y en lo que cuelga
de la escena fuera de ellas. Un campo que ya cambia entre las dos tomas de una misma corrida (3 s de diferencia) es
animado: se anota aparte y no cuenta como diferencia. Sale con código 1 si algo fijo difiere.
"""
import argparse, json, sys
from pathlib import Path


def animados(v1, v2):
    """{(capa, i, campo)} que cambian entre dos tomas de la misma corrida."""
    s = set()
    for capa, c1 in v1['capas'].items():
        c2 = v2['capas'].get(capa)
        if not c1 or not c2:
            continue
        for i, (m1, m2) in enumerate(zip(c1['lista'], c2['lista'])):
            for k in set(m1) | set(m2):
                if m1.get(k) != m2.get(k):
                    s.add((capa, i, k))
        if c1['mallas'] != c2['mallas'] or c1['triangulos'] != c2['triangulos']:
            s.add((capa, -1, 'cuenta'))
    for i, (f1, f2) in enumerate(zip(v1.get('fuera', []), v2.get('fuera', []))):
        for k in set(f1) | set(f2):
            if f1.get(k) != f2.get(k):
                s.add(('_fuera', i, k))
    return s


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('antes')
    ap.add_argument('despues')
    ap.add_argument('--salida')
    a = ap.parse_args()
    ra = json.loads(Path(a.antes).read_text(encoding='utf-8'))
    rd = json.loads(Path(a.despues).read_text(encoding='utf-8'))
    va, vd = ra['volcado'], rd['volcado']
    anim = animados(va, ra['volcado2']) | animados(vd, rd['volcado2'])
    dif, resumen, ignorados = [], {}, 0
    for capa in sorted(set(va['capas']) | set(vd['capas'])):
        ca, cd = va['capas'].get(capa), vd['capas'].get(capa)
        if ca is None or cd is None:
            dif.append(f'{capa}: falta en {"antes" if ca is None else "después"}')
            continue
        resumen[capa] = {'mallas': [ca['mallas'], cd['mallas']], 'triangulos': [ca['triangulos'], cd['triangulos']]}
        if (ca['mallas'] != cd['mallas'] or ca['triangulos'] != cd['triangulos']) and (capa, -1, 'cuenta') not in anim:
            dif.append(f"{capa}: mallas {ca['mallas']} -> {cd['mallas']}, triángulos {ca['triangulos']} -> {cd['triangulos']}")
        for i, (ma, md) in enumerate(zip(ca['lista'], cd['lista'])):
            for k in sorted(set(ma) | set(md)):
                if ma.get(k) != md.get(k):
                    if (capa, i, k) in anim:
                        ignorados += 1
                    else:
                        dif.append(f"{capa}[{i}] {ma.get('nombre')}: {k} {ma.get(k)} -> {md.get(k)}")
    fa, fd = va.get('fuera', []), vd.get('fuera', [])
    if len(fa) != len(fd):
        dif.append(f'fuera de capas: {len(fa)} -> {len(fd)} objetos')
    for i, (p, q) in enumerate(zip(fa, fd)):
        for k in sorted(set(p) | set(q)):
            if p.get(k) != q.get(k):
                if ('_fuera', i, k) in anim:
                    ignorados += 1
                else:
                    dif.append(f"fuera[{i}] {p.get('ruta')} {p.get('tipo')} {p.get('nombre')}: {k} {p.get(k)} -> {q.get(k)}")
    for clave in ('sitios', 'inicioEquip', 'cajasEquip', 'iconos', 'arbolesUrbanos'):
        xa, xd = va.get(clave), vd.get(clave)
        if isinstance(xa, list) and isinstance(xd, list):
            if len(xa) != len(xd):
                dif.append(f'{clave}: {len(xa)} -> {len(xd)}')
            for i, (p, q) in enumerate(zip(xa, xd)):
                if p != q:
                    dif.append(f'{clave}[{i}]: {p} -> {q}')
        elif xa != xd:
            dif.append(f'{clave}: {xa} -> {xd}')
    total = lambda v: sum(c['triangulos'] for c in v['capas'].values() if c)
    malla = lambda v: sum(c['mallas'] for c in v['capas'].values() if c)
    capas_anim = sorted({c for c, _, _ in anim})
    res = {'iguales': not dif, 'capas': len(resumen), 'mallas': [malla(va), malla(vd)], 'triangulos': [total(va), total(vd)],
           'fuera_de_capas': [len(fa), len(fd)], 'sitios': [len(va['sitios']), len(vd['sitios'])],
           'campos_animados_ignorados': ignorados, 'capas_con_animacion': capas_anim,
           'por_capa': resumen, 'diferencias': dif[:300], 'n_diferencias': len(dif)}
    for capa, r in resumen.items():
        marca = ' (animada)' if capa in capas_anim else ''
        print(f"{capa:24} mallas {r['mallas'][0]:>5} -> {r['mallas'][1]:<5} triángulos {r['triangulos'][0]:>11,} -> {r['triangulos'][1]:,}{marca}")
    print(f"{res['capas']} capas; mallas {res['mallas'][0]:,} -> {res['mallas'][1]:,}; triángulos {res['triangulos'][0]:,} -> {res['triangulos'][1]:,}; "
          f"fuera de capas {len(fa)} -> {len(fd)}; sitios {res['sitios'][0]} -> {res['sitios'][1]}; campos animados ignorados {ignorados}")
    print('IGUALES' if not dif else f'{len(dif)} diferencias:')
    for d in dif[:60]:
        print('  ', d)
    if a.salida:
        Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    sys.exit(0 if not dif else 1)


if __name__ == '__main__':
    main()
