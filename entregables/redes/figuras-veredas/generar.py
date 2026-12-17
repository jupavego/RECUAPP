"""8 posts (portada con todas + 7 figuras) 1080x1350 «¿Qué figura ves en tu vereda?»: imagen limpia + pie de foto inmersivo en textos/."""
import os, html
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

AQUI = os.path.dirname(os.path.abspath(__file__))
W, H = 1080, 1350
BOSQUE, LIMA, CREMA = (41, 66, 47), (140, 214, 80), (245, 240, 234)
FD = 'C:/Windows/Fonts/'
fu = lambda n, t: ImageFont.truetype(FD + n, t)
TAGS = '#RecuaApp #Girardota #MapaImaginado'
CTA = '👉 Dale doble clic a tu zona en el mapa 3D: recuaapp.com/girardota'

# (n.º, imagen, kicker, texto sobre la imagen, pregunta, pie de foto)
POSTS = [
 ('01','dragon.png','VEREDA SAN ESTEBAN',
  'Aíslas la vereda. El resto del mapa se apaga. Y entonces lo ves: una espalda larga, una cola que baja hacia el río.',
  '¿Qué se despierta cuando miras San Esteban de arriba?',
  'Aíslas la vereda. El resto del mapa se apaga. Y entonces lo ves. 🐉\n\nUna espalda larga que baja por la montaña, una cola que se pierde hacia el río y algo que respira debajo del verde.\n\nNosotros vimos un dragón. Dormido, pero no del todo.\n\n¿Y tú? ¿Qué se despierta cuando miras San Esteban de arriba? Cuéntanoslo en comentarios 👇'),
 ('02','fenix.png','VEREDA MERCEDES ABREGO',
  'Hay formas que no se explican, solo se reconocen. El río se vuelve el eje de un cuerpo y las colinas, plumas.',
  '¿Qué ave, bestia o sombra ves en Mercedes Abrego?',
  'Hay formas que no se explican, solo se reconocen. 🔥\n\nAbre el mapa, deja solo a Mercedes Abrego y mira cómo el río se vuelve la línea de un cuerpo y las colinas se vuelven plumas.\n\nA nosotros nos pareció un fénix a punto de levantar el vuelo.\n\nPero la forma es de todos. ¿Qué ave, qué bestia o qué sombra ves tú? 👇'),
 ('03','tortuga.png','VEREDA EL CANO',
  'Silencio. Nubes. Un caparazón enorme tomando el sol. El Cano dejó de ser un polígono y se volvió un animal paciente.',
  '¿Una tortuga? ¿O ves algo que no se nos ocurrió?',
  'Silencio. Nubes. Un caparazón enorme tomando el sol. 🐢\n\nCuando aislamos El Cano, la vereda dejó de ser un polígono y pasó a ser un animal paciente, de los que llevan siglos en el mismo sitio.\n\nNosotros la vimos tortuga. ¿Tú también? ¿O ves algo que no se nos ocurrió?\n\nDilo sin pena: en este mapa no hay respuestas malas. 👇'),
 ('04','puma.jpeg','EL TOTUMO · LAS CUCHILLAS · MANGA ARRIBA',
  'Si te quedas quieto, casi se le oye respirar. Un lomo, una cola larga, la mirada fija sobre el valle.',
  '¿Qué felino o qué leyenda te inspiran estas veredas?',
  'Si te quedas quieto, casi se le oye respirar. 🐆\n\nTres veredas juntas, aisladas del resto, y de pronto aparece el lomo, la cola larga, la mirada fija sobre el valle.\n\nPara nosotros es un puma que vigila. ¿De qué lado del cerro lo ves tú?\n\n¿Qué felino, qué sombra o qué leyenda te inspiran El Totumo, Las Cuchillas y Manga Arriba? 👇'),
 ('05','oso.jpeg','VEREDA SAN ANDRÉS',
  'Camina despacio porque sabe que el territorio es suyo. Se detiene a mirarte justo donde está San Andrés.',
  '¿Qué figura te inspira San Andrés?',
  'Camina despacio porque sabe que el territorio es suyo. 🐻\n\nPasa los potreros, cruza los caminos y se detiene a mirarte justo donde está San Andrés.\n\nEs lo que vimos al aislar la vereda. Pero cada ojo dibuja distinto.\n\n¿Qué figura te inspira San Andrés? Si no coincide con la nuestra, mejor. 😉'),
 ('06','ave.jpeg','CASCO URBANO DE GIRARDOTA',
  'Quita las veredas. Quita el valle. Deja solo el pueblo. De ahí sale un ave con las alas abiertas sobre calles que conoces de memoria.',
  '¿Colibrí, martín pescador o algo más? ¿Qué ave es para ti?',
  'Quita las veredas. Quita el valle. Deja solo el pueblo. 🐦\n\nDe ahí sale un ave con las alas abiertas, lanzándose en picada sobre las calles que ya conoces de memoria.\n\nCuando una forma es tan familiar, cuesta ver otra cosa. Por eso queremos saber qué ves tú.\n\n¿Un colibrí, un martín pescador, otra cosa? 👇'),
 ('07','aguila.jpeg','VEREDA EL CANO, OTRA VEZ',
  'Ya la viste tortuga. Ahora mírala otra vez: un águila posada, con el territorio entero bajo las garras. No hay una sola forma correcta.',
  '¿Qué figura te inspira tu vereda o tu barrio?',
  'Ya la habías visto como tortuga. Ahora mírala otra vez. 🦅\n\nMisma vereda, otra mirada: un águila posada, atenta, con el territorio entero bajo las garras.\n\nEso pasa cuando juegas con un mapa: no hay una sola forma correcta, hay tantas como ojos.\n\nAhora te toca a ti. ¿Qué figura te inspira tu vereda o tu barrio? 👇'),
]

def envolver(d, t, f, ancho):
    ls, a = [], ''
    for p in t.split():
        x = (a + ' ' + p).strip()
        if d.textlength(x, font=f) <= ancho: a = x
        else: ls.append(a); a = p
    return ls + [a]

def pieza(n, arch, kicker, cuerpo, pregunta):
    """Imagen limpia, sin texto: la captura centrada en 4:5 sobre su propio fondo desenfocado."""
    im = Image.open(os.path.join(AQUI, 'fuentes', arch)).convert('RGB')
    L = ImageOps.fit(im, (W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(40))
    esc = min(W / im.width, H / im.height)
    fg = im.resize((int(im.width * esc), int(im.height * esc)), Image.LANCZOS)
    L.paste(fg, ((W - fg.width) // 2, (H - fg.height) // 2))
    L.save(os.path.join(AQUI, 'piezas-limpias', f'{n}.png'))
    return L


TITULOS = {'01': '¿Un dragón dormido entre la montaña?', '02': '¿Un fénix a punto de levantar el vuelo?', '03': '¿Una tortuga que toma el sol sobre las nubes?', '04': '¿Un puma que vigila el valle?', '05': '¿Un oso que recorre su territorio?', '06': '¿Un ave que se lanza en picada sobre el pueblo?', '07': '¿Y la tuya? Cuéntanos qué figura ves en tu vereda.'}

def con_texto(n, arch, kicker):
    """Versión con la vereda y la pregunta sobre un degradado verde."""
    im = Image.open(os.path.join(AQUI, 'fuentes', arch)).convert('RGB')
    L = ImageOps.fit(im, (W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(40))
    L = Image.blend(L, Image.new('RGB', (W, H), BOSQUE), 0.35)
    esc = min(W / im.width, 1000 / im.height)
    fg = im.resize((int(im.width * esc), int(im.height * esc)), Image.LANCZOS)
    L.paste(fg, ((W - fg.width) // 2, 0))
    g = Image.new('L', (1, H))
    for y in range(H): g.putpixel((0, y), int(255 * min(1, max(0, (y - 880) / (H - 880) * 1.25)) ** 1.2))
    L.paste(Image.new('RGB', (W, H), BOSQUE), (0, 0), g.resize((W, H)))
    d = ImageDraw.Draw(L)
    t = TITULOS[n]; tam = 58 if len(t) > 50 else 68
    ft, fk = fu('segoeuib.ttf', tam), fu('segoeuib.ttf', 30)
    ls = envolver(d, t, ft, W - 144); y = H - 130 - len(ls) * int(tam * 1.18)
    d.rectangle((72, y - 74, 142, y - 68), fill=LIMA)
    d.text((72, y - 58), kicker, font=fk, fill=LIMA)
    for l in ls: d.text((72, y), l, font=ft, fill='white'); y += int(tam * 1.18)
    d.text((72, H - 78), 'Recua App', font=fu('segoeuib.ttf', 30), fill=LIMA)
    u = 'recuaapp.com/girardota'; f2 = fu('segoeui.ttf', 30)
    d.text((W - 72 - d.textlength(u, font=f2), H - 78), u, font=f2, fill=CREMA)
    L.save(os.path.join(AQUI, 'piezas', f'{n}.png'))


PORTADA_PIE = ('¿Qué figura ves tú en el mapa? 🗺️✨\n\nEn Recua App le dimos doble clic a una vereda del mapa 3D para aislarla del resto. Con la zona sola, empezamos a imaginar: ¿a qué se parece esta forma?\n\nEsto fue lo que vimos nosotros:\n\n'
 '🐉 San Esteban: un dragón de montaña\n🦅 Mercedes Abrego: un ave fénix con las alas abiertas\n🐢 El Cano: una tortuga que descansa entre nubes\n🐆 El Totumo, Las Cuchillas y Manga Arriba: un puma al acecho\n🐻 San Andrés: un oso que camina entre los potreros\n🐦 El casco urbano de Girardota: un ave en pleno vuelo\n🦅 El Cano, otra vez: un águila posada\n\n'
 'Son figuras imaginadas, un juego con las formas del territorio. Ningún mapa oficial las trae. 😉\n\nAhora te toca a ti: ¿qué figura te inspira la vereda o el barrio donde vives? Cuéntanos en los comentarios. Si la vemos clara, la dibujamos sobre tu zona. 👇')

def portada(con_texto):
    archivos = ['dragon.png', 'fenix.png', 'tortuga.png', 'puma.jpeg', 'oso.jpeg', 'ave.jpeg', 'aguila.jpeg']
    L = Image.new('RGB', (W, H), BOSQUE)
    m, g = 40, 14
    if con_texto: filas, alto, y = [archivos[:3], archivos[3:]], 340, m
    else: filas, alto, y = [archivos[:3], archivos[3:]], 600, m
    for fila in filas:
        ancho = (W - 2 * m - g * (len(fila) - 1)) // len(fila); x = m
        for a in fila:
            t = ImageOps.fit(Image.open(os.path.join(AQUI, 'fuentes', a)).convert('RGB'), (ancho, alto), Image.LANCZOS, centering=(0.5, 0.45))
            mk = Image.new('L', t.size, 0); ImageDraw.Draw(mk).rounded_rectangle((0, 0, t.width, t.height), 24, fill=255)
            L.paste(t, (x, y), mk); x += ancho + g
        y += alto + g
    if con_texto:
        d = ImageDraw.Draw(L); base = y + 50
        d.rectangle((72, base - 20, 142, base - 14), fill=LIMA)
        d.text((72, base), 'MAPA 3D · GIRARDOTA', font=fu('segoeuib.ttf', 30), fill=LIMA)
        ft = fu('segoeuib.ttf', 74); yy = base + 60
        for l in ['Doble clic a una vereda', 'y el resto desaparece.', '¿Qué ves?']:
            d.text((72, yy), l, font=ft, fill='white'); yy += 88
        d.text((72, H - 78), 'Recua App', font=fu('segoeuib.ttf', 30), fill=LIMA)
        u = 'recuaapp.com/girardota'; f2 = fu('segoeui.ttf', 30)
        d.text((W - 72 - d.textlength(u, font=f2), H - 78), u, font=f2, fill=CREMA)
    L.save(os.path.join(AQUI, 'piezas' if con_texto else 'piezas-limpias', '00.png'))

if __name__ == '__main__':
    os.makedirs(os.path.join(AQUI, 'piezas'), exist_ok=True); os.makedirs(os.path.join(AQUI, 'piezas-limpias'), exist_ok=True); os.makedirs(os.path.join(AQUI, 'textos'), exist_ok=True)
    tarjetas = ''
    portada(True); portada(False)
    open(os.path.join(AQUI, 'textos', '00.txt'), 'w', encoding='utf-8').write(f'{PORTADA_PIE}\n\n{CTA}\n\n{TAGS} #Veredas #Antioquia\n')
    tarjetas += f'<article><img src="piezas/00.png" alt="Portada"><div><pre id="t00">{html.escape(PORTADA_PIE)}\n\n{html.escape(CTA)}</pre><button onclick="navigator.clipboard.writeText(document.getElementById(\'t00\').innerText)">Copiar pie de foto</button></div></article>'
    for n, arch, k, c, q, pie in POSTS:
        pieza(n, arch, k, c, q); con_texto(n, arch, k)
        txt = f'{pie}\n\n{CTA}\n\n{TAGS}\n'
        open(os.path.join(AQUI, 'textos', f'{n}.txt'), 'w', encoding='utf-8').write(txt)
        tarjetas += f'<article><img src="piezas/{n}.png" alt="Post {n}"><div><pre id="t{n}">{html.escape(txt)}</pre><button onclick="navigator.clipboard.writeText(document.getElementById(\'t{n}\').innerText)">Copiar pie de foto</button></div></article>'
    open(os.path.join(AQUI, 'posts.html'), 'w', encoding='utf-8').write(f'''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recua App · ¿Qué figura ves en tu vereda?</title><style>
body{{margin:0;background:#F5F0EA;color:#1d2a20;font:15px/1.55 system-ui,sans-serif}}main{{max-width:1120px;margin:0 auto;padding:32px 24px}}h1{{color:#29422F}}
.g{{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:24px}}article{{background:#fff;border:1px solid #C8D9C0;border-radius:12px;overflow:hidden}}
article img{{width:100%;display:block}}article div{{padding:14px 16px}}pre{{white-space:pre-wrap;font:inherit;margin:0 0 10px}}
button{{font:600 13px system-ui;padding:6px 12px;border:1px solid #C8D9C0;border-radius:8px;background:#fff;cursor:pointer}}</style></head>
<body><main><h1>¿Qué figura ves en tu vereda?</h1><p>8 posts (portada con todas + 7 figuras), 1080 × 1350. Imagen con la vereda y la pregunta (carpeta piezas) y, debajo, el texto del pie de foto. Las imágenes sin texto están en piezas-limpias.</p><div class="g">{tarjetas}</div></main></body></html>''')
    print('listo')
