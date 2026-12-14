"""T13: sirve una compilación en un puerto propio y corre scripts/linea_base/capturar.py contra ella.

    python -I entregables/linea-base-mapas/t13-teselas/capturar_t13.py --dist <carpeta browser> --carpeta t13-teselas/capturas-antes \
      --vista 3d-01-general --vista 3d-04-peaje-trapiche ...
"""
import argparse, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
sys.path.insert(0, str(RAIZ / 'scripts' / 'linea_base'))
sys.path.insert(0, str(RAIZ / 'entregables' / 'linea-base-mapas' / 't8-etapas'))
from medir_etapas import servir  # noqa: E402
import capturar  # noqa: E402

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--puerto', type=int, default=4292)
    a, resto = ap.parse_known_args()
    srv = servir(Path(a.dist).resolve(), a.puerto)
    sys.argv = [sys.argv[0], '--url', f'http://127.0.0.1:{a.puerto}', '--solo', '3d', *resto]
    try:
        capturar.main()
    finally:
        srv.shutdown()
