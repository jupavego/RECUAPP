"""Prepara los datos de UN departamento para la campaña de correos (todo en una orden, sin web ni Chrome).

  python -X utf8 -I insumos/campana_dep/preparar.py <slug> <codigo DANE depto> "<Nombre en datos.gov.co>"
  ej.: python -X utf8 -I insumos/campana_dep/preparar.py cordoba 23 "Córdoba"

Escribe en insumos/<slug>/:
  config.json                       slug, nombre, código
  divipola.json, universo_alcaldias.json   (DIVIPOLA y SIGEP; los nombres de DIVIPOLA se alinean con los de SIGEP: «Santiago de Cali» → «Cali»)
  index.json, alcaldias_candidato.csv      (alcalde de SIGEP, correo y su «bandera»)
  sispt_plan_indicativo/<dane>.xlsx + sispt_resumen.csv   (plan indicativo del DNP: el gancho del correo, en TODOS los municipios)
  secop/paa.json, contactos.json, cc.json  (copias y «Para» alterno, de SECOP II)
  secop/ordenadores.json, confirmados.json (quién firma los contratos de la alcaldía: contrasta el nombre de SIGEP)
No se buscan ni descargan planes en PDF (en el Valle los 42 tenían SisPT; el PDF solo cuesta horas).
"""
import csv, json, pathlib, re, shutil, subprocess, sys, time, unicodedata, urllib.parse, urllib.request

slug, cod, nombre = sys.argv[1], sys.argv[2], sys.argv[3]
AQUI = pathlib.Path(__file__).parent
INS = AQUI.parent / slug
(INS / 'secop').mkdir(parents=True, exist_ok=True)
(INS / 'sispt_plan_indicativo').mkdir(exist_ok=True)
(INS / 'config.json').write_text(json.dumps({'slug': slug, 'codigo': cod, 'nombre': nombre}, ensure_ascii=False), encoding='utf-8')
plano = lambda s: unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper().strip()
toks = lambda s: {t for t in re.split(r'\W+', plano(s)) if len(t) > 2}


def get(recurso, **q):
    u = f'https://www.datos.gov.co/resource/{recurso}.json?' + urllib.parse.urlencode({f'${k}': v for k, v in q.items()})
    for k in range(4):
        try: return json.loads(urllib.request.urlopen(u, timeout=120).read().decode('utf-8'))
        except Exception as e: err = e; time.sleep(3)
    raise err


def paginas(recurso, where):
    out = []
    while True:
        d = get(recurso, where=where, order=':id', limit=50000, offset=len(out)); out += d
        if len(d) < 50000: return out


def guardar(nombre_f, d, ruta=INS):
    (ruta / nombre_f).write_text(json.dumps(d, ensure_ascii=False, indent=1) if len(d) < 3000 else json.dumps(d, ensure_ascii=False), encoding='utf-8')


# 1 · DIVIPOLA + SIGEP + SECOP II ---------------------------------------------------------------------------------------
div = get('gdxc-w37w', where=f"cod_dpto in('{cod}')", limit=500)
uni = get('h7zv-k39x', where=f"iddepartamento in('{cod}') AND naturaleza_juridica='ALCALDÍA'", limit=500)
NOM = f"('{nombre}')"
guardar('universo_alcaldias.json', uni)
paa = get('b6m4-qgqv', where=f"departamento_paa in{NOM} AND anno>='2024'", limit=50000)
con = paginas('4ex9-j3n8', f'departamento in{NOM}')
guardar('paa.json', paa, INS / 'secop'); guardar('contactos.json', con, INS / 'secop')
print(nombre, 'DIVIPOLA', len(div), 'SIGEP', len(uni), 'PAA', len(paa), 'contactos', len(con))

# 2 · alinear nombres DIVIPOLA ↔ SIGEP y armar index / candidato -------------------------------------------------------
sig = {plano(x['municipio']): x for x in uni}
for x in div:
    k = plano(x['nom_mpio'])
    if k in sig: continue
    cand = [s for s in sig if toks(s) <= toks(k) or toks(k) <= toks(s)]
    assert len(cand) == 1, f'sin pareja en SIGEP para {x["nom_mpio"]}: {cand}'
    print('alias:', x['nom_mpio'], '→', sig[cand[0]]['municipio']); x['nom_mpio'] = sig[cand[0]]['municipio'].upper()
guardar('divipola.json', div)

MENORES = {'De', 'Del', 'La', 'Los', 'Las', 'Y'}
def titulo(s):
    p = [w.capitalize() for w in s.split()]
    return ' '.join(w.lower() if i and w in MENORES else w for i, w in enumerate(p))


def bandera(correo):
    c = (correo or '').strip().lower()
    if '@' not in c: return 'sin correo'
    local, dom = c.split('@')
    if re.search(r'(hotmail|yahoo|gmail|outlook|live)\.', dom): return 'personal'
    if not dom.endswith('.gov.co'): return 'dominio raro'
    if re.search(r'personal|humana|humano|sistemas|institucional|gobiernoenlinea|hospital|soporte', c): return 'no apto'
    if not re.match(r'(alcaldia|contactenos|contactanos|contacto|despacho|alcalde|ventanilla|atencion|servicioalcliente)', local): return 'buzón de dependencia'
    return 'ok'


index, filas = [], []
for x in sorted(div, key=lambda x: x['cod_mpio']):
    s = sig[plano(x['nom_mpio'])]; muni = titulo(x['nom_mpio'])
    rep = (s.get('nombre_representante') or '').strip(); rep = '' if rep == 'NULL' else ' '.join(rep.split())
    correo = (s.get('email') or '').strip()
    index.append({'dane': x['cod_mpio'], 'municipio': muni, 'departamento': nombre})
    filas.append({'dane': x['cod_mpio'], 'departamento': nombre, 'municipio': muni, 'correo_sigep': correo.lower() if '@' in correo else '',
                  'bandera': bandera(correo), 'web': '' if s.get('ccb_pagina_web', 'NULL') in ('NULL', None) else s['ccb_pagina_web'],
                  'alcalde': titulo(rep), 'fuente_alcalde': 'SIGEP', 'representante_sigep': rep, 'coincide_con_sigep': 'si'})
guardar('index.json', index)
with open(INS / 'alcaldias_candidato.csv', 'w', encoding='utf-8-sig', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(filas[0])); w.writeheader(); w.writerows(filas)

# 3 · SisPT: plan indicativo de cada municipio (el gancho) -------------------------------------------------------------
import openpyxl
res = []
for x in index:
    c = x['dane']; f = INS / 'sispt_plan_indicativo' / f'{c}.xlsx'
    if not f.exists():
        try: f.write_bytes(urllib.request.urlopen(urllib.request.Request(f'https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{c}', headers={'User-Agent': 'Mozilla/5.0'}), timeout=90).read())
        except Exception as e: print('SisPT falló', x['municipio'], str(e)[:50]); continue
    try:
        wb = openpyxl.load_workbook(f, read_only=True)
        cnt = lambda h: [r for r in wb[h].iter_rows(values_only=True) if r and str(r[0]).strip() == c]
        p = cnt('Plan indicativo - Productos')
        if p: res.append([c, x['municipio'], len(p), len(cnt('Líneas estratégicas')), len(cnt('Indicadores de resultado')), str(p[0][2]).strip()])
        else: print('SisPT vacío', x['municipio'])
    except Exception as e: print('xlsx malo', x['municipio'], str(e)[:50])
with open(INS / 'sispt_resumen.csv', 'w', encoding='utf-8-sig', newline='') as fh:
    w = csv.writer(fh); w.writerow('dane,municipio,productos,lineas,resultado,plan'.split(',')); w.writerows(res)
print('SisPT:', len(res), 'de', len(index), 'municipios con plan indicativo')

# 4 · copias (CC) y «Para» alterno: cc.py de Tolima/Valle, que ya es genérico en rutas ------------------------------------------
shutil.copy(AQUI / 'cc.py', INS / 'secop' / 'cc.py')
subprocess.run([sys.executable, '-X', 'utf8', '-I', str(INS / 'secop' / 'cc.py')], capture_output=True)
print('cc.json:', 'ok' if (INS / 'secop' / 'cc.json').exists() else 'FALLÓ')

# 5 · contraste del nombre del alcalde con quien firma los contratos (SECOP II jbjy-vk9h) ------------------------------------
ordenadores, confirmados = {}, {}
for x in filas:
    m = x['municipio']
    patron = ''.join('_' if unicodedata.combining(ch) else ch for ch in unicodedata.normalize('NFD', m.upper())).replace('__', '_')
    patron = ''.join('_' if ord(ch) > 127 else ch for ch in m.upper())   # SECOP escribe «SAHAGÚN»: la letra con tilde pasa a comodín
    r = get('jbjy-vk9h', select='nombre_entidad,nombre_ordenador_del_gasto,count(*) as n,max(fecha_de_firma) as ultima',
            where=f"departamento in('{nombre}','{nombre.upper()}') and upper(nombre_entidad) like '%{patron}%' and fecha_de_firma>'2025-06-01'",
            group='nombre_entidad,nombre_ordenador_del_gasto', order='n desc', limit=15)
    ent = [e for e in r if any(k in plano(e['nombre_entidad']) for k in ('ALCALD', 'MUNICIPIO', 'DISTRIT')) and 'CONCEJO' not in plano(e['nombre_entidad'])]
    ordenadores[m] = [[e['nombre_ordenador_del_gasto'], int(e['n']), e['ultima'][:7]] for e in ent[:6]]
    hit = [o for o, n, u in ordenadores[m] if len(toks(o) & toks(x['alcalde'])) >= 2]
    confirmados[m] = bool(hit) and bool(x['alcalde'])
guardar('ordenadores.json', ordenadores, INS / 'secop')

# 6 · segunda fuente: PEP (datos.gov.co 3qxn-uc22, SIGEP): alcaldes vinculados, de todo el país (se baja una vez al día) ----------
cache = AQUI / 'pep_alcaldes.json'
if not cache.exists() or time.time() - cache.stat().st_mtime > 86400:
    cache.write_text(json.dumps(paginas('3qxn-uc22', "denominacion_cargo='ALCALDE'"), ensure_ascii=False), encoding='utf-8')
pep = json.loads(cache.read_text(encoding='utf-8'))
def pep_de(m):
    k = plano(m); out = []
    for r in pep:
        e = plano(r['nombre_entidad']); e = re.sub(r'^(ALCALDIA|MUNICIPIO)( MUNICIPAL| DISTRITAL)? (DE |DEL )?', '', e).strip()
        if e == k and r['fecha_vinculacion'][:4] >= '2024' and not r['fecha_desvinculacion'][:4].isdigit():
            out.append(' '.join(r['nombre_pep'].split()))
    return sorted(set(out))
fuentes, confirmados = {}, {}
for x in filas:
    m = x['municipio']; p = pep_de(m); sec = [o for o, n, u in ordenadores[m] if len(toks(o) & toks(x['alcalde'])) >= 2] if x['alcalde'] else []
    pep_ok = [q for q in p if len(toks(q) & toks(x['alcalde'])) >= 2] if x['alcalde'] else []
    fuentes[m] = {'sigep': x['alcalde'], 'secop': bool(sec), 'pep': p, 'pep_coincide': bool(pep_ok)}
    confirmados[m] = bool(sec or pep_ok)
guardar('fuentes_alcalde.json', fuentes, INS / 'secop'); guardar('confirmados.json', confirmados, INS / 'secop')
print('nombre de SIGEP contrastado (SECOP II o PEP):', sum(confirmados.values()), 'de', len(confirmados))
print('SIGEP vacío y PEP con un solo nombre vigente:', [m for m, f in fuentes.items() if not f['sigep'] and len(f['pep']) == 1])
print('SIN contraste:', [m for m, v in confirmados.items() if not v])
