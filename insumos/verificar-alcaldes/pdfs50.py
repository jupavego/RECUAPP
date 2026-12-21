import importlib.util, pathlib, subprocess
ENT = pathlib.Path('entregables').resolve(); d = ENT / 'muestra-sispt' / 'municipios'
s = importlib.util.spec_from_file_location('c', ENT / 'campana' / 'campana.py'); camp = importlib.util.module_from_spec(s); s.loader.exec_module(camp)
for h in sorted(d.glob('*.html')):
    dst = d / f'RECUAPP-propuesta-{h.stem}.pdf'
    subprocess.run([camp.CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=20000', f'--print-to-pdf={dst}', h.as_uri()], capture_output=True, timeout=180)
    print('pdf', h.stem, f'{dst.stat().st_size / 1e6:.1f} MB', flush=True)
