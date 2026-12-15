"""T30: repite las capturas de la línea base (T25) con `scripts/linea_base/capturar.py`, sin `ng serve`.

Sirve una compilación de **desarrollo** (`--dist`; capturar.py usa `ng.getComponent`) con el servidor estático de T8 y
llama a capturar.py con `--url` apuntando a él. Todo lo demás (cámaras, una carga en frío y un navegador por vista,
imagen solo del lienzo, guardián de memoria, medidas.json) es igual que en la línea base del 12-dic.

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t30-final/capturar_t30.py \
      --dist dist/t30-dev/browser --puerto 4302 -- --carpeta t30-final/capturas-hoy --solo 3d
"""
import importlib.util, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
import capturar  # noqa: E402

_spec = importlib.util.spec_from_file_location('medir_etapas', AQUI.parent / 't8-etapas' / 'medir_etapas.py')
t8 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(t8)


def main():
    args = sys.argv[1:]
    corte = args.index('--')
    propios, resto = args[:corte], args[corte + 1:]
    dist = propios[propios.index('--dist') + 1]
    puerto = int(propios[propios.index('--puerto') + 1]) if '--puerto' in propios else 4302
    srv = t8.servir(Path(dist).resolve(), puerto)
    try:
        sys.argv = ['capturar.py', '--url', f'http://127.0.0.1:{puerto}', *resto]
        return capturar.main()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    sys.exit(main())
