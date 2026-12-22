"""Corrige en el catastro del mapa 3D los registros con un número de pisos imposible para el municipio.

En Girardota casi no hay construcciones de más de 6 o 7 pisos, pero el catastro trae unos pocos registros de 8 a 15 pisos en
huellas de casa (por ejemplo, 15 pisos en 89 m² junto a la quebrada del centro, o 11 pisos en 25 m²) que en el mapa se veían
como torres en forma de lápiz. A cada construcción con más de PISOS_MAX pisos se le ponen los pisos de la mediana de sus
vecinas del catastro (a menos de RADIO m, con 1 a PISOS_MAX pisos) y su altura pasa a pisos × ALTO_PISO. Todo lo demás queda
como lo trae el catastro, incluidas las piezas pequeñas de 3 o 4 pisos (suelen ser remodelaciones: un piso nuevo sobre parte de
la casa). Decisión del usuario, 2026-12-01.

Corre sobre los tres catastros que puede cargar el mapa (catastro, asentado y ordenado), en el sitio; volver a correrlo no
cambia nada. Si se regenera alguno de ellos (generar_catastro_3d.py, asentar_vias_edificios.py u ordenar_viviendas.py), hay
que correrlo otra vez al final.

Uso:  python -I scripts/corregir_pisos_imposibles.py [id_municipio]   (por defecto 49 = Girardota)
"""
import json, math, statistics, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
PISOS_MAX = 7
RADIO = 40          # m
ALTO_PISO = 3.0     # m, el mismo de generar_catastro_3d.py


def centro(e, k):
    x, y, xs, ys = e[1], e[2], [e[1]], [e[2]]
    for i in range(3, len(e), 2):
        x += e[i]; y += e[i + 1]; xs.append(x); ys.append(y)
    return sum(xs) / len(xs) / k, sum(ys) / len(ys) / k


for nombre in ('catastro', 'catastro-asentado', 'catastro-ordenado'):
    ruta = RAIZ / f'public/data/mapa3d/{nombre}-{MUNICIPIO}.json'
    if not ruta.exists():
        continue
    d = json.loads(ruta.read_text(encoding='utf-8'))
    k, cambios = d['k'], []
    malos = [n for n, p in enumerate(d['p']) if p > PISOS_MAX and d['r'][n] in (0, 1)]
    if malos:
        centros = [centro(e, k) for e in d['e']]
        m_lon = 111320 * math.cos(math.radians(centros[malos[0]][1]))
        for n in malos:
            lon, lat = centros[n]
            vecinas = [d['p'][j] for j, (x, y) in enumerate(centros)
                       if j != n and d['r'][j] in (0, 1) and 1 <= d['p'][j] <= PISOS_MAX
                       and math.hypot((x - lon) * m_lon, (y - lat) * 110574) < RADIO]
            pisos = round(statistics.median(vecinas)) if vecinas else 2
            cambios.append({'lat': round(lat, 6), 'lon': round(lon, 6), 'antes': d['p'][n], 'despues': pisos, 'vecinas': len(vecinas)})
            d['p'][n] = pisos
            d['e'][n][0] = round(pisos * ALTO_PISO, 1)
        ruta.write_text(json.dumps(d, separators=(',', ':')), encoding='utf-8')
    print(f'{nombre}: {len(cambios)} corregidas')
    for c in cambios:
        print(f"   {c['antes']:>2} -> {c['despues']} pisos  ({c['lat']}, {c['lon']}; {c['vecinas']} vecinas)")
