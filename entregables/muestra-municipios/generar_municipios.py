"""Genera una versión personalizada de la convocatoria por municipio a partir de muestra-municipios.html.

Uso:  python -I generar_municipios.py
Salida: municipios/<slug>.html  (los PDF se imprimen con Chrome, ver imprimir_municipios.ps1)
"""
import pathlib
import re
import unicodedata

aqui = pathlib.Path(__file__).parent
base = (aqui / 'muestra-municipios.html').read_text(encoding='utf-8')

# (nombre, páginas del PDF oficial del plan 2024-2027, en insumos/plan)
MUNIS = [('Copacabana', 491), ('Barbosa', 307), ('Sabaneta', 383), ('Envigado', 686),
         ('Bello', 301), ('La Estrella', 348), ('Caldas', 357), ('Itagüí', 201)]

CSS = """
  /* ===== beneficio por decisor ===== */
  .actores { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4.5mm; margin-top: 2mm; }
  .actor { padding: 8mm 6.4mm 9mm; border-top: 1.8mm solid var(--k); border-radius: 4mm; }
  .actor .rol { font-size: 7pt; letter-spacing: .18em; text-transform: uppercase; font-weight: 800; color: var(--k); }
  .actor h3 { font-family: Nunito, sans-serif; font-weight: 900; font-size: 17pt; line-height: 1.08; margin: 3mm 0 3.4mm; }
  .actor p { font-size: 10.6pt; line-height: 1.5; color: #EAF2E4; }
  .ahora { margin-top: auto; display: flex; align-items: center; gap: 7mm; padding: 6mm 8mm; border-radius: 4mm; background: var(--dorado); color: var(--noche); }
  .ahora b { font-family: Nunito, sans-serif; font-weight: 900; font-size: 22pt; line-height: 1; letter-spacing: -.015em; flex: none; width: 62mm; }
  .ahora span { font-size: 10.2pt; line-height: 1.46; font-weight: 600; }
  /* ===== objeciones ===== */
  .faq { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; margin-top: 2mm; }
  .qa { padding: 8.5mm 8mm; display: grid; grid-template-columns: 13mm 1fr; gap: 4mm; border-left: 1.8mm solid var(--k); }
  .qa .q { font-family: Nunito, sans-serif; font-weight: 900; font-size: 38pt; line-height: 1; color: var(--k); }
  .qa h3 { font-family: Nunito, sans-serif; font-weight: 900; font-size: 15.5pt; line-height: 1.12; margin-bottom: 2.6mm; }
  .cierra { margin-top: auto; padding: 6mm 8mm; border-radius: 4mm; background: var(--lima-2); color: var(--noche); font-family: Nunito, sans-serif; font-weight: 900; font-size: 15pt; line-height: 1.25; }
  .qa p { font-size: 10.6pt; line-height: 1.5; color: #EAF2E4; }
"""


def cab(texto):
    return ('<header class="membrete"><div class="marca"><span class="insignia"><svg><use href="#hoja"/></svg></span>'
            '<span><b>RECUAPP</b><small>Edición municipios</small></span></div><div class="ref"><i>●</i> ' + texto + '</div></header>')


BENEFICIO = """<!-- · QUÉ GANA CADA UNO -->
<section class="hoja p9" style="--c: var(--dorado)">
  <div class="bg" style="--img:url(img/bg-colinas.jpg); --pos:50% 60%"></div>
  <div class="tinte" style="--ang: 180deg; --glow: 100% 100%"></div>
  <div class="banda"></div>
  """ + cab('Qué gana cada uno') + """
  <div class="zona" style="flex-direction:column">
    <div class="eyebrow"><span class="n">00</span>Para @@MUNI@@</div>
    <h2 style="font-size:36pt">Cuatro públicos. <em>Una misma ganancia.</em></h2>
    <div class="actores">
      <div class="actor vidrio" style="--k:var(--dorado)"><div class="rol">Alcalde</div><h3>Evidencia de lo que cumplió</h3><p>Un mapa para mostrar su gestión, en lugar de un informe de cientos de páginas.</p></div>
      <div class="actor vidrio" style="--k:var(--lima-2)"><div class="rol">Secretaría de Planeación</div><h3>Informes con menos esfuerzo</h3><p>Metas, responsables y avance ya organizados, cada cifra con su fuente.</p></div>
      <div class="actor vidrio" style="--k:var(--teja)"><div class="rol">Concejo municipal</div><h3>Control político con datos</h3><p>Ver qué se prometió, quién responde y cuánto avanza antes del debate.</p></div>
      <div class="actor vidrio" style="--k:#8FD6B0"><div class="rol">Comunidad</div><h3>Entender y confiar</h3><p>Su plan explicado sobre el territorio que conoce, en un formato cercano.</p></div>
    </div>
    <div class="ahora"><b>¿Por qué ahora?</b><span>El periodo 2024-2027 entra en su último año. El mejor momento para mostrar lo que se cumplió es mientras todavía se está cumpliendo.</span></div>
  </div>
  <div class="pie"><p>Las cifras de avance son las que reporta cada alcaldía en sus informes de seguimiento; RECUAPP las organiza y no las audita.</p><span class="num">00 <i>/</i> 00</span></div>
</section>

"""

OBJECIONES = """<!-- · OBJECIONES -->
<section class="hoja der p10" style="--c: var(--lima-2)">
  <div class="bg" style="--img:url(img/bg-sur.jpg); --pos:50% 40%"></div>
  <div class="tinte" style="--ang: 180deg; --glow: 0% 100%"></div>
  <div class="banda"></div>
  """ + cab('Lo que usted se pregunta') + """
  <div class="zona" style="flex-direction:column">
    <div class="eyebrow"><span class="n">00</span>Preguntas honestas</div>
    <h2 style="font-size:36pt">Antes de decir que sí, <em>pregunte esto.</em></h2>
    <div class="faq">
      <div class="qa vidrio" style="--k:var(--lima-2)"><span class="q">?</span><div><h3>¿Qué tiene que hacer mi equipo?</h3><p>Entregar el plan, los informes de seguimiento, el directorio de dependencias y, si existe, el catastro. Después, validar las cifras antes de que se publiquen.</p></div></div>
      <div class="qa vidrio" style="--k:var(--dorado)"><span class="q">?</span><div><h3>¿Y si muestra que vamos atrasados?</h3><p>Las cifras son las que la propia alcaldía reportó en sus informes. Usted las revisa y decide qué se muestra y cuándo.</p></div></div>
      <div class="qa vidrio" style="--k:var(--teja)"><span class="q">?</span><div><h3>¿Y si no tenemos todos los datos?</h3><p>Se empieza con lo público: el plan, DNP SisPT, IGAC y OpenStreetMap. El mapa gana detalle cuando se suman los datos propios del municipio.</p></div></div>
      <div class="qa vidrio" style="--k:#8FD6B0"><span class="q">?</span><div><h3>¿Cuánto cuesta y cuánto demora?</h3><p>Depende del alcance que escoja @@MUNI@@. Se lo presentamos por escrito, con plazos, después de la reunión de 30 minutos.</p></div></div>
    </div>
    <div class="cierra">¿Alguna respuesta le preocupa? Esa es justamente la conversación de 30 minutos.</div>
  </div>
  <div class="pie" style="left:20mm"><p>La reunión inicial no implica ningún compromiso.</p><span class="num">00 <i>/</i> 00</span></div>
</section>

"""


def renumerar(s):
    total = s.count('<section class="hoja')
    n = iter(range(1, 99))
    s = re.sub(r'<span class="n">\d\d</span>', lambda m: f'<span class="n">{next(n):02d}</span>', s)
    n = iter(range(2, 99))
    return re.sub(r'<span class="num">\d\d <i>/</i> \d\d</span>',
                  lambda m: f'<span class="num">{next(n):02d} <i>/</i> {total:02d}</span>', s)


def exigir(s, a, b):
    assert a in s, f'no se encontró: {a[:60]}'
    return s.replace(a, b)


def construir(muni, pags):
    s = base.replace('</style>', CSS + '</style>', 1)
    s = s.replace('<title>RECUAPP · Convocatoria a los municipios de Antioquia</title>', f'<title>RECUAPP · Propuesta para {muni}</title>')
    # portada
    s = s.replace('Edición municipios de Antioquia', f'Edición {muni}').replace('Edición municipios', f'Edición {muni}')
    s = exigir(s, '<em>¿Quién sigue?</em></h1>', f'<em>¿Y {muni}?</em></h1>')
    s = exigir(s, '<div><b>125</b><span>municipios<br>de Antioquia.<br>¿Cuál sigue?</span></div>',
               f'<div><b>{pags}</b><span>páginas tiene<br>el plan de {muni}.<br>¿Cuánto sabe su gente?</span></div>')
    s = exigir(s, 'Alcaldes, secretarios de Planeación y concejos de Antioquia', f'Alcaldía, Secretaría de Planeación y Concejo de {muni}')
    s = exigir(s, 'Falta su municipio.', f'Falta {muni}.')
    # hoja del problema
    s = exigir(s, 'Un plan de 317 páginas. <em>', f'Un plan de {pags} páginas. <em>')
    s = exigir(s, 'Así de largo es el Plan de Desarrollo de Girardota 2024-2027.', f'Así de largo es el Plan de Desarrollo de {muni} 2024-2027.')
    s = exigir(s, '<p>Fuente: Plan de Desarrollo Territorial 2024-2027 de Girardota, documento oficial (317 páginas).</p>',
               f'<p>Fuente: Plan de Desarrollo 2024-2027 de {muni}, documento oficial ({pags} páginas).</p>')
    # las hojas de producto y las fotos son el ejemplo real de Girardota
    s = exigir(s, '<span>recuapp · El plan en claro</span>', '<span>recuapp · El plan en claro · ejemplo con Girardota</span>')
    s = exigir(s, '<span>recuapp · Responsables</span>', '<span>recuapp · Responsables · ejemplo con Girardota</span>')
    s = exigir(s, '<div class="reto-mini">¿Cuánto tardaría hoy su alcaldía en armar este tablero?</div>',
               f'<div class="reto-mini">¿Cuánto tardaría hoy {muni} en armar este tablero?</div>')
    s = exigir(s, 'Cifras de Girardota.', 'Ejemplo con las cifras de Girardota, primer municipio en RECUAPP.')
    s = exigir(s, 'El pueblo 3D se construye con el catastro del municipio.', 'Ejemplo: el pueblo 3D de Girardota, construido con su catastro.')
    s = exigir(s, 'Es su municipio en 3D.', f'Podría ser {muni} en 3D.')
    s = exigir(s, 'Imágenes capturadas del mapa 3D de RECUAPP (Girardota).', f'Imágenes capturadas del mapa 3D de RECUAPP en Girardota, primer municipio en la herramienta; {muni} se vería así.')
    # reto final
    s = exigir(s, 'su municipio es el siguiente.', f'{muni} es el siguiente.')
    s = exigir(s, 'Le mostramos RECUAPP funcionando con el plan de Girardota y escuchamos qué le serviría a su alcaldía.',
               f'Le mostramos RECUAPP funcionando con el plan de Girardota y cómo se vería el de {muni}. Escuchamos qué le serviría a su alcaldía.')
    # hojas nuevas
    s = exigir(s, '<!-- 7 · RUTA -->', BENEFICIO + '<!-- 7 · RUTA -->')
    s = exigir(s, '<!-- 8 · EL RETO + CONTACTO -->', OBJECIONES + '<!-- 8 · EL RETO + CONTACTO -->')
    s = s.replace('@@MUNI@@', muni)
    s = s.replace('url(img/', 'url(../img/').replace('src="img/', 'src="../img/')
    return renumerar(s)


if __name__ == '__main__':
    (aqui / 'municipios').mkdir(exist_ok=True)
    for muni, pags in MUNIS:
        slug = unicodedata.normalize('NFKD', muni.lower()).encode('ascii', 'ignore').decode().replace(' ', '-')
        (aqui / 'municipios' / f'{slug}.html').write_text(construir(muni, pags), encoding='utf-8')
        print(slug, pags)
