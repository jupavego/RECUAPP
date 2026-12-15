"""T30: arma comparar.html, una página autocontenida (imágenes dentro, sin red) con cada vista de la línea base (T25,
12-dic) junto a la de hoy: deslizador, alternar (clic o tecla espacio) y lado a lado. Sirve para aprobar T27.

Las PNG se pasan a JPEG (calidad 84) para que la página no pase de unos MB. Lee las parejas de `GRUPOS` (el mapa 2D no va: sigue en Google por decisión del usuario, igual que en la línea base) y, si existe,
`resumen.json` para la franja de cifras de arriba.

    python -I entregables/linea-base-mapas/t30-final/generar_comparar.py
"""
import base64, html, io, json, sys
from pathlib import Path

from PIL import Image

AQUI = Path(__file__).resolve().parent
LB = AQUI.parent

GRUPOS = [
    ('Mapa 3D · escritorio', 'Lienzo de 1336 × 900. Antes: línea base del 12-dic (ng serve). Hoy: main con T2–T19 '
     '(compilación de desarrollo, mismas cámaras y modo foto).', LB / '2026-12-12', AQUI / 'capturas-hoy', [
        ('3d-01-general', 'Vista general del municipio'),
        ('3d-02-parque-catedral', 'Parque principal y catedral'),
        ('3d-03-la-holanda', 'La Holanda, la parte más alta'),
        ('3d-04-peaje-trapiche', 'Peaje El Trapiche'),
        ('3d-05-cantera', 'Cantera junto a Corona'),
        ('3d-06-vereda-alta-el-yarumo', 'Vereda alta El Yarumo'),
        ('3d-07-noche-cabecera', 'La cabecera de noche'),
        ('3d-08-calle-parque', 'Calle junto al parque'),
    ]),
    ('Mapa 3D · teléfono emulado', 'Pantalla de 390 × 844 (densidad 3). Antes: 14-dic, sin modo ligero (T15, «antes»). '
     'Hoy: con modo ligero, que se activa solo en teléfonos.', LB / 't15-movil' / 'capturas-movil-antes',
     AQUI / 'capturas-movil-hoy', [
        ('3d-01-general', 'Vista general'),
        ('3d-02-parque-catedral', 'Parque y catedral'),
        ('3d-04-peaje-trapiche', 'Peaje El Trapiche'),
        ('3d-08-calle-parque', 'Calle junto al parque'),
    ]),
]


def jpeg(ruta, ancho_max=1600):
    im = Image.open(ruta).convert('RGB')
    if im.width > ancho_max:
        im = im.resize((ancho_max, round(im.height * ancho_max / im.width)), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=84, optimize=True, progressive=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode(), im.width, im.height


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    resumen = json.loads((AQUI / 'resumen.json').read_text(encoding='utf-8')) if (AQUI / 'resumen.json').exists() else {}
    difs = resumen.get('diferencias_capturas', {})
    secciones, indice, n = [], [], 0
    for titulo, nota, antes, hoy, vistas in GRUPOS:
        tarjetas = []
        for vid, nombre in vistas:
            a, h = antes / f'{vid}.png', hoy / f'{vid}.png'
            if not (a.exists() and h.exists()):
                print('falta', a if not a.exists() else h)
                continue
            n += 1
            ancho = 780 if 'teléfono' in titulo else 1600
            sa, w, alto = jpeg(a, ancho)
            sh, _, _ = jpeg(h, ancho)
            clave = f'{titulo.split(" ·")[0][:6]}-{vid}'
            dif = difs.get(f'{hoy.name}/{vid}')
            pie = f' · {dif} % de píxeles distintos' if dif is not None else ''
            indice.append(f'<a href="#v{n}">{html.escape(nombre)}</a>')
            tarjetas.append(f'''
<article class="vista" id="v{n}" data-clave="{html.escape(clave)}">
  <header><h3>{html.escape(nombre)}</h3><code>{vid}</code><span class="pie">{pie}</span>
    <div class="modos" role="group" aria-label="Modo de comparación">
      <button data-modo="deslizar" aria-pressed="true">Deslizar</button><button data-modo="alternar" aria-pressed="false">Alternar</button><button data-modo="lado" aria-pressed="false">Lado a lado</button>
    </div></header>
  <div class="marco deslizar" style="--ar:{w}/{alto}">
    <figure class="antes"><img src="{sa}" alt="{html.escape(nombre)}, línea base" loading="lazy"><figcaption>Antes</figcaption></figure>
    <figure class="hoy"><img src="{sh}" alt="{html.escape(nombre)}, hoy" loading="lazy"><figcaption>Hoy</figcaption></figure>
    <input class="corte" type="range" min="0" max="100" value="50" aria-label="Mover el corte entre antes y hoy">
  </div>
  <footer><span>Veredicto:</span>
    <label><input type="radio" name="r{n}" value="aprobada"> Aprobada</label>
    <label><input type="radio" name="r{n}" value="igual"> Igual, sin problema</label>
    <label><input type="radio" name="r{n}" value="revisar"> Revisar</label>
    <input class="nota" type="text" placeholder="Nota (opcional)" aria-label="Nota sobre esta vista"></footer>
</article>''')
        if tarjetas:
            secciones.append(f'<section><h2>{html.escape(titulo)}</h2><p class="nota-grupo">{html.escape(nota)}</p>{"".join(tarjetas)}</section>')
    cifras = ''
    for c in resumen.get('cifras_portada', []):
        cifras += (f'<div class="cifra"><b>{html.escape(c["hoy"])}</b><span>{html.escape(c["nombre"])}</span>'
                   f'<small>antes {html.escape(c["antes"])}</small></div>')
    pagina = PLANTILLA.replace('%CIFRAS%', cifras).replace('%INDICE%', ' · '.join(indice)).replace('%SECCIONES%', ''.join(secciones))
    salida = AQUI / 'comparar.html'
    salida.write_text(pagina, encoding='utf-8')
    print(f'{n} parejas -> {salida} ({salida.stat().st_size / 2**20:.1f} MB)')


PLANTILLA = '''<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RECUA APP · Mapa 3D: antes y hoy (T27 / T30)</title>
<style>
:root { --fondo:#f6f5f1; --tinta:#1d2420; --suave:#5d6862; --linea:#d9dcd6; --verde:#2f7a4f; --tarjeta:#fff; }
* { box-sizing:border-box; }
body { margin:0; background:var(--fondo); color:var(--tinta); font:15px/1.5 system-ui, "Segoe UI", sans-serif; }
.cab { padding:28px 32px 12px; max-width:1500px; margin:auto; }
h1 { font-size:24px; margin:0 0 4px; } h2 { font-size:19px; margin:36px 0 2px; } h3 { font-size:16px; margin:0; }
.cab p, .nota-grupo { color:var(--suave); margin:4px 0 0; max-width:900px; }
.cifras { display:flex; flex-wrap:wrap; gap:12px; margin:18px 0 6px; }
.cifra { background:var(--tarjeta); border:1px solid var(--linea); border-radius:8px; padding:10px 14px; min-width:150px; }
.cifra b { display:block; font-size:20px; color:var(--verde); } .cifra span { display:block; font-size:13px; }
.cifra small { color:var(--suave); }
nav { font-size:13px; color:var(--suave); margin-top:10px; } nav a { color:var(--suave); }
main { max-width:1500px; margin:auto; padding:0 32px 60px; }
.vista { background:var(--tarjeta); border:1px solid var(--linea); border-radius:10px; margin:16px 0; overflow:hidden; }
.vista header { display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding:12px 16px; border-bottom:1px solid var(--linea); }
.vista code { color:var(--suave); font-size:12px; } .pie { color:var(--suave); font-size:13px; }
.modos { margin-left:auto; display:flex; border:1px solid var(--linea); border-radius:6px; overflow:hidden; }
.modos button { border:0; background:none; padding:6px 12px; font:inherit; font-size:13px; cursor:pointer; color:var(--tinta); }
.modos button[aria-pressed="true"] { background:var(--tinta); color:#fff; }
.modos button:focus-visible, .corte:focus-visible { outline:2px solid var(--verde); outline-offset:2px; }
.marco { position:relative; background:#111; }
.marco figure { margin:0; position:relative; } .marco img { display:block; width:100%; height:auto; }
figcaption { position:absolute; top:10px; background:rgba(0,0,0,.62); color:#fff; font-size:12px; padding:3px 8px; border-radius:4px; pointer-events:none; }
.antes figcaption { left:10px; } .hoy figcaption { right:10px; }
.deslizar .hoy { position:absolute; inset:0; clip-path:inset(0 0 0 var(--x,50%)); }
.deslizar .corte { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:ew-resize; margin:0; }
.deslizar::after { content:""; position:absolute; top:0; bottom:0; left:var(--x,50%); width:2px; background:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.4); pointer-events:none; }
.alternar .hoy { position:absolute; inset:0; } .alternar.ver-antes .hoy { visibility:hidden; } .alternar { cursor:pointer; }
.alternar .corte, .lado .corte { display:none; }
.lado { display:grid; grid-template-columns:1fr 1fr; gap:2px; }
.vista footer { display:flex; gap:16px; align-items:center; flex-wrap:wrap; padding:10px 16px; font-size:14px; }
.vista footer span { color:var(--suave); } .nota { flex:1; min-width:200px; padding:5px 8px; border:1px solid var(--linea); border-radius:5px; font:inherit; }
.barra { position:sticky; bottom:0; background:var(--tinta); color:#fff; padding:10px 32px; display:flex; gap:16px; align-items:center; font-size:14px; }
.barra button { background:#fff; color:var(--tinta); border:0; border-radius:5px; padding:6px 14px; font:inherit; cursor:pointer; }
@media (max-width:800px) { .cab, main { padding-left:12px; padding-right:12px; } .lado { grid-template-columns:1fr; } }
</style></head><body>
<div class="cab">
<h1>Mapa 3D de Girardota: línea base (12-dic) y hoy</h1>
<p>Para aprobar T27. En cada vista: arrastre sobre la imagen para mover el corte, o cambie a <b>Alternar</b> (clic en la
imagen o barra espaciadora con la vista enfocada) o <b>Lado a lado</b>. Lo animado (nubes, agua, tráfico, pájaros, humo)
cambia de una toma a otra: no es una diferencia. Marque un veredicto por vista y copie el resultado al final.</p>
<div class="cifras">%CIFRAS%</div>
<nav>%INDICE%</nav>
</div>
<main>%SECCIONES%</main>
<div class="barra"><span id="cuenta">0 vistas con veredicto</span><button id="copiar">Copiar veredictos</button><span id="copiado"></span></div>
<script>
const CLAVE = 'recuapp-t27-veredictos';
const guardado = JSON.parse(localStorage.getItem(CLAVE) || '{}');
const vistas = [...document.querySelectorAll('.vista')];
function contar() { const n = vistas.filter(v => v.querySelector('input[type=radio]:checked')).length;
  document.getElementById('cuenta').textContent = `${n} de ${vistas.length} vistas con veredicto`; }
for (const v of vistas) {
  const marco = v.querySelector('.marco'), corte = v.querySelector('.corte'), clave = v.dataset.clave;
  corte.addEventListener('input', () => marco.style.setProperty('--x', corte.value + '%'));
  v.querySelectorAll('.modos button').forEach(b => b.addEventListener('click', () => {
    v.querySelectorAll('.modos button').forEach(x => x.setAttribute('aria-pressed', x === b));
    marco.className = 'marco ' + b.dataset.modo; }));
  marco.tabIndex = 0;
  marco.addEventListener('click', () => { if (marco.classList.contains('alternar')) marco.classList.toggle('ver-antes'); });
  marco.addEventListener('keydown', e => { if (e.key === ' ' && marco.classList.contains('alternar')) { e.preventDefault(); marco.classList.toggle('ver-antes'); } });
  const g = guardado[clave] || {};
  if (g.v) { const r = v.querySelector(`input[value="${g.v}"]`); if (r) r.checked = true; }
  v.querySelector('.nota').value = g.nota || '';
  const guardar = () => { guardado[clave] = { v: v.querySelector('input[type=radio]:checked')?.value || '', nota: v.querySelector('.nota').value };
    localStorage.setItem(CLAVE, JSON.stringify(guardado)); contar(); };
  v.querySelectorAll('input').forEach(i => i.addEventListener('change', guardar));
}
contar();
document.getElementById('copiar').addEventListener('click', async () => {
  const t = vistas.map(v => { const g = guardado[v.dataset.clave] || {};
    return `${v.dataset.clave}: ${g.v || 'sin veredicto'}${g.nota ? ' — ' + g.nota : ''}`; }).join('\\n');
  try { await navigator.clipboard.writeText(t); document.getElementById('copiado').textContent = 'Copiado'; }
  catch { prompt('Copie el texto:', t); } });
</script></body></html>'''

if __name__ == '__main__':
    main()
