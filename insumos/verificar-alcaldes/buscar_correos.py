"""Busca correos de reemplazo para las alcaldías con rebote (o sin correo) en sus sitios oficiales y en SECOP II.

Todo en una pasada, sin gastar tokens leyendo páginas:
  1. Dominio: el de las direcciones que ya tiene la fila (vivas o rebotadas) + variantes del nombre (slug-depto.gov.co, slugdepto.gov.co, slug.gov.co).
  2. Sitio: portada + rutas de contacto + enlaces de la portada que huelan a contacto/PQRS/directorio/notificaciones (hasta 14 páginas).
     Lee mailto:, texto, «[at]», &#64; y el correo protegido de Cloudflare (data-cfemail).
  3. SECOP II (datos.gov.co 4ex9-j3n8): correos de la entidad «alcaldía/municipio».
  4. MX: el dominio debe poder recibir correo (nslookup).
  5. Ordena por utilidad (alcaldia@ > contacto/PQRS/ventanilla > gobierno/despacho > resto), descarta las direcciones ya rebotadas y los buzones de otras entidades.

Uso (desde la raíz del repositorio):
  python -X utf8 -I insumos/verificar-alcaldes/buscar_correos.py                 # filas con Rebote total/parcial del tablero
  python -X utf8 -I insumos/verificar-alcaldes/buscar_correos.py Riosucio Pácora # solo esos municipios (cualquier estado)
  ... --anotar                                                                    # además escribe «Correos hallados: …» en la novedad de envios.json
Salida: insumos/verificar-alcaldes/correos_hallados.json y una línea por municipio. Solo lee páginas públicas (HTTP GET, 6 hilos).
"""
import concurrent.futures as cf, html, json, pathlib, re, ssl, subprocess, sys, unicodedata, urllib.parse, urllib.request

RAIZ = pathlib.Path(__file__).resolve().parents[2]
ENV = RAIZ / 'entregables' / 'tablero-campana' / 'envios.json'
OUT = pathlib.Path(__file__).parent / 'correos_hallados.json'
DEP = {'Santander': 'santander', 'Boyacá': 'boyaca', 'Cundinamarca': 'cundinamarca', 'Caldas': 'caldas', 'Risaralda': 'risaralda', 'Quindío': 'quindio'}
DEP_SECOP = {'Santander': 'Santander', 'Boyacá': 'Boyac', 'Cundinamarca': 'Cundinamarca', 'Caldas': 'Caldas', 'Risaralda': 'Risaralda', 'Quindío': 'Quind'}
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
RUTAS = ['', '/contacto', '/contactenos', '/atencion-al-ciudadano', '/directorio-institucional', '/pqrs', '/notificaciones-judiciales', '/transparencia']
PISTA = re.compile(r'contact|pqr|directorio|notific|atencion|ciudadan|transparen|dependencias|alcalde', re.I)
MAL = re.compile(r'concejo|personeria|hospital|^ese|e\.?s\.?e\.?@|inder|deport|cultura|acueducto|empresa|judicial|juridic|notificacionesjudiciales|webmaster|control(?:interno|disciplinario)|sisben|comisaria|inspeccion|bomberos|registraduria|policia|colegio|institucion', re.I)
PUNTOS = [(r'^alcaldia@', 100), (r'^(contacto|contactenos|atencionalciudadano|atencion|pqr|pqrs|pqrsd|ventanilla|correspondencia|notificaciones|info|servicioalcliente)', 80),
          (r'^(gobierno|despacho|secretariadespacho|secretariageneral|despachoalcalde|alcalde|municipio)', 60), (r'^(planeacion|educacion|desarrollo)', 40)]


def plano(s):
    return ''.join(c for c in unicodedata.normalize('NFD', (s or '').lower()) if unicodedata.category(c) != 'Mn')


def slug(m):
    return ''.join(c for c in plano(re.sub(r'\(.*?\)', '', m)) if c.isalnum())


def get(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=12, context=CTX)
        return r.read(700000).decode('utf-8', 'ignore')
    except Exception:
        return ''


def cfemail(h):
    out = []
    for m in re.finditer(r'data-cfemail="([0-9a-f]+)"', h):
        b = bytes.fromhex(m.group(1)); k = b[0]
        out.append(''.join(chr(c ^ k) for c in b[1:]))
    return out


def correos(h):
    t = html.unescape(h).lower()
    t = re.sub(r'\s*[\[\(]\s*(?:at|arroba)\s*[\]\)]\s*', '@', t).replace('&#64;', '@')
    hall = set(re.findall(r'[\w.\-+]+@[\w\-]+(?:\.[\w\-]+)+', t)) | {e.lower() for e in cfemail(h)}
    return {e.strip('.') for e in hall if not re.search(r'\.(png|jpe?g|gif|svg|webp|css|js)$', e)}


def mx(dom):
    try:
        o = subprocess.run(['nslookup', '-type=MX', dom], capture_output=True, text=True, timeout=15).stdout.lower()
        return 'mail exchanger' in o or 'mx preference' in o
    except Exception:
        return None


def secop(m, dep):
    q = f"upper(ciudad) like '%{plano(m).upper()}%' AND upper(departamento) like '%{plano(DEP_SECOP.get(dep, dep)).upper()}%'"
    try:
        u = 'https://www.datos.gov.co/resource/4ex9-j3n8.json?' + urllib.parse.urlencode({'$where': q, '$limit': 60})
        rows = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read())
    except Exception:
        return set()
    ok = set()
    for r in rows:
        n = plano(r.get('nombre_entidad'))
        if not re.search(r'alcaldia|municipio|municipal', n) or MAL.search(n):
            continue
        for k in ('correo_electronico', 'correo_representante_legal'):
            e = (r.get(k) or '').strip().lower()
            if re.fullmatch(r'[\w.\-+]+@[\w.\-]*gov\.co', e):
                ok.add(e)
    return ok


def puntos(e):
    loc = e.split('@')[0]
    return next((p for rx, p in PUNTOS if re.search(rx, loc)), 20)


def una(fila):
    m, dep = fila['municipio'], fila.get('departamento') or fila['subregion']
    vivas = {x.strip().lower() for x in (fila['para'] + ',' + fila['cc']).split(',') if x.strip()}
    muertas = {x.lower() for x in re.findall(r'(?:a|de) ([\w.\-+]+@[\w.\-]+\.\w+)[^.]*?(?:Address not found|bloque)|bloque[óo] el correo a ([\w.\-+]+@[\w.\-]+\.\w+)', fila['novedad'], re.I) for x in (x if isinstance(x, tuple) else (x,)) if x}
    muertas = {e for t in re.findall(r'(?:devolvi\w+|bloque\w+) (?:el correo |la copia )?a ([\w.\-+]+@[\w.\-]+\.\w+)', fila['novedad'], re.I) for e in [t.lower()]} | muertas
    doms = [e.split('@')[1] for e in vivas | muertas if e.endswith('.gov.co')]
    s, d = slug(m), DEP.get(dep, '')
    doms += [f'{s}-{d}.gov.co', f'{s}{d}.gov.co', f'{s}.gov.co']
    doms = list(dict.fromkeys(doms))
    hall, vivo = set(), ''
    for dom in doms:
        for base in (f'https://www.{dom}', f'https://{dom}', f'http://www.{dom}'):
            h = get(base)
            if not h:
                continue
            vivo = base; paginas = [h]
            enl = [urllib.parse.urljoin(base + '/', a) for a in re.findall(r'href=["\']([^"\'#]+)', h)]
            enl = [u for u in dict.fromkeys(enl) if u.startswith(base) and PISTA.search(u) and not re.search(r'\.(pdf|docx?|xlsx?|jpe?g|png)$', u, re.I)][:14]
            for u in enl + [base + p for p in RUTAS[1:]]:
                paginas.append(get(u))
            for pg in paginas:
                hall |= {e for e in correos(pg) if e.endswith('@' + dom) or e.endswith('.' + dom)}
            break
        if vivo:
            break
    sec = secop(m, dep)
    sec = {e for e in sec if any(e.endswith('@' + d) or e.endswith('.' + d) for d in doms)}   # solo el dominio de la propia alcaldía
    todos = (hall | sec) - muertas - vivas
    todos = {e for e in todos if not MAL.search(e.split('@')[0]) and puntos(e) >= 40}
    cache = {}
    res = []
    for e in sorted(todos, key=lambda e: (-puntos(e), e)):
        dom = e.split('@')[1]
        cache.setdefault(dom, mx(dom))
        res.append({'correo': e, 'puntos': puntos(e), 'fuente': ('sitio' if e in hall else '') + ('+' if e in hall and e in sec else '') + ('SECOP' if e in sec else ''), 'mx': cache[dom]})
    return {'municipio': m, 'departamento': dep, 'estado': fila['estado'], 'sitio': vivo, 'rebotadas': sorted(muertas), 'vivas': sorted(vivas), 'candidatos': res}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    rows = json.loads(ENV.read_text(encoding='utf-8'))
    if args:
        sel = [r for r in rows if any(plano(r['municipio']).startswith(plano(a)) for a in args)]
    else:
        sel = [r for r in rows if r['estado'] in ('Rebote total', 'Rebote parcial') or (r['estado'] not in ('Sin propuesta', 'Borrador') and not r['para'])]
    with cf.ThreadPoolExecutor(6) as ex:
        R = list(ex.map(una, sel))
    OUT.write_text(json.dumps(R, ensure_ascii=False, indent=1), encoding='utf-8')
    for r in R:
        buenos = [c for c in r['candidatos'] if c['mx'] is not False][:4]
        print(f"{r['municipio'][:22]:22} {r['estado'][:14]:14} sitio={'sí' if r['sitio'] else 'NO'} | rebotó: {', '.join(r['rebotadas']) or '—'} | probar: " +
              (', '.join(f"{c['correo']} ({c['fuente']}{'' if c['mx'] else ', sin MX'})" for c in buenos) or 'nada'))
    if '--anotar' in sys.argv:
        por = {r['municipio']: r for r in R}
        for f in rows:
            r = por.get(f['municipio'])
            if r and r['candidatos'] and 'Correos hallados:' not in f['novedad']:
                f['novedad'] = (f['novedad'] + ' Correos hallados: ' + ', '.join(c['correo'] for c in r['candidatos'] if c['mx'] is not False)[:300] + '.').strip()
        ENV.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
