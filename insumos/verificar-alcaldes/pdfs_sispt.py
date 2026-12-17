"""Imprime los 33 PDF nuevos, de a uno (Chrome headless)."""
import importlib.util, json, pathlib, subprocess
ENT = pathlib.Path('entregables').resolve(); AP = json.load(open('insumos/verificar-alcaldes/sispt84/aptos.json', encoding='utf-8'))
def mod(n, p):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
san = mod('san', ENT / 'santander' / 'santander.py'); camp = san.camp
trabajos = [(ENT / 'muestra-boyaca', AP['Boyacá']), (ENT / 'muestra-cundinamarca', AP['Cundinamarca']),
            (ENT / 'muestra-eje-cafetero', [m.replace(' (Quindío)', '') for m in AP['Caldas'] + AP['Quindío']]),
            (ENT / 'muestra-magdalena medio', ['Maceo'])]
for carp, munis in trabajos:
    for m in munis:
        s = camp.slug(m); d = carp / 'municipios'; dst = d / f'RECUAPP-propuesta-{s}.pdf'
        subprocess.run([camp.CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=20000',
                        f'--print-to-pdf={dst}', (d / f'{s}.html').as_uri()], capture_output=True, timeout=180)
        print('pdf', carp.name, s, f'{dst.stat().st_size / 1e6:.1f} MB', flush=True)
