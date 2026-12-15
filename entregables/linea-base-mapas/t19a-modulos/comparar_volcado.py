"""T19a: compara el volcado de espacio público de dos corridas de medir_t19a.py (antes y después).

    python -I comparar_volcado.py antes.json despues.json [--salida comparar-volcado.json]

Por capa: número de mallas, triángulos y, malla por malla (en el orden de la escena), cada campo del volcado (huellas de
posición, índice, color, uv y demás atributos, material, sombra, matriz e instancias). Luego los sitios (posición, giro,
radio, losa, huella, pin), el inicio de cada sitio en la malla, las cajas de la cámara y los iconos. Sale con código 1 si
algo difiere.
"""
import argparse, json, sys
from pathlib import Path


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('antes')
    ap.add_argument('despues')
    ap.add_argument('--salida')
    a = ap.parse_args()
    va = json.loads(Path(a.antes).read_text(encoding='utf-8'))['volcado']
    vd = json.loads(Path(a.despues).read_text(encoding='utf-8'))['volcado']
    dif, resumen = [], {}
    for capa in sorted(set(va['capas']) | set(vd['capas'])):
        ca, cd = va['capas'].get(capa), vd['capas'].get(capa)
        if ca is None or cd is None:
            dif.append(f'{capa}: falta en {"antes" if ca is None else "después"}')
            continue
        resumen[capa] = {'mallas': [ca['mallas'], cd['mallas']], 'triangulos': [ca['triangulos'], cd['triangulos']]}
        if ca['mallas'] != cd['mallas']:
            dif.append(f"{capa}: mallas {ca['mallas']} -> {cd['mallas']}")
        for i, (ma, md) in enumerate(zip(ca['lista'], cd['lista'])):
            for k in sorted(set(ma) | set(md)):
                if ma.get(k) != md.get(k):
                    dif.append(f"{capa}[{i}] {ma.get('nombre')}: {k} {ma.get(k)} -> {md.get(k)}")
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
    res = {'iguales': not dif, 'sitios': [len(va['sitios']), len(vd['sitios'])],
           'triangulos_espacio_publico': [total(va), total(vd)], 'por_capa': resumen, 'diferencias': dif[:200],
           'n_diferencias': len(dif)}
    for capa, r in resumen.items():
        print(f"{capa:14} mallas {r['mallas'][0]:>4} -> {r['mallas'][1]:<4} triángulos {r['triangulos'][0]:>9,} -> {r['triangulos'][1]:,}")
    print(f"sitios {res['sitios'][0]} -> {res['sitios'][1]}; triángulos {res['triangulos_espacio_publico'][0]:,} -> {res['triangulos_espacio_publico'][1]:,}")
    print('IGUALES' if not dif else f'{len(dif)} diferencias:')
    for d in dif[:40]:
        print('  ', d)
    if a.salida:
        Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    sys.exit(0 if not dif else 1)


if __name__ == '__main__':
    main()
