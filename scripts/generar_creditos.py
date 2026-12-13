"""Genera los créditos en pantalla de los mapas a partir del manifiesto de fuentes (public/data/fuentes.json).

Escribe src/app/shared/fuentes/creditos.generado.ts, que leen el componente «Fuentes y licencias» (línea corta + lista completa +
«Qué es medido y qué es supuesto») del mapa 3D y de los dos mapas 2D, y el muro de datos abiertos de «Quiénes somos».

Qué sale de dónde:
  - capas[].usa       → en qué vista se acredita cada capa (mapa3d, mapa = los dos 2D, mapa-google, mapa-libre).
  - fuentes[].credito → id en «creditos» (texto, enlace, si va en la línea corta); las fuentes «propia» van a «recuapp».
  - fuentes[].licencia → nombre y enlace en «licencias».
  - supuestos         → la nota en lenguaje claro; cada capa marcada «supuesto» que se vea debe estar en alguno.
Las capas con «desplegado»: false no se acreditan (no llegan a la app).

Uso:  python -I scripts/generar_creditos.py              (escribe el archivo)
      python -I scripts/generar_creditos.py --comprobar  (sale con 1 si el archivo no está al día o el manifiesto tiene huecos)
"""
import hashlib
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MANIFIESTO = RAIZ / 'public/data/fuentes.json'
SALIDA = RAIZ / 'src/app/shared/fuentes/creditos.generado.ts'

VISTAS = ['mapa3d', 'mapa-google', 'mapa-libre']
# token de «usa» → vistas que acredita
TOKENS = {'mapa3d': ['mapa3d'], 'mapa': ['mapa-google', 'mapa-libre'], 'mapa-google': ['mapa-google'], 'mapa-libre': ['mapa-libre']}


def vistas_de(usa):
    """«mapa, mapa3d (recuadro del relieve)» → {'mapa-google', 'mapa-libre', 'mapa3d'}"""
    salida = set()
    for parte in (usa or '').split(','):
        token = parte.strip().split(' ')[0]
        salida.update(TOKENS.get(token, []))
    return salida


def armar(d):
    errores = []
    creditos, licencias = d['creditos'], d['licencias']
    por_vista = {v: {} for v in VISTAS}          # vista → id de crédito → capas (nombres) en orden
    lic_de = {}                                 # id de crédito → licencias (en orden)
    for c in d['capas']:
        if c.get('desplegado') is False:
            continue
        vs = vistas_de(c.get('usa'))
        for f in c['fuentes']:
            cid = f.get('credito') or ('recuapp' if f.get('licencia') == 'propia' else None)
            if cid not in creditos:
                errores.append(f"{c['archivo']}: la fuente «{f['nombre']}» no tiene un crédito válido ({cid})")
                continue
            lic = f.get('licencia', 'desconocido')
            if lic not in licencias:
                errores.append(f"{c['archivo']}: la licencia «{lic}» no está en «licencias»")
                continue
            lic_de.setdefault(cid, [])
            if lic not in lic_de[cid]:
                lic_de[cid].append(lic)
            for v in vs:
                capas = por_vista[v].setdefault(cid, [])
                if c['capa'] not in capas:
                    capas.append(c['capa'])

    # supuestos: cada capa supuesta que se ve en alguna vista debe estar explicada
    explicadas = {a for s in d.get('supuestos', []) for a in s.get('capas', [])}
    archivos = {c['archivo'] for c in d['capas']}
    for a in explicadas - archivos:
        errores.append(f'supuestos: «{a}» no es una capa del manifiesto')
    for c in d['capas']:
        if c.get('supuesto') and c.get('desplegado') is not False and vistas_de(c.get('usa')) and c['archivo'] not in explicadas:
            errores.append(f"{c['archivo']}: está marcada «supuesto» pero ninguna entrada de «supuestos» la explica")

    orden = list(creditos)
    tabla = {}
    for cid in orden:
        if cid not in lic_de:
            continue                             # crédito sin fuentes desplegadas
        k = creditos[cid]
        tabla[cid] = {
            'titulo': k['titulo'], 'titular': k['titular'], 'texto': k['texto'], 'corto': k.get('corto', ''),
            'url': k.get('url', ''),
            'licencias': [{'nombre': licencias[l]['nombre'], 'url': licencias[l]['url']} for l in lic_de[cid]],
        }
    vistas = {v: [{'id': cid, 'capas': por_vista[v][cid]} for cid in orden if cid in por_vista[v]] for v in VISTAS}

    def supuestos_de(v):
        return [{'tema': s['tema'], 'medido': s['medido'], 'supuesto': s['supuesto']} for s in d.get('supuestos', [])
                if any(v in TOKENS.get(t, [t]) for t in s['vistas'])]

    CAMPOS_MURO = ('marca', 'sigla', 'detalle', 'logo', 'logo_con_nombre', 'logo_alto', 'aviso_marca')
    muro = [{'id': cid, **{k: creditos[cid]['muro'].get(k, '') for k in CAMPOS_MURO}}
            for cid in orden if creditos[cid].get('muro') and cid in tabla]
    for m in muro:
        if m['logo'] and not (RAIZ / 'public' / m['logo']).is_file():
            errores.append(f"muro: el logo de «{m['id']}» no existe en public/{m['logo']}")
    return {
        'creditos': tabla, 'vistas': vistas, 'supuestos': {v: supuestos_de(v) for v in VISTAS}, 'muro': muro,
    }, errores


def huella(texto_manifiesto):
    """sha256 del manifiesto con saltos de línea \\n: scripts/comprobar_licencias.mjs la compara para saber si este archivo
    está al día sin depender de Python (en Windows git puede dejar el manifiesto con \\r\\n)."""
    return hashlib.sha256(texto_manifiesto.replace('\r\n', '\n').encode('utf-8')).hexdigest()


def escribir_ts(datos, actualizado, firma):
    j = lambda x: json.dumps(x, ensure_ascii=False, indent=2)
    return f"""// GENERADO por scripts/generar_creditos.py desde public/data/fuentes.json (actualizado {actualizado}). No editar a mano:
// cambiar el manifiesto y volver a correr «python -I scripts/generar_creditos.py».
// huella del manifiesto: sha256:{firma}

export type VistaCreditos = 'mapa3d' | 'mapa-google' | 'mapa-libre';

export interface Licencia {{ nombre: string; url: string; }}

export interface Credito {{
  /** nombre de la fuente */
  titulo: string;
  /** quién la publica */
  titular: string;
  /** atribución completa que pide la licencia */
  texto: string;
  /** texto en la línea corta del mapa; vacío = solo en la lista completa */
  corto: string;
  /** página de la fuente */
  url: string;
  licencias: Licencia[];
}}

export interface CreditoEnVista {{ id: string; /** capas de esa vista que usan la fuente */ capas: string[]; }}

export interface Supuesto {{ tema: string; medido: string; supuesto: string; }}

export const CREDITOS: Record<string, Credito> = {j(datos['creditos'])};

export const CREDITOS_POR_VISTA: Record<VistaCreditos, CreditoEnVista[]> = {j(datos['vistas'])};

export const SUPUESTOS: Record<VistaCreditos, Supuesto[]> = {j(datos['supuestos'])};

/** tarjeta del muro de «Quiénes somos»: fuentes abiertas con licencia confirmada */
export interface TarjetaMuro {{
  id: string; marca: string; sigla: string; detalle: string;
  /** ruta bajo public/; vacío = sin permiso de usar el logo */
  logo: string;
  /** el logo ya trae el nombre escrito */
  logo_con_nombre: boolean;
  /** alto en px para logos verticales; 0 = el de siempre */
  logo_alto: number;
  /** aviso que pide el titular de la marca */
  aviso_marca: string;
}}

export const MURO_DATOS_ABIERTOS: TarjetaMuro[] = {j(datos['muro'])};
"""


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    texto_manifiesto = MANIFIESTO.read_text(encoding='utf-8')
    d = json.loads(texto_manifiesto)
    datos, errores = armar(d)
    for e in errores:
        print('  ! ' + e)
    texto = escribir_ts(datos, d.get('actualizado', ''), huella(texto_manifiesto))
    if '--comprobar' in sys.argv:
        al_dia = SALIDA.exists() and SALIDA.read_text(encoding='utf-8') == texto
        print('Créditos al día.' if al_dia else 'Créditos desactualizados: correr scripts/generar_creditos.py')
        return 0 if al_dia and not errores else 1
    if errores:
        print('No se escribió nada: corregir el manifiesto.')
        return 1
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(texto, encoding='utf-8', newline='\n')
    for v in VISTAS:
        ids = [c['id'] for c in datos['vistas'][v]]
        print(f"{v}: {len(ids)} créditos ({', '.join(ids)}); {len(datos['supuestos'][v])} supuestos")
    print(f'Escrito {SALIDA.relative_to(RAIZ).as_posix()}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
