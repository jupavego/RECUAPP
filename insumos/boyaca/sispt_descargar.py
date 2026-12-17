"""Descarga el plan indicativo SisPT (DNP) de cada municipio de Boyacá, con pausa y reintentos.

  python -I insumos/boyaca/sispt_descargar.py
Salida: sispt_plan_indicativo/<dane>.xlsx y sispt_descarga_log.json. Salta los ya descargados.
"""
import json, pathlib, time, urllib.request

AQUI = pathlib.Path(__file__).parent
DST = AQUI / 'sispt_plan_indicativo'; DST.mkdir(exist_ok=True)
URL = 'https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{}'
log = []


def disponible():
    try:
        urllib.request.urlopen(urllib.request.Request(URL.format('15022'), headers={'User-Agent': 'Mozilla/5.0'}), timeout=180).read(4)
        return True
    except Exception as e:
        print(time.strftime('%H:%M'), 'SisPT no responde:', str(e)[:60], flush=True); return False


# El 2026-12-13 todo el API daba 502: espera a que vuelva (cada 10 min, hasta 12 h) antes de empezar
for _ in range(72):
    if disponible(): break
    time.sleep(600)
for x in json.loads((AQUI / 'divipola_15.json').read_text(encoding='utf-8')):
    c = x['cod_mpio']; f = DST / f'{c}.xlsx'
    if f.exists() and f.stat().st_size > 5000:
        log.append([c, f.stat().st_size, 'ya']); continue
    estado = 'error'
    for intento in range(4):
        try:
            r = urllib.request.urlopen(urllib.request.Request(URL.format(c), headers={'User-Agent': 'Mozilla/5.0'}), timeout=180)
            b = r.read()
            if b[:2] == b'PK':
                f.write_bytes(b); estado = 'ok'; break
            estado = f'no es xlsx ({len(b)} B)'
        except Exception as e:
            estado = str(e)[:80]
        time.sleep(20 * (intento + 1))
    log.append([c, f.stat().st_size if f.exists() else 0, estado]); print(c, estado, flush=True)
    time.sleep(3)
(AQUI / 'sispt_descarga_log.json').write_text(json.dumps(log), encoding='utf-8')
print(sum(1 for l in log if l[2] in ('ok', 'ya')), 'de', len(log))
