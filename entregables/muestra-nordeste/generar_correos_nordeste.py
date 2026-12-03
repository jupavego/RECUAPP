"""Correos por municipio de la subregión Nordeste, con la plantilla de entregables/correo-alcaldes.

Uso:  python -I generar_correos_nordeste.py
Salida: correos/<slug>.json (para, asunto, cuerpo, adjunto). Contactos: listado de alcaldes de la
Gobernación de Antioquia (30-oct-2026). Sin correos de Planeación/Educación verificados.
"""
import json, pathlib, unicodedata

aqui = pathlib.Path(__file__).parent
VIDEO = 'https://www.youtube.com/watch?v=7QydUmr4HBw'

# nombre, páginas del plan, alcalde(sa), femenino, correos de la alcaldía
MUNIS = [
    ('Amalfi', 387, 'Wilmar Alonso Vélez Londoño', False, ['alcaldia@amalfi-antioquia.gov.co']),
    ('Anorí', 209, 'Gustavo Alfredo Silva Gutiérrez', False, ['alcaldia@anori-antioquia.gov.co']),
    ('Cisneros', 250, 'Lina María Correa Valencia', True, ['alcaldia@cisneros-antioquia.gov.co']),
    ('Remedios', 413, 'Albeiro Arenas Molina', False, ['alcaldia@remedios-antioquia.gov.co', 'contactenos@remedios-antioquia.gov.co']),
    ('San Roque', 147, 'Luis Alejandro Villegas Cano', False, ['alcaldia@sanroque-antioquia.gov.co']),
    ('Santo Domingo', 427, 'Fabio Ignacio Mira Valencia', False, ['contactenos@santodomingo-antioquia.gov.co']),
    ('Segovia', 279, 'Edwin Alexander Castañeda Vahos', False, ['alcaldia@segovia-antioquia.gov.co']),
    ('Vegachí', 177, 'José María Ochoa Muñoz', False, ['alcaldia@vegachi-antioquia.gov.co', 'contactenos@vegachi-antioquia.gov.co']),
    ('Yalí', 238, 'Jhon Jairo Giraldo Posada', False, ['alcaldia@yali-antioquia.gov.co']),
    ('Yolombó', 309, 'Jesús Amador Pérez Palacio', False, ['alcaldia@yolombo-antioquia.gov.co']),
]


def slug(m):
    return unicodedata.normalize('NFKD', m.lower()).encode('ascii', 'ignore').decode().replace(' ', '-')


def cuerpo(muni, pags, alcalde, fem):
    tit = 'Señora Alcaldesa' if fem else 'Señor Alcalde'
    return f"""{tit}
{alcalde}
Alcaldía de {muni}

Reciba un saludo cordial.

Mi nombre es Juan Pablo Velásquez Gómez y desarrollo RECUAPP, una herramienta que pone el plan de desarrollo municipal sobre un mapa 3D del territorio: cada meta con su responsable, su avance y la fuente de cada cifra, en un formato que cualquier persona entiende.

El Plan de Desarrollo 2024-2027 de {muni} tiene {pags} páginas. Es un trabajo enorme, y merece que la gente pueda verlo sin tener que leerlas todas. Empezamos con Girardota, que ya tiene su plan en el mapa, y nos encantaría que {muni} y la subregión Nordeste fueran los siguientes.

A grandes rasgos, RECUAPP incluye:

- El plan en claro: líneas estratégicas, programas y cada producto del plan en una sola vista, con su avance según los informes de seguimiento de la propia alcaldía.
- Responsables: una ficha por secretaría con quién la dirige, qué productos tiene a cargo, cómo avanzan y en qué veredas se mencionan. El organigrama muestra dónde se concentra la carga del plan.
- Mapa 3D del municipio: relieve, veredas, barrios, vías, ríos, redes de servicios y las construcciones según el catastro. Encima se activan capas como tráfico estimado por vía y población por edad, y las dependencias aparecen como pines que abren su ficha.
- Mapa territorial: la vista 2D del municipio para ubicar sitios y proyectos.
- Biblioteca de fuentes: cada cifra dice de qué documento sale (DNP, IGAC, DANE, informes municipales) para que cualquiera pueda verificarla.
- Acceso con usuario y roles: un espacio para el equipo de la alcaldía, separado de la vista pública.

Todo funciona en el navegador, sin instalar nada, y antes de publicar cualquier cifra la revisa el equipo de la alcaldía.

Le comparto dos piezas cortas para verlo en acción:

- Video (3 minutos): {VIDEO}
- Propuesta para {muni} (PDF adjunto), preparada con base en su plan de desarrollo. Una página detalla las fuentes de información y las bases de datos usadas en el análisis.

El periodo entra en su último año, y creemos que este es el mejor momento para que la ciudadanía y el Concejo vean lo que la administración ha cumplido, mientras todavía se está cumpliendo.

Por eso le pedimos, con mucho gusto, dos cosas:

1. Un espacio de 30 minutos (presencial o virtual) con usted o con quien delegue, para mostrarle el mapa funcionando. La reunión no implica ningún compromiso.
2. Que nos indique qué dependencia y qué persona liderará la conversación por parte de la alcaldía.

Quedo muy atento y le agradezco de antemano su tiempo.

Cordialmente,

Juan Pablo Velásquez Gómez
RECUAPP
311 688 9049 · jupavego@hotmail.com
recuapp.vercel.app

Esta comunicación se presenta en ejercicio del derecho de petición (artículo 23 de la Constitución Política y Ley 1755 de 2015). Agradecemos, si es posible, el número de radicado.
"""


if __name__ == '__main__':
    sal = aqui / 'correos'
    sal.mkdir(exist_ok=True)
    for muni, pags, alc, fem, para in MUNIS:
        d = {'para': para, 'asunto': f'{muni} en un mapa 3D: su plan de desarrollo, explicado para todos',
             'cuerpo': cuerpo(muni, pags, alc, fem),
             'adjunto': f'entregables/muestra-nordeste/municipios/RECUAPP-propuesta-{slug(muni)}.pdf'}
        (sal / f'{slug(muni)}.json').write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
        print(slug(muni))
