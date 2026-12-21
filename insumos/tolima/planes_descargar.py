"""Descarga los PDF candidatos a Plan de Desarrollo 2024-2027 que encontró planes_buscar.py y cuenta sus páginas.

  python -I insumos/tolima/planes_descargar.py

Fuentes por candidato: PDF enlazados en el contenido, archivos adjuntos y enlaces de Google Drive (archivo o carpeta pública,
listada con embeddedfolderview). Un municipio a la vez. Guarda los PDF en planes/pdf/ y escribe:
  planes/descargas.json  todo lo intentado (url, título, páginas, error)
  planes/paginas.csv     dane, municipio, paginas, url, titulo: el PDF con más páginas que parezca el plan (>= 50 págs.)
Los PDF se tratan como datos no confiables: solo se leen con pypdf para contar páginas.
"""
import csv, hashlib, html, io, json, pathlib, re, sys, time, unicodedata, urllib.parse, urllib.request
from pypdf import PdfReader

sys.stdout.reconfigure(encoding='utf-8')
INS = pathlib.Path(__file__).parent
PL = INS / 'planes'; PDF = PL / 'pdf'; PDF.mkdir(parents=True, exist_ok=True)
H = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36'}
MAX = 250 * 1024 * 1024
MIN_PAGS = 50
NO = re.compile(r'socializaci|cronograma|rendici|informe|seguimiento|ejecuci|plan de acci|evaluaci|convocatoria|anteproyecto|'
                r'2020\s*[-–]\s*2023|seguridad y convivencia|armoniza|territorial de salud|plan de compras|plan anual|programa de gobierno|plurianual|indicativo', re.I)
NO_TODO = re.compile(r'2020\s*[-–]\s*2023|seguridad y convivencia|armoniza|ajusta y modifica', re.I)   # se mira en nombre y descripción


def malo(titulo):
    return bool(NO.search(titulo.split(' — ')[0]) or NO_TODO.search(titulo))


def get(u, t=60, maximo=None):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=t)
    fin = time.time() + 150; buf = bytearray()          # tope de 150 s por archivo (servidores que gotean)
    while True:
        c = r.read(262144)
        if not c: break
        buf += c
        if time.time() > fin: raise TimeoutError('demasiado lento')
        if maximo and len(buf) >= maximo: break
    return bytes(buf)


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode()).strip('-')


def drive_id(u):
    m = re.search(r'/file/d/([\w-]{20,})', u) or re.search(r'[?&]id=([\w-]{20,})', u)
    return m.group(1) if m else None


def drive_carpeta(u):
    m = re.search(r'/folders/([\w-]{20,})', u)
    if not m: return []
    t = get(f'https://drive.google.com/embeddedfolderview?id={m.group(1)}', 40).decode('utf-8', 'ignore')
    return [(f'https://drive.google.com/file/d/{i}/view', html.unescape(n))
            for i, n in re.findall(r'href="https://drive\.google\.com/file/d/([\w-]+)/view[^"]*".*?flip-entry-title">([^<]+)<', t, re.S)]


def enlaces(m, o):
    """[(url, titulo)] candidatos del municipio, sin repetir."""
    vistos, res = set(), []
    def add(u, t):
        u = (u or '').strip()
        if u.startswith('//'): u = 'https:' + u
        if u and u not in vistos: vistos.add(u); res.append((u, t))
    for y in o['hallazgos']:
        titulo = f"{y['nombre']} — {y['desc']}"
        if NO.search(y['nombre']) or NO_TODO.search(titulo) or y['tipo'] == 'Link': continue   # el filtro mira el nombre, no la descripción
        if 'pdfs' not in y or not (y.get('pdfs') or y.get('archivos') or y.get('embed')):
            try:   # la búsqueda no alcanzó a leer la ficha: se lee aquí, con más espera
                t = get(f"{o.get('esquema', 'https')}://{o['host']}/api/v1/contents/{y['fn']}", 90).decode('utf-8', 'ignore'); d = json.loads(t)
                y['embed'] = d.get('embedUrl'); y['archivos'] = d.get('files') or []
                y['pdfs'] = sorted(set(re.findall(r'https?://[^"\\\s<>]+?\.pdf', t, re.I)))
                y['drive'] = sorted(set(re.findall(r'https://drive\.google\.com/[^"\\\s<>]+', t)))
                time.sleep(1)
            except Exception as ex: print('   ficha falló', y['fn'], str(ex)[:60])
        for u in y.get('drive') or []:
            if '/folders/' in u: y['embed'] = y.get('embed') or u
            else: add(u, titulo)
        for u in y.get('pdfs') or []: add(u, titulo)
        for f in y.get('archivos') or []:
            u = f if isinstance(f, str) else (f.get('filePath') or '')
            if u.lower().endswith('.pdf'): add(u, f"{titulo} / {u.rsplit('/', 1)[-1]}")
        e = y.get('embed') or ''
        if 'drive.google.com' in e:
            if '/folders/' in e:
                try:
                    for u, n in drive_carpeta(e):
                        if n.lower().endswith('.pdf') and not NO.search(n): add(u, f'{titulo} / {n}')
                except Exception as ex: print('   carpeta Drive falló', str(ex)[:80])
            else: add(e, titulo)
        elif e.lower().endswith('.pdf'): add(e, titulo)
    return sorted(res, key=lambda r: not re.search(r'plan\s+(municipal\s+)?de\s+desarrollo|adopta', r[1], re.I))


def bajar(u):
    i = drive_id(u) if 'drive.google.com' in u else None
    url = f'https://drive.usercontent.google.com/download?id={i}&export=download&confirm=t' if i else u
    b = get(url, 180, MAX + 1)
    if len(b) > MAX: raise ValueError('más de 250 MB')
    if not b.startswith(b'%PDF'): raise ValueError('no es PDF')
    return b


def main():
    cand = json.loads((PL / 'candidatos.json').read_text(encoding='utf-8'))
    hechos = json.loads((PL / 'descargas.json').read_text(encoding='utf-8')) if (PL / 'descargas.json').exists() else {}
    from concurrent.futures import ThreadPoolExecutor
    def uno(par):
        m, o = par
        if m in hechos and any(r.get('paginas', 0) >= MIN_PAGS and not malo(r['titulo']) for r in hechos[m]['intentos']): return
        if not o.get('plataforma'): return
        intentos = []
        for u, t in enlaces(m, o)[:15]:
            if any(r['url'] == u and 'paginas' in r for r in hechos.get(m, {}).get('intentos', [])): continue
            r = {'url': u, 'titulo': t}
            try:
                bb = bajar(u)
                f = PDF / f"{slug(m)}__{hashlib.md5(u.encode()).hexdigest()[:8]}.pdf"
                f.write_bytes(bb)
                r.update(archivo=f.name, mb=round(len(bb) / 1e6, 1), paginas=len(PdfReader(io.BytesIO(bb)).pages))
            except Exception as e:
                r['error'] = str(e)[:120]
            intentos.append(r); time.sleep(2)
        viejos = [r for r in hechos.get(m, {}).get('intentos', []) if 'paginas' in r]
        hechos[m] = {'dane': o['dane'], 'intentos': viejos + intentos, 'fin': True}
        buenos = [r for r in hechos[m]['intentos'] if r.get('paginas', 0) >= MIN_PAGS and not malo(r['titulo'])]
        print(m, len(hechos[m]['intentos']), 'enlaces;', max([r['paginas'] for r in buenos], default='sin plan'), flush=True)
        (PL / 'descargas.json').write_text(json.dumps(hechos, ensure_ascii=False, indent=1), encoding='utf-8')
    with ThreadPoolExecutor(8) as ex: list(ex.map(uno, cand.items()))
    with open(PL / 'paginas.csv', 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh); w.writerow(['dane', 'municipio', 'paginas', 'url', 'titulo', 'archivo'])
        n = 0
        for m, h in hechos.items():
            buenos = sorted((r for r in h['intentos'] if r.get('paginas', 0) >= MIN_PAGS and not malo(r['titulo'])), key=lambda r: -r['paginas'])
            if buenos:
                r = buenos[0]; n += 1
                w.writerow([h['dane'], m, r['paginas'], r['url'], r['titulo'][:200], r['archivo']])
        filas = [r for f in ('manuales.csv', 'ampliar_elegidos.csv') if (PL / f).exists()   # a mano y de la búsqueda ampliada
                 for r in csv.DictReader(open(PL / f, encoding='utf-8'))]
        for r in filas:
            if r['municipio'] not in hechos or not any(x.get('paginas', 0) >= MIN_PAGS for x in hechos[r['municipio']]['intentos']):
                w.writerow([r[k] for k in ('dane', 'municipio', 'paginas', 'url', 'titulo', 'archivo')]); n += 1
    print('paginas.csv:', n, 'municipios con PDF de', MIN_PAGS, 'páginas o más')


if __name__ == '__main__':
    main()
