"""T15: compara capturas PNG de dos carpetas (mismo nombre de archivo) y da el % de píxeles que difieren en más de 16
niveles en algún canal, como en T12 y F2. Lo cuenta Chromium sin interfaz en un lienzo (el venv no trae PIL).

    <venv de scripts/linea_base>/python.exe -I entregables/linea-base-mapas/t15-movil/comparar.py <antes> <después> [--salida x.json]
"""
import argparse, base64, json, sys
from pathlib import Path

from playwright.sync_api import sync_playwright

DIFERENCIA = """async ([a, b]) => {
  const carga = src => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
  const [ia, ib] = await Promise.all([carga(a), carga(b)]);
  if (ia.width !== ib.width || ia.height !== ib.height) return { error: `tamaños distintos ${ia.width}×${ia.height} y ${ib.width}×${ib.height}` };
  const datos = i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
  const da = datos(ia), db = datos(ib); let n = 0, total = ia.width * ia.height;
  for (let k = 0; k < da.length; k += 4)
    if (Math.abs(da[k] - db[k]) > 16 || Math.abs(da[k + 1] - db[k + 1]) > 16 || Math.abs(da[k + 2] - db[k + 2]) > 16) n++;
  return { pixeles: total, difieren: n, pct: +(100 * n / total).toFixed(2) }; }"""


def url(p):
    return 'data:image/png;base64,' + base64.b64encode(Path(p).read_bytes()).decode()


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('antes')
    ap.add_argument('despues')
    ap.add_argument('--salida')
    a = ap.parse_args()
    res = {}
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        pg = b.new_page()
        for f in sorted(Path(a.antes).glob('*.png')):
            g = Path(a.despues) / f.name
            if not g.exists():
                continue
            res[f.name] = pg.evaluate(DIFERENCIA, [url(f), url(g)])
            print(f.name, res[f.name], flush=True)
        b.close()
    if a.salida:
        Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
