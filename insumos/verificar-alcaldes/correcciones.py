"""14 correos de corrección (2026-12-16): 9 con el nombre del alcalde mal y 5 con la propuesta sobre un plan viejo.
Rehace las 5 propuestas sobre el plan indicativo 2024-2027 de SisPT y escribe los textos en correcciones/."""
import importlib.util, json, pathlib, re, shutil, sys, openpyxl

AQUI = pathlib.Path(__file__).parent; RAIZ = AQUI.parent.parent; ENT = RAIZ / 'entregables'; OUT = AQUI / 'correcciones'
NOMBRES = {  # (dep, municipio): nombre correcto
    ('santander', 'Bucaramanga'): 'Cristian Fernando Portilla Pérez', ('santander', 'Florián'): 'Néstor Orlando Delgado Pardo',
    ('santander', 'Molagavita'): 'Luis Arnulfo Ramírez López', ('boyaca', 'Nuevo Colón'): 'Edison Alejandro Reyes Muñoz',
    ('boyaca', 'La Victoria'): 'Anatolio José Benito Alvarado', ('boyaca', 'Busbanzá'): 'Rodolfo Andrés Torres Agudelo',
    ('boyaca', 'Cubará'): 'Gildardo Murcia Buitrago', ('cundinamarca', 'Fómeque'): 'Eduar Esneider Acosta Vargas',
    ('cundinamarca', 'Vianí'): 'Tatiana Suárez Motta'}
PLANES = [('boyaca', 'Páez', '15514'), ('cundinamarca', 'Pandi', '25524'), ('cundinamarca', 'Zipaquirá', '25899'),
          ('cundinamarca', 'Anolaima', '25040'), ('cundinamarca', 'El Rosal', '25260')]
CORREOS = {'Páez': (['alcaldia@paez-boyaca.gov.co'], ['sec.planeacion@paez-boyaca.gov.co']),   # el del sitio oficial
           'Vianí': (['alcaldia@viani-cundinamarca.gov.co'], []),                               # contacto@ rebotó
           'Anolaima': (['alcaldia@anolaima-cundinamarca.gov.co'], [])}                         # la copia rebotó

def modulo(nombre, ruta):
    s = importlib.util.spec_from_file_location(nombre, ruta); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m

cun = modulo('cundi', ENT / 'cundinamarca' / 'cundinamarca.py'); camp = cun.camp
NOTA_NOMBRE = 'Les escribo de nuevo porque en mi correo anterior dirigí la comunicación a un nombre equivocado. Ofrezco disculpas y les pido tomar este mensaje como el que vale.'
NOTA_PLAN = ('Les escribo de nuevo porque la propuesta que les envié antes no se basó en el Plan de Desarrollo vigente. '
             'Ofrezco disculpas: adjunto la versión corregida, preparada con el plan 2024-2027, y les pido tomar este mensaje como el que vale.')
FIRMA = 'Cordialmente,\n\nJuan Pablo Velásquez Gómez\nCreador de Recua App\n311 688 9049 · recuaapp@gmail.com\nrecuaapp.com\n'
MAPA = 'Así se ve el plan de Girardota (Antioquia) en el mapa: https://recuaapp.com/girardota/'

def ajustar(t, muni, alcalde, nota):
    fem = muni == 'Vianí'
    t, n = re.subn(r'^.*Alcalde.*$', ('Señora Alcaldesa ' if fem else 'Señor(a) Alcalde(sa) ') + alcalde, t, count=1, flags=re.M); assert n == 1
    a = 'Reciban un saludo cordial.'; assert a in t; t = t.replace(a, a + '\n\n' + nota, 1)
    t = cun.marca_nombre(t)
    if 'recuaapp.com/girardota' not in t:
        a = 'El plan indicativo 2024-2027'; assert a in t; t = t.replace(a, MAPA + '\n\n' + a, 1)
    if 'Juan Pablo Velásquez Gómez\nCreador' not in t:
        a = 'Cordialmente,\n'; assert a in t; t = t.replace(a, FIRMA, 1)
    return t

def guardar(dep, muni, j, cuerpo, para, cc):
    s = camp.slug(muni)
    # lo que de verdad se envió está en el tablero (en Santander las copias se añadieron en Gmail)
    v = next(x for x in json.loads((ENT / 'tablero-campana' / 'envios.json').read_text(encoding='utf-8'))
             if x['municipio'] == muni and x.get('departamento', x.get('subregion')) in ('Santander', 'Boyacá', 'Cundinamarca') and x.get('fecha_envio'))
    lista = lambda s: [c.strip() for c in (s or '').replace(';', ',').split(',') if '@' in c]
    para, cc = CORREOS.get(muni, (lista(v['para']) or para, lista(v['cc'])))
    pdf = ENT / f'muestra-{dep}' / 'municipios' / f'RECUAPP-propuesta-{s}.pdf'
    OUT.mkdir(exist_ok=True)
    (OUT / f'{s}.json').write_text(json.dumps({'departamento': dep, 'municipio': muni, 'para': para, 'cc': cc,
        'asunto': 'Corrección: ' + camp.asunto(muni), 'cuerpo': cuerpo, 'adjunto': str(pdf)}, ensure_ascii=False, indent=1), encoding='utf-8')
    print(muni, '| para', para, '| cc', cc)

def subregion(dep):
    f = ENT / f'muestra-{dep}' / 'subregion.json'; return f, json.loads(f.read_text(encoding='utf-8'))

def main():
    for (dep, muni), alcalde in NOMBRES.items():
        f, d = subregion(dep)
        x = next(m for m in d['municipios'] if m['municipio'] == muni); x['alcalde'] = alcalde; x['nombre_confirmado'] = True
        f.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
        j = json.loads((ENT / f'muestra-{dep}' / 'correos' / f'{camp.slug(muni)}.json').read_text(encoding='utf-8'))
        guardar(dep, muni, j, ajustar(j['cuerpo'], muni, alcalde, NOTA_NOMBRE), j['para'], j['cc'])
    for dep, muni, dane in PLANES:
        wb = openpyxl.load_workbook(AQUI / 'planes-nuevos' / f'{dane}.xlsx', read_only=True)
        prod = [r for r in wb['Plan indicativo - Productos'].iter_rows(values_only=True) if r and str(r[0]).strip() == dane]
        f, d = subregion(dep)
        x = next(m for m in d['municipios'] if m['municipio'] == muni)
        x.update(indicadores=len(prod), plan=prod[0][2], gancho='indicadores', plan_url=f'https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{dane}', excluir='')
        f.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
        s = camp.slug(muni); out = ENT / f'muestra-{dep}' / 'municipios'
        (out / 'anteriores').mkdir(exist_ok=True)
        for ext in (f'{s}.html', f'RECUAPP-propuesta-{s}.pdf'):   # se guarda lo que se envió
            if (out / ext).exists() and not (out / 'anteriores' / ext).exists(): shutil.copy2(out / ext, out / 'anteriores' / ext)
        san = modulo('san_' + s, ENT / 'santander' / 'santander.py'); san.INS, san.OUT = RAIZ / 'insumos' / dep, ENT / f'muestra-{dep}'
        san.html([muni])
        h = out / f'{s}.html'; h.write_text(cun.marca_nombre(h.read_text(encoding='utf-8')), encoding='utf-8')
        cun.OUT = san.OUT
        j = json.loads((ENT / f'muestra-{dep}' / 'correos' / f'{s}.json').read_text(encoding='utf-8'))
        texto = cun.cuerpo((ENT / dep / 'cuerpo.txt').read_text(encoding='utf-8'), x)
        guardar(dep, muni, j, ajustar(texto, muni, x['alcalde'], NOTA_PLAN), j['para'], j['cc'])

def pdf():
    for dep, muni, _ in PLANES:
        san = modulo('sp_' + camp.slug(muni), ENT / 'santander' / 'santander.py'); san.OUT = ENT / f'muestra-{dep}'
        san.pdf([muni])

if __name__ == '__main__':
    pdf() if sys.argv[1:] == ['pdf'] else main()
