"""T30: repite la medición de memoria de F2 (`../f2-memoria/medir_memoria.py`: reposo y fuga por ida y vuelta) sobre una
compilación servida con el servidor estático de T8, sin `ng serve`.

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t30-final/memoria_t30.py \
      --dist dist/t30-dev/browser --puerto 4305 -- --salida entregables/linea-base-mapas/t30-final/memoria.json
"""
import importlib.util, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main():
    args = sys.argv[1:]
    corte = args.index('--')
    propios, resto = args[:corte], args[corte + 1:]
    dist = propios[propios.index('--dist') + 1]
    puerto = int(propios[propios.index('--puerto') + 1]) if '--puerto' in propios else 4305
    t8 = _cargar('medir_etapas', AQUI.parent / 't8-etapas' / 'medir_etapas.py')
    f2 = _cargar('medir_memoria', AQUI.parent / 'f2-memoria' / 'medir_memoria.py')
    srv = t8.servir(Path(dist).resolve(), puerto)
    try:
        sys.argv = ['medir_memoria.py', '--url', f'http://127.0.0.1:{puerto}', *resto]
        return f2.main()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    sys.exit(main())
