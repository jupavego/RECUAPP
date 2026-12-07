"""Campaña de correos RECUAPP a alcaldías, por subregión de Antioquia. Un solo script para todo.

Uso (desde la raíz de RECUAPP):
  python -I entregables/campana/campana.py preparar <sub>   # subregion.json: alcaldes, DANE, páginas, exclusiones
  python -I entregables/campana/campana.py html <sub>       # municipios/<slug>.html (propuesta de 12 págs.)
  python -I entregables/campana/campana.py pdf <sub>        # municipios/RECUAPP-propuesta-<slug>.pdf (Chrome headless)
  python -I entregables/campana/campana.py correos <sub>    # correos/<slug>.json + envios.md
  python -I entregables/campana/campana.py gmail <sub>      # gmail.js: datos compactos para crear borradores
  python -I entregables/campana/campana.py tablero <sub> [AAAA-MM-DD]  # agrega/actualiza la subregión en el tablero

<sub> = nombre de la carpeta en insumos/plan/subregion <sub> (oriente, suroeste, uraba…).
Salida en entregables/muestra-<sub>/. CC en muestra-<sub>/contactos.json: {"Municipio": ["correo", …]}.
"""
import importlib.util, json, pathlib, re, subprocess, sys, unicodedata

sys.stdout.reconfigure(encoding='utf-8')
RAIZ = pathlib.Path(__file__).resolve().parents[2]
ENT = RAIZ / 'entregables'
VIDEO = 'https://www.youtube.com/watch?v=7QydUmr4HBw'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
MIN_PAGS = 50  # un PDF más corto suele ser solo el acuerdo, no el plan: no sirve de gancho


def norm(s):
    return unicodedata.normalize('NFKD', str(s).lower()).encode('ascii', 'ignore').decode().strip()


def slug(m):
    return norm(m).replace(' ', '-')


def carpeta(sub):
    d = ENT / f'muestra-{sub}'; d.mkdir(exist_ok=True); return d


def config(sub):
    return json.loads((carpeta(sub) / 'subregion.json').read_text(encoding='utf-8'))


def nombre_propio(s):
    chicas = {'de', 'del', 'la', 'las', 'los', 'y'}
    return ' '.join(p if p in chicas else p.capitalize() for p in str(s).lower().split())


# ---------------------------------------------------------------- preparar
def preparar(sub, munis_extra=None):
    import openpyxl, pypdf
    planes = RAIZ / 'insumos' / 'plan' / f'subregion {sub}'
    pdfs = sorted(planes.glob('*.pdf'))
    dane = {norm(x['municipio']): x['dane'] for x in json.loads((RAIZ / 'insumos/plan_base/index.json').read_text(encoding='utf-8'))}
    wb = openpyxl.load_workbook(RAIZ / 'insumos/contactos/Alcaldes_de_Antioquia_20261030.xlsx', read_only=True)
    alc = {norm(r[0]): r for r in list(wb.active.iter_rows(values_only=True))[1:] if r[0]}
    # municipios de la subregión = los del listado cuyo nombre aparece en algún PDF, más los que se pasen a mano
    def pdf_de(m):
        cand = [p for p in pdfs if re.search(r'(?<![a-z])' + re.escape(norm(m)) + r'(?![a-z])', norm(p.stem))]
        return min(cand, key=lambda p: p.stat().st_size) if cand else None
    nombres = [r[0] for k, r in alc.items() if pdf_de(r[0])] + list(munis_extra or [])
    def paginas(p):
        try:
            return len(pypdf.PdfReader(p).pages)
        except Exception:  # p. ej. cifrado AES sin la librería cryptography: se cuentan los objetos /Type /Page
            return len(re.findall(rb'/Type\s*/Page(?![s\w])', p.read_bytes()))
    out = []
    for m in dict.fromkeys(nombres):
        r = alc.get(norm(m)); p = pdf_de(m)
        pags = paginas(p) if p else 0
        excl = '' if pags >= MIN_PAGS else ('falta el plan de desarrollo' if not p else f'el PDF tiene {pags} págs.: parece solo el acuerdo')
        out.append({'municipio': r[0] if r else m, 'dane': dane.get(norm(m)) or next((v for k, v in dane.items() if k and (norm(m).removeprefix('el ').startswith(k) or k.startswith(norm(m).removeprefix('el ')))), ''), 'paginas': pags,
                    'plan_pdf': p.name if p else '', 'alcalde': nombre_propio(r[1]) if r else '',
                    'fem': bool(r and 'esa' in str(r[2]).lower()),
                    'para': [c.strip() for c in str(r[4] or '').split(';') if c.strip()] if r else [],
                    'excluir': excl})
    cfg = {'subregion': sub.capitalize(), 'municipios': out}
    (carpeta(sub) / 'subregion.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding='utf-8')
    for x in out:
        print(f"{x['municipio']:24} {x['dane']} {x['paginas']:4}  {x['alcalde']}  {'· EXCLUIDO: ' + x['excluir'] if x['excluir'] else ''}")
    print('Revisa nombres/tildes y municipios faltantes en', carpeta(sub) / 'subregion.json')


def activos(cfg):
    return [m for m in cfg['municipios'] if not m['excluir']]


# ---------------------------------------------------------------- html
CSS_MODS = """
  .mods { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin: 3mm 0 5mm; }
  .mod { padding: 7mm 6.4mm 8mm; border-top: 1.8mm solid var(--k); border-radius: 4mm; }
  .mod .rol { font-size: 7pt; letter-spacing: .18em; text-transform: uppercase; font-weight: 800; color: var(--k); }
  .mod h3 { font-family: Nunito, sans-serif; font-weight: 900; font-size: 18pt; line-height: 1.08; margin: 2.6mm 0 3mm; }
  .mod p { font-size: 10.4pt; line-height: 1.5; color: #EAF2E4; }
"""

def html(sub):
    spec = importlib.util.spec_from_file_location('gn', ENT / 'muestra-nordeste' / 'generar_nordeste.py')
    gn = importlib.util.module_from_spec(spec); spec.loader.exec_module(gn)
    gm = gn.gm
    gm.base = gm.base.replace('</style>', gn.CSS + CSS_MODS + '</style>', 1)
    mods = (ENT / 'campana' / 'modulos.html').read_text(encoding='utf-8').replace('@@CAB@@', gm.cab('Módulos en desarrollo'))
    out = carpeta(sub) / 'municipios'; out.mkdir(exist_ok=True)
    for x in activos(config(sub)):
        muni, pags, cod = x['municipio'], x['paginas'], x['dane']
        h = gm.construir(muni, pags)
        marca = '<!-- 8 · EL RETO + CONTACTO -->'
        assert marca in h
        f = gn.fuentes(muni, pags, cod)
        f = f.replace(f'<b>Plan de Desarrollo {muni} 2024-2027</b>', '<b>Plan de Desarrollo 2024-2027</b>', 1)
        if len(muni) > 12:  # nombres largos parten el título y sacan la última fila de la hoja
            f = f.replace('font-size:34pt">Fuentes empleadas en el análisis', 'font-size:28pt">Fuentes del análisis', 1)
            f = f.replace('<div class="tabla-f">', '<div class="tabla-f" style="gap:1.8mm">', 1)
        h = gm.renumerar(h.replace(marca, mods.replace('@@MUNI@@', muni) + f + marca, 1))
        h = h.replace('url(../img/', 'url(../../muestra-municipios/img/').replace('src="../img/', 'src="../../muestra-municipios/img/')
        h = h.replace('url(img/', 'url(../../muestra-municipios/img/')
        (out / f'{slug(muni)}.html').write_text(h, encoding='utf-8'); print('html', slug(muni), pags)


# ---------------------------------------------------------------- pdf
def pdf(sub):
    d = carpeta(sub) / 'municipios'
    for x in activos(config(sub)):
        s = slug(x['municipio']); src = d / f'{s}.html'; dst = d / f'RECUAPP-propuesta-{s}.pdf'
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=20000',
                        f'--print-to-pdf={dst}', src.as_uri()], capture_output=True, timeout=180)
        mb = dst.stat().st_size / 1e6 if dst.exists() else 0
        print(f'pdf {s} {mb:.1f} MB' + ('  ¡>10 MB, no sube a Gmail en una llamada!' if mb > 10 else ''))


# ---------------------------------------------------------------- correos
def cuerpo(muni, pags, alcalde, fem, subreg):
    tit = 'Señora Alcaldesa' if fem else 'Señor Alcalde'
    return (ENT / 'campana' / 'cuerpo.txt').read_text(encoding='utf-8').format(
        tit=tit, alcalde=alcalde, muni=muni, pags=pags, subregion=subreg, video=VIDEO)


def asunto(muni):
    return f'{muni} en un mapa 3D: su plan de desarrollo, explicado para todos'


def contactos(sub):
    p = carpeta(sub) / 'contactos.json'
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else {}


def correos(sub):
    cfg = config(sub); cc = contactos(sub); d = carpeta(sub); (d / 'correos').mkdir(exist_ok=True)
    filas = []
    for x in cfg['municipios']:
        m = x['municipio']; copias = [c for c in cc.get(m, []) if c not in x['para']]
        if x['excluir']:
            filas.append(f"| {m} | {x['alcalde']} | {' · '.join(x['para'])} | | sin propuesta: {x['excluir']} | | |"); continue
        j = {'para': x['para'], 'cc': copias, 'asunto': asunto(m),
             'cuerpo': cuerpo(m, x['paginas'], x['alcalde'], x['fem'], cfg['subregion']),
             'adjunto': f'entregables/muestra-{sub}/municipios/RECUAPP-propuesta-{slug(m)}.pdf'}
        (d / 'correos' / f'{slug(m)}.json').write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding='utf-8')
        filas.append(f"| {m} | {x['alcalde']} | {' · '.join(x['para'])} | {' · '.join(copias)} | por crear | | |")
    env = d / 'envios.md'
    cab = env.read_text(encoding='utf-8').split('| Municipio |')[0] if env.exists() else (
        f"# Control de envíos — {cfg['subregion']}\n\nPara: listado de alcaldes de la Gobernación (30-oct-2026). "
        "CC: contactos.json (solo correos vistos en sitios oficiales). Plazo: 15 días hábiles desde la radicación "
        "(Ley 1755 de 2015, art. 14).\n\n")
    env.write_text(cab + '| Municipio | Alcalde(sa) | Para | CC | Estado | Radicado | Respuesta |\n|---|---|---|---|---|---|---|\n'
                   + '\n'.join(filas) + '\n', encoding='utf-8')
    print(len([f for f in filas if 'por crear' in f]), 'correos;', env)


# ---------------------------------------------------------------- gmail
def gmail(sub):
    """Escribe gmail.js (plantilla RCT + función RCA + datos RC, para la primera vez) y gmail-datos.js
    (solo RC). RCT y RCA quedan en el localStorage de Gmail entre subregiones: si ya están, basta
    pegar gmail-datos.js. Luego eval('('+localStorage.RCA+')')(i) abre el borrador i ya lleno."""
    cfg = config(sub); cc = contactos(sub)
    plantilla = cuerpo('{muni}', '{pags}', '{alcalde}', False, '{sub}').replace('Señor Alcalde', '{tit}')
    datos = [[x['municipio'], x['paginas'], x['alcalde'], int(x['fem']), ','.join(x['para']),
              ','.join(c for c in cc.get(x['municipio'], []) if c not in x['para'])] for x in activos(cfg)]
    rc = 'localStorage.RC=JSON.stringify(' + json.dumps({'sub': cfg['subregion'], 'd': datos}, ensure_ascii=False) + ');JSON.parse(localStorage.RC).d.length'
    rca = ("localStorage.RCA=String(function(i){const R=JSON.parse(localStorage.RC);const[m,p,a,f,to,cc]=R.d[i];"
           "const b=localStorage.RCT.replace('{tit}',f?'Señora Alcaldesa':'Señor Alcalde').replaceAll('{muni}',m).replaceAll('{pags}',p)"
           ".replaceAll('{alcalde}',a).replaceAll('{sub}',R.sub);location.href='https://mail.google.com/mail/u/0/?view=cm&fs=1&tf=1&to='"
           "+encodeURIComponent(to)+'&cc='+encodeURIComponent(cc)+'&su='+encodeURIComponent(m+' en un mapa 3D: su plan de desarrollo, explicado para todos')"
           "+'&body='+encodeURIComponent(b);return m});")
    d = carpeta(sub)
    (d / 'gmail.js').write_text('localStorage.RCT=' + json.dumps(plantilla, ensure_ascii=False) + ';' + rca + rc, encoding='utf-8')
    (d / 'gmail-datos.js').write_text(rc, encoding='utf-8')
    for i, x in enumerate(datos):
        print(i, x[0], '→', d / 'municipios' / f'RECUAPP-propuesta-{slug(x[0])}.pdf')
    print('gmail-datos.js', len(rc), 'caracteres (pegar solo esto si RCT y RCA ya están en Gmail)')


# ---------------------------------------------------------------- tablero
def tablero(sub, prevista='2026-12-04'):
    cfg = config(sub); cc = contactos(sub)
    p = ENT / 'tablero-campana' / 'envios.json'; rows = json.loads(p.read_text(encoding='utf-8'))
    rows = [r for r in rows if r['subregion'] != cfg['subregion']]
    for x in cfg['municipios']:
        copias = [c for c in cc.get(x['municipio'], []) if c not in x['para']]
        r = {'subregion': cfg['subregion'], 'municipio': x['municipio'], 'alcalde': x['alcalde'],
             'para': '' if x['excluir'] else ','.join(x['para']), 'cc': '' if x['excluir'] else ','.join(copias),
             'destinatarios': 0 if x['excluir'] else len(x['para']) + len(copias),
             'estado': 'Sin propuesta' if x['excluir'] else 'Borrador', 'fecha_envio': '', 'hora': '', 'radicado': '',
             'novedad': '', 'accion': x['excluir'].capitalize() if x['excluir'] else f'Enviar desde Borradores (previsto {prevista[8:]}-{["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"][int(prevista[5:7])-1]})',
             'llamar': '', 'vence': ''}
        if not x['excluir']: r['fecha_prevista'] = prevista
        rows.append(r)
    p.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf-8')
    subprocess.run([sys.executable, '-I', str(ENT / 'tablero-campana' / 'generar_tablero.py')], check=True)


if __name__ == '__main__':
    cmd, sub, *resto = sys.argv[1:]
    {'preparar': lambda: preparar(sub, resto), 'html': lambda: html(sub), 'pdf': lambda: pdf(sub),
     'correos': lambda: correos(sub), 'gmail': lambda: gmail(sub),
     'tablero': lambda: tablero(sub, *resto)}[cmd]()
