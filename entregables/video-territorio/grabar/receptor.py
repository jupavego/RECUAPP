"""Receptor local de cuadros: el mapa 3D (localhost:4200) envía cada cuadro como JPG en base64 por POST y aquí se guarda en
clips/cuadros/<toma>/<n>.jpg.  Uso: python -I receptor.py   (escucha en 127.0.0.1:9979)"""
import base64
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent / "clips" / "cuadros"


class Receptor(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()

    def do_GET(self):  # sirve grabador.js para cargarlo en la página
        js = Path(__file__).resolve().parent / "grabador.js"
        self.send_response(200); self._cors()
        self.send_header("Content-Type", "text/javascript; charset=utf-8"); self.end_headers()
        self.wfile.write(js.read_bytes())

    def do_POST(self):
        d = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        toma, n = str(d["toma"]), int(d["n"])
        assert toma.isidentifier()
        carpeta = RAIZ / toma
        carpeta.mkdir(parents=True, exist_ok=True)
        (carpeta / f"{n:05d}.jpg").write_bytes(base64.b64decode(d["img"].split(",", 1)[1]))
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(b"ok")

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    RAIZ.mkdir(parents=True, exist_ok=True)
    print("receptor en 127.0.0.1:9979 ->", RAIZ, flush=True)
    ThreadingHTTPServer(("127.0.0.1", 9979), Receptor).serve_forever()
