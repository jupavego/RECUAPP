"""Contrasta el nombre de alcalde usado en los correos enviados (tablero) con el ordenador del gasto de los contratos
de cada alcaldía en SECOP II (jbjy-vk9h). Un nombre distinto puede ser un delegado: hay que verificarlo aparte.

  python -X utf8 -I insumos/verificar-alcaldes/verificar.py     -> cruce.json + resumen en pantalla
Solo trae nombres y conteos (ningún documento de identidad)."""
import collections, json, pathlib, time, unicodedata, urllib.parse, urllib.request

AQUI = pathlib.Path(__file__).parent
ENV = AQUI.parents[1] / 'entregables' / 'tablero-campana' / 'envios.json'
DEPS = ('Santander', 'Boyacá', 'Cundinamarca')
ENVIADOS = {'Enviado', 'Respondido', 'Rebote parcial'}


def norm(t): return ' '.join(unicodedata.normalize('NFD', t or '').encode('ascii', 'ignore').decode().upper().replace('.', ' ').split())


def pide(params):
    u = 'https://www.datos.gov.co/resource/jbjy-vk9h.json?' + urllib.parse.urlencode(params)
    for k in range(5):
        try: return json.load(urllib.request.urlopen(u, timeout=180))
        except Exception as e: err = e; time.sleep(5)
    raise err


def contratos(dep):
    f = AQUI / f'secop_{norm(dep).lower()}.json'
    if f.exists(): return json.loads(f.read_text(encoding='utf-8'))
    out, off = [], 0
    while True:
        r = pide({'$select': 'ciudad,nombre_entidad,nombre_ordenador_del_gasto,count(*) as n,min(fecha_de_firma) as primera,max(fecha_de_firma) as ultima',
                  '$where': f"departamento in('{dep}','{norm(dep).title()}') and fecha_de_firma>'2025-06-01'",
                  '$group': 'ciudad,nombre_entidad,nombre_ordenador_del_gasto', '$order': 'ciudad,nombre_entidad,nombre_ordenador_del_gasto',
                  '$limit': 20000, '$offset': off})
        out += r; off += len(r)
        if len(r) < 20000: break
    f.write_text(json.dumps(out, ensure_ascii=False), encoding='utf-8')
    return out


def tokens(n): return {t for t in norm(n).split() if len(t) > 2 and t not in ('DEL', 'LOS', 'LAS')}


def igual(a, b):
    x, y = tokens(a), tokens(b); c = len(x & y)
    return c >= 3 or (c >= 2 and c >= min(len(x), len(y)))


NO = ('PERSONERIA', 'CONCEJO', 'HOSPITAL', 'E S E', 'ESE ', 'EMPRESA', 'INSTITUTO', 'INSTITUCION', 'COLEGIO', 'GOBERNACION', 'CONTRALORIA', 'E S P')


def main():
    rows = json.loads(ENV.read_text(encoding='utf-8'))
    res = []
    for dep in DEPS:
        cs = contratos(dep)
        alc = [c for c in cs if any(k in norm(c.get('nombre_entidad')) for k in ('ALCALD', 'MUNICIPIO', 'MUNICIPAL'))
               and not any(k in norm(c.get('nombre_entidad')) + ' ' for k in NO)]
        for r in rows:
            if r.get('departamento') != dep or r['estado'] not in ENVIADOS: continue
            m = norm(r['municipio'].split(' (')[0])
            mios = [c for c in alc if norm(c.get('ciudad')) == m]
            if not mios:  # la ciudad no siempre coincide: por nombre de la entidad
                mios = [c for c in alc if f' {m} ' in f" {norm(c.get('nombre_entidad')).replace('-', ' ')} "]
            ords = collections.Counter(); ult = {}
            for c in mios:
                o = c.get('nombre_ordenador_del_gasto')
                if not o or norm(o) in ('NO DEFINIDO', 'NO APLICA'): continue
                k = norm(o); ords[k] += int(c['n']); ult[k] = max(ult.get(k, ''), c.get('ultima', ''))
            hay = [k for k in ords if igual(r['alcalde'], k)]
            est = 'ok' if hay else 'distinto' if ords else 'sin dato'
            res.append({'departamento': dep, 'municipio': r['municipio'], 'alcalde': r['alcalde'], 'estado': est,
                        'contratos_suyos': sum(ords[k] for k in hay),
                        'otros': [[k, v, ult[k][:7]] for k, v in ords.most_common(5) if k not in hay]})
    (AQUI / 'cruce.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    for dep in DEPS:
        c = collections.Counter(x['estado'] for x in res if x['departamento'] == dep); print(dep, dict(c))
    for x in res:
        if x['estado'] != 'ok':
            print(f"{x['departamento'][:5]}|{x['municipio']}|{x['alcalde']}|" + '; '.join(f'{a} {b} {c}' for a, b, c in x['otros'][:3]))
        elif x['contratos_suyos'] < 5 and x['otros'] and x['otros'][0][1] > 30:
            print(f"DEBIL {x['departamento'][:5]}|{x['municipio']}|{x['alcalde']} {x['contratos_suyos']}|" + '; '.join(f'{a} {b} {c}' for a, b, c in x['otros'][:2]))


if __name__ == "__main__":
    main()
