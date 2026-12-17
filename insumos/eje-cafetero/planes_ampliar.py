"""Búsqueda ampliada del Plan de Desarrollo 2024-2027 para los municipios que siguen sin plan.

  python -I insumos/eje-cafetero/planes_ampliar.py Macanal Maripí …

Recorre en el sitio de cada alcaldía (plataforma Territoriales) varias palabras clave y el menú de Transparencia,
lee cada ficha y lista TODOS los enlaces a PDF o Drive que tengan que ver con el plan. Escribe planes/ampliar.json
(municipio → [ {url, titulo} ]) para que planes_descargar.py los intente. Un sitio a la vez.
"""
import csv, json, pathlib, re, sys, time, unicodedata, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding='utf-8')
INS = pathlib.Path(__file__).parent
PL = INS / 'planes'
H = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36', 'Accept': 'application/json'}
CLAVES = ('plan de desarrollo', 'desarrollo 2024', 'desarrollo territorial', 'PDM', 'PDT', 'acuerdo 2024', 'adopta el plan',
          'plan de desarrollo municipal 2024-2027', 'concejo municipal acuerdo')
SI = re.compile(r'desarroll|pdm|pdt|adopta', re.I)
URL = re.compile(r'https?://[^"\\\s<>]+?\.pdf|https://drive\.google\.com/[^"\\\s<>]+', re.I)


def get(u, t=25):
    return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=t).read().decode('utf-8', 'ignore')


def main(nombres):
    cand = json.loads((PL / 'candidatos.json').read_text(encoding='utf-8'))
    salida = json.loads((PL / 'ampliar.json').read_text(encoding='utf-8')) if (PL / 'ampliar.json').exists() else {}
    for m in nombres:
        o = cand[m]; base = f"{o.get('esquema', 'https')}://{o['host']}"
        fila = next(r for r in csv.DictReader(open(INS / 'alcaldias_candidato.csv', encoding='utf-8-sig')) if r['municipio'] == m)
        limpio = lambda t: re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', t.lower()).encode('ascii', 'ignore').decode())
        espejo = f"https://{limpio(m)}{limpio(fila['departamento'])}.micolombiadigital.gov.co"
        for b_ in (espejo, base):   # el espejo responde cuando el sitio principal se cuelga
            try: get(f'{b_}/api/v1/contents?KeyWord=plan&pageSize=1', 15); base = b_; break
            except Exception: pass
        else:
            print(m, 'sin respuesta', flush=True); continue
        fichas, enlaces = {}, {}
        for kw in CLAVES:
            try:
                j = json.loads(get(f'{base}/api/v1/contents?KeyWord={urllib.parse.quote(kw)}&pageSize=40'))
                for x in j['results']:
                    txt = f"{x['name']} {x.get('metaDescription') or ''}"
                    if SI.search(txt) and x['contentType'] != 'Link': fichas[x['friendlyName']] = txt[:200]
            except Exception as e: print('  ', m, kw, 'falló', str(e)[:60], flush=True)
            time.sleep(1)
        try:   # menú: enlaces directos que el sitio pone en Transparencia > Planeación
            t = get(f'{base}/api/v1/menuoptions')
            for u in URL.findall(t): enlaces[u] = 'menú del sitio'
        except Exception as e: print('  ', m, 'menú falló', str(e)[:60], flush=True)
        for fn, txt in fichas.items():
            try:
                t = get(f'{base}/api/v1/contents/{fn}')
                for u in URL.findall(t): enlaces.setdefault(u, txt)
            except Exception as e: print('  ', m, fn, 'ficha falló', str(e)[:60], flush=True)
            time.sleep(1)
        salida[m] = [{'url': u, 'titulo': t} for u, t in enlaces.items()]
        print(m, len(fichas), 'fichas,', len(enlaces), 'enlaces', flush=True)
        (PL / 'ampliar.json').write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main(sys.argv[1:])
