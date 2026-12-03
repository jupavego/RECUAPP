"""Croquis de Antioquia para el mapa del tablero de la campaña.

Lee la capa municipal de un GeoJSON (por defecto el `antioquia_capa.geojson` del tablero de cruce
de UDS del ICBF), simplifica cada silueta y la proyecta a trazos SVG. Escribe croquis-antioquia.json:
{"viewBox": "...", "municipios": {"<CLAVE>": {"nombre", "subregion", "d", "x", "y"}}}, donde CLAVE es
el nombre en mayúsculas y sin tildes (la Ñ se conserva). Medellín viene partido por centro zonal y se
junta en un solo trazo. Solo hace falta volver a correrlo si cambia la capa.

Uso:  python -I generar_croquis.py [ruta_al_geojson]
"""
import json, math, pathlib, sys, unicodedata

aqui = pathlib.Path(__file__).parent
FUENTE = pathlib.Path(r'Z:/REGIONAL ANTIOQUIA/GESTION SUPERVISION REGIONAL/VIDEOCONFERENCIAS/7. 2026/'
                      r'12. DICIEMBRE/03-12-2026 CONTROL PLANEACION BC MEDELLIN/TABLERO_CRUCE_UDS/antioquia_capa.geojson')
ANCHO = 1000          # ancho del viewBox
TOL = 0.6             # tolerancia de simplificación, en unidades del viewBox (~0.6 km)


def clave(nombre):
    s = unicodedata.normalize('NFD', nombre.upper().replace('Ñ', '\0'))
    return ''.join(c for c in s if unicodedata.category(c) != 'Mn').replace('\0', 'Ñ').strip()


def dp(pts, tol):
    """Douglas-Peucker iterativo."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    pila = [(0, len(pts) - 1)]
    while pila:
        a, b = pila.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1; L = math.hypot(dx, dy) or 1e-9
        imax, dmax = -1, tol
        for i in range(a + 1, b):
            x, y = pts[i]
            d = abs(dy * (x - x1) - dx * (y - y1)) / L
            if d > dmax:
                imax, dmax = i, d
        if imax > 0:
            keep[imax] = True; pila += [(a, imax), (imax, b)]
    return [p for p, k in zip(pts, keep) if k]


def main():
    src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else FUENTE
    feats = [f for f in json.loads(src.read_text(encoding='utf-8'))['features'] if f['properties'].get('capa') == 'Municipio']
    anillos = {}   # clave -> lista de anillos (lon, lat)
    info = {}
    for f in feats:
        g = f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
        k = clave(f['properties']['nombre'])
        anillos.setdefault(k, []).extend(p[0] for p in polys)   # solo el contorno exterior
        info.setdefault(k, {'nombre': f['properties']['nombre'], 'subregion': f['properties'].get('subregion') or 'VALLE DE ABURRA'})
    lons = [x for rs in anillos.values() for r in rs for x, _ in r]
    lats = [y for rs in anillos.values() for r in rs for _, y in r]
    lon0, lon1, lat0, lat1 = min(lons), max(lons), min(lats), max(lats)
    kx = math.cos(math.radians((lat0 + lat1) / 2))
    esc = ANCHO / ((lon1 - lon0) * kx)
    alto = math.ceil((lat1 - lat0) * esc)
    proy = lambda lon, lat: ((lon - lon0) * kx * esc, (lat1 - lat) * esc)
    out, npts = {}, 0
    for k, rs in anillos.items():
        partes, cx, cy, area_t = [], 0, 0, 0
        for r in rs:
            q = [proy(*c[:2]) for c in r]
            # Anillo cerrado: partirlo en el punto más lejano del inicio para que DP tenga una cuerda.
            m = max(range(len(q)), key=lambda i: (q[i][0] - q[0][0]) ** 2 + (q[i][1] - q[0][1]) ** 2)
            p = dp(q[:m + 1], TOL)[:-1] + dp(q[m:], TOL)
            if len(p) < 4:
                continue
            npts += len(p)
            partes.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in p[:-1]) + 'Z')
            a = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(p, p[1:])) / 2
            if a:
                cx += sum((x1 + x2) * (x1 * y2 - x2 * y1) for (x1, y1), (x2, y2) in zip(p, p[1:])) / 6
                cy += sum((y1 + y2) * (x1 * y2 - x2 * y1) for (x1, y1), (x2, y2) in zip(p, p[1:])) / 6
                area_t += a
        out[k] = {**info[k], 'd': ''.join(partes), 'x': round(cx / area_t, 1), 'y': round(cy / area_t, 1)}
    res = {'viewBox': f'0 0 {ANCHO} {alto}', 'fuente': src.name, 'municipios': out}
    (aqui / 'croquis-antioquia.json').write_text(json.dumps(res, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print('croquis-antioquia.json:', len(out), 'municipios,', npts, 'puntos,', res['viewBox'])


if __name__ == '__main__':
    main()
