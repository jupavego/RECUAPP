"""Propuesta RECUAPP por municipio de la subregión Nordeste de Antioquia, con página de fuentes.

Reutiliza generar_municipios.py (Valle de Aburrá) y le agrega la hoja «Fuentes y bases de datos».
Uso:  python -I generar_nordeste.py
Salida: municipios/<slug>.html ; los PDF se imprimen con imprimir_nordeste.ps1
"""
import importlib.util, pathlib, unicodedata

aqui = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location('gm', aqui.parent / 'muestra-municipios' / 'generar_municipios.py')
gm = importlib.util.module_from_spec(spec); spec.loader.exec_module(gm)

# (nombre, páginas del PDF oficial del plan 2024-2027 en insumos/plan/subregion nordeste, código DANE)
MUNIS = [('Amalfi', 387, '05031'), ('Anorí', 209, '05040'), ('Cisneros', 250, '05190'),
         ('Remedios', 413, '05604'), ('San Roque', 147, '05670'), ('Santo Domingo', 427, '05690'),
         ('Segovia', 279, '05736'), ('Vegachí', 177, '05858'), ('Yalí', 238, '05885'), ('Yolombó', 309, '05890')]

CSS = """
  .tabla-f { margin-top: 2mm; display: grid; grid-template-columns: 1fr; gap: 2.4mm; }
  .fila-f { display: grid; grid-template-columns: 52mm 1fr 44mm; gap: 5mm; align-items: center; padding: 3.6mm 6mm; border-left: 1.6mm solid var(--k); border-radius: 3mm; }
  .fila-f b { font-family: Nunito, sans-serif; font-weight: 900; font-size: 10.6pt; line-height: 1.15; }
  .fila-f span { font-size: 9.2pt; line-height: 1.38; color: #EAF2E4; }
  .fila-f i { font-style: normal; font-size: 8pt; letter-spacing: .06em; text-transform: uppercase; font-weight: 800; color: var(--k); text-align: right; }
"""

FILAS = [
 ('var(--lima-2)', 'Plan de Desarrollo @@MUNI@@ 2024-2027', 'Documento oficial adoptado por acuerdo municipal (@@PAGS@@ páginas): líneas, programas, metas de producto y resultado.', 'Alcaldía de @@MUNI@@'),
 ('var(--dorado)', 'DNP · SisPT', 'Plan indicativo y plan plurianual de inversiones del territorio (código DANE @@COD@@), para cruzar metas y recursos.', 'Dept. Nacional de Planeación'),
 ('var(--teja)', 'DANE · Marco Geoestadístico y CNPV 2018', 'Límites municipales, secciones rurales, veredas y zonas urbanas; población y proyecciones por edad.', 'DANE'),
 ('#8FD6B0', 'IGAC · cartografía y catastro', 'Drenaje sencillo, vías, predios y construcciones; la altura de las casas es una estimación, no un dato medido.', 'Instituto Geográfico Agustín Codazzi'),
 ('var(--lima-2)', 'OpenStreetMap y Overture Maps', 'Red vial, ríos, equipamientos y edificaciones donde el catastro no llega.', 'Bases abiertas'),
 ('var(--dorado)', 'Relieve y satélite', 'Modelo digital de elevación para el terreno 3D e imágenes Sentinel-2 para la cobertura.', 'Copernicus / ESA'),
 ('var(--teja)', 'Informes de seguimiento de la alcaldía', 'Avance de metas. Se incorporan los que la alcaldía entregue o publique; RECUAPP no los audita.', 'Alcaldía de @@MUNI@@'),
 ('#8FD6B0', 'Directorio oficial de alcaldes', 'Listado de alcaldes y correos institucionales de la Gobernación de Antioquia (30-oct-2026), para dirigir esta propuesta.', 'Gobernación de Antioquia'),
]

def fuentes(muni, pags, cod):
    filas = ''.join(f'<div class="fila-f vidrio" style="--k:{k}"><b>{a}</b><span>{b}</span><i>{c}</i></div>' for k, a, b, c in FILAS)
    s = f"""<!-- · FUENTES -->
<section class="hoja p11" style="--c: #8FD6B0">
  <div class="bg" style="--img:url(img/bg-valle.jpg); --pos:50% 50%"></div>
  <div class="tinte" style="--ang: 180deg; --glow: 100% 0%"></div>
  <div class="banda"></div>
  {gm.cab('Fuentes y bases de datos')}
  <div class="zona" style="flex-direction:column">
    <div class="eyebrow"><span class="n">00</span>De dónde sale cada dato</div>
    <h2 style="font-size:34pt">Fuentes empleadas en el análisis <em>de @@MUNI@@.</em></h2>
    <div class="tabla-f">{filas}</div>
  </div>
  <div class="pie"><p>Todas son públicas o entregadas por la alcaldía. Lo que se muestre de @@MUNI@@ se valida con su equipo antes de publicarse. Consulta de fuentes: diciembre de 2026.</p><span class="num">00 <i>/</i> 00</span></div>
</section>

"""
    return s.replace('@@MUNI@@', muni).replace('@@PAGS@@', str(pags)).replace('@@COD@@', cod)

def slug(m):
    return unicodedata.normalize('NFKD', m.lower()).encode('ascii', 'ignore').decode().replace(' ', '-')

if __name__ == '__main__':
    gm.base = gm.base.replace('</style>', CSS + '</style>', 1)
    out = aqui / 'municipios'; out.mkdir(exist_ok=True)
    for muni, pags, cod in MUNIS:
        h = gm.construir(muni, pags)
        marca = '<!-- 8 · EL RETO + CONTACTO -->'
        assert marca in h
        h = gm.renumerar(h.replace(marca, fuentes(muni, pags, cod) + marca, 1))
        h = h.replace('url(../img/', 'url(../../muestra-municipios/img/').replace('src="../img/', 'src="../../muestra-municipios/img/')
        h = h.replace('url(img/', 'url(../../muestra-municipios/img/')
        (out / f'{slug(muni)}.html').write_text(h, encoding='utf-8'); print(slug(muni), pags)
