"""Aplica a envios.json lo que salió de extraer_gmail.js y regenera el tablero.

Entrada (stdin o archivo dado como argumento), una línea por mensaje:
  S|Municipio|HH:MM                  enviado (o «C:Municipio» = correo de corrección)
  RB|Municipio|dirección|NF/BLOQ|HH:MM   rebote
  RE|Municipio|remitente|texto|HH:MM    respuesta o acuse (se busca número de radicado)

Es idempotente: se puede correr dos veces con los mismos datos. Lo que no puede decidir solo
(respuestas sin radicado, municipios ambiguos) lo imprime al final bajo «REVISAR».
Uso:  python -I actualizar_tablero.py [volcado.txt] [--hoy 2026-12-17]
"""
import json, pathlib, re, subprocess, sys, unicodedata

aqui = pathlib.Path(__file__).parent
P = aqui / 'envios.json'
args = sys.argv[1:]
hoy = args[args.index('--hoy') + 1] if '--hoy' in args else __import__('datetime').date.today().isoformat()
arch = [a for a in args if a.endswith('.txt')]
texto = pathlib.Path(arch[0]).read_text(encoding='utf-8') if arch else sys.stdin.buffer.read().decode('utf-8')
rows = json.loads(P.read_text(encoding='utf-8'))
dia = f'{int(hoy[8:])}-dic' if hoy[5:7] == '12' else hoy


def n(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if unicodedata.category(c) != 'Mn').strip()


def buscar(nombre, estados=None):
    """Filas cuyo municipio es `nombre` (o `nombre (Depto)`), filtradas por estado si se da."""
    b = n(nombre)
    c = [r for r in rows if n(r['municipio']) == b or n(r['municipio']).startswith(b + ' (')]
    if estados:
        c = [r for r in c if r['estado'] in estados]
    return c


nuevo = {'enviados': 0, 'correcciones': 0, 'rebotes': 0, 'radicados': 0}
revisar = []
RAD = [r'Rad No\.? ?([\d-]+)', r'RADICADO ES:? ?(CEXT ?- ?\d+ ?- ?\d{4})', r'n[uú]mero de radicado:? ?(\w+)',
       r'asignado con el n[uú]mero (\d+)', r'\b(20\d\d[A-Z]{2}\d+)\b', r'radicado[: ]+No?\.? ?([\w-]+)']

for ln in texto.splitlines():
    p = ln.split('|')
    if len(p) < 3:
        continue
    tipo = p[0]
    if tipo == 'S':
        nom, hora = p[1], p[2]
        corr = nom.startswith('C:')
        nom = nom[2:] if corr else nom
        if corr:
            c = [r for r in buscar(nom) if r['estado'] != 'Borrador']
            if len(c) != 1:
                revisar.append(f'corrección ambigua: {nom} ({len(c)})'); continue
            r = c[0]
            if f'Corrección enviada el {dia}' in r['novedad']:
                continue
            r['novedad'] = re.sub(r'Borrador de corrección en Gmail \(16-dic\), sin enviar\.\s*', '', r['novedad']).strip()
            r['novedad'] += f' Corrección enviada el {dia} a las {hora}.'
            r['accion'] = 'Esperar respuesta a la corrección'; nuevo['correcciones'] += 1
        else:
            rv = [r for r in buscar(nom) if 'Borrador de reenvío' in r['novedad']]
            if len(rv) == 1:  # reenvío a un correo hallado tras un rebote
                r = rv[0]
                m = re.search(r'Borrador de reenvío en Gmail \(\d+-dic\) a ([\w.\-+@]+?), hallado[^.]*?sin enviar\.', r['novedad'])
                dire = m.group(1) if m else ''
                r['novedad'] = re.sub(r'Borrador de reenvío en Gmail.*?sin enviar\.', f'Reenviado el {dia} a las {hora} a {dire}.', r['novedad'])
                r.update(fecha_envio=hoy, hora=hora, accion='Esperar respuesta')
                if r['estado'] == 'Rebote total': r['estado'] = 'Enviado'
                if dire: r['para'] = (r['para'] + ',' + dire).strip(',') if r['estado'] != 'Enviado' else dire
                nuevo['reenvios'] = nuevo.get('reenvios', 0) + 1; continue
            ya = [r for r in buscar(nom) if r['estado'] not in ('Borrador', 'Sin propuesta') and r['fecha_envio'] == hoy and not r['hora']]
            if len(ya) == 1:  # lo registró otra sesión sin hora
                ya[0]['hora'] = hora; continue
            c = buscar(nom, {'Borrador', 'Sin propuesta'})
            if len(c) != 1:
                if c: revisar.append(f'enviado ambiguo: {nom} → {[x["municipio"] + "/" + x["subregion"] for x in c]}')
                continue  # sin candidato: ya estaba registrado
            r = c[0]
            r.update(estado='Enviado', fecha_envio=hoy, hora=hora, accion='Esperar respuesta')
            r.pop('fecha_prevista', None)
            ind = re.search(r'(\d+) indicadores', r['novedad'])
            gan = re.search(r'[Gg]ancho: ([^.]*(?:\.\s?[^.]*págs\. del plan)?)', r['novedad'])
            r['novedad'] = f'Enviado el {dia}.' + (f' Propuesta con {ind.group(1)} indicadores del plan en SisPT.' if ind else (f' Gancho: {gan.group(1)}.' if gan else ''))
            nuevo['enviados'] += 1
    elif tipo == 'RB':
        nom, dire = p[1], p[2].lower()
        c = [r for r in rows if dire and dire in (r['para'] + ',' + r['cc']).lower()] or buscar(nom)
        c = [r for r in c if r['estado'] not in ('Borrador', 'Sin propuesta')]
        if len(c) != 1:
            revisar.append(f'rebote sin fila clara: {nom} {dire}'); continue
        r = c[0]
        if dire in r['novedad'].lower():
            continue
        dests = {x.strip().lower() for x in (r['para'] + ',' + r['cc']).split(',') if x.strip()}
        total = len(dests) <= 1 or r['estado'] == 'Rebote total'
        r['estado'] = 'Rebote total' if total else 'Rebote parcial'
        verbo = 'bloqueó' if p[3] == 'BLOQ' else 'devolvió'
        r['novedad'] = (r['novedad'] + f' Gmail {verbo} el correo a {dire}' + ('' if p[3] == 'BLOQ' else ' («Address not found»)') + '.').strip()
        r['accion'] = 'Buscar otro correo y reenviar' if total else 'Esperar respuesta; la copia no rebotó'
        nuevo['rebotes'] += 1
    elif tipo == 'RE':
        nom, rem, txt = p[1], p[2], p[3]
        if re.search(r'Respuesta autom|Out of office|fuera de la oficina|Security alert|Supabase', txt + rem, re.I):
            continue
        num = next((re.sub(r'\s+', '', m.group(1)) for pat in RAD if (m := re.search(pat, txt, re.I))), '')
        c = [r for r in buscar(nom) if r['estado'] not in ('Borrador', 'Sin propuesta')] if nom else []
        if len(c) != 1:
            revisar.append(f'respuesta sin fila clara ({nom or "?"}): {rem} — {txt[:90]}'); continue
        r = c[0]
        if num and not r['radicado']:
            r['radicado'] = num
            if r['estado'] in ('Enviado', 'Rebote parcial'):
                r['estado'] = 'Radicado'
            r['novedad'] = (r['novedad'] + f' La alcaldía radicó el correo el {dia} (n.º {num}).').strip()
            r['accion'] = 'Esperar respuesta; llamar al despacho por el radicado'
            nuevo['radicados'] += 1
        elif not num and f'Respuesta del {dia}' not in r['novedad']:
            revisar.append(f'respuesta SIN radicado ({nom}): {rem} — {txt[:120]}')

P.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf-8')
print('aplicado:', nuevo)
for x in revisar:
    print('REVISAR:', x)
out = subprocess.run([sys.executable, '-I', str(aqui / 'generar_tablero.py'), '--corte', f'{int(hoy[8:])} de diciembre de {hoy[:4]}'],
                     capture_output=True, text=True, cwd=aqui)
print(out.stdout.strip().splitlines()[-1] if out.stdout.strip() else out.stderr[-300:])
