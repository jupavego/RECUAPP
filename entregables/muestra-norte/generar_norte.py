"""Propuesta RECUAPP por municipio de la subregión Norte de Antioquia, con página de fuentes.

Reutiliza generar_nordeste.py (que a su vez usa generar_municipios.py del Valle de Aburrá).
Uso:  python -I generar_norte.py
Salida: municipios/<slug>.html ; los PDF se imprimen con imprimir_norte.ps1
Faltan los planes de Belmira, Ituango y Valdivia en insumos/plan/subregion norte: se agregan
a MUNIS cuando estén (con su número de páginas).
"""
import importlib.util, pathlib

aqui = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location('gn', aqui.parent / 'muestra-nordeste' / 'generar_nordeste.py')
gn = importlib.util.module_from_spec(spec); spec.loader.exec_module(gn)
gm = gn.gm

# (nombre, páginas del PDF oficial del plan 2024-2027 en insumos/plan/subregion norte, código DANE)
MUNIS = [('Angostura', 180, '05038'), ('Briceño', 241, '05107'), ('Campamento', 172, '05134'),
         ('Carolina del Príncipe', 438, '05150'), ('Donmatías', 360, '05237'), ('Entrerríos', 384, '05264'),
         ('Gómez Plata', 103, '05310'), ('Guadalupe', 175, '05315'), ('San Andrés de Cuerquia', 543, '05647'),
         ('San José de la Montaña', 84, '05658'), ('San Pedro de los Milagros', 343, '05664'),
         ('Santa Rosa de Osos', 182, '05686'), ('Toledo', 203, '05819'), ('Yarumal', 263, '05887')]

slug = gn.slug

if __name__ == '__main__':
    gm.base = gm.base.replace('</style>', gn.CSS + '</style>', 1)
    out = aqui / 'municipios'; out.mkdir(exist_ok=True)
    for muni, pags, cod in MUNIS:
        h = gm.construir(muni, pags)
        marca = '<!-- 8 · EL RETO + CONTACTO -->'
        assert marca in h
        f = gn.fuentes(muni, pags, cod)
        # Nombres largos (San Pedro de los Milagros…) parten el título y la primera fila en dos
        # líneas y la última fila se sale de la hoja: título más chico y fila sin el nombre.
        f = f.replace(f'<b>Plan de Desarrollo {muni} 2024-2027</b>', '<b>Plan de Desarrollo 2024-2027</b>', 1)
        if len(muni) > 12:
            f = f.replace('font-size:34pt">Fuentes empleadas en el análisis', 'font-size:28pt">Fuentes del análisis', 1)
            f = f.replace('<div class="tabla-f">', '<div class="tabla-f" style="gap:1.8mm">', 1)
        h = gm.renumerar(h.replace(marca, f + marca, 1))
        h = h.replace('url(../img/', 'url(../../muestra-municipios/img/').replace('src="../img/', 'src="../../muestra-municipios/img/')
        h = h.replace('url(img/', 'url(../../muestra-municipios/img/')
        (out / f'{slug(muni)}.html').write_text(h, encoding='utf-8'); print(slug(muni), pags)
