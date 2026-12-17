"""Propuesta y correo de RECUAPP para los municipios de Santander, con el gancho de indicadores de SisPT.

  python -I entregables/santander/santander.py datos                 # muestra-santander/subregion.json
  python -I entregables/santander/santander.py html ["San Gil" …]    # sin nombres: todos los que no estén excluidos
  python -I entregables/santander/santander.py correos ["San Gil" …]
  python -I entregables/santander/santander.py pdf "San Gil" …       # abre Chrome: va por la cola de TRADINGBOT

Reutiliza la plantilla de Antioquia sin modificarla; aquí solo se reemplaza lo que cambia.
"""
import csv, importlib.util, json, pathlib, subprocess, sys

AQUI = pathlib.Path(__file__).parent
ENT = AQUI.parent
RAIZ = ENT.parent
INS = RAIZ / 'insumos' / 'santander'
OUT = ENT / 'muestra-santander'


def modulo(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


camp = modulo('campana', ENT / 'campana' / 'campana.py')


def leer_csv(nombre):
    return {r['dane']: r for r in csv.DictReader(open(INS / nombre, encoding='utf-8-sig'))}


def datos():
    sispt, alc = leer_csv('sispt_resumen.csv'), leer_csv('alcaldias_candidato.csv')
    munis = []
    for x in json.loads((INS / 'index.json').read_text(encoding='utf-8')):
        a, s = alc[x['dane']], sispt[x['dane']]
        munis.append({'municipio': x['municipio'], 'dane': x['dane'], 'indicadores': int(s['productos']),
                      'alcalde': a['alcalde_prensa_2023'], 'nombre_confirmado': a['coincide_con_sigep'] == 'si',
                      'para': [a['correo_sigep']],
                      'excluir': '' if a['bandera'] == 'ok' else f"correo por confirmar ({a['bandera']})"})
    OUT.mkdir(exist_ok=True)
    (OUT / 'subregion.json').write_text(json.dumps({'departamento': 'Santander', 'municipios': munis}, ensure_ascii=False, indent=1), encoding='utf-8')
    listos = [m for m in munis if not m['excluir']]
    print(len(munis), 'municipios;', len(listos), 'con correo oficial;', sum(m['nombre_confirmado'] for m in listos), 'de ellos con nombre contrastado')


def elegidos(nombres):
    todos = json.loads((OUT / 'subregion.json').read_text(encoding='utf-8'))['municipios']
    if not nombres:
        return [m for m in todos if not m['excluir']]
    sel = [m for m in todos if m['municipio'] in nombres]
    assert len(sel) == len(nombres), f'municipio no encontrado: {nombres}'
    return sel


def html(nombres):
    gn = modulo('gn', ENT / 'muestra-nordeste' / 'generar_nordeste.py')
    gm = gn.gm
    gm.base = gm.base.replace('</style>', gn.CSS + camp.CSS_MODS + '</style>', 1)
    # La fila del plan pasa a ser el plan indicativo (se quita la fila SisPT repetida) y cambia el directorio.
    filas = list(gn.FILAS)
    filas[0] = ('var(--lima-2)', 'Plan indicativo 2024-2027 · SisPT',
                'Lo que el municipio reportó al DNP (código DANE @@COD@@): @@PAGS@@ indicadores de producto, con líneas, metas y recursos.',
                'Dept. Nacional de Planeación')
    del filas[1]
    filas[-1] = ('#8FD6B0', 'Directorio de entidades públicas', 'Correos institucionales publicados en datos.gov.co (SIGEP), para dirigir esta propuesta.', 'Función Pública')
    gn.FILAS = filas
    mods = (ENT / 'campana' / 'modulos.html').read_text(encoding='utf-8').replace('@@CAB@@', gm.cab('Módulos en desarrollo'))
    out = OUT / 'municipios'; out.mkdir(parents=True, exist_ok=True)
    for x in elegidos(nombres):
        muni, n = x['municipio'], x['indicadores']
        h = gm.construir(muni, n)
        h = gm.exigir(h, f'<div><b>{n}</b><span>páginas tiene<br>el plan de {muni}.<br>¿Cuánto sabe su gente?</span></div>',
                      f'<div><b>{n}</b><span>indicadores tiene<br>el plan de {muni}.<br>¿Cuántos conoce su gente?</span></div>')
        h = gm.exigir(h, f'Un plan de {n} páginas. <em>¿Quién alcanza a leerlo?</em>', f'Un plan con {n} indicadores. <em>¿Quién alcanza a seguirlos?</em>')
        h = gm.exigir(h, f'Así de largo es el Plan de Desarrollo de {muni} 2024-2027.',
                      f'Son los indicadores de producto del Plan de Desarrollo de {muni} 2024-2027.')
        h = gm.exigir(h, f'<p>Fuente: Plan de Desarrollo 2024-2027 de {muni}, documento oficial ({n} páginas).</p>',
                      f'<p>Fuente: DNP · SisPT, plan indicativo 2024-2027 de {muni} ({n} indicadores de producto).</p>')
        h = gm.exigir(h, 'Noviembre de 2026', 'Diciembre de 2026')
        marca = '<!-- 8 · EL RETO + CONTACTO -->'
        assert marca in h
        f = gn.fuentes(muni, n, x['dane'])
        if len(muni) > 12:  # mismo ajuste que en Antioquia para nombres largos
            f = f.replace('font-size:34pt">Fuentes empleadas en el análisis', 'font-size:28pt">Fuentes del análisis', 1)
            f = f.replace('<div class="tabla-f">', '<div class="tabla-f" style="gap:1.8mm">', 1)
        h = gm.renumerar(h.replace(marca, mods.replace('@@MUNI@@', muni) + f + marca, 1))
        h = h.replace('url(../img/', 'url(../../muestra-municipios/img/').replace('src="../img/', 'src="../../muestra-municipios/img/')
        h = h.replace('url(img/', 'url(../../muestra-municipios/img/')
        (out / f'{camp.slug(muni)}.html').write_text(h, encoding='utf-8'); print('html', camp.slug(muni), n)


def correos(nombres):
    d = OUT / 'correos'; d.mkdir(parents=True, exist_ok=True)
    plantilla = (AQUI / 'cuerpo.txt').read_text(encoding='utf-8')
    for x in elegidos(nombres):
        m = x['municipio']; s = camp.slug(m)
        j = {'para': x['para'], 'cc': [], 'asunto': camp.asunto(m),
             'cuerpo': plantilla.format(alcalde=x['alcalde'], muni=m, n=x['indicadores'], video=camp.VIDEO),
             'adjunto': f'entregables/muestra-santander/municipios/RECUAPP-propuesta-{s}.pdf'}
        (d / f'{s}.json').write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding='utf-8')
        print('correo', s)


def pdf(nombres):
    for x in elegidos(nombres):
        s = camp.slug(x['municipio']); d = OUT / 'municipios'
        dst = d / f'RECUAPP-propuesta-{s}.pdf'
        # sin nombres se imprimen todos, saltando los que ya están al día
        if not nombres and dst.exists() and dst.stat().st_mtime > (d / f'{s}.html').stat().st_mtime:
            continue
        subprocess.run([camp.CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=20000',
                        f'--print-to-pdf={dst}', (d / f'{s}.html').as_uri()], capture_output=True, timeout=180)
        print('pdf', s, f'{dst.stat().st_size / 1e6:.1f} MB')


def gmail(nombres):
    """gmail.js (plantilla SCT + función SCA + datos SC) y envios.md. Claves propias para no pisar las de Antioquia."""
    sel = elegidos(nombres)
    plantilla = (AQUI / 'cuerpo.txt').read_text(encoding='utf-8').replace('{video}', camp.VIDEO)
    datos_ = [[x['municipio'], x['indicadores'], x['alcalde'], ','.join(x['para'])] for x in sel]
    asunto = camp.asunto('@@').split('@@')[1]
    js = ('localStorage.SCT=' + json.dumps(plantilla, ensure_ascii=False) + ';'
          "localStorage.SCA=String(function(i){const[m,n,a,to]=JSON.parse(localStorage.SC)[i];"
          "const b=localStorage.SCT.replaceAll('{muni}',m).replaceAll('{n}',n).replaceAll('{alcalde}',a);"
          "location.href='https://mail.google.com/mail/u/1/?view=cm&fs=1&tf=1&to='+encodeURIComponent(to)"
          "+'&su='+encodeURIComponent(m+" + json.dumps(asunto, ensure_ascii=False) + ")+'&body='+encodeURIComponent(b);return m});"
          'localStorage.SC=JSON.stringify(' + json.dumps(datos_, ensure_ascii=False, separators=(',', ':')) + ');JSON.parse(localStorage.SC).length')
    (OUT / 'gmail.js').write_text(js, encoding='utf-8')
    todos = json.loads((OUT / 'subregion.json').read_text(encoding='utf-8'))['municipios']
    filas = [f"| {m['municipio']} | {m['alcalde']}{'' if m['nombre_confirmado'] else ' (sin contrastar)'} | {' · '.join(m['para'])} | "
             f"{'sin propuesta: ' + m['excluir'] if m['excluir'] else 'por crear'} | | |" for m in todos]
    (OUT / 'envios.md').write_text(
        '# Control de envíos — Santander\n\nPara: correo institucional de datos.gov.co (SIGEP). Sin copias todavía. '
        'Nombres: Blu Radio (2023); «sin contrastar» = no coincide con SIGEP. Plazo: 15 días hábiles desde la radicación '
        '(Ley 1755 de 2015, art. 14).\n\n| Municipio | Alcalde(sa) | Para | Estado | Radicado | Respuesta |\n|---|---|---|---|---|---|\n'
        + '\n'.join(filas) + '\n', encoding='utf-8')
    print(len(datos_), 'borradores;', len(js), 'caracteres')


if __name__ == '__main__':
    orden, nombres = sys.argv[1], sys.argv[2:]
    datos() if orden == 'datos' else {'html': html, 'correos': correos, 'pdf': pdf, 'gmail': gmail}[orden](nombres)
