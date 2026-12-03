"""Correos por municipio de la subregión Norte, dirigidos al alcalde(sa) y a las secretarías de
Planeación, Servicios Administrativos y Educación (en el cuerpo y, si hay correo verificado, en CC).

Uso:  python -I generar_correos_norte.py
Salida: correos/<slug>.json (para, cc, asunto, cuerpo, adjunto).
Alcaldes y correo de la alcaldía: listado de la Gobernación de Antioquia (30-oct-2026),
insumos/contactos/Alcaldes_de_Antioquia_20261030.xlsx. CC: contactos.json (solo correos vistos en
fuentes oficiales; ver envios.md).
"""
import json, pathlib, unicodedata

aqui = pathlib.Path(__file__).parent
VIDEO = 'https://www.youtube.com/watch?v=7QydUmr4HBw'

# nombre, páginas del plan, alcalde(sa), femenino, correos de la alcaldía (Para)
MUNIS = [
    ('Angostura', 180, 'Víctor Ignacio Medina Gómez', False, ['alcaldia@angostura-antioquia.gov.co']),
    ('Briceño', 241, 'Noé de Jesús Espinosa Vásquez', False, ['alcaldia@briceno-antioquia.gov.co']),
    ('Campamento', 172, 'Cristián Andrés Agudelo Posada', False, ['alcaldia@campamento-antioquia.gov.co']),
    ('Carolina del Príncipe', 438, 'Ana Isabel Avendaño Duque', True, ['alcaldia@carolinadelprincipe-antioquia.gov.co', 'contactenos@carolinadelprincipe-antioquia.gov.co']),
    ('Donmatías', 360, 'Javier Darío López Restrepo', False, ['alcaldia@donmatias-antioquia.gov.co']),
    ('Entrerríos', 384, 'Julio César Lopera Posada', False, ['alcaldia@entrerrios-antioquia.gov.co', 'contactenos@entrerrios-antioquia.gov.co']),
    ('Gómez Plata', 103, 'Luis Guillermo Pérez Echeverri', False, ['alcaldia@gomezplata-antioquia.gov.co', 'contactenos@gomezplata-antioquia.gov.co']),
    ('Guadalupe', 175, 'José Fernando Salazar Ospina', False, ['alcaldia@guadalupe-antioquia.gov.co']),
    ('San Andrés de Cuerquia', 543, 'José Fernando Chavarría Chavarría', False, ['alcaldia@sanandresdecuerquia-antioquia.gov.co']),
    ('San José de la Montaña', 84, 'Julián Andrés González Posada', False, ['alcaldia@sanjosedelamontana-antioquia.gov.co', 'contactenos@sanjosedelamontana-antioquia.gov.co']),
    ('San Pedro de los Milagros', 343, 'José Danilo Álvarez Rodríguez', False, ['alcaldia@sanpedrodelosmilagros-antioquia.gov.co']),
    ('Santa Rosa de Osos', 182, 'Luis Bernardo Molina Granda', False, ['alcaldia@santarosadeosos.gov.co']),
    ('Toledo', 203, 'Jhonny Alberto Marín Muñetón', False, ['alcaldia@toledo-antioquia.gov.co']),
    ('Yarumal', 263, 'Cristian David Céspedes Correa', False, ['alcaldia@yarumal.gov.co']),
]


def slug(m):
    return unicodedata.normalize('NFKD', m.lower()).encode('ascii', 'ignore').decode().replace(' ', '-')


def cuerpo(muni, pags, alcalde, fem):
    tit = 'Señora Alcaldesa' if fem else 'Señor Alcalde'
    return f"""{tit} {alcalde}
Secretarías de Planeación, Servicios Administrativos y Educación
Alcaldía de {muni}

Reciban un saludo cordial.

Mi nombre es Juan Pablo Velásquez Gómez y desarrollo RECUAPP, una herramienta que pone el plan de desarrollo municipal sobre un mapa 3D del territorio: cada meta con su responsable, su avance y la fuente de cada cifra, en un formato que cualquier persona entiende.

Les escribo a la vez porque el plan pasa por sus despachos: la Alcaldía lo lidera, Planeación lo formula y le hace seguimiento, Servicios Administrativos cuida la información y los sistemas de la entidad, y Educación tiene a cargo buena parte de sus metas.

El Plan de Desarrollo 2024-2027 de {muni} tiene {pags} páginas. Es un trabajo enorme, y merece que la gente pueda verlo sin tener que leerlas todas. Empezamos con Girardota, que ya tiene su plan en el mapa, y nos encantaría que {muni} y la subregión Norte fueran los siguientes.

A grandes rasgos, RECUAPP incluye:

- El plan en claro: líneas estratégicas, programas y cada producto del plan en una sola vista, con su avance según los informes de seguimiento de la propia alcaldía.
- Responsables: una ficha por secretaría con quién la dirige, qué productos tiene a cargo, cómo avanzan y en qué veredas se mencionan. El organigrama muestra dónde se concentra la carga del plan.
- Mapa 3D del municipio: relieve, veredas, barrios, vías, ríos, redes de servicios y las construcciones según el catastro. Encima se activan capas como tráfico estimado por vía y población por edad, y las dependencias aparecen como pines que abren su ficha.
- Mapa territorial: la vista 2D del municipio para ubicar sitios y proyectos.
- Biblioteca de fuentes: cada cifra dice de qué documento sale (DNP, IGAC, DANE, informes municipales) para que cualquiera pueda verificarla.
- Acceso con usuario y roles: un espacio para el equipo de la alcaldía, separado de la vista pública.

Todo funciona en el navegador, sin instalar nada, y antes de publicar cualquier cifra la revisa el equipo de la alcaldía.

Les comparto dos piezas cortas para verlo en acción:

- Video (3 minutos): {VIDEO}
- Propuesta para {muni} (PDF adjunto), preparada con base en su plan de desarrollo. Una página detalla las fuentes de información y las bases de datos usadas en el análisis.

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


if __name__ == '__main__':
    p = aqui / 'contactos.json'
    cc = json.loads(p.read_text(encoding='utf-8')) if p.exists() else {}
    sal = aqui / 'correos'
    sal.mkdir(exist_ok=True)
    for muni, pags, alc, fem, para in MUNIS:
        copias = [c for c in cc.get(muni, []) if c not in para]
        d = {'para': para, 'cc': copias,
             'asunto': f'{muni} en un mapa 3D: su plan de desarrollo, explicado para todos',
             'cuerpo': cuerpo(muni, pags, alc, fem),
             'adjunto': f'entregables/muestra-norte/municipios/RECUAPP-propuesta-{slug(muni)}.pdf'}
        (sal / f'{slug(muni)}.json').write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
        print(slug(muni), len(copias), 'cc')
