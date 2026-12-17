"""Busca en los sitios oficiales de cada alcaldía los correos institucionales (solo los del propio dominio)."""
import json, re, unicodedata, urllib.request, ssl, concurrent.futures as cf
S = json.load(open('insumos/verificar-alcaldes/sin-correo.json', encoding='utf-8'))
DEP = {'Norte': 'antioquia', 'Oriente': 'antioquia', 'Suroeste': 'antioquia', 'Occidente': 'antioquia', 'Urabá': 'antioquia', 'Bajo Cauca': 'antioquia',
       'Magdalena Medio': 'antioquia', 'Santander': 'santander', 'Boyacá': 'boyaca', 'Cundinamarca': 'cundinamarca', 'Caldas': 'caldas', 'Quindío': 'quindio'}
def slug(m):
    m = re.sub(r'\(.*?\)', '', m); m = unicodedata.normalize('NFD', m.lower()); m = ''.join(c for c in m if c.isalnum()); return m
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
PATHS = ['', '/', '/contacto', '/contactenos', '/atencion-al-ciudadano', '/directorio-institucional', '/directorio', '/pqrs', '/mapa-del-sitio', '/transparencia', '/informacion-de-la-entidad']
def get(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=12, context=CTX)
        return r.read(600000).decode('utf-8', 'ignore')
    except Exception: return ''
def una(x):
    s = slug(x['municipio']); d = DEP[x['dep']]
    cands = [f'{s}-{d}.gov.co', f'{s}.gov.co']
    if x['municipio'].startswith('Betulia'): cands = ['betulia-santander.gov.co']
    hall = {}; vivo = ''
    for dom in cands:
        for base in (f'https://www.{dom}', f'https://{dom}'):
            h = get(base)
            if not h: continue
            vivo = base
            for p in PATHS[2:]:
                h += get(base + p)
            for e in set(re.findall(r'[\w.\-+]+@[\w.\-]+\.[a-z]{2,}', h.lower())):
                if e.endswith('@' + dom) or e.endswith('.' + dom): hall[e] = 1
            break
        if vivo: break
    return x['dep'], x['municipio'], vivo, sorted(hall)
with cf.ThreadPoolExecutor(6) as ex: R = list(ex.map(una, S))
json.dump(R, open('insumos/verificar-alcaldes/correos_web.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for r in R: print(r[0][:8], '|', r[1], '|', r[2] or 'SIN SITIO', '|', ', '.join(r[3]))
