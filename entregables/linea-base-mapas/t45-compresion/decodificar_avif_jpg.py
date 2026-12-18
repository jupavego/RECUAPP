"""T45 · Costo de decodificar las 48 teselas de la ortofoto: JPEG q90 frente a AVIF q60, con createImageBitmap en Chromium (el mismo
camino de capas/terreno-niveles.ts). Sin CPU limitada (escritorio) y con CPU x4 (el «teléfono» de T49). Mide: tiempo total en serie,
mediana por tesela, tareas largas (>50 ms) del hilo principal y su suma. 3 rondas por formato, alternadas.
Uso: python -I decodificar_avif_jpg.py <carpeta con jpg/ y avif/>   (Chromium del venv de scripts/linea_base)"""
import functools, http.server, json, statistics, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
RAIZ = Path(sys.argv[1])
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 4351), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(RAIZ)))
srv.RequestHandlerClass.log_message = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
JS = """async ([fmt, ext]) => {
  const nombres = []; for (let x = 0; x < 6; x++) for (let y = 0; y < 8; y++) nombres.push(`n-${x}-${y}.${ext}`);
  const blobs = await Promise.all(nombres.map(n => fetch(`/${fmt}/${n}`).then(r => r.blob())));
  const tareas = []; const ob = new PerformanceObserver(l => l.getEntries().forEach(e => tareas.push(e.duration))); ob.observe({ entryTypes: ['longtask'] });
  const t = []; const t0 = performance.now();
  for (const b of blobs) { const a = performance.now(); const im = await createImageBitmap(b); t.push(performance.now() - a); im.close(); }
  const total = performance.now() - t0; await new Promise(r => setTimeout(r, 200)); ob.disconnect();
  return { total_ms: total, mediana_ms: t.sort((a, b) => a - b)[24], tareas_largas: tareas.length, tareas_largas_ms: tareas.reduce((a, b) => a + b, 0), bytes: blobs.reduce((a, b) => a + b.size, 0) };
}"""
sal = {}
with sync_playwright() as p:
    for cpu in (1, 4):
        for ronda in range(3):
            for fmt, ext in (('jpg', 'jpg'), ('avif', 'avif')):
                b = p.chromium.launch(headless=True, args=['--disable-gpu'])
                pg = b.new_page(); pg.goto('http://127.0.0.1:4351/')
                cdp = pg.context.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
                r = pg.evaluate(JS, [fmt, ext]); b.close()
                sal.setdefault(f'cpu x{cpu}', {}).setdefault(fmt, []).append(r)
res = {}
for cpu, d in sal.items():
    for fmt, rs in d.items():
        res.setdefault(cpu, {})[fmt] = {k: round(statistics.median(r[k] for r in rs), 1) for k in rs[0]} | {'rondas': len(rs)}
print(json.dumps(res, indent=1)); Path(__file__).with_name('decodificacion.json').write_text(json.dumps({'medianas': res, 'rondas': sal}, indent=1))
