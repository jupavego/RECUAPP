"""Auditoría de la malla vial del mapa 3D: cuánto de lo que se dibuja viene de un dato y cuánto es supuesto.

Lee los archivos que ya generan los demás scripts (no baja nada) y escribe:
    docs/auditoria/malla-vial.md                    el informe, para leer
    insumos/geografia/malla-vial-calidad-49.json    las mismas cifras, para comparar entre corridas

Orden de los scripts para regenerar la malla vial completa:
    python -I scripts/generar_vias_edificios.py        # vias-49.json (OSM, sin etiquetas)
    python -I scripts/generar_vias_meta.py             # etiquetas de OSM y señales puntuales (vias-meta, senales)
    python -I scripts/generar_senalizacion.py          # cebras supuestas en el casco urbano
    python -I scripts/asentar_vias_edificios.py        # rasante: ancho por carriles, pasos a desnivel, pisos
    python -I scripts/red_vial_girardota.py && python -I scripts/red_vial_unificada.py && python -I scripts/red_vial_estado.py
    python -I scripts/auditar_malla_vial.py            # este informe

Uso: python -I scripts/auditar_malla_vial.py [id_municipio]
"""
import json, math, sys
from collections import Counter
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
sys.path.insert(0, str(Path(__file__).resolve().parent)); import municipio
MUNICIPIO = municipio.desde_argv().id
DATOS = RAIZ / 'public/data/mapa3d'
leer = lambda n: json.loads((DATOS / n).read_text(encoding='utf-8'))

vias, meta = leer(f'vias-{MUNICIPIO}.json'), leer(f'vias-meta-{MUNICIPIO}.json')
senales, rasante = leer(f'senales-{MUNICIPIO}.json'), leer(f'rasante-{MUNICIPIO}.json')
estado = leer(f'vias-estado-{MUNICIPIO}.json')
relieve = leer(f'relieve-{MUNICIPIO}.json')
oeste, sur, este, norte = relieve['bbox']
M_LON, M_LAT = 111320 * math.cos(math.radians((sur + norte) / 2)), 110574
NOMBRE_CLASE = {0: 'principales', 1: 'locales', 2: 'senderos'}
SERVICIO = {'service'}


def largo_km(v, k):
    x, y, total = v[1], v[2], 0.0
    for i in range(3, len(v) - 1, 2):
        total += math.hypot(v[i] / k * M_LON, v[i + 1] / k * M_LAT)
    return total / 1000


por_clase = {c: {'km': 0.0, 'n': 0, 'carriles': 0.0, 'sentido': 0.0, 'superficie': 0.0, 'puente': 0.0, 'nombre': 0.0, 'vmax': 0.0, 'anden': 0.0} for c in (0, 1, 2)}
tipos_km = Counter()
for v, m in zip(vias['v'], meta['v']):
    km = largo_km(v, vias['k'])
    c = por_clase[v[0]]
    c['km'] += km; c['n'] += 1
    if m[0]: c['carriles'] += km
    if m[1]: c['sentido'] += km
    if m[2]: c['superficie'] += km
    if m[3]: c['puente'] += km
    if m[6] >= 0: c['nombre'] += km
    if m[5]: c['vmax'] += km
    if m[7]: c['anden'] += km
    tipos_km[meta['h'][m[8]]] += km

# pasos a desnivel y rampas
levantadas = [l for l in rasante.get('l', []) if l > 30]
puentes_elevados = sum(1 for m in rasante.get('m', []) if m[0] in (1, 2) and m[1] >= 1)
# estado de la superficie dibujado
km_estado = {1: 0.0, 2: 0.0}
for v in estado['v']:
    km_estado[v[0]] += largo_km([0] + v[2:], estado['k'])
sen = Counter((s[0], s[4]) for s in senales['s'])
NOMBRE_SENAL = {0: 'cruces peatonales', 1: 'semáforos', 2: 'ceda el paso', 3: 'pare', 4: 'paraderos'}

cifras = {
    'por_clase': {NOMBRE_CLASE[c]: {k: round(v, 1) for k, v in d.items()} for c, d in por_clase.items()},
    'tipos_km': {k: round(v, 1) for k, v in tipos_km.most_common()},
    'senales': {f'{NOMBRE_SENAL[t]}|{"supuesto" if o else "OSM"}': n for (t, o), n in sorted(sen.items())},
    'puentes_y_viaductos': puentes_elevados, 'vias_levantadas_por_paso_a_desnivel': len(levantadas),
    'km_estado_dibujado': {'afirmada': round(km_estado[1], 1), 'tierra': round(km_estado[2], 1)},
}
(RAIZ / f'insumos/geografia/malla-vial-calidad-{MUNICIPIO}.json').write_text(json.dumps(cifras, ensure_ascii=False, indent=1), encoding='utf-8')

pct = lambda a, b: f'{a / b * 100:.0f} %' if b else '—'
filas = []
for c in (0, 1, 2):
    d = por_clase[c]
    filas.append(f"| {NOMBRE_CLASE[c]} | {d['n']} | {d['km']:.0f} | {pct(d['carriles'], d['km'])} | {pct(d['sentido'], d['km'])} | {pct(d['superficie'], d['km'])} | {pct(d['nombre'], d['km'])} | {pct(d['vmax'], d['km'])} | {pct(d['anden'], d['km'])} |")
md = f"""# Malla vial del mapa 3D: de dónde sale lo que se dibuja

Generado por `scripts/auditar_malla_vial.py` con los datos de `public/data/mapa3d/`. No lo edite a mano: vuelva a correr el script.

## Cobertura de los datos de OpenStreetMap, por clase de vía

Fracción de los kilómetros de cada clase que traen el dato (`vias-meta-{MUNICIPIO}.json`).

| Clase | Vías | km | Carriles | Sentido | Superficie | Nombre | Vel. máx. | Andén |
|---|---|---|---|---|---|---|---|---|
{chr(10).join(filas)}

Lo que no trae dato se dibuja con el supuesto de siempre: ancho de la clase recortado al hueco entre fachadas, doble sentido y asfalto.

## Qué se hace con cada dato

| Dato | Efecto en el 3D |
|---|---|
| Carriles | Ancho de la calzada: carriles × 3,5 m + 0,6 m de berma por lado, entre el mínimo de la clase y su tope (`asentar_vias_edificios.py`) |
| Superficie (`surface`) | Repinta de grava o tierra las vías que no son asfalto: {km_estado[1]:.0f} km afirmado y {km_estado[2]:.0f} km tierra (`red_vial_estado.py`; el IGAC solo completa donde OSM no dice nada) |
| Puente, viaducto y capa | {puentes_elevados} vías elevadas: tablero recto entre estribos, vigas de borde, pilas y barandas; {len(levantadas)} vías (puentes y sus accesos) suben a un paso a desnivel ({', '.join(f'{l / 100:.1f}' for l in sorted(set(levantadas))[:4])} m) |
| Tipo de sendero (`footway`, `steps`, `cycleway`, `path`, `track`) | Ancho y cara propios: andén peatonal, escalera, ciclorruta, sendero de tierra y camino |
| Señales puntuales | Cruces peatonales, semáforos con ciclo de {26 + 3 + 31} s, pare y ceda el paso |
| Sentido (`oneway`) | Guardado en `vias-meta`; todavía no cambia el tráfico, que sigue infiriendo la doble calzada por geometría |
| Nombre, velocidad máxima, andén | Guardados en `vias-meta`; aún sin uso visual |

## Señalización

| Elemento | Origen | Cantidad |
|---|---|---|
{chr(10).join(f"| {NOMBRE_SENAL[t]} | {'supuesto' if o else 'OpenStreetMap'} | {n} |" for (t, o), n in sorted(sen.items()))}

- Los cruces de OSM son pocos (8 en todo el municipio). Las cebras **supuestas** se colocan en cada brazo de una intersección urbana con jerarquía o de cuatro brazos (`generar_senalizacion.py`): es una convención de diseño, no un inventario de lo que hay en la calle.
- OSM tiene **un solo semáforo** en el municipio (Carrera 15 con Calle 5b). El intercambio del Viaducto no trae ninguno: si existen, hace falta el inventario de señalización de Tránsito para ubicarlos.

## Lo que no existe en las bases (y por tanto no se dibuja)

- Inventario oficial de semáforos, señales verticales y demarcación horizontal.
- Andenes mapeados: solo 7 vías de OSM llevan `sidewalk`. El mapa los deduce del hueco entre calzada y fachada.
- Pasarelas peatonales y túneles: OSM los marca (`bridge` en `footway`, 4 `tunnel`), pero el mapa los dibuja a nivel.
- IGAC: 62 tramos a escala 1:100.000; el código de tipo de vía no tiene diccionario oficial.
"""
out = RAIZ / 'docs/auditoria/malla-vial.md'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(md, encoding='utf-8')
print(md)
