"""T50 · Recibe el volcado de la zona de prueba que manda el mapa 3D (capas/teselas3d.ts, enviarVolcado) y lo guarda.

Uso (en desarrollo, en esta máquina):
  python -I scripts/t50_recibir_volcado.py [--carpeta entregables/linea-base-mapas/t50-poc-3dtiles/volcado] [--puerto 4239]
y en la consola del mapa abierto con ?tiles=volcar:  await __mapa3d.capaTeselas3d.enviarVolcado()

Escucha solo en 127.0.0.1, acepta POST /volcado.json y /volcado.bin, y termina cuando llegaron los dos.
Después: node scripts/hornear_teselas_poc.mjs
Con --capturas acepta también /<nombre>.png y /<nombre>.json (capturas del lienzo y cifras de la comparación) y termina
con POST /fin.
"""
import argparse
import http.server
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
NOMBRES = {'/volcado.json', '/volcado.bin'}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--carpeta', default=str(RAIZ / 'entregables/linea-base-mapas/t50-poc-3dtiles/volcado'))
    ap.add_argument('--puerto', type=int, default=4239)
    ap.add_argument('--capturas', action='store_true', help='acepta .png y .json sueltos hasta POST /fin')
    a = ap.parse_args()
    carpeta = Path(a.carpeta)
    carpeta.mkdir(parents=True, exist_ok=True)
    recibidos = set()

    class Manejador(http.server.BaseHTTPRequestHandler):
        def _cors(self):
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_POST(self):
            if self.path == '/fin' and a.capturas:
                recibidos.update(NOMBRES)
                self.send_response(200)
                self._cors()
                self.end_headers()
                return
            libre = a.capturas and re.fullmatch(r'/[\w.-]+\.(png|json)', self.path)
            if self.path not in NOMBRES and not libre:
                self.send_response(404)
                self._cors()
                self.end_headers()
                return
            n = int(self.headers.get('Content-Length', 0))
            datos = self.rfile.read(n)
            (carpeta / self.path.lstrip('/')).write_bytes(datos)
            if not a.capturas:
                recibidos.add(self.path)
            print(f'{self.path}: {len(datos):,} bytes')
            self.send_response(200)
            self._cors()
            self.end_headers()

        def log_message(self, *args):
            pass

    srv = http.server.HTTPServer(('127.0.0.1', a.puerto), Manejador)
    print(f'esperando el volcado en http://127.0.0.1:{a.puerto} -> {carpeta}')
    while recibidos != NOMBRES:
        srv.handle_request()
    print('listo')


if __name__ == '__main__':
    main()
