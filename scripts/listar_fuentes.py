"""Resume el manifiesto de fuentes y licencias de los mapas (public/data/fuentes.json).

Imprime cuántas capas hay, cuáles no son aptas para uso comercial, cuáles no tienen licencia confirmada y qué archivos de
public/data/mapa3d y public/data/mapa no tienen entrada. Sale con código 1 si hay alguna no apta, alguna sin confirmar o algún
archivo sin entrada; con 0 si todo está en regla. Es un resumen para leer: el que detiene el despliegue es
scripts/comprobar_licencias.mjs (T33, ver scripts/README-licencias.md), que respeta las excepciones aprobadas.

Uso:  python -I scripts/listar_fuentes.py [--detalle]
"""
import fnmatch
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PUBLICO = RAIZ / 'public'
MANIFIESTO = PUBLICO / 'data/fuentes.json'
CARPETAS = ['data/mapa3d', 'data/mapa']          # todo archivo de aquí debe tener entrada


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    detalle = '--detalle' in sys.argv
    capas = json.loads(MANIFIESTO.read_text(encoding='utf-8'))['capas']

    no_aptas, sin_confirmar = [], []
    for c in capas:
        malas = [f for f in c['fuentes'] if f.get('uso_comercial') is False]
        dudosas = [f for f in c['fuentes'] if f.get('uso_comercial') not in (True, False)]
        if malas:
            no_aptas.append((c, malas))
        if dudosas:
            sin_confirmar.append((c, dudosas))

    patrones = [c['archivo'] for c in capas if not c['archivo'].startswith('(')]
    sin_entrada = []
    for carpeta in CARPETAS:
        for p in sorted((PUBLICO / carpeta).rglob('*')):
            rel = p.relative_to(PUBLICO).as_posix()
            if p.is_file() and not any(fnmatch.fnmatchcase(rel, pat) for pat in patrones):
                sin_entrada.append(rel)

    desplegadas = sum(1 for c in capas if c.get('desplegado', True))
    supuestos = [c for c in capas if c.get('supuesto')]
    print(f'{len(capas)} capas en el manifiesto ({desplegadas} se despliegan); {len(supuestos)} con supuestos.')

    def nombre_fuente(f):
        r = f" → {f['reemplazo']}" if f.get('reemplazo') else ''
        return f"{f['nombre']} [{f.get('licencia', '?')}]{r}"

    print(f'\nNO APTAS para uso comercial: {len(no_aptas)}')
    for c, fs in no_aptas:
        print(f"  ✗ {c['archivo']}  ({c['capa']})")
        for f in fs:
            print(f'      {nombre_fuente(f)}')

    print(f'\nSin licencia confirmada: {len(sin_confirmar)}')
    for c, fs in sin_confirmar:
        print(f"  ? {c['archivo']}  ({c['capa']})")
        if detalle:
            for f in fs:
                print(f'      {nombre_fuente(f)}')
    if sin_confirmar and not detalle:
        print('  (con --detalle se listan las fuentes de cada una)')
    fuentes_dudosas = sorted({f['nombre'] for _, fs in sin_confirmar for f in fs})
    if fuentes_dudosas:
        print(f'  Fuentes por confirmar ({len(fuentes_dudosas)}):')
        for n in fuentes_dudosas:
            print(f'    - {n}')

    print(f'\nArchivos sin entrada en el manifiesto: {len(sin_entrada)}')
    for a in sin_entrada:
        print(f'  ! {a}')

    if no_aptas or sin_confirmar or sin_entrada:
        print('\nResultado: NO está en regla para uso comercial.')
        return 1
    print('\nResultado: todas las capas son aptas para uso comercial.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
