import importlib.util, pathlib, subprocess
ENT = pathlib.Path('entregables').resolve()
s = importlib.util.spec_from_file_location('c', ENT / 'campana' / 'campana.py'); camp = importlib.util.module_from_spec(s); s.loader.exec_module(camp)
for carp, m in [('muestra-eje-cafetero', x) for x in ('manizales','villamaria','buenavista', 'filandia', 'montenegro', 'salento')]:
    d = ENT / carp / 'municipios'; dst = d / f'RECUAPP-propuesta-{m}.pdf'
    subprocess.run([camp.CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=20000', f'--print-to-pdf={dst}', (d / f'{m}.html').as_uri()], capture_output=True, timeout=180)
    print('pdf', m, f'{dst.stat().st_size / 1e6:.1f} MB', flush=True)
