"""Genera un correo personalizado por municipio a partir de la plantilla de correo-alcaldes.md.

Uso:  python -I generar_correos.py
Salida: municipios/<slug>.txt (listo para copiar y pegar).

Datos de contacto leídos de los sitios oficiales de cada alcaldía el 2026-11-29 y ampliados el 2026-12-01
(alcalde, Educación). envios.md se mantiene a mano: este script ya no lo sobrescribe.
Donde no se encontró el nombre del alcalde, el saludo va al despacho, sin nombre.
"""
import pathlib
import unicodedata

aqui = pathlib.Path(__file__).parent
ENLACE_VIDEO = 'https://www.youtube.com/watch?v=7QydUmr4HBw'

# nombre, páginas del plan, alcalde (None = no verificado), para, formulario, nota,
# planeación (nombre exacto, correo), administrativa (nombre exacto, correo)
NE = 'correo no encontrado'
MUNIS = [
    ('Copacabana', 491, None, 'contactenos@copacabana.gov.co',
     'https://www.copacabana.gov.co/Ciudadanos/Paginas/PQRSDF.aspx',
     'Nombre del alcalde no publicado en el sitio (remite a SIGEP).',
     ('Departamento Administrativo de Planeación', 'planeacion@copacabana.gov.co'),
     ('Secretaría de Servicios Administrativos', 'serviciosadministrativos@copacabana.gov.co')),
    ('Barbosa', 307, None, 'alcaldia@barbosa.gov.co',
     'https://www.barbosa.gov.co/Ciudadanos/Paginas/PQRD.aspx',
     'Nombre del alcalde no confirmado en el sitio.',
     ('Secretaría de Planeación', 'ferney.lopez@barbosa.gov.co'),
     ('Secretaría de Servicios Administrativos', 'viviana.agudelo@barbosa.gov.co')),
    ('Sabaneta', 383, 'Alder Cruz', 'contactenos@sabaneta.gov.co',
     'https://gmas.sabaneta.gov.co/gmas/RegistroPQRS.public',
     'El formulario PQRSD es el canal que radica. Correos de las dependencias: revisar el PDF de contactos en sabaneta.gov.co/transparencia.',
     ('Secretaría de Planeación', NE),
     ('Secretaría de Servicios Administrativos', NE)),
    ('Envigado', 686, None, 'ciudadano@envigado.gov.co',
     '(buscar en envigado.gov.co)',
     'El sitio falló al leerlo: buscar correos y confirmar el nombre de las dependencias a mano.',
     ('Secretaría de Planeación', NE),
     ('Secretaría de Servicios Administrativos', NE)),
    ('Bello', 301, None, 'contactenos@bello.gov.co',
     '(no encontrado)',
     'No hay directorio de dependencias en el sitio; confirmar el nombre de la dependencia administrativa.',
     ('Secretaría de Planeación', 'luzl.tangarife@bello.gov.co'),
     ('Secretaría de Servicios Administrativos', NE)),
    ('La Estrella', 348, None, 'contactenos@laestrella.gov.co',
     '(buscar en laestrella.gov.co)',
     'El sitio no mostró contenido: buscar correos y confirmar el nombre de las dependencias a mano.',
     ('Secretaría de Planeación', 'planeacion@laestrella.gov.co'),
     ('Secretaría de Servicios Administrativos', 'administrativos@laestrella.gov.co')),
    ('Caldas', 357, None, 'contactenos@caldasantioquia.gov.co',
     'http://pqrs.caldasantioquia.gov.co/',
     'Despacho: alcaldia@caldasantioquia.gov.co. Nombre del alcalde no confirmado.',
     ('Secretaría de Planeación', 'planeacion@caldasantioquia.gov.co'),
     ('Secretaría de Servicios Administrativos', 'servicios.administrativos@caldasantioquia.gov.co')),
    ('Itagüí', 201, 'Diego León Torres Sánchez', 'contactenos@itagui.gov.co',
     'https://www.itagui.gov.co/sitio/pqrs',
     'Despacho: alcaldia@itagui.gov.co. Planeación y Servicios Administrativos no tienen correo propio en el directorio.',
     ('Departamento Administrativo de Planeación', NE),
     ('Secretaría de Servicios Administrativos', NE)),
]


DESPACHO = {'Caldas': 'alcaldia@caldasantioquia.gov.co', 'Itagüí': 'alcaldia@itagui.gov.co',
            'Copacabana': 'alcaldia@copacabana.gov.co', 'Sabaneta': 'alcaldia@sabaneta.gov.co',
            'La Estrella': 'alcalde@laestrella.gov.co', 'Barbosa': 'dorely.saldarriaga@barbosa.gov.co'}

# Secretaría de Educación: nombre exacto en el saludo y correo para CC (None = no publicado).
EDUCACION = {
    'Barbosa': ('Secretaría de Educación y Cultura', 'mabel.morales@barbosa.gov.co'),
    'Bello': ('Secretaría de Educación', 'sac.edu@bello.gov.co'),
    'Caldas': ('Secretaría de Educación', 'educacion@caldasantioquia.gov.co'),
    'Copacabana': ('Secretaría de Educación y Cultura', 'educacion@copacabana.gov.co'),
    'Envigado': ('Secretaría de Educación', None),
    'Itagüí': ('Secretaría de Educación', None),
    'La Estrella': ('Secretaría de Educación y Cultura', 'educacion@laestrella.gov.co'),
    'Sabaneta': ('Secretaría de Educación', None),
}


def cuerpo(muni, pags, alcalde, plan, adm):
    despacho = f'Señor {alcalde}, Alcalde de {muni}' if alcalde else f'Despacho del Alcalde de {muni}'
    enc = f"""Alcaldía de {muni}
{despacho}
{plan[0]}
{adm[0]}
{EDUCACION[muni][0]}"""
    saludo = 'Reciban un saludo cordial.'
    return f"""{enc}

{saludo}

Mi nombre es Juan Pablo Velásquez Gómez y desarrollo RECUAPP, una herramienta que pone el plan de desarrollo municipal sobre un mapa 3D del territorio: cada meta con su responsable, su avance y la fuente de cada cifra, en un formato que cualquier persona entiende.

El Plan de Desarrollo 2024-2027 de {muni} tiene {pags} páginas. Es un trabajo enorme, y merece que la gente pueda verlo sin tener que leerlas todas. Empezamos con Girardota, que ya tiene su plan en el mapa, y nos encantaría que {muni} fuera el siguiente.

A grandes rasgos, RECUAPP incluye:

- El plan en claro: líneas estratégicas, programas y cada producto del plan en una sola vista, con su avance según los informes de seguimiento de la propia alcaldía.
- Responsables: una ficha por secretaría con quién la dirige, qué productos tiene a cargo, cómo avanzan y en qué veredas se mencionan. El organigrama muestra dónde se concentra la carga del plan.
- Mapa 3D del municipio: relieve, veredas, barrios, vías, ríos, redes de servicios y las construcciones según el catastro. Encima se activan capas como tráfico estimado por vía y población por edad, y las dependencias aparecen como pines que abren su ficha.
- Mapa territorial: la vista 2D del municipio para ubicar sitios y proyectos.
- Biblioteca de fuentes: cada cifra dice de qué documento sale (DNP, IGAC, DANE, informes municipales) para que cualquiera pueda verificarla.
- Acceso con usuario y roles: un espacio para el equipo de la alcaldía, separado de la vista pública.

Todo funciona en el navegador, sin instalar nada, y antes de publicar cualquier cifra la revisa el equipo de la alcaldía.

Les comparto dos piezas cortas para verlo en acción:

- Video (3 minutos): {ENLACE_VIDEO}
- Propuesta para {muni} (PDF adjunto), preparada con base en su plan de desarrollo.

El periodo entra en su último año, y creemos que este es el mejor momento para que la ciudadanía y el Concejo vean lo que la administración ha cumplido, mientras todavía se está cumpliendo.

Por eso les pedimos, con mucho gusto, dos cosas:

1. Un espacio de 30 minutos (presencial o virtual) con ustedes o con quien deleguen, para mostrarles el mapa funcionando. La reunión no implica ningún compromiso.
2. Que nos indiquen qué dependencia y qué persona liderará la conversación por parte de la alcaldía.

Quedo muy atento y les agradezco de antemano su tiempo.

Cordialmente,

Juan Pablo Velásquez Gómez
RECUAPP
311 688 9049 · jupavego@hotmail.com
recuapp.vercel.app

Esta comunicación se presenta en ejercicio del derecho de petición (artículo 23 de la Constitución Política y Ley 1755 de 2015). Agradecemos, si es posible, el número de radicado.
"""


def slug(m):
    return unicodedata.normalize('NFKD', m.lower()).encode('ascii', 'ignore').decode().replace(' ', '-')


def main():
    sal = aqui / 'municipios'
    sal.mkdir(exist_ok=True)
    for muni, pags, alcalde, para, form, nota, plan, adm in MUNIS:
        s = slug(muni)
        txt = (f'PARA: {para}\n'
               f'CC: {", ".join([c for c in (DESPACHO.get(muni), plan[1], adm[1], EDUCACION[muni][1]) if c and c != NE]) or "(sin correos verificados)"}\n'
               f'    {plan[0]}: {plan[1]}\n'
               f'    {adm[0]}: {adm[1]}\n'
               f'    {EDUCACION[muni][0]}: {EDUCACION[muni][1] or NE}\n'
               f'FORMULARIO PQRSD (alternativa): {form}\n'
               f'ADJUNTO: entregables/muestra-municipios/municipios/RECUAPP-propuesta-{s}.pdf\n'
               f'NOTA: {nota}\n'
               f'{"-" * 60}\n'
               f'ASUNTO: {muni} en un mapa 3D: su plan de desarrollo, explicado para todos\n\n'
               + cuerpo(muni, pags, alcalde, plan, adm))
        (sal / f'{s}.txt').write_text(txt, encoding='utf-8')
        print(s)



if __name__ == '__main__':
    main()
