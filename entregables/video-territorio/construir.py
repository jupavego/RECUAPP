"""Construye el video «Lo que no se ve desde la autopista» (video territorio), sobre clips grabados del mapa 3D.

Pasos (en orden):  voz → audio → imagenes → montaje → render
  voz       voz en off por escena con edge-tts (el texto se envía al servicio de voz de Microsoft) y tiempos por palabra
  audio     voz alineada + música sintetizada + efectos → mezcla con la música bajando cuando habla la voz
  imagenes  un cuadro 1080×1920 por escena
  montaje   subtítulos estilo TikTok (ASS, palabra resaltada) y el filtro de ffmpeg con transiciones
  render    ffmpeg (usa 2 hilos; se lanza por la cola de trabajos pesados)
Uso: python -I construir.py <paso> [<paso> ...]     (todo: python -I construir.py todo)
"""
import asyncio
import json
import math
import os
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))   # con -I Python no añade la carpeta del script
from guion import ESCENAS, VOZ, VELOCIDAD  # noqa: E402
# formato: v = vertical 9:16 (celular, por defecto); h = escritorio 16:9.  Uso: RECU_FORMATO=h python -I construir.py ...
HORIZ = os.environ.get("RECU_FORMATO", "v") == "h"
BASE = AQUI / "build"                       # voz, tiempos y audio: compartidos por los dos formatos
OUT = AQUI / ("build_h" if HORIZ else "build")
OUT.mkdir(exist_ok=True)
CLIPS = AQUI / ("clips_h" if HORIZ else "clips")
W, H = (1920, 1080) if HORIZ else (1080, 1920)
FPS, SR = 30, 44100
SALIDA = "RECUAPP-video-territorio-escritorio.mp4" if HORIZ else "RECUAPP-video-territorio.mp4"
# Música: la pista sintetizada de musica(). La de Pixabay (musinova, «Downtempo Electronic») tiene Content ID
# (HAAWK) y YouTube bloqueó el Short el 2026-12-04. Para usar otra pista, ponla aquí como musica_fondo.mp3.
MUSICA = AQUI / "musica_fondo.mp3"   # no existe: suena musica()
OV = 0.38            # duración de cada transición
GAP = 0.20           # silencio entre escenas
LEAD = 0.12          # la voz empieza casi de inmediato (gancho)
COLA = 0.9           # cola final
BOSQUE, LIMA, DORADO, TEJA, CREMA = "#29422F", "#99CC33", "#E0B33A", "#E07A4B", "#F5F0EA"
FUENTE_NEGRA, FUENTE_B = "C:/Windows/Fonts/seguibl.ttf", "C:/Windows/Fonts/segoeuib.ttf"


def fuente(ruta, n):
    return ImageFont.truetype(ruta, n)


# ------------------------------------------------------------------ voz
async def _tts(texto, destino):
    import edge_tts
    com = edge_tts.Communicate(texto, VOZ, rate=VELOCIDAD, boundary="WordBoundary")
    pal = []
    with open(destino, "wb") as f:
        async for c in com.stream():
            if c["type"] == "audio":
                f.write(c["data"])
            elif c["type"] == "WordBoundary":
                pal.append({"t0": c["offset"] / 1e7, "dur": c["duration"] / 1e7, "w": c["text"]})
    return pal


def dur(ruta):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(ruta)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def paso_voz():
    previo = {}
    if (OUT / "tiempos.json").exists():
        previo = {x["id"]: x for x in tiempos()["escenas"]}
    datos = []
    for e in ESCENAS:
        mp3 = OUT / f"voz_{e['id']}.mp3"
        viejo = previo.get(e["id"])
        if viejo and mp3.exists() and viejo.get("voz", e["voz"]) == e["voz"]:
            pal, nota = viejo["palabras"], "(reutilizada)"
        else:
            pal, nota = asyncio.run(_tts(e["voz"], mp3)), "(nueva)"
        d = dur(mp3)
        datos.append({"id": e["id"], "dur": d, "palabras": pal, "voz": e["voz"]})
        print(f"  {e['id']:<10} {d:5.2f}s  {len(pal)} palabras {nota}")
    # línea de tiempo: inicio de cada escena
    t = LEAD
    for d in datos:                      # la escena dura al menos lo que su toma (menos la transición): el clip va a velocidad real
        d["ini"] = t
        clip = CLIPS / f"{d['id']}.mp4"
        d["min"] = dur(clip) - OV if clip.exists() else 0.0
        t += max(d["dur"] + GAP, d["min"])
    total = datos[-1]["ini"] + max(datos[-1]["dur"] + COLA, datos[-1]["min"])
    (OUT / "tiempos.json").write_text(json.dumps({"total": total, "escenas": datos}, ensure_ascii=False), encoding="utf-8")
    print(f"  total {total:.1f}s")


def tiempos():
    return json.loads((BASE / "tiempos.json").read_text(encoding="utf-8"))


# ------------------------------------------------------------------ audio sintetizado
def env_exp(n, tau):
    return np.exp(-np.arange(n) / (SR * tau))


def burbuja(f0, f1, dur_s, tau, amp=1.0):
    """Burbuja: un tono senoidal cuyo pitch sube rápido y se apaga suave (sonido de agua, amable)."""
    n = int(SR * dur_s)
    t = np.arange(n) / SR
    f = f0 + (f1 - f0) * (1 - np.exp(-t / (dur_s * 0.28)))
    ph = 2 * np.pi * np.cumsum(f) / SR
    ataque = np.minimum(1, t / 0.006)
    return np.sin(ph) * np.exp(-t / tau) * ataque * amp


def racimo(notas, sep=0.07, **kw):
    """Varias burbujas seguidas (arpegio acuoso)."""
    n = int(SR * (sep * len(notas) + 0.4))
    out = np.zeros(n)
    for i, (f0, f1, amp) in enumerate(notas):
        b = burbuja(f0, f1, 0.22, 0.06, amp)
        i0 = int(i * sep * SR)
        out[i0:i0 + len(b)] += b[:n - i0]
    return out


def whoosh(d=0.7):          # transición corporativa: barrido de aire (ruido con filtro que abre y cierra) + cuerpo grave
    rng = np.random.default_rng(5)
    n = int(SR * d)
    t = np.arange(n) / SR
    u = t / d
    x = rng.standard_normal(n)
    # pasabajos de un polo cuyo corte sube de 250 Hz a ~2,4 kHz en el centro y vuelve a bajar: "fshhh" redondo, sin siseo
    corte = 250 + 2150 * np.sin(np.pi * u) ** 2
    a = np.exp(-2 * np.pi * corte / SR)
    y = np.empty(n)
    z = 0.0
    for i in range(n):
        z = (1 - a[i]) * x[i] + a[i] * z
        y[i] = z
    y = y / max(1e-6, np.abs(y).max())
    env = np.where(u < 0.45, (u / 0.45) ** 2, np.exp(-(u - 0.45) / 0.16))   # entra creciendo, sale rápido
    cuerpo = np.sin(2 * np.pi * (70 + 40 * u) * t) * np.exp(-np.maximum(0, u - 0.4) / 0.12) * np.minimum(1, u / 0.4) * 0.25
    return (y * env * 0.6 + cuerpo) * 0.7


def papel():                # hoja que se desliza: ruido filtrado (grave), con ataque y caída suaves
    rng = np.random.default_rng(7)
    n = int(SR * 0.55)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    for _ in range(3):      # pasabajos sencillo: quita el siseo agudo
        x = np.convolve(x, np.ones(9) / 9, mode="same")
    env = np.sin(np.pi * np.minimum(1, t / 0.55)) ** 2
    return x / max(1e-6, np.abs(x).max()) * env * 0.5


def pop():                  # burbuja sencilla
    return burbuja(520, 1150, 0.18, 0.05, 0.9)


def ding():                 # gota/campanita de cristal, corta y dulce
    n = int(SR * 0.7)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * 988 * t) + 0.3 * np.sin(2 * np.pi * 1976 * t)
    return s * np.exp(-t / 0.16) * np.minimum(1, t / 0.008) * 0.45


def impacto():              # momento fuerte: burbuja grande y redonda más dos pequeñas
    return racimo([(260, 520, 0.9), (400, 800, 0.5), (560, 1100, 0.4)], sep=0.08)


def golpe():                # burbuja grave y suave
    return burbuja(300, 560, 0.25, 0.08, 0.9)


def riser(d=1.2):           # racimo ascendente de burbujas
    return racimo([(300 + 70 * k, 600 + 140 * k, 0.35 + 0.05 * k) for k in range(8)], sep=0.11)


SFX = {"papel": papel, "whoosh": whoosh, "pop": pop, "ding": ding, "impacto": impacto, "golpe": golpe, "riser": riser}


def musica(total):
    """Pista de fondo sintetizada: 108 bpm, la menor, pulso suave que entra tras el gancho y sube al cierre."""
    bpm = 108.0
    beat = 60 / bpm
    n = int(SR * total)
    out = np.zeros(n)
    acordes = [(57, [0, 3, 7]), (53, [0, 4, 7]), (60, [0, 4, 7]), (55, [0, 4, 7])]   # Am F C G
    mid = lambda m: 440 * 2 ** ((m - 69) / 12)
    rng = np.random.default_rng(11)
    nb = int(total / beat) + 2
    entra = 2.4          # las percusiones entran tras el gancho
    for b in range(nb):
        t0 = b * beat
        i0 = int(t0 * SR)
        if i0 >= n:
            break
        raiz, tri = acordes[(b // 4) % 4]
        compas = (b // 4)
        # pad
        if b % 4 == 0:
            ln = int(SR * beat * 4)
            tt = np.arange(ln) / SR
            pad = sum(np.sin(2 * np.pi * mid(raiz + 12 + x) * tt) + 0.5 * np.sin(2 * np.pi * mid(raiz + 12 + x) * 1.004 * tt) for x in tri)
            pad *= np.minimum(1, tt / 0.6) * np.minimum(1, (ln / SR - tt) / 0.6) * 0.07
            seg = out[i0:i0 + ln]
            seg += pad[:len(seg)]
        if t0 < entra:
            continue
        # bombo en cada tiempo, palmada en 2 y 4, hi-hat a contratiempo
        k = 140
        ln = int(SR * 0.28)
        tt = np.arange(ln) / SR
        f = 120 * np.exp(-tt / 0.05) + 46
        kick = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(ln, 0.09) * 0.9
        seg = out[i0:i0 + ln]
        seg += kick[:len(seg)]
        if b % 4 in (1, 3):
            ln = int(SR * 0.16)
            clap = rng.standard_normal(ln) * env_exp(ln, 0.035) * 0.28
            seg = out[i0:i0 + ln]
            seg += clap[:len(seg)]
        for sub in (0.5,):
            j0 = int((t0 + sub * beat) * SR)
            if j0 < n:
                ln = int(SR * 0.05)
                hh = np.diff(rng.standard_normal(ln + 1)) * env_exp(ln, 0.012) * 0.22
                seg = out[j0:j0 + ln]
                seg += hh[:len(seg)]
        # bajo en corcheas
        for sub in (0, 0.5):
            j0 = int((t0 + sub * beat) * SR)
            if j0 < n:
                ln = int(SR * beat * 0.46)
                tt = np.arange(ln) / SR
                nota = mid(raiz - 12 if sub == 0 else raiz - 12 + (7 if b % 2 else 0))
                bajo = np.sin(2 * np.pi * nota * tt) * env_exp(ln, 0.18) * 0.34
                seg = out[j0:j0 + ln]
                seg += bajo[:len(seg)]
        # arpegio brillante, más presente conforme avanza
        presencia = 0.07 + 0.10 * min(1, t0 / total)
        for sub in (0.25, 0.75):
            j0 = int((t0 + sub * beat) * SR)
            if j0 < n:
                ln = int(SR * 0.3)
                tt = np.arange(ln) / SR
                x = tri[int((b * 2 + sub * 4)) % 3]
                nota = mid(raiz + 24 + x)
                pl = (np.sin(2 * np.pi * nota * tt) + 0.4 * np.sin(2 * np.pi * nota * 2 * tt)) * env_exp(ln, 0.09) * presencia
                seg = out[j0:j0 + ln]
                seg += pl[:len(seg)]
    fin = np.minimum(1, (total - np.arange(n) / SR) / 1.2)
    ini = np.minimum(1, np.arange(n) / SR / 0.4)
    out *= fin * ini
    return out


def escribir_wav(ruta, x):
    x = np.clip(x, -1, 1)
    with wave.open(str(ruta), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def pcm(ruta):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(ruta), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                       capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)


def fundir(x, ms=4):
    """Fundido de 4 ms en los bordes: evita el chasquido al empalmar."""
    k = min(len(x) // 2, int(SR * ms / 1000))
    if k > 1:
        x = x.copy()
        r = np.linspace(0, 1, k)
        x[:k] *= r
        x[-k:] *= r[::-1]
    return x


def paso_audio():
    T = tiempos()
    total = T["total"]
    n = int(SR * total)
    voz = np.zeros(n)
    for e in T["escenas"]:
        x = pcm(OUT / f"voz_{e['id']}.mp3")
        x = fundir(x)
        i0 = int(e["ini"] * SR)
        voz[i0:i0 + len(x)] += x[:n - i0]
    escribir_wav(OUT / "voz.wav", voz / max(1e-6, np.abs(voz).max()) * 0.95)
    ext = MUSICA if MUSICA.exists() else None
    if ext:
        x = pcm(ext)
        if len(x) < n:                                  # si queda corta, se repite con empalme suave
            x = np.concatenate([x] * (n // len(x) + 1))
        x = x[:n]
        x = x / max(1e-6, np.percentile(np.abs(x), 99.5)) * 0.47
        x *= np.minimum(1, np.arange(n) / SR / 0.8) * np.minimum(1, (total - np.arange(n) / SR) / 2.0)
        escribir_wav(OUT / "musica.wav", x)
        print(f"  música de fondo: {ext.name}")
    else:
        escribir_wav(OUT / "musica.wav", musica(total) * 0.9)
    sfx = np.zeros(n)
    for e, esc in zip(T["escenas"], ESCENAS):
        for (donde, nombre, desfase) in esc["sfx"]:
            if donde == "ini":
                t = e["ini"]
            else:
                hit = [p for p in e["palabras"] if donde.lower() in p["w"].lower()]
                if not hit:
                    print(f"  aviso: '{donde}' no está en la escena {e['id']}")
                    continue
                t = e["ini"] + hit[0]["t0"]
            t = max(0.0, t + desfase)
            s = fundir(SFX[nombre]() * 0.42)
            i0 = int(t * SR)
            sfx[i0:i0 + len(s)] += s[:max(0, n - i0)]
    escribir_wav(OUT / "sfx.wav", sfx)
    # mezcla: la música baja cuando habla la voz
    filtro = ("[1:a]volume=1.0[m];[0:a]asplit=2[v][vs];"
              "[m][vs]sidechaincompress=threshold=0.05:ratio=3:attack=40:release=600[md];"
              "[2:a]volume=0.8[fx];[v][md][fx]amix=inputs=3:normalize=0:duration=longest,"
              "loudnorm=I=-14:TP=-1.2:LRA=9[a]")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(OUT / "voz.wav"), "-i", str(OUT / "musica.wav"),
                    "-i", str(OUT / "sfx.wav"), "-filter_complex", filtro, "-map", "[a]", "-ar", "48000",
                    "-c:a", "aac", "-b:a", "192k", str(OUT / "audio.m4a")], check=True)
    print("  audio.m4a listo")


# ------------------------------------------------------------------ imágenes
def cubrir(im, w, h, foco=(0.5, 0.5)):
    r = max(w / im.width, h / im.height)
    im = im.resize((math.ceil(im.width * r), math.ceil(im.height * r)), Image.LANCZOS)
    x = int((im.width - w) * foco[0])
    y = int((im.height - h) * foco[1])
    return im.crop((x, y, x + w, y + h))


def degradado(w, h, c1, c2, a1=255, a2=255):
    t = np.linspace(0, 1, h)[:, None]
    c1 = np.array(Image.new("RGB", (1, 1), c1).getpixel((0, 0)))
    c2 = np.array(Image.new("RGB", (1, 1), c2).getpixel((0, 0)))
    rgb = (c1[None, None, :] * (1 - t[..., None]) + c2[None, None, :] * t[..., None]) * np.ones((1, w, 1))
    a = (a1 * (1 - t) + a2 * t) * np.ones((1, w))
    return Image.fromarray(np.dstack([rgb, a[..., None]]).astype("uint8"), "RGBA")




def con_clip(v):
    """La escena usa de fondo un clip del mapa 3D en movimiento (clips/<id>.mp4) y la imagen queda como capa transparente."""
    return bool(v.get("clip")) and (CLIPS / f"{v['_id']}.mp4").exists()


def fondo_marca(ruta, oscuro=0.62, v=None):
    if v is not None and con_clip(v):     # sobre el video la capa empieza vacía; velo y halo se ponen al final (realzar)
        return Image.new("RGBA", (W, H), (0, 0, 0, 0))
    im = cubrir(Image.open(ruta).convert("RGB"), W, H, (0.5, 0.5)).filter(ImageFilter.GaussianBlur(3))
    base = im.convert("RGBA")
    velo = degradado(W, H, "#0F1F14", BOSQUE, int(255 * oscuro), int(255 * (oscuro + 0.2)))
    return Image.alpha_composite(base, velo)


def realzar(capa, velo=0.22):
    """Capa de rótulos sobre el clip: velo tenue (se ve el mapa) y un halo oscuro difuso solo detrás de las letras."""
    a = capa.getchannel("A").filter(ImageFilter.GaussianBlur(26))
    a = a.point(lambda x: min(200, int(x * 1.6)))
    halo = Image.new("RGBA", capa.size, (8, 20, 12, 0))
    halo.putalpha(a)
    base = degradado(W, H, "#0F1F14", "#0F1F14", int(255 * velo), int(255 * (velo + 0.12)))
    base.alpha_composite(halo)
    base.alpha_composite(capa)
    return base


def texto_centrado(d, y, txt, ft, color, sombra=True, ancho=None):
    ancho = ancho or W
    b = d.textbbox((0, 0), txt, font=ft)
    x = (ancho - (b[2] - b[0])) // 2 - b[0]
    if sombra:
        d.text((x + 5, y + 7), txt, font=ft, fill=(0, 0, 0, 150))
    d.text((x, y), txt, font=ft, fill=color)
    return b[3] - b[1]


def chip(im, txt, y=140):
    d = ImageDraw.Draw(im)
    n = 40
    while True:                          # se achica hasta caber con margen
        ft = fuente(FUENTE_B, n)
        b = d.textbbox((0, 0), txt, font=ft)
        if b[2] - b[0] + 74 <= W - 80 or n <= 26:
            break
        n -= 2
    w, h = b[2] - b[0] + 74, 84
    x = (W - w) // 2
    d.rounded_rectangle((x, y, x + w, y + h), radius=42, fill=(41, 66, 47, 235), outline=(153, 204, 51, 255), width=4)
    d.text((x + 37 - b[0], y + (h - (b[3] - b[1])) // 2 - b[1] - 2), txt, font=ft, fill="#FFFFFF")


def pie_nota(im, txt):
    if not txt:
        return
    d = ImageDraw.Draw(im)
    ft = fuente(FUENTE_B, 32)
    b = d.textbbox((0, 0), txt, font=ft)
    d.text(((W - (b[2] - b[0])) // 2, 1040), txt, font=ft, fill=(255, 255, 255, 215))


def escena_texto(v):
    im = fondo_marca(v["fondo"], 0.55, v)
    d = ImageDraw.Draw(im)
    total = sum(int(s * 1.18) for _, s, _ in v["lineas"])
    y = 300 + max(0, (900 - total) // 2)
    for txt, size, color in v["lineas"]:
        ft = fuente(FUENTE_NEGRA, size)
        h = texto_centrado(d, y, txt, ft, color)
        y += int(size * 1.18)
    d.rounded_rectangle((W // 2 - 90, y + 24, W // 2 + 90, y + 34), radius=5, fill=DORADO)
    return im


def clip_paginas(v, segundos):
    """clips/paginas.mp4: las hojas caen una a una y van tapando el fondo (cada hoja entra girando y se asienta)."""
    fondo = fondo_marca(v["fondo"], 0.7)
    rng = np.random.default_rng(2)
    hojas = []
    for i in range(60):
        pw, ph = 330, 440
        pg = Image.new("RGBA", (pw, ph), (250, 248, 242, 255))
        d = ImageDraw.Draw(pg)
        d.rectangle((0, 0, pw - 1, ph - 1), outline=(200, 195, 180, 255), width=3)
        for k in range(12):
            d.rectangle((28, 40 + k * 31, 28 + int(rng.integers(150, 270)), 52 + k * 31), fill=(190, 186, 172, 255))
        hojas.append((pg, float(rng.uniform(-14, 14)), int(rng.integers(-80, W - 250)), int(rng.integers(-60, H - 300))))
    N = round(segundos * FPS)
    caida = 12                                   # cuadros que tarda cada hoja en asentarse
    llegada = [int(N * 0.85 * (i / len(hojas)) ** 0.8) for i in range(len(hojas))]   # rápido al inicio, luego más espaciado
    asentado = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sombra_hoja = {}
    proc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                             "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-threads", "2",
                             str(CLIPS / "paginas.mp4")], stdin=subprocess.PIPE)

    def pegar(lienzo, i, u):
        pg, ang, x, y = hojas[i]
        e = 1 - (1 - u) ** 3                    # entra desde arriba, más grande y girada; se asienta
        esc = 1.25 - 0.25 * e
        rot = ang + (1 - e) * 25
        img = pg.resize((int(pg.width * esc), int(pg.height * esc)), Image.BILINEAR).rotate(rot, expand=True, resample=Image.BICUBIC)
        if u < 1:
            a = img.getchannel("A").point(lambda q: int(q * min(1, u * 2.5)))
            img.putalpha(a)
        if i not in sombra_hoja:
            sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
            sh.putalpha(img.getchannel("A").point(lambda q: q // 3).filter(ImageFilter.GaussianBlur(10)))
            sombra_hoja[i] = sh
        dx, dy = x - (img.width - pg.width) // 2, y - (img.height - pg.height) // 2 - int((1 - e) * 160)
        lienzo.alpha_composite(sombra_hoja[i] if u >= 1 else Image.new("RGBA", img.size, (0, 0, 0, 0)), (max(0, dx + 8), max(0, dy + 14)))
        recorte = (max(0, -dx), max(0, -dy))
        lienzo.alpha_composite(img.crop((recorte[0], recorte[1], img.width, img.height)), (max(0, dx), max(0, dy)))

    hechas = set()
    for f in range(N):
        for i, t0 in enumerate(llegada):
            if i not in hechas and f >= t0 + caida:
                pegar(asentado, i, 1.0)
                hechas.add(i)
        cuadro = fondo.copy()
        cuadro.alpha_composite(asentado)
        for i, t0 in enumerate(llegada):
            if i not in hechas and f >= t0:
                pegar(cuadro, i, (f - t0) / caida)
        cuadro.alpha_composite(Image.new("RGBA", (W, H), (15, 31, 20, 70)))
        proc.stdin.write(cuadro.convert("RGB").tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("ffmpeg falló al crear paginas.mp4")


def escena_paginas(v):
    if con_clip(v):                                 # sobre el clip animado solo van los rótulos
        im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        texto_centrado(d, 440, v["titulo"][0], fuente(FUENTE_NEGRA, 128), "#FFFFFF")
        texto_centrado(d, 600, v["titulo"][1], fuente(FUENTE_NEGRA, 190), DORADO)
        texto_centrado(d, 860, v["pie"], fuente(FUENTE_B, 48), "#EAF2E4")
        return im
    im = fondo_marca(v["fondo"], 0.7)
    cap = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rng = np.random.default_rng(2)
    for i in range(34):
        pw, ph = 330, 440
        pg = Image.new("RGBA", (pw, ph), (250, 248, 242, 255))
        d = ImageDraw.Draw(pg)
        d.rectangle((0, 0, pw - 1, ph - 1), outline=(200, 195, 180, 255), width=3)
        for k in range(12):
            d.rectangle((28, 40 + k * 31, 28 + int(rng.integers(150, 270)), 52 + k * 31), fill=(190, 186, 172, 255))
        pg = pg.rotate(float(rng.uniform(-14, 14)), expand=True, resample=Image.BICUBIC)
        x = int(rng.integers(-60, W - 280))
        y = int(rng.integers(-40, 1200))
        cap.alpha_composite(pg, (max(0, x), max(0, y)))
    cap = Image.alpha_composite(cap, Image.new("RGBA", (W, H), (15, 31, 20, 120)))
    im = Image.alpha_composite(im, cap)
    d = ImageDraw.Draw(im)
    texto_centrado(d, 440, v["titulo"][0], fuente(FUENTE_NEGRA, 128), "#FFFFFF")
    texto_centrado(d, 600, v["titulo"][1], fuente(FUENTE_NEGRA, 190), DORADO)
    texto_centrado(d, 860, v["pie"], fuente(FUENTE_B, 48), "#EAF2E4")
    return im


def escena_foto(v):
    if con_clip(v):
        ph = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    else:
        ph = cubrir(Image.open(v["img"]).convert("RGB"), W + 220, H, v.get("foco", (0.5, 0.5))).convert("RGBA")
        ph = ph.crop((110, 0, 110 + W, H))
        inf = degradado(W, 820, "#0F1F14", "#0F1F14", 0, 215)
        ph.alpha_composite(inf, (0, H - 820))
        sup = degradado(W, 380, "#0F1F14", "#0F1F14", 170, 0)
        ph.alpha_composite(sup, (0, 0))
    chip(ph, v["chip"])
    return ph


def escena_pantalla(v):
    src = Image.open(v["img"]).convert("RGB")
    bg = fondo_marca(v["img"], 0.55)
    bw = 1000
    bh = int(src.height * bw / src.width)
    sh = src.resize((bw, bh), Image.LANCZOS)
    top = 420 if bh < 900 else 330
    sombra = Image.new("RGBA", (bw + 120, bh + 120), (0, 0, 0, 0))
    ImageDraw.Draw(sombra).rounded_rectangle((60, 78, 60 + bw, 78 + bh), radius=36, fill=(0, 0, 0, 170))
    sombra = sombra.filter(ImageFilter.GaussianBlur(26))
    bg.alpha_composite(sombra, ((W - bw) // 2 - 60, top - 60))
    marco = Image.new("RGBA", (bw + 14, bh + 14), (255, 255, 255, 255))
    m = Image.new("L", marco.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, marco.width - 1, marco.height - 1), radius=34, fill=255)
    bg.paste(marco, ((W - marco.width) // 2, top - 7), m)
    m2 = Image.new("L", sh.size, 0)
    ImageDraw.Draw(m2).rounded_rectangle((0, 0, sh.width - 1, sh.height - 1), radius=28, fill=255)
    bg.paste(sh, ((W - bw) // 2, top), m2)
    chip(bg, v["chip"], 150)
    pie = v.get("pie")
    if pie:
        d = ImageDraw.Draw(bg)
        ft = fuente(FUENTE_B, 34)
        b = d.textbbox((0, 0), pie, font=ft)
        d.text(((W - (b[2] - b[0])) // 2, top + bh + 44), pie, font=ft, fill=(255, 255, 255, 220))
    return bg


def escena_logo(v):
    im = fondo_marca(v["fondo"], 0.45, v)
    d = ImageDraw.Draw(im)
    # insignia de hoja
    cx, cy, r = W // 2, 720, 170
    d.rounded_rectangle((cx - r, cy - r, cx + r, cy + r), radius=70, fill=(41, 66, 47, 255), outline=(153, 204, 51, 255), width=8)
    d.polygon([(cx - 80, cy + 70), (cx - 60, cy - 40), (cx + 20, cy - 90), (cx + 85, cy - 85), (cx + 80, cy - 10), (cx + 20, cy + 60)], fill=LIMA)
    d.line([(cx - 85, cy + 90), (cx + 40, cy - 40)], fill="#FFFFFF", width=12)
    texto_centrado(d, 960, v["titulo"], fuente(FUENTE_NEGRA, 190), "#FFFFFF")
    texto_centrado(d, 1210, v["sub"], fuente(FUENTE_B, 46), "#EAF2E4")
    return im


def escena_cierre(v):
    im = fondo_marca(v["fondo"], 0.62, v)
    d = ImageDraw.Draw(im)
    texto_centrado(d, 250, "30 MINUTOS", fuente(FUENTE_NEGRA, 150), DORADO)
    texto_centrado(d, 420, "SIN COMPROMISO", fuente(FUENTE_NEGRA, 84), "#FFFFFF")
    d.rounded_rectangle((90, 620, W - 90, 1130), radius=56, fill=(245, 240, 234, 245))
    texto_centrado(d, 664, "Juan Pablo Velásquez Gómez", fuente(FUENTE_NEGRA, 52), BOSQUE, sombra=False)
    texto_centrado(d, 742, "Creador de RECUAPP", fuente(FUENTE_B, 36), "#4A5C4E", sombra=False)
    d.rounded_rectangle((200, 828, W - 200, 836), radius=4, fill=LIMA)
    texto_centrado(d, 874, "311 688 9049", fuente(FUENTE_NEGRA, 104), BOSQUE, sombra=False)
    texto_centrado(d, 1014, "jupavego@hotmail.com", fuente(FUENTE_B, 44), "#34443A", sombra=False)
    texto_centrado(d, 1200, "Nos encantaría sumar", fuente(FUENTE_NEGRA, 62), "#FFFFFF")
    texto_centrado(d, 1280, "su municipio al mapa", fuente(FUENTE_NEGRA, 62), LIMA)
    return im


FUENTES = [   # (emisor, qué se tomó) — sale de la biblioteca de RECUAPP (src/app/data/biblioteca.data.ts)
    ("Alcaldía de Girardota", "Plan de Desarrollo 2024-2027, fichas de seguimiento 2024-2025, puntos de salud e interés"),
    ("Municipio de Girardota", "Plan Básico de Ordenamiento Territorial, revisión 2022"),
    ("Departamento Nacional de Planeación (DNP)", "Lineamientos de planes territoriales, catálogo de productos, SisPT"),
    ("DANE", "Censo 2018, proyecciones de población 2018-2070, marco geoestadístico"),
    ("Gobernación de Antioquia", "Población ajustada 2006-2035, mapa veredal, directorio de alcaldes"),
    ("Área Metropolitana del Valle de Aburrá", "Catastro de Girardota: construcciones y predios"),
    ("IGAC", "Cartografía básica: red vial e hidrografía 1:100.000"),
    ("IDEAM (DHIME)", "Drenajes y cauces"),
    ("Corantioquia", "Inventario de emisiones atmosféricas 2021"),
    ("Agencia Nacional de Infraestructura (ANI)", "Tráfico mensual del peaje El Trapiche"),
    ("Empresas Públicas de Medellín (EPM)", "Redes de acueducto y alcantarillado"),
    ("Ministerios de Educación, Culturas y Deporte", "Sedes educativas, espacios culturales, escenarios deportivos"),
    ("Min. Justicia · Defensoría · Policía · ICBF", "Casas de justicia y servicios de protección"),
    ("Biblioteca Nacional de Colombia", "Red Nacional de Bibliotecas Públicas"),
    ("Agencia de Renovación del Territorio · Agencia Nacional de Tierras", "Municipios PDET, reservas campesinas"),
    ("Congreso y Presidencia de la República", "Ley 152 de 1994, Ley 1909 de 2018, Ley 1757 de 2015, Decreto 1865 de 1994"),
    ("Colaboradores de OpenStreetMap · Overture Maps", "Calles, caminos y edificaciones"),
    ("Mapzen / Amazon Web Services", "Relieve: Terrain Tiles de ~30 m"),
    ("EOX · Copernicus Sentinel-2", "Imagen satelital sin nubes, 2020"),
]
NOTA_FUENTES = "El tráfico por vía y algunas proyecciones son estimaciones del modelo RECUAPP, no datos oficiales."


def lista_fuentes():
    """Imagen alta con todas las fuentes (se desplaza de abajo hacia arriba en el clip)."""
    ft_e, ft_d = fuente(FUENTE_NEGRA, 46), fuente(FUENTE_B, 34)
    tmp = ImageDraw.Draw(Image.new("RGB", (10, 10)))

    def partir(txt, ft, ancho):
        lineas, act = [], ""
        for w in txt.split():
            prueba = (act + " " + w).strip()
            if tmp.textlength(prueba, font=ft) > ancho and act:
                lineas.append(act)
                act = w
            else:
                act = prueba
        return lineas + [act]

    ancho = min(1500, W - 180)
    bloques = [(partir(e, ft_e, ancho), partir(q, ft_d, ancho)) for e, q in FUENTES]
    nota = partir(NOTA_FUENTES, ft_d, ancho)
    y0 = int(H * 0.78)
    alto = y0 + sum(len(a) * 58 + len(b) * 46 + 70 for a, b in bloques) + 40 + len(nota) * 46 + int(H * 0.68)
    im = Image.new("RGBA", (W, alto), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    y = y0
    x0 = 112 if not HORIZ else (W - ancho) // 2
    for a, b in bloques:
        d.rounded_rectangle((x0 - 42, y + 6, x0 - 32, y + 6 + len(a) * 58 + len(b) * 46 - 10), radius=5, fill=LIMA)
        for ln in a:
            d.text((x0, y), ln, font=ft_e, fill=DORADO)
            y += 58
        for ln in b:
            d.text((x0, y), ln, font=ft_d, fill="#F2F5EE")
            y += 46
        y += 70
    y += 40
    for ln in nota:
        d.text((x0, y), ln, font=ft_d, fill="#CFE7A6")
        y += 46
    return im


def clip_fuentes(segundos):
    """clips/fuentes.mp4: la lista sube despacio sobre el fondo de marca."""
    lista = lista_fuentes()
    sombra = Image.new("RGBA", lista.size, (0, 0, 0, 0))
    sombra.putalpha(lista.getchannel("A").filter(ImageFilter.GaussianBlur(6)).point(lambda x: min(255, x * 2)))
    capa = Image.new("RGBA", lista.size, (0, 0, 0, 0))
    capa.alpha_composite(sombra, (4, 6))
    capa.alpha_composite(lista)
    capa.save(OUT / "fuentes_lista.png")
    fondo_marca(AQUI.parent / "muestra-municipios" / "img" / "bg-valle.jpg", 0.72).convert("RGB").save(OUT / "fuentes_fondo.png")
    recorrido = lista.height - H
    CLIPS.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", str(FPS), "-i", str(OUT / "fuentes_fondo.png"),
                    "-loop", "1", "-framerate", str(FPS), "-i", str(OUT / "fuentes_lista.png"),
                    "-filter_complex", f"[1:v]crop={W}:{H}:0:'min({recorrido},{recorrido}*t/{segundos:.3f})'[l];[0:v][l]overlay=0:0,format=yuv420p",
                    "-t", f"{segundos:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-threads", "2",
                    str(CLIPS / "fuentes.mp4")], check=True)


def escena_fuentes(v):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    im.alpha_composite(Image.new("RGBA", (W, 270), (15, 31, 20, 255)), (0, 0))       # franja del título: la lista no pasa por debajo
    im.alpha_composite(degradado(W, 300, "#0F1F14", "#0F1F14", 255, 0), (0, 270))     # la lista se funde arriba y abajo
    im.alpha_composite(degradado(W, 320, "#0F1F14", "#0F1F14", 0, 255), (0, 1030))     # la lista se apaga antes de los subtítulos
    im.alpha_composite(Image.new("RGBA", (W, H - 1350), (15, 31, 20, 255)), (0, 1350))
    chip(im, v["chip"], 150)
    return im


def escena_pantalla_h(v):
    """Escritorio: la captura (ya horizontal) va grande y centrada; arriba el chip, debajo la nota."""
    src = Image.open(v["img"]).convert("RGB")
    bg = fondo_marca(v["img"], 0.6)
    r = min(1500 / src.width, 640 / src.height)     # deja libre la franja de subtítulos de abajo
    bw, bh = int(src.width * r), int(src.height * r)
    sh = src.resize((bw, bh), Image.LANCZOS)
    top, x = 135, (W - bw) // 2
    sombra = Image.new("RGBA", (bw + 120, bh + 120), (0, 0, 0, 0))
    ImageDraw.Draw(sombra).rounded_rectangle((60, 78, 60 + bw, 78 + bh), radius=30, fill=(0, 0, 0, 170))
    bg.alpha_composite(sombra.filter(ImageFilter.GaussianBlur(26)), (x - 60, top - 60))
    marco = Image.new("RGBA", (bw + 12, bh + 12), (255, 255, 255, 255))
    m = Image.new("L", marco.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, marco.width - 1, marco.height - 1), radius=26, fill=255)
    bg.paste(marco, (x - 6, top - 6), m)
    m2 = Image.new("L", sh.size, 0)
    ImageDraw.Draw(m2).rounded_rectangle((0, 0, bw - 1, bh - 1), radius=22, fill=255)
    bg.paste(sh, (x, top), m2)
    chip(bg, v["chip"], 50)
    if v.get("pie"):
        d = ImageDraw.Draw(bg)
        ft = fuente(FUENTE_B, 30)
        b = d.textbbox((0, 0), v["pie"], font=ft)
        d.text(((W - (b[2] - b[0])) // 2, top + bh + 22), v["pie"], font=ft, fill=(255, 255, 255, 220))
    return bg


def escena_fuentes_h(v):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    im.alpha_composite(Image.new("RGBA", (W, 150), (15, 31, 20, 255)), (0, 0))
    im.alpha_composite(degradado(W, 170, "#0F1F14", "#0F1F14", 255, 0), (0, 150))
    im.alpha_composite(degradado(W, 170, "#0F1F14", "#0F1F14", 0, 255), (0, 700))
    im.alpha_composite(Image.new("RGBA", (W, H - 870), (15, 31, 20, 255)), (0, 870))
    chip(im, v["chip"], 40)
    return im


def columna_vertical(funcion, v):
    """Dibuja los rótulos con el diseño vertical (1080×1920) y los devuelve como columna a la altura del escritorio."""
    global W, H
    W, H = 1080, 1920
    try:
        col = funcion(v)
    finally:
        W, H = 1920, 1080
    col = col.crop((0, 120, 1080, 1560))          # sin los márgenes vacíos de arriba y abajo: la columna sale al 75 %
    k = H / col.height
    return col.resize((round(1080 * k), H), Image.LANCZOS)


def paso_imagenes_h():
    mapa = {"texto": escena_texto, "paginas": escena_paginas, "foto": escena_foto, "logo": escena_logo, "cierre": escena_cierre}
    T = {x["id"]: x for x in tiempos()["escenas"]}
    for e in ESCENAS:
        v = dict(e["vis"], _id=e["id"])
        tipo, largo = v["tipo"], T[e["id"]]["dur"] + GAP + OV + 0.5
        if tipo == "pantalla":
            escena_pantalla_h(v).convert("RGB").save(OUT / f"cuadro_{e['id']}.png")
        elif tipo == "fuentes":
            clip_fuentes(largo)
            escena_fuentes_h(v).save(OUT / f"capa_{e['id']}.png")
        else:
            if tipo == "paginas" and v.get("clip"):
                CLIPS.mkdir(exist_ok=True)
                clip_paginas(v, largo)
            if not con_clip(v):
                raise SystemExit(f"falta {CLIPS / (e['id'] + '.mp4')}: graba antes los clips de escritorio")
            col = columna_vertical(mapa[tipo], v)       # rótulos a la izquierda; el mapa se ve a la derecha
            capa = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            capa.alpha_composite(col, (90, 0))
            realzar(capa).save(OUT / f"capa_{e['id']}.png")
        print("  ", e["id"])


LOGO = AQUI.parent / "redes" / "fotos perfil y portada" / "recuapp-perfil-11.png"


def logo_recortado(lado):
    """Las curvas de nivel del logo Loma serena sin el fondo verde (alfa según cuánto se aclara el trazo sobre el fondo)."""
    im = Image.open(LOGO).convert("RGB").crop((320, 240, 760, 640))
    a = np.asarray(im).astype(float)
    fondo = np.array([40, 82, 52.0])
    alfa = np.clip((a[..., 1] - fondo[1]) * 3.2, 0, 255)
    rgba = np.dstack([a, alfa]).astype("uint8")
    out = Image.fromarray(rgba, "RGBA")
    return out.resize((lado, int(lado * out.height / out.width)), Image.LANCZOS)


def capa_territorio(e):
    """Rótulos livianos sobre el clip: el mapa es la imagen. Chip arriba, cifras sobre el suelo (encima de los subtítulos), fuente abajo."""
    v = e["vis"]
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if v["tipo"] == "cierre":
        lg = logo_recortado(300)
        im.alpha_composite(lg, ((W - lg.width) // 2, 190))
        y = 190 + lg.height + 30
        texto_centrado(d, y, "RECUAPP", fuente(FUENTE_NEGRA, 120), "#FFFFFF")
        texto_centrado(d, y + 160, "recuapp.vercel.app", fuente(FUENTE_B, 56), LIMA)
        return realzar(im, 0.04)
    if v.get("chip"):
        chip(im, v["chip"], 170)
    if v.get("lineas"):
        tam = [int(s * 0.72) for _, s, _ in v["lineas"]]
        y = 1180 - sum(int(t * 1.15) for t in tam)
        for (txt, _, color), t in zip(v["lineas"], tam):
            texto_centrado(d, y, txt, fuente(FUENTE_NEGRA, t), color)
            y += int(t * 1.15)
    if v.get("pie"):
        n = 30
        while True:
            ft = fuente(FUENTE_B, n)
            b = d.textbbox((0, 0), v["pie"], font=ft)
            if b[2] - b[0] <= W - 100 or n <= 20:
                break
            n -= 1
        d.text(((W - (b[2] - b[0])) // 2 + 2, 1792), v["pie"], font=ft, fill=(0, 0, 0, 140))
        d.text(((W - (b[2] - b[0])) // 2, 1790), v["pie"], font=ft, fill=(255, 255, 255, 225))
    return realzar(im, 0.04)


def paso_imagenes():
    for e in ESCENAS:
        if not (CLIPS / f"{e['id']}.mp4").exists():
            raise SystemExit(f"falta {CLIPS / (e['id'] + '.mp4')}: graba y une antes los clips (paso clips)")
        capa_territorio(e).save(OUT / f"capa_{e['id']}.png")
        print("  ", e["id"])


# ------------------------------------------------------------------ subtítulos y montaje
NUM = {"cero": "0", "uno": "1", "dos": "2", "tres": "3", "cuatro": "4", "cinco": "5", "seis": "6", "siete": "7", "ocho": "8", "nueve": "9"}


def palabras_caption(e):
    """Palabras visibles: sin signos de apertura, en mayúsculas; los dígitos hablados se juntan en cifras."""
    out = []
    for p in e["palabras"]:
        w = re.sub(r"[¿¡]", "", p["w"]).strip()
        if not w:
            continue
        out.append({"t0": p["t0"], "t1": p["t0"] + p["dur"], "w": w})
    res, i = [], 0
    while i < len(out):
        base = re.sub(r"[^\wáéíóúüñ]", "", out[i]["w"].lower())
        if base in NUM and i + 1 < len(out) and re.sub(r"[^\wáéíóúüñ]", "", out[i + 1]["w"].lower()) in NUM:
            j, ds = i, ""
            while j < len(out) and re.sub(r"[^\wáéíóúüñ]", "", out[j]["w"].lower()) in NUM:
                ds += NUM[re.sub(r"[^\wáéíóúüñ]", "", out[j]["w"].lower())]
                j += 1
            ds = f"{ds[:3]} {ds[3:6]} {ds[6:]}".strip() if len(ds) == 10 else ds
            res.append({"t0": out[i]["t0"], "t1": out[j - 1]["t1"], "w": ds})
            i = j
        elif base == "tres" and i + 1 < len(out) and re.sub(r"[^\w]", "", out[i + 1]["w"].lower()) == "d":
            res.append({"t0": out[i]["t0"], "t1": out[i + 1]["t1"], "w": "3D"})
            i += 2
        else:
            res.append(out[i])
            i += 1
    return res


# solo estas palabras van en dorado: si se pinta media frase, el color deja de guiar la mirada
CLAVES = {"primera", "sesenta", "quince", "autopista", "paso", "entero", "parque", "holanda", "personas", "veredas",
          "colegio", "día", "andrés", "nueve", "cambió", "mirando", "recuapp"}


def agrupar(pals, maxp=3, maxc=17):
    grupos, g = [], []
    for p in pals:
        nuevo = g + [p]
        largo = sum(len(x["w"]) for x in nuevo) + len(nuevo) - 1
        if g and (len(nuevo) > maxp or largo > maxc):
            grupos.append(g)
            g = [p]
        else:
            g = nuevo
        if re.search(r"[.?!:]$", p["w"]):
            grupos.append(g)
            g = []
    if g:
        grupos.append(g)
    return grupos


def ass_t(s):
    cs = round(s * 100)
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    sec, cs = divmod(cs, 100)
    return f"{h}:{m:02}:{sec:02}.{cs:02}"


def paso_montaje():
    T = tiempos()
    estilo = ("Style: Cap,Segoe UI Black,70,&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,7,3,2,80,80,44,1\n\n" if HORIZ else
              "Style: Cap,Segoe UI Black,100,&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,9,3,2,60,60,430,1\n\n")
    cab = (f"[Script Info]\nScriptType: v4.00+\nPlayResX: {W}\nPlayResY: {H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n"
           "[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,"
           "ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n"
           + estilo +
           "[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n")
    ev = []
    for e in T["escenas"]:
        pals = palabras_caption(e)
        grupos = agrupar(pals)
        for gi, g in enumerate(grupos):
            sig = grupos[gi + 1][0]["t0"] if gi + 1 < len(grupos) else float("inf")   # nunca se monta sobre el grupo siguiente
            for k, p in enumerate(g):
                t0 = e["ini"] + p["t0"]
                t1 = e["ini"] + (g[k + 1]["t0"] if k + 1 < len(g) else min(p["t1"] + 0.10, sig))
                partes = []
                for m, q in enumerate(g):
                    txt = q["w"].upper().rstrip(",.:;")
                    clave = re.sub(r"[^\wáéíóúüñ0-9]", "", q["w"].lower()) in CLAVES or q["w"][:1].isdigit()
                    if m == k:
                        col = r"\c&H37B8E0&" if clave else ""
                        partes.append("{" + col + r"\fscx118\fscy118}" + txt + r"{\c&HFFFFFF&\fscx100\fscy100}")
                    elif clave:
                        partes.append(r"{\c&H37B8E0&}" + txt + r"{\c&HFFFFFF&}")
                    else:
                        partes.append(txt)
                ev.append(f"Dialogue: 0,{ass_t(t0)},{ass_t(t1)},Cap,,0,0,0,,{{\\fad(0,0)}}{' '.join(partes)}")
    (OUT / "captions.ass").write_text(cab + "\n".join(ev) + "\n", encoding="utf-8")

    # línea de tiempo de las escenas
    ini = [e["ini"] for e in T["escenas"]]
    ini[0] = 0.0
    total = T["total"]
    lim = ini[1:] + [total]
    n = len(ESCENAS)
    lineas, entradas = [], []
    for i, esc in enumerate(ESCENAS):
        L = (lim[i] - ini[i]) + (OV if 0 < i < n - 1 else OV / 2)
        if i == 0:
            L = lim[0] - ini[0] + OV / 2
        if i == n - 1:
            L = total - (ini[i] - OV / 2)
        N = max(2, round(L * FPS))
        v = esc["vis"]
        tipo, mov = v["tipo"], v.get("mov", "")
        fx, fy = v.get("foco", (0.5, 0.5)) if tipo == "foto" else (0.5, 0.5)
        if mov == "paneo":
            z, x, y = "1.30", f"(iw-iw/zoom)*on/{N}", f"(ih-ih/zoom)*{fy}"
        elif tipo in ("foto",):
            z = f"1+0.20*on/{N}"
            x, y = f"max(0,min(iw-iw/zoom,iw*{fx}-iw/zoom/2))", f"max(0,min(ih-ih/zoom,ih*{fy}-ih/zoom/2))"
        elif tipo == "pantalla":
            z = f"1.10-0.07*on/{N}"
            x, y = "(iw-iw/zoom)/2", "(ih-ih/zoom)*0.38"
        else:
            z = f"1.0+0.09*on/{N}"
            x, y = "(iw-iw/zoom)/2", "(ih-ih/zoom)/2"
        if mov != "paneo":                      # zoom de impacto al entrar cada escena (1,06 y se asienta)
            z = f"({z})+{0.10 if i == 0 else 0.06}*exp(-on/7)"
        if (CLIPS / f"{esc['id']}.mp4").exists():
            # clip del mapa 3D: se ajusta a la duración (repite el último cuadro si queda corto) y lleva encima la capa de rótulos
            ic, il = len(entradas), len(entradas) + 1
            entradas.append(["-i", str(CLIPS / f"{esc['id']}.mp4")])
            entradas.append(["-loop", "1", "-framerate", str(FPS), "-i", str(OUT / f"capa_{esc['id']}.png")])
            k = max(0.6, min(1.35, (N / FPS) / dur(CLIPS / f"{esc['id']}.mp4")))   # velocidad: el movimiento entero cabe en la escena
            lineas.append(f"[{ic}:v]setpts={k:.4f}*(PTS-STARTPTS),fps={FPS},scale={W}:{H}:flags=bicubic,setsar=1,"
                          f"tpad=stop_mode=clone:stop_duration=4,trim=end_frame={N},setpts=PTS-STARTPTS[f{i}]")
            lineas.append(f"[{il}:v]format=rgba,trim=end_frame={N},setpts=PTS-STARTPTS[t{i}]")
            lineas.append(f"[f{i}][t{i}]overlay=0:0:format=auto,format=yuv420p,settb=1/{FPS}[c{i}]")
        else:
            ix = len(entradas)
            entradas.append(["-i", str(OUT / f"cuadro_{esc['id']}.png")])
            lineas.append(f"[{ix}:v]scale={2 * W}:{2 * H}:flags=bicubic,zoompan=z='{z}':x='{x}':y='{y}':d={N}:s={W}x{H}:fps={FPS},"
                          f"format=yuv420p,setsar=1,settb=1/{FPS}[c{i}]")
    prev = "c0"
    for i in range(1, n):
        off = ini[i] - OV / 2
        tr = ESCENAS[i]["trans"] or "fade"
        lineas.append(f"[{prev}][c{i}]xfade=transition={tr}:duration={OV}:offset={off:.3f}[x{i}]")
        prev = f"x{i}"
    # barra de progreso arriba y fundido final; la barra entra como segunda fuente
    lineas.append(f"[{len(entradas)}:v]format=rgba[bar]")
    lineas.append(f"[{prev}][bar]overlay=x='-w+w*t/{total:.3f}':y=0:shortest=0,"
                  f"ass=captions.ass,fade=t=out:st={total - 0.5:.2f}:d=0.5,format=yuv420p[vout]")
    (OUT / "filtro.txt").write_text(";\n".join(lineas), encoding="utf-8")
    (OUT / "entradas.json").write_text(json.dumps({"args": sum(entradas, []), "n": len(entradas)}, ensure_ascii=False), encoding="utf-8")
    print(f"  montaje listo: {n} escenas, {total:.1f}s")


def paso_render():
    T = tiempos()
    ent = json.loads((OUT / "entradas.json").read_text(encoding="utf-8"))
    entradas, nent = ent["args"], ent["n"]
    total = T["total"]
    cmd = ["ffmpeg", "-y", "-hide_banner", "-v", "warning", "-stats", "-threads", "2", "-filter_threads", "2", "-filter_complex_threads", "2"]
    cmd += entradas
    cmd += ["-f", "lavfi", "-t", f"{total:.3f}", "-i", f"color=c=0x99CC33:s={W}x16:r={FPS}"]
    cmd += ["-i", str(BASE / "audio.m4a"), "-/filter_complex", "filtro.txt", "-map", "[vout]", "-map", f"{nent + 1}:a",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(FPS),
            "-c:a", "copy", "-movflags", "+faststart", "-shortest", f"../{SALIDA}"]
    subprocess.run(cmd, cwd=OUT, check=True)
    print(f"  {SALIDA} listo")


AJUSTE_CLIP = {"plan": "eq=gamma=1.55:brightness=0.02:saturation=1.15"}   # la vereda de noche casi no tiene luces


def paso_clips():
    """Une los cuadros grabados del mapa 3D (clips/cuadros/<id>/f_0000.jpg…) en clips/<id>.mp4."""
    for d in sorted((CLIPS / "cuadros").iterdir()):
        if not d.is_dir() or d.name.startswith(("pv_", "prueba")) or not any(d.glob("0*.jpg")):
            continue
        destino = CLIPS / f"{d.name}.mp4"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-threads", "2", "-framerate", str(FPS), "-i", str(d / "%05d.jpg"),
                        "-vf", f"scale={W}:{H}:flags=lanczos,{AJUSTE_CLIP.get(d.name, 'null')},format=yuv420p", "-c:v", "libx264", "-preset", "medium",
                        "-crf", "17", "-threads", "2", str(destino)], check=True)
        print(f"  {d.name}: {len(list(d.glob('0*.jpg')))} cuadros -> {destino.name}")


PASOS = {"clips": paso_clips, "voz": paso_voz, "audio": paso_audio, "imagenes": paso_imagenes, "montaje": paso_montaje, "render": paso_render}

if __name__ == "__main__":
    pedidos = sys.argv[1:] or ["todo"]
    if pedidos == ["todo"]:
        pedidos = ["voz", "audio", "imagenes", "montaje", "render"]
    for p in pedidos:
        print(f"== {p}")
        PASOS[p]()
